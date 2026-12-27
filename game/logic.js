// logic.js - game rules: save shape, draft, scoring, rewards, shop, daily, missions,
// achievements, codes, odds and backup codes.
// No DOM access. `rng` defaults to Math.random and `now` to new Date().
// Every function that changes the game mutates the Save passed in; the shell commits it.
// The 경기장 리그 (SPEC 3.19, DEC-0016, 2026-12-19) replaced the 9경기 시뮬레이션: this module owns its save
// schema (save.league, from league-data.js), its achievements and its two daily missions; the rules live
// in league.js, which imports this module and sim.js - never import either here. The 9경기's old save
// fields (stats.cups / cupWins, history[i].cup / best.cup) are kept as they were stored, read-only.
// Playtest data (SPEC 3.13b, the design docs' hypotheses H1-H7): save.metrics is counted here,
// where the events happen, through guarded helpers that can never break the game.
// 도감 = the permanent card collection (the user's rule, 2026-12-18): every card the player gets -
// a draft pick, a card pack card, a 오늘의 스카우트 purchase - is kept, duplicates as extra copies,
// and any 도감 card can go into the 베스트 VII (there is no separate 영구 소유 vault any more).
// Spins cost coins (the user's rule, 2026-12-18: "스핀한번 하는데도 코인들게"): SPIN_COST per spin
// of the reel, MOM-ticket spins included; rerolls stay free. Since the user's "스핀할떄 돈 안들게"
// (2026-12-20) SPIN_COST is 0: a spin costs nothing. current.spinSpent / result.spinSpent hold what
// was paid (drafts from before that day).
// 선수 강화 (the user's rule, 2026-12-18): up to ENH_MAX stars per 도감 card (save.enh), paid with
// copies of that card and coins, each attempt a chance; the stars' OVR counts only in the 베스트 VII.
// 정점 재조정 (DEC-0014, the user's decision of 2026-12-18 "1·2·3·5 적용"): 베스트 VII goals up to 119
// rewarded with items (MOM 티켓, 카드 선택권 = save.inv.pick) and a title (save.titles, titleOf), the
// 카드 선택권 (usePick), the MOM 티켓 at 1,500 coins, and the 베스트 VII's formation change
// (bestXIFormationPreview / setBestXIFormation). The numbers are balance constants of this module.
// DEC-0014's 사본 교환 was removed by the user's decision of 2026-12-19 ("아니 카드 교환 말고 카드를 코인
// 가격에 파는걸로" -> "거래소에 팔기"): spare copies are sold for coins in the 거래소 (tradeSellInfo below);
// an older save's `exch` key is dropped by migrate.

import * as TK from './tickets.js'; // 쉬움 / 보통 / 어려움 / 드래프트 티켓 (no DOM, no imports)
import { FORMATIONS, FORMATION_IDS, TIERS, TIER_WEIGHT, LABS, LAB, POS_NAME, fits, buildDB, hashStr, mulberry32, OVR_MAX } from './data.js';
import { emptyLedger, normalizeLedger } from './trade-net.js'; // 거래소: the save's trade ledger (no DOM, no imports)
import { VOLUMES, VOLUME_MID } from './snd/volumes.js'; // how loud: the four volumes (no DOM, no imports)
import { newLeague, normalizeLeague, storedLeague, addGiftTrophies, SEASON, LEAGUES, RANK_BASIS, STADIUMS, SPECIALS, CUPS, LEVEL_NAMES } from './league-data.js'; // 경기장 리그: the save's league state (no DOM, no imports)
import { LEVELS, PLAN_CODES, PLAN_EVEN, isLevel } from './live-tactics.js'; // 직접 조작 경기: the plan and the 연습 level (no DOM, no imports)
import { newDay, normalizeDay } from './day-data.js'; // 오늘의 드래프트: save.day
import { newAway, normalizeAway } from './away-data.js'; // 한 판 against the seven of somebody who is not there: save.away
import { COUNT_ROWS, GOAL_GROUNDS, LAB_MEN, WEEK_REWARD, countHand, countWeek, countWin, goalNotes, goalValue, isGoalNote, joinGoals, lastByHand, newGoals, normalizeGoals, provenGoals, readGoalNotes, stampsOf, stepOf, turnWeek } from './goal-data.js'; // 감독 수첩, 이번 주 도전: what counts (no DOM)

export const SAVE_VERSION = 1;

// ---------------------------------------------------------------------------
// Tunable constants (SPEC 3.6 / 3.8). Change only these when balancing.
// ---------------------------------------------------------------------------

const CHARM_CENTER = 78;   // charm weight = exp((strength - CHARM_CENTER) / CHARM_TEMP)
const CHARM_TEMP = 2;
// Every coin the game gives is ten times what it was (the user's "이런거 같은 모든 것도 10배증가하게", 2026-12-21, after
// the stadium's amounts and the shop's prices went up ten times the same day): COIN_SCALE multiplies the draft's
// reward lines, the starting coins, 출석, 미션, 업적 and the coin code. Coins a player already holds stay as they
// are. The tests of the rules keep the first amounts by setting globalThis.__LAB_COIN_LEGACY__ before the game
// loads (tests/coin-legacy.js); tests/coin-scale.test.js checks the amounts the game really pays.
const COIN_LEGACY = (() => { try { return globalThis.__LAB_COIN_LEGACY__ === true; } catch { return false; } })();
/** The rule tests' first amounts are on (the screens skip what those tests never knew: the 선호 연구실 question). */
export const LEGACY_RULES = COIN_LEGACY;
export const COIN_SCALE = COIN_LEGACY ? 1 : 10;
const REWARD = { base: 40 * COIN_SCALE, floor: 72, perRating: 6 * COIN_SCALE, perChem: 10 * COIN_SCALE, perFresh: 6 * COIN_SCALE, record: 100 * COIN_SCALE };
const HISTORY_MAX = 12;
// Keeper dives left / centre / right. No aim is the better one: the centre scores 1 - 0.36 = 64 %, a corner
// 0.94 x (1 - 0.32) = 63.9 % (36 / 28 / 36 until 2026-12-22 made it 72 % against 60 %, so 가운데 was always the
// answer). league.js keeps the same table for the 승부차기.
const PK_DIVE = [0.32, 0.36, 0.32];
const PK_WIDE = 0.06;                 // corner shots (0, 2) miss wide
const DRAFT_MS_MAX = 2 * 60 * 60 * 1000; // a draft longer than this (left open) is not timed (H3)
/** Most copies of one card the 도감 keeps (save.copies values are integers 1..COPIES_MAX). */
export const COPIES_MAX = 999;
/**
 * Coins one spin of the reel costs (the user's rule of 2026-12-18, "스핀한번 하는데도 코인들게"; the
 * lead set 10: a draft of 7 spins costs 70 and pays about 174, so drafting stays worth it). Every
 * spin of the spin button pays it, MOM-ticket spins included; rerolls do not (they already use the
 * free reroll or a ticket). With fewer coins than this there is no spin (spinCost; never free since 2026-12-19).
 * 2026-12-20, the user's "스핀할떄 돈 안들게": 0, spins cost nothing (the screens show no price for 0).
 */
export const SPIN_COST = 0;
/** What a spin cost until 2026-12-20: the most a draft from then may have paid per spin (migrate). */
const SPIN_COST_OLD = 10;
/** Most coins result.spinSpent keeps through migrate (like the reward parts). */
const SPIN_SPENT_MAX = 1e7;

// ---------------------------------------------------------------------------
// Database views (captured once, canonical order: lab, edition, member idx)
// ---------------------------------------------------------------------------

const DB = buildDB();
const CARDS = DB.cards.slice();
const SQUADS = DB.squads.slice();
const SQUAD_IDS = new Set(SQUADS.map((s) => s.id));
const MOM_SQUADS = SQUADS.filter((s) => s.mom);
const MOM_CARD_IDS = CARDS.filter((c) => c.mom).map((c) => c.id);
const CARD_IDX = {};
for (const c of CARDS) CARD_IDX[c.id] = Number(c.id.slice(c.id.lastIndexOf('-') + 1));
const CHARM_WEIGHTS = SQUADS.map((s) => Math.exp((s.strength - CHARM_CENTER) / CHARM_TEMP));
const TOP_TIER = TIERS[TIERS.length - 1].id; // 레전드
/** Grade rank 0 (루키) .. 4 (레전드) by tier id, from the tier bands in data.js. */
const TIER_INDEX = Object.fromEntries(TIERS.map((t, i) => [t.id, i]));
/** Rank of 스타: the "스타 등급 이상" mission counts cards of this grade or better (SPEC 3.14). */
const STAR_TIER = (() => {
  const i = TIERS.findIndex((t) => t.id === 'star');
  return i >= 0 ? i : Math.max(0, TIERS.length - 2);
})();

const hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
function cardOf(id) {
  return typeof id === 'string' && hasOwn(DB.byId, id) ? DB.byId[id] : null;
}
function squadOf(id) {
  return typeof id === 'string' && hasOwn(DB.squadById, id) ? DB.squadById[id] : null;
}

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

const MAX = Number.MAX_SAFE_INTEGER;

function isObj(x) {
  return x !== null && typeof x === 'object' && !Array.isArray(x);
}
/** Property read that never throws (getters, proxies). */
function get(o, k) {
  try { return o == null ? undefined : o[k]; } catch { return undefined; }
}
function toNum(x) {
  if (typeof x === 'number') return Number.isFinite(x) ? x : NaN;
  if (typeof x === 'string' && x.trim() !== '') {
    const n = Number(x);
    return Number.isFinite(n) ? n : NaN;
  }
  return NaN;
}
function int(x, def, lo, hi) {
  const n = toNum(x);
  if (Number.isNaN(n)) return def;
  return Math.min(hi, Math.max(lo, Math.trunc(n)));
}
function dec1(x, def, lo, hi) {
  const n = toNum(x);
  if (Number.isNaN(n)) return def;
  return Math.round(Math.min(hi, Math.max(lo, n)) * 10) / 10;
}
function bool(x, def) {
  return typeof x === 'boolean' ? x : def;
}
function list(x) {
  try { return Array.isArray(x) ? x : []; } catch { return []; }
}
function attempt(fn) {
  try { fn(); } catch { /* keep the default for this section */ }
}
/** One float in [0, 1) from an rng; tolerates broken rngs. */
function rand(rng) {
  let x;
  try { x = Number((typeof rng === 'function' ? rng : Math.random)()); } catch { x = NaN; }
  if (!Number.isFinite(x) || x < 0) x = 0;
  if (x >= 1) x = 1 - 1e-12;
  return x;
}
function randInt(rng, n) {
  return Math.min(n - 1, Math.floor(rand(rng) * n));
}
function shuffle(arr, rng) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = randInt(rng, i + 1);
    const t = arr[i]; arr[i] = arr[j]; arr[j] = t;
  }
  return arr;
}
function weightedIndex(rng, weights) {
  const total = weights.reduce((a, b) => a + b, 0);
  let x = rand(rng) * total;
  for (let i = 0; i < weights.length; i++) {
    x -= weights[i];
    if (x < 0) return i;
  }
  return weights.length - 1;
}

// ---------------------------------------------------------------------------
// Dates (local time only; never toISOString)
// ---------------------------------------------------------------------------

function toDate(now) {
  if (now && typeof now.getTime === 'function') {
    const t = now.getTime();
    if (Number.isFinite(t)) return now instanceof Date ? now : new Date(t);
  }
  if (typeof now === 'number' && Number.isFinite(now)) return new Date(now);
  return new Date();
}
const pad2 = (n) => String(n).padStart(2, '0');
function keyOf(d) {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}
const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;

/** 'YYYY-MM-DD' of the local date. */
export function todayKey(now) {
  return keyOf(toDate(now));
}
/** 'YYYY-MM-DD' of the local date before `now`. */
export function yesterdayKey(now) {
  const d = toDate(now);
  return keyOf(new Date(d.getFullYear(), d.getMonth(), d.getDate() - 1, 12));
}

// ---------------------------------------------------------------------------
// Save
// ---------------------------------------------------------------------------

/** Coins a new player starts with (300 until 2026-12-21; the user's "처음에 코인주어지는거 더 주어지게"). */
export const START_COINS = 1000 * COIN_SCALE;

/** A fresh Save (SPEC 4.4). */
export function newSave(now) { // eslint-disable-line no-unused-vars -- signature per SPEC 4.4
  return {
    v: SAVE_VERSION, rev: 0, savedAt: 0, coins: START_COINS,
    inv: { reroll: 0, charm: 0, mom: 0, pick: 0 }, // pick = 카드 선택권 (usePick: one copy of any card)
    owned: {},          // 도감: { [squadId]: bitmask7 } - which cards are in it
    copies: {},         // 도감: { [cardId]: n } - how many copies of each (1..COPIES_MAX), see "도감" below
    enh: {},            // 강화: { [cardId]: 1..ENH_MAX } stars of 도감 cards (absent = 0), see "선수 강화" below
    newIds: [],
    current: null,
    lastResult: null,
    best: null,
    bestXI: null,       // { formation, slots:[7], at } - see "베스트 VII" below
    history: [],
    stats: { drafts: 0, ratingSum: 0, moms: 0, coinsEarned: 0, penTaken: 0, penGoals: 0, packs: 0, rerolls: 0, bestChem: 0, cups: 0, cupWins: 0 },
    daily: { last: null, streak: 0 },
    missions: { date: null, ids: [], prog: {}, claimed: [] },
    scout: { date: null, ids: [] }, // 오늘의 스카우트 cards bought on that local date (once per card per day)
    ach: { claimed: [] }, codes: [],
    gifts: [],          // 선물 already received (GIFTS ids), see "선물" below
    titles: [],         // 칭호 earned from achievement rewards (titleOf: the best one)
    // music: 배경음 (bgm.js), on unless turned off; tutorial: the 튜토리얼 was seen (tutorial.js)
    // (and, only while they are not the usual ones: shake false, plan and level of the 직접 조작 경기, vol { music, crowd,
    // match, ui } - see setSetting)
    settings: { sound: true, fast: false, formation: '321', music: true, tutorial: false },
    metrics: newMetrics(),
    trade: emptyLedger(), // 거래소 journal { v: 1, entries: [] } of trade-net.js, see "거래소" at the end
    league: newLeague(),  // 경기장 리그 (league-data.js): league, 트로피, used teams, the tournament in progress
    social: newSocial(),  // 계정: { name, friends: [{ id, name, at }] }, see "계정" below
    goals: newGoals(),    // 감독 수첩 and 이번 주 도전 (goal-data.js): wins per lab and formation, stamps, matches by hand, the week's set
    day: newDay(),        // 오늘의 드래프트 (day-data.js): the draft under way, the last finished days
    away: newAway(),      // 한 판 (away-data.js): my matches against the seven of those who were not there, what I have read of theirs
    tk: TK.fresh(TK.T.start, now), // 티켓 (tickets.js)
  };
}

// ---------------------------------------------------------------------------
// 계정 (the user's "계정 표시 넣어 ... 친추되게 하고", 2026-12-20): the player's own name and friend list live
// in the save; what others see of an account is a profile document in the shared store (profile.js).
// - name: what the player typed (cleanName), '' until they set one.
// - friends: the player's friends, newest first, at most FRIENDS_MAX. `name` is the name seen when added or
//   last looked up (a hint for the list while the profile loads); `id` is the account id of the shared store.
//   Since the 우편함 (the user's "친추 요청 보낼수 있게" and "친구랑 채팅도 되게 ... 이메일 버튼", 2026-12-20) a friend is
//   made by a request the other accepts (inbox.js, hub.js); friends added before that stay.
// - sent: accounts a friend request went to and has not been answered ({ id, at }, at most FRIENDS_MAX).
// - chatSeen: { [friend id]: time } up to which that friend's messages were read; noticeSeen: ids of the 공지
//   that were opened (the newest NOTICES_SEEN_MAX).
// ---------------------------------------------------------------------------

export const NAME_MAX = 12;
export const FRIENDS_MAX = 30;
const NOTICES_SEEN_MAX = 60;
const FRIEND_ID_RE = /^[A-Za-z0-9_\-.~:@+]{1,128}$/;
const NOTICE_ID_RE = /^[a-z0-9][a-z0-9-]{0,39}$/;

function newSocial() {
  return { name: '', friends: [], sent: [], chatSeen: {}, noticeSeen: [] };
}

/** A name as the game keeps it: one line, no control or invisible characters, at most NAME_MAX letters. */
export function cleanName(x) {
  if (typeof x !== 'string') return '';
  let t = x;
  try { t = t.normalize('NFC'); } catch { /* as typed */ }
  t = t.replace(/[\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]/g, '').replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, ' ').replace(/\s+/g, ' ').trim();
  return Array.from(t).slice(0, NAME_MAX).join('').trim();
}

/** save.social in its canonical form (strict, idempotent, never throws). */
export function normalizeSocial(raw) {
  const out = newSocial();
  try {
    if (!isObj(raw)) return out;
    out.name = cleanName(get(raw, 'name'));
    const seen = new Set();
    for (const f of list(get(raw, 'friends'))) {
      if (out.friends.length >= FRIENDS_MAX) break;
      if (!isObj(f)) continue;
      const id = get(f, 'id');
      if (typeof id !== 'string' || !FRIEND_ID_RE.test(id) || seen.has(id)) continue;
      seen.add(id);
      const at = toNum(get(f, 'at'));
      const row = { id, name: cleanName(get(f, 'name')), at: Number.isFinite(at) && at > 0 ? Math.floor(at) : 0 };
      const alias = cleanName(get(f, 'alias')); // 별명: what I call this friend (only in my save), absent when none
      if (alias) row.alias = alias;
      out.friends.push(row);
    }
    const asked = new Set();
    for (const f of list(get(raw, 'sent'))) {
      if (out.sent.length >= FRIENDS_MAX) break;
      if (!isObj(f)) continue;
      const id = get(f, 'id');
      if (typeof id !== 'string' || !FRIEND_ID_RE.test(id) || asked.has(id) || seen.has(id)) continue;
      asked.add(id);
      const at = toNum(get(f, 'at'));
      out.sent.push({ id, at: Number.isFinite(at) && at > 0 ? Math.floor(at) : 0 });
    }
    const cs = get(raw, 'chatSeen');
    if (isObj(cs)) {
      for (const f of out.friends) {
        const t = toNum(get(cs, f.id));
        if (Number.isFinite(t) && t > 0) out.chatSeen[f.id] = Math.floor(t);
      }
    }
    out.noticeSeen = uniqueStrings(get(raw, 'noticeSeen'), (id) => NOTICE_ID_RE.test(id)).slice(-NOTICES_SEEN_MAX);
    // the 칭호 I chose to wear (setTitle): a known one or TITLE_NONE; absent = the best one I have
    const tc = get(raw, 'title');
    if (tc === TITLE_NONE || isTitle(tc)) out.title = tc;
    // the player whose head I chose for my round picture (setFace); absent = the 대표 선수
    const fc = get(raw, 'face');
    if (isPerson(fc)) out.face = fc;
  } catch { /* what was read so far */ }
  return out;
}

/**
 * The save's note to itself (2026-12-22). A tab that still runs an older build takes the newest save over, drops the keys
 * it does not know and plays on by its own, lower league lines: league.ln and the 레전드 시즌 (league.sn) would be gone, the
 * 별 도감 goals could be claimed again, and one win would lift an 에이스 save into the 레전드 리그 for good. So what must not
 * get lost that way also stands where every build since 2026-12-20 keeps it, as one more id among the read 공지:
 * "ln22-l<the league>-p<the highest one>-s<the highest season rank>-g<the 별 도감 goals taken, as bits>". A new player's
 * save has none; a save that never sees an older build never needs it.
 * Since 2026-12-23 the goals of a week and of months stand beside it in the same way (goal-data.js goalNotes).
 */
const NOTE_RE = /^ln22-l([1-5])-p([1-5])-s([0-5])-g(\d{1,2})$/;
const NOTE_GOALS = ['st100', 'st200', 'st300', 'st360', 'stAll'];
/** { lv, peak, best, goals } of a stored save's note, or null. */
function readNote(raw) {
  for (const id of list(get(get(raw, 'social'), 'noticeSeen'))) {
    const m = typeof id === 'string' ? NOTE_RE.exec(id) : null;
    if (m) return { lv: Number(m[1]), peak: Number(m[2]), best: Number(m[3]), goals: NOTE_GOALS.filter((_, i) => (Number(m[4]) >> i) & 1) };
  }
  return null;
}
const isTickets = (t) => isObj(t) && Number.isFinite(t.day);
/** Writes the note when it says something else than before (after everything that moves the 트로피, after every claim, and on loading). */
export function writeNote(save) {
  if (RANK_BASIS < 22) return; // the first tables of the rule tests
  const g = get(save, 'league'), claimed = list(get(get(save, 'ach'), 'claimed'));
  const lv = int(get(g, 'lv'), 1, 1, LEAGUES.length), peak = Math.max(lv, int(get(g, 'peak'), lv, 1, LEAGUES.length));
  const best = int(get(get(g, 'sn'), 'best'), 0, 0, SEASON.ranks.length);
  const bits = NOTE_GOALS.reduce((n, id, i) => n + (claimed.includes(id) ? 1 << i : 0), 0);
  const note = peak > 1 || int(get(g, 'tr'), 0, 0, MAX) > 0 || best || bits ? `ln22-l${lv}-p${peak}-s${best}-g${bits}` : '';
  const want = [note, ...goalNotes(goalsOf(save), get(get(save, 'daily'), 'streak')), isTickets(save.tk) ? TK.noteOf(save) : ''].filter(Boolean);
  const so = socialOf(save), mine = (id) => NOTE_RE.test(id) || isGoalNote(id) || TK.isNote(id);
  if (so.noticeSeen.filter(mine).join() !== want.join()) so.noticeSeen = [...so.noticeSeen.filter((id) => !mine(id)), ...want].slice(-NOTICES_SEEN_MAX);
}

function socialOf(save) {
  const so = save.social;
  if (!isObj(so) || !Array.isArray(so.friends) || !Array.isArray(so.sent) || !isObj(so.chatSeen) || !Array.isArray(so.noticeSeen)) save.social = normalizeSocial(so);
  return save.social;
}

/** The player's own name ('' = not set yet). */
export function profileName(save) {
  return isObj(save) && isObj(save.social) ? cleanName(save.social.name) : '';
}

/** Sets the player's name: { ok, name } or { ok: false, reason }. */
export function setProfileName(save, name) {
  if (!isObj(save)) return { ok: false, reason: '저장 데이터가 없어요' };
  const n = cleanName(name);
  if (!n) return { ok: false, reason: '이름을 한 글자 이상 적어 주세요' };
  socialOf(save).name = n;
  return { ok: true, name: n };
}

export function friendList(save) {
  return isObj(save) ? socialOf(save).friends.map((f) => ({ ...f })) : [];
}

export function isFriend(save, id) {
  return isObj(save) && isObj(save.social) && list(save.social.friends).some((f) => isObj(f) && f.id === id);
}

/** Adds an account to the friend list (newest first): { ok } or { ok: false, reason }. */
export function addFriend(save, id, name = '', now = Date.now(), selfId = '') {
  if (!isObj(save)) return { ok: false, reason: '저장 데이터가 없어요' };
  if (typeof id !== 'string' || !FRIEND_ID_RE.test(id)) return { ok: false, reason: '계정을 찾지 못했어요' };
  if (selfId && id === selfId) return { ok: false, reason: '내 계정은 친구로 추가할 수 없어요' };
  const so = socialOf(save);
  if (so.friends.some((f) => f.id === id)) return { ok: false, reason: '이미 친구예요' };
  if (so.friends.length >= FRIENDS_MAX) return { ok: false, reason: `친구는 ${FRIENDS_MAX}명까지 추가할 수 있어요` };
  const at = toNum(now instanceof Date ? now.getTime() : now);
  so.friends.unshift({ id, name: cleanName(name), at: Number.isFinite(at) && at > 0 ? Math.floor(at) : 0 });
  so.sent = so.sent.filter((f) => f.id !== id); // a request to them is answered
  return { ok: true };
}

/** Notes a friend request that went out to `id`: { ok } or { ok: false, reason }. */
export function noteRequestSent(save, id, now = Date.now(), selfId = '') {
  if (!isObj(save)) return { ok: false, reason: '저장 데이터가 없어요' };
  if (typeof id !== 'string' || !FRIEND_ID_RE.test(id)) return { ok: false, reason: '계정을 찾지 못했어요' };
  if (selfId && id === selfId) return { ok: false, reason: '내 계정에는 요청을 보낼 수 없어요' };
  const so = socialOf(save);
  if (so.friends.some((f) => f.id === id)) return { ok: false, reason: '이미 친구예요' };
  if (so.sent.some((f) => f.id === id)) return { ok: false, reason: '이미 요청을 보냈어요' };
  if (so.friends.length >= FRIENDS_MAX) return { ok: false, reason: `친구는 ${FRIENDS_MAX}명까지 추가할 수 있어요` };
  if (so.sent.length >= FRIENDS_MAX) so.sent.pop();
  const at = toNum(now instanceof Date ? now.getTime() : now);
  so.sent.unshift({ id, at: Number.isFinite(at) && at > 0 ? Math.floor(at) : 0 });
  return { ok: true };
}

export function isRequested(save, id) {
  return isObj(save) && isObj(save.social) && list(save.social.sent).some((f) => isObj(f) && f.id === id);
}

/** Forgets a request that went out (answered, or taken back); false when there was none. */
export function clearRequest(save, id) {
  if (!isObj(save)) return false;
  const so = socialOf(save);
  const n = so.sent.length;
  so.sent = so.sent.filter((f) => f.id !== id);
  return so.sent.length < n;
}

/** The time up to which a friend's messages were read (0 = none). */
export function chatSeenAt(save, id) {
  const t = isObj(save) && isObj(save.social) && isObj(save.social.chatSeen) ? toNum(get(save.social.chatSeen, id)) : 0;
  return Number.isFinite(t) && t > 0 ? t : 0;
}

/** Marks a friend's messages read up to `t`; false when nothing changed (not a friend, or not newer). */
export function markChatSeen(save, id, t) {
  if (!isObj(save) || !isFriend(save, id)) return false;
  const so = socialOf(save);
  const n = Math.floor(toNum(t));
  if (!Number.isFinite(n) || n <= chatSeenAt(save, id)) return false;
  so.chatSeen[id] = n;
  return true;
}

export function isNoticeSeen(save, id) {
  return isObj(save) && isObj(save.social) && list(save.social.noticeSeen).includes(id);
}

/** Marks 공지 as opened; false when nothing changed. */
export function markNoticesSeen(save, ids) {
  if (!isObj(save)) return false;
  const so = socialOf(save);
  let changed = false;
  for (const id of list(ids)) {
    if (typeof id !== 'string' || !NOTICE_ID_RE.test(id) || so.noticeSeen.includes(id)) continue;
    so.noticeSeen.push(id);
    changed = true;
  }
  if (so.noticeSeen.length > NOTICES_SEEN_MAX) so.noticeSeen = so.noticeSeen.slice(-NOTICES_SEEN_MAX);
  return changed;
}

/** Takes an account off the friend list; false when it was not on it. */
export function removeFriend(save, id) {
  if (!isObj(save)) return false;
  const so = socialOf(save);
  const n = so.friends.length;
  so.friends = so.friends.filter((f) => f.id !== id);
  delete so.chatSeen[id];
  return so.friends.length < n;
}

/**
 * 별명 (the user's "나만 보이는 친구 이름도 커스텀 할수 있게", 2026-12-20): what I call a friend, kept in my save only
 * and shown to nobody else. One line of at most NAME_MAX letters; '' takes it away.
 * { ok: true, alias } | { ok: false, reason }.
 */
export function setFriendAlias(save, id, alias) {
  if (!isObj(save)) return { ok: false, reason: '저장 데이터가 없어요' };
  const f = socialOf(save).friends.find((x) => x.id === id);
  if (!f) return { ok: false, reason: '친구 목록에 없는 계정이에요' };
  const a = cleanName(alias);
  if (a) f.alias = a; else delete f.alias;
  return { ok: true, alias: a };
}

/** A friend's 별명 ('' when none). */
export function friendAlias(save, id) {
  const f = isObj(save) && isObj(save.social) ? list(save.social.friends).find((x) => isObj(x) && x.id === id) : null;
  return f && typeof f.alias === 'string' ? f.alias : '';
}

/** The name a friend was last seen with (kept as a hint for the list); false when nothing changed. */
export function noteFriendName(save, id, name) {
  if (!isObj(save)) return false;
  const f = socialOf(save).friends.find((x) => x.id === id);
  const n = cleanName(name);
  if (!f || !n || f.name === n) return false;
  f.name = n;
  return true;
}

/** Whether `t` is one of the game's 칭호 (a profile from the shared store may claim anything). */
export function isTitle(t) {
  return typeof t === 'string' && TITLE_DEFS.some((d) => d.name === t);
}

function earn(save, n) {
  save.coins += n;
  save.stats.coinsEarned += n;
}

// ---------------------------------------------------------------------------
// Playtest data (SPEC 3.13b): what the design docs' hypotheses H1-H7 need, counted since this
// save started tracking (older saves start at 0). Rerolls stay in stats.rerolls (one source).
// spinCoins (2026-12-18) sums the coins paid for spins: next to metrics.picks (about one spin of
// the spin button per pick) it shows how often players spin for free because they ran out of coins.
// enhTries / enhWins (2026-12-18, 선수 강화) count 강화 attempts and the successful ones.
// ---------------------------------------------------------------------------

const PACK_GRADES = 5;
/** Integer counters of save.metrics (lastDay and packsByGrade are the other two keys). */
const METRIC_COUNTS = ['picks', 'nonTopPicks', 'drafts', 'timedDrafts', 'draftMs', 'draftsSawLegend', 'bestXISwaps', 'activeDays', 'cupOfficial', 'cupPractice', 'spinCoins', 'enhTries', 'enhWins'];

function newMetrics() {
  return {
    picks: 0, nonTopPicks: 0,                          // H1 picks, and those below the top OVR on offer
    drafts: 0, timedDrafts: 0, draftMs: 0,             // H3 finished drafts; the timed ones and their total ms
    draftsSawLegend: 0,                                // H4 drafts in which a shown pack had a 레전드 card
    bestXISwaps: 0, activeDays: 0, lastDay: null,      // H5 베스트 VII swaps; distinct local dates with a draft / pack
    packsByGrade: Array(PACK_GRADES).fill(0),          // H6 packs bought, 루키 팩 … 레전드 팩
    cupOfficial: 0, cupPractice: 0,                    // H7 9경기 runs, reported by cup.js through noteCupRun
    spinCoins: 0,                                      // coins paid for spins (SPIN_COST each)
    enhTries: 0, enhWins: 0,                           // 강화 attempts, and those that added a star
  };
}

/** save.metrics, created in place when a hand-made or older in-memory save lacks it. */
function metricsOf(save) {
  if (!isObj(save.metrics)) save.metrics = newMetrics();
  return save.metrics;
}

/** Adds n to one counter. Playtest data must never break the game: errors are swallowed. */
function bump(save, key, n = 1) {
  try {
    const m = metricsOf(save);
    const v = Number(m[key]);
    m[key] = (Number.isFinite(v) && v > 0 ? Math.floor(v) : 0) + n;
  } catch { /* ignore */ }
}

/** Counts a new local date with a draft or a pack (H5). */
function noteDay(save, now) {
  try {
    const m = metricsOf(save);
    const key = todayKey(now);
    if (m.lastDay !== key) {
      bump(save, 'activeDays');
      m.lastDay = key;
    }
  } catch { /* ignore */ }
}

function notePack(save, grade) {
  try {
    const m = metricsOf(save);
    const prev = Array.isArray(m.packsByGrade) ? m.packsByGrade : [];
    const counts = Array.from({ length: PACK_GRADES }, (_, i) => {
      const v = Number(prev[i]);
      return Number.isFinite(v) && v > 0 ? Math.floor(v) : 0;
    });
    const i = Math.round(Number(grade)) - 1;
    if (i >= 0 && i < PACK_GRADES) counts[i] += 1;
    m.packsByGrade = counts;
  } catch { /* ignore */ }
}

/**
 * Playtest data (H7): cup.js reports every new 9경기 run it starts, once. official = the paid first
 * run of a drafted team (sim.cupOfficial with stored false); false = every other new run (real-lab
 * modes, the 베스트 VII, 다시 시뮬레이션). Replaying a stored official cup is not reported (SPEC 3.13b).
 */
export function noteCupRun(save, official) {
  if (!save || typeof save !== 'object') return;
  bump(save, official === true ? 'cupOfficial' : 'cupPractice');
}

const NUM_KO = new Intl.NumberFormat('ko-KR');
/** "1,234" like components.fmt (the 기록실 shows the same numbers). */
const fmtKo = (n) => NUM_KO.format(Number.isFinite(n) ? n : 0);

/**
 * Plain text of the 기록실 "플레이 데이터" section for its copy button (playtesters send it to the
 * designer): a title line with the local date, one line per hypothesis the game measures (H1,
 * H3-H7; the same numbers and words as meta.js playtestHTML), then "/// 연구실 드림팀 플레이 데이터".
 * Never shows undefined / NaN: missing or junk counters read as 0, and "–" stands for no data yet.
 */
export function metricsText(save, now) {
  const m = save && isObj(save.metrics) ? save.metrics : {};
  const st = save && isObj(save.stats) ? save.stats : {};
  const n = (o, k) => {
    const v = toNum(get(o, k));
    return Number.isFinite(v) && v > 0 ? Math.floor(v) : 0;
  };
  const pct = (a, b) => (b > 0 ? Math.round((a / b) * 100) : 0);
  const minSec = (ms) => {
    const s = Math.max(0, Math.round(ms / 1000));
    const mm = Math.floor(s / 60);
    return mm ? `${mm}분 ${s % 60}초` : `${s}초`;
  };
  const picks = n(m, 'picks');
  const nonTop = Math.min(n(m, 'nonTopPicks'), picks);
  const drafts = n(m, 'drafts');
  const timed = n(m, 'timedDrafts');
  const sawLeg = Math.min(n(m, 'draftsSawLegend'), drafts);
  const allDrafts = n(st, 'drafts');
  const rerolls = n(st, 'rerolls');
  const pg = list(get(m, 'packsByGrade'));
  const packs = TIERS.map((t, i) => ({ name: t.name, n: n(pg, i) }));
  const packTotal = packs.reduce((a, p) => a + p.n, 0);
  // H7 (2026-12-19): the 경기장 리그's matches took the 9경기's place (save.league.stat, league-data.js)
  const lg = get(get(save, 'league'), 'stat');
  const lgP = n(lg, 'p');
  const lgW = n(lg, 'w');
  const line = (h, k, v, sub) => `${h} ${k}: ${v}${sub ? ` (${sub})` : ''}`;
  return [
    `[연구실 드림팀] 플레이 데이터 · ${todayKey(now)}`,
    line('H1', '고민한 픽 비율', picks ? `${pct(nonTop, picks)}%` : '–',
      picks ? `픽 ${fmtKo(picks)}번 중 ${fmtKo(nonTop)}번${allDrafts ? ` · 리롤 판당 ${(rerolls / allDrafts).toFixed(1)}회` : ''}` : '아직 고른 카드가 없어요'),
    line('H3', '평균 한 판 시간', timed ? minSec(n(m, 'draftMs') / timed) : '–',
      timed ? `시간을 잰 판 ${fmtKo(timed)}번` : '아직 시간을 잰 판이 없어요'),
    line('H4', '레전드를 본 판 비율', drafts ? `${pct(sawLeg, drafts)}%` : '–',
      drafts ? `${fmtKo(drafts)}판 중 ${fmtKo(sawLeg)}판` : '아직 마친 판이 없어요'),
    line('H5', '베스트 VII 교체 횟수 · 플레이한 날', `${fmtKo(n(m, 'bestXISwaps'))}번 · ${fmtKo(n(m, 'activeDays'))}일`, ''),
    line('H6', '팩 구매 (등급별)', `${fmtKo(packTotal)}팩`, packs.map((p) => `${p.name} ${fmtKo(p.n)}`).join(' · ')),
    line('H7', '경기장 경기 (출전/승리)', `출전 ${fmtKo(lgP)}번 · 승리 ${fmtKo(lgW)}번`, ''),
    '/// 연구실 드림팀 플레이 데이터',
  ].join('\n');
}

// ---------------------------------------------------------------------------
// 도감 (collection) = the permanent card collection (the user's rule, 2026-12-18: "팩에서 뽑은거 +
// roll 해서 뽑은거 다 도감에 ... 영구 소유 카드를 도감으로"). Every card the player gets is kept,
// duplicates as extra copies: a draft pick adds one copy of the picked card (pick), every card of a
// card pack one (buy), a 오늘의 스카우트 purchase one (buyFeatured).
//   save.owned  = { [squadId]: bitmask7 }   which cards are in the 도감 (the key every build reads)
//   save.copies = { [cardId]: n }           how many copies of each, 1..COPIES_MAX
// addCopy and migrate keep the two in step; a card in `owned` without a valid count has 1 copy.
// Distinct cards (ownedCount) drive the album progress and the alb30 / alb60 / albAll achievements.
// ---------------------------------------------------------------------------

/** True when the card is in the 도감 (from any source). */
export function isOwned(save, cardId) {
  const c = cardOf(cardId);
  if (!c || !save || !isObj(save.owned)) return false;
  return ((save.owned[c.squad] | 0) & (1 << CARD_IDX[c.id])) !== 0;
}

/** SPEC 4.4 name of isOwned. */
export function has(save, cardId) {
  return isOwned(save, cardId);
}

/** Copies of a card in the 도감: an integer >= 0 (0 = not in the 도감). */
export function copiesOf(save, cardId) {
  if (!isOwned(save, cardId)) return 0;
  const n = isObj(save.copies) ? toNum(get(save.copies, cardOf(cardId).id)) : NaN;
  return Number.isFinite(n) && n >= 1 ? Math.min(COPIES_MAX, Math.floor(n)) : 1;
}

/** Copies of every card in the 도감 together. */
export function totalCopies(save) {
  let n = 0;
  for (const c of CARDS) n += copiesOf(save, c.id);
  return n;
}

/**
 * Adds one copy of a card to the 도감: { isNew, copies } (copies = the count now, capped at
 * COPIES_MAX). isNew = the card was not in the 도감 before; it then also goes to save.newIds (the
 * NEW badge). An unknown id changes nothing: { isNew: false, copies: 0 }.
 */
export function addCopy(save, cardId) {
  const c = cardOf(cardId);
  if (!c || !save || typeof save !== 'object') return { isNew: false, copies: 0 };
  if (!isObj(save.owned)) save.owned = {};
  if (!isObj(save.copies)) save.copies = {};
  const isNew = !isOwned(save, c.id);
  const copies = isNew ? 1 : Math.min(COPIES_MAX, copiesOf(save, c.id) + 1);
  save.owned[c.squad] = ((save.owned[c.squad] | 0) | (1 << CARD_IDX[c.id])) & 127;
  save.copies[c.id] = copies;
  if (isNew) {
    if (!Array.isArray(save.newIds)) save.newIds = [];
    if (!save.newIds.includes(c.id)) save.newIds.push(c.id);
  }
  return { isNew, copies };
}

/** SPEC 4.4 name: adds one copy (addCopy); true if the card was new to the 도감. */
export function addOwned(save, cardId) {
  return addCopy(save, cardId).isNew;
}

function popcount7(m) {
  let n = 0;
  for (let i = 0; i < 7; i++) if (m & (1 << i)) n++;
  return n;
}

export function squadOwnedCount(save, squadId) {
  if (!SQUAD_IDS.has(squadId) || !save || !isObj(save.owned)) return 0;
  return popcount7(save.owned[squadId] | 0);
}

export function ownedCount(save) {
  let n = 0;
  for (const s of SQUADS) n += squadOwnedCount(save, s.id);
  return n;
}

/** Distinct cards in the 도감, in canonical order (lab, edition, member). */
export function ownedIds(save) {
  return CARDS.filter((c) => isOwned(save, c.id)).map((c) => c.id);
}

// ---------------------------------------------------------------------------
// 선수 강화 (enhancement; the user's requests of 2026-12-18: "선수 강화도 넣어 (5강 까지 있고 강화등급은
// 별로 표시)", then "99넘어도 되고 카드 등급 마다 강화시 OVR 상승 (레전드 : 강화 시 OVR+5) 그리고 각 단계마다
// 강화 성공률 20% 감소, 처음 100%"). Per card id in the 도감: save.enh = { [cardId]: 1..ENH_MAX } stars
// (absent = 0). The attempt from n to n+1 stars uses ENH_COPIES[n] copies of that card - one copy always
// stays, so it needs ENH_COPIES[n] + 1 copies - and ENH_COINS[n] coins, and succeeds with ENH_RATE[n]
// (the injectable rng). A failure spends the same and keeps the stars: no downgrade, the card is never
// lost. Each star adds ENH_OVR_BY_TIER[grade] OVR, the grade being the card's base tier (it never
// changes); the enhanced OVR may pass 99. It counts ONLY in the 베스트 VII - its rating (no 99 cap there),
// goals, candidates, share text and its 9경기 (sim.js) -: drafts, results, records, odds, packs and tiers
// keep the base OVR.
// ---------------------------------------------------------------------------

/** Most stars (강화 단계) a card can have. */
export const ENH_MAX = 5;
/** Copies of the card the attempt from n to n+1 stars uses up (index n = 0..4); 1 copy always stays. */
export const ENH_COPIES = Object.freeze([1, 2, 3, 4, 5]);
/** Coins the attempt from n to n+1 stars costs (index n). */
// ten times with every other amount of coins since 2026-12-21 (COIN_SCALE)
export const ENH_COINS = Object.freeze([200, 400, 600, 800, 1000].map((n) => n * COIN_SCALE));
/**
 * What the attempts for ★3, ★4 and ★5 cost for every OVR point the star brings (2026-12-22, the owner's "고점에
 * 도달하기 너무 쉬워 어느 순간부터"): the first two stars keep their price, and from the third on a star costs several times
 * the one before, by what it is worth: 200,000 / 1,000,000 / 2,500,000 for a 레전드 (+5 a star), a fifth of that for a
 * 루키 (+1). Coin for coin ★4 gives more than a 레전드 팩 from a 베스트 VII of about 110 on, ★5 from about 113 on. The
 * copies and the chances (the owner's 100 % and 20 points less each step) stay as they were.
 */
export const ENH_STEP_COINS = Object.freeze([0, 0, 40000, 200000, 500000]);
/** Coins of the attempt that takes this card from `level` to `level + 1` stars. */
export function enhCoins(cardId, level) {
  const n = Math.trunc(Number(level)) || 0;
  if (n < 0 || n >= ENH_COINS.length) return 0;
  return COIN_LEGACY || !ENH_STEP_COINS[n] ? ENH_COINS[n] : ENH_STEP_COINS[n] * Math.max(1, enhGain(cardId));
}
/** Success chance of the attempt from n to n+1 stars: 100 % first, 20 points less each step. */
export const ENH_RATE = Object.freeze([1, 0.8, 0.6, 0.4, 0.2]);
/** OVR one star adds, by the card's grade (base tier). The user fixed 레전드 +5; the rest is the lead's ladder. */
export const ENH_OVR_BY_TIER = Object.freeze({ rook: 1, reg: 2, ace: 3, star: 4, leg: 5 });

const ENH_MSG = {
  notOwned: '도감에 없는 카드예요',
  max: '최대 강화예요',
  matMax: '강화 재료는 5장까지예요',
  mat: '재료로 쓸 수 없는 카드가 있어요',
  copies: (n) => `강화할 사본이 부족해요 (${n}장 더 필요)`,
  coins: '코인이 부족해요',
};

/** Stars (0..ENH_MAX) of a 도감 card; 0 for a card not in the 도감, an unknown id or junk. */
export function enhLevel(save, cardId) {
  const c = cardOf(cardId);
  if (!c || !save || !isObj(save.enh) || !isOwned(save, c.id)) return 0;
  const n = toNum(get(save.enh, c.id));
  return Number.isFinite(n) && n >= 1 ? Math.min(ENH_MAX, Math.floor(n)) : 0;
}

/** The stars of every 도감 card together (별 도감): 0 .. 84 x ENH_MAX. */
export function totalStars(save) {
  let n = 0;
  for (const c of CARDS) n += enhLevel(save, c.id);
  return n;
}

/** OVR one star adds to this card: ENH_OVR_BY_TIER of its grade (its base tier); 0 for an unknown id. */
export function enhGain(cardId) {
  const c = cardOf(cardId);
  if (!c) return 0;
  const g = ENH_OVR_BY_TIER[c.tier];
  return Number.isFinite(g) && g > 0 ? g : 1;
}

/** OVR the card's stars add (stars × enhGain); 0 without stars. */
export function enhBonus(save, cardId) {
  return enhLevel(save, cardId) * enhGain(cardId);
}

/** The card's OVR in the 베스트 VII: base OVR + its stars' bonus (may pass 99); 0 for an unknown id. */
export function enhancedOvr(save, cardId) {
  const c = cardOf(cardId);
  return c ? c.ovr + enhBonus(save, c.id) : 0;
}

function coinsOf(save) {
  const n = isObj(save) ? get(save, 'coins') : NaN;
  return typeof n === 'number' && Number.isFinite(n) ? n : 0;
}

/**
 * Where a card stands for 강화 (never throws):
 * { level, max, gain, rate, next, have, can, reason, base, ovr, nextOvr }
 * level = its stars now, gain = OVR per star (by grade), rate = the next attempt's success chance
 * (null at ENH_MAX), next = that attempt's cost { copies, coins } (null at ENH_MAX), have = { copies,
 * coins } the player holds, can = the attempt can be made now, reason = why not ('' when it can:
 * '도감에 없는 카드예요' · '최대 강화예요' · '강화할 사본이 부족해요 (n장 더 필요)' · '코인이 부족해요'),
 * base = the card's OVR, ovr = its 베스트 VII OVR now, nextOvr = after one more star (null at ENH_MAX).
 */
export function enhanceInfo(save, cardId) {
  const c = cardOf(cardId);
  const gain = c ? enhGain(c.id) : 0;
  const level = c ? enhLevel(save, c.id) : 0;
  const base = c ? c.ovr : 0;
  const ovr = base + level * gain;
  const atMax = level >= ENH_MAX;
  const next = atMax ? null : { copies: ENH_COPIES[level], coins: enhCoins(cardId, level) };
  const have = { copies: c ? copiesOf(save, c.id) : 0, coins: coinsOf(save) };
  let reason = '';
  if (!c || !isOwned(save, c.id)) reason = ENH_MSG.notOwned;
  else if (atMax) reason = ENH_MSG.max;
  else if (have.copies < next.copies + 1) reason = ENH_MSG.copies(next.copies + 1 - have.copies);
  else if (have.coins < next.coins) reason = ENH_MSG.coins;
  return {
    level, max: ENH_MAX, gain, rate: atMax ? null : ENH_RATE[level], next, have,
    can: !reason, reason, base, ovr, nextOvr: atMax ? null : ovr + gain,
  };
}

/**
 * One 강화 attempt on a 도감 card (from n to n+1 stars): pays ENH_COPIES[n] copies (one always stays)
 * and ENH_COINS[n] coins, then succeeds when rng() < ENH_RATE[n]. A failure spends the same and keeps
 * the stars (no downgrade, the card is never lost). Counts metrics.enhTries / enhWins.
 * { ok: true, success, level, ovr, from, before, spent: { copies, coins }, copies } (level / ovr = now,
 * from / before = before the attempt, copies = the copies left) | { ok: false, success: false, level,
 * ovr, reason } when the attempt cannot be made (nothing changes; the reasons of enhanceInfo).
 * `now` is part of the signature for later (missions); the attempt does not use it.
 */
export function enhance(save, cardId, rng = Math.random, now, mats = []) { // eslint-disable-line no-unused-vars -- now: SPEC 4.4 signature
  const info = enhanceInfo(save, cardId);
  if (!info.can) return { ok: false, success: false, level: info.level, ovr: info.ovr, reason: info.reason };
  const c = cardOf(cardId);
  const from = info.level;
  // 강화 재료: taken first, all or none (a list that cannot be taken changes nothing)
  const list = Array.isArray(mats) ? mats : [];
  if (list.length > ENH_MAT_MAX) return { ok: false, success: false, level: info.level, ovr: info.ovr, reason: ENH_MSG.matMax };
  const undo = [];
  let points = 0; // the gauge the materials fill: each (its OVR - the card's OVR now) + 5
  for (const id of list) {
    const m = cardOf(id);
    let took = false;
    if (m && m.id !== c.id && enhMatPoints(info.ovr, m.ovr) > 0 && matFree(save, m.id)) {
      try { undo.push(tradeTake(save, { card: m.id, coins: 0 })); took = true; points += enhMatPoints(info.ovr, m.ovr); } catch { took = false; }
    }
    if (!took) {
      for (const u of undo.reverse()) u();
      return { ok: false, success: false, level: info.level, ovr: info.ovr, reason: ENH_MSG.mat };
    }
  }
  const spent = { copies: info.next.copies, coins: info.next.coins };
  if (list.length) spent.mats = list.length; // only with materials: an attempt without them answers as it always did
  save.coins -= spent.coins;
  if (!isObj(save.copies)) save.copies = {};
  save.copies[c.id] = info.have.copies - spent.copies; // >= 1: the card stays in the 도감
  const rate = enhRateWith(from, points);
  const success = rand(rng) < rate;
  if (!isObj(save.enh)) save.enh = {};
  if (success) save.enh[c.id] = from + 1;
  bump(save, 'enhTries'); // playtest data
  if (success) { bump(save, 'enhWins'); noteGoals(save, { k: 'star' }, now); }
  const level = success ? from + 1 : from;
  return {
    ok: true, success, level, ovr: info.base + level * info.gain, from, before: info.ovr, spent, copies: copiesOf(save, c.id),
    ...(list.length ? { rate } : {}),
  };
}

/**
 * 강화 재료 (2026-12-21, the user's "강화할떄 강화 재료 넣어서 강화 확률 올려주는 것도(최대 20% 상승)", "5명"): up to
 * ENH_MAT_MAX other cards go into one attempt and fill a gauge that adds to its success chance, ENH_MAT_BONUS_MAX
 * (20 points) at most, never past 100 %. Each material fills (its OVR - the OVR the card has now, stars included)
 * + ENH_MAT_GAP points ("강화 게이지는 (각각의 강화재료 OVR-강화하려는 선수의 현재 OVR)+5만큼"), so a card of the same
 * OVR gives 5 and a stronger one more; only a card that gives at least 1 may go in ("5를 뺀값보다 크게(같게 X)").
 * A material is one spare copy of another 도감 card: the card's last copy always stays, and the copy
 * must be free to leave by the 거래소's rules (not the last one a 베스트 VII or a running draft needs; a card's
 * stars stay with its last copy). Materials are used up whether the attempt succeeds or fails.
 */
export const ENH_MAT_MAX = 5;
export const ENH_MAT_BONUS_MAX = 20;
/** What a material of the card's own OVR fills; the material counts with its card's OVR (what goes in is a plain copy). */
export const ENH_MAT_GAP = 5;
/** The points one material fills for a card whose OVR is `ovrNow`: (its OVR - ovrNow) + ENH_MAT_GAP; 0 = may not go in. */
export function enhMatPoints(ovrNow, matOvr) {
  const n = Math.round(Number(matOvr) - Number(ovrNow)) + ENH_MAT_GAP;
  return Number.isFinite(n) && n > 0 ? n : 0;
}
/** The lowest OVR a material for this card may have now (above its OVR - 5). */
export function enhMatMinOvr(save, cardId) {
  const c = cardOf(cardId);
  return c ? enhancedOvr(save, c.id) - ENH_MAT_GAP + 1 : 0;
}
/** The gauge `mats` (card ids) fill for this card now, in points, ENH_MAT_BONUS_MAX at most. Never throws. */
export function enhMatBonus(save, cardId, mats = []) {
  try {
    const c = cardOf(cardId);
    if (!c || !Array.isArray(mats)) return 0;
    const now = enhancedOvr(save, c.id);
    let pts = 0;
    for (const id of mats.slice(0, ENH_MAT_MAX)) { const m = cardOf(id); if (m && m.id !== c.id) pts += enhMatPoints(now, m.ovr); }
    return Math.min(ENH_MAT_BONUS_MAX, pts);
  } catch { return 0; }
}
/** The success chance of the attempt from `level` stars with a gauge of `points` (0..ENH_MAT_BONUS_MAX), as 0..1. */
export function enhRateWith(level, points = 0) {
  const base = ENH_RATE[level];
  if (!(base >= 0)) return 0;
  const k = Math.max(0, Math.min(ENH_MAT_BONUS_MAX, Math.floor(Number(points) || 0)));
  return Math.min(1, Math.round((base + k / 100) * 100) / 100);
}
/** Whether one copy of the card can go in as a material now (a spare copy that may leave). */
function matFree(save, id) {
  try { return copiesOf(save, id) >= 2 && tradeHas(save, { card: id, coins: 0 }).ok; } catch { return false; }
}
/**
 * The cards that can still go in as materials for `cardId`, with `chosen` (ids already picked, one per copy) taken
 * into account: [{ id, left, points }] (left = copies that may still go in, at most ENH_MAT_MAX; points = what one
 * fills), weakest first. Never throws.
 */
export function enhMaterialList(save, cardId, chosen = []) {
  const out = [];
  try {
    const target = cardOf(cardId);
    if (!target || !isObj(save)) return out;
    const sim = JSON.parse(JSON.stringify(save));
    const now = enhancedOvr(save, target.id);
    const picked = Array.isArray(chosen) ? chosen : [];
    for (const id of picked) {
      if (cardOf(id) && id !== target.id && matFree(sim, id)) tradeTake(sim, { card: id, coins: 0 });
    }
    const ids = isObj(sim.copies) ? Object.keys(sim.copies) : [];
    for (const id of ids) {
      const m = cardOf(id);
      if (!m || m.id === target.id || enhMatPoints(now, m.ovr) <= 0) continue;
      let left = 0;
      const undo = [];
      while (left < ENH_MAT_MAX && matFree(sim, m.id)) { undo.push(tradeTake(sim, { card: m.id, coins: 0 })); left += 1; }
      for (const u of undo.reverse()) u();
      if (left > 0) out.push({ id: m.id, left, ovr: m.ovr, points: enhMatPoints(now, m.ovr) });
    }
    out.sort((a, b) => (a.ovr - b.ovr) || (a.id < b.id ? -1 : 1));
    return out.map(({ id, left, points }) => ({ id, left, points }));
  } catch {
    return [];
  }
}

// ---------------------------------------------------------------------------
// 카드 선택권 (DEC-0014, the user's decision of 2026-12-18): the way to the card the player wants, so a
// 레전드 no longer comes only through MOM 티켓. save.inv.pick comes from the 베스트 VII goals bx105 / bx115 /
// bx119; usePick spends one for one copy of ANY card the player chooses - all 84, 레전드 included - added
// like any other source (addCopy: the NEW badge for a card new to the 도감). It refuses a card already at
// COPIES_MAX (the copy would be lost); a refusal changes nothing.
// DEC-0014's other way, 사본 교환 (spare copies of the same grade for a chosen card), was removed by the
// user's decision of 2026-12-19 ("아니 카드 교환 말고 카드를 코인 가격에 파는걸로" -> "거래소에 팔기"): spare
// copies go to the 거래소 for coins instead (tradeSellInfo, the 도감 card detail's "거래소에 팔기").
// ---------------------------------------------------------------------------

const GET_MSG = {
  card: '알 수 없는 카드예요',
  full: `이 카드는 더 모을 수 없어요 (최대 ${COPIES_MAX}장)`,
  pick: '카드 선택권이 없어요',
};

/** An inventory count (save.inv[key]) as an integer >= 0; 0 for a missing / junk inventory. */
function invOf(save, key) {
  const inv = isObj(save) ? get(save, 'inv') : null;
  return isObj(inv) ? int(get(inv, key), 0, 0, MAX) : 0;
}

/** Adds n to an inventory count, creating a missing inventory or key (an older in-memory save). */
function invAdd(save, key, n) {
  if (!isObj(save.inv)) save.inv = { reroll: 0, charm: 0, mom: 0, pick: 0 };
  save.inv[key] = invOf(save, key) + n;
}

/**
 * 카드 선택권: spends one save.inv.pick for one copy of any card (all 84, 레전드 included):
 * { ok: true, isNew, copies, reason: '' } (copies = that card's count now) | { ok: false, isNew: false,
 * copies, reason } - '알 수 없는 카드예요' · '카드 선택권이 없어요' · '이 카드는 더 모을 수 없어요 (최대 999장)',
 * checked in that order; a refusal changes nothing.
 */
export function usePick(save, cardId) {
  const c = cardOf(cardId);
  if (!c) return { ok: false, isNew: false, copies: 0, reason: GET_MSG.card };
  const have = invOf(save, 'pick');
  const copies = copiesOf(save, c.id);
  if (have < 1) return { ok: false, isNew: false, copies, reason: GET_MSG.pick };
  if (copies >= COPIES_MAX) return { ok: false, isNew: false, copies, reason: GET_MSG.full };
  save.inv.pick = have - 1;
  const got = addCopy(save, c.id);
  return { ok: true, isNew: got.isNew, copies: got.copies, reason: '' };
}

// ---------------------------------------------------------------------------
// 베스트 VII: the highest-rated team among every draft so far (any formation); it is replaced
// automatically when a draft rates higher, and any slot can be swapped for any 도감 card that
// fits its position (the user's rules, 2026-12-18). Copies never limit it: like a draft, the
// 베스트 VII may use the same card in several slots.
// 강화 (2026-12-18): every 베스트 VII number uses each card's enhanced OVR (enhancedOvr; a card used
// twice gets its stars in both slots) and the 베스트 VII rating has no 99 cap (bestXIStats). A draft
// still rates with base OVRs capped at 99 (teamStats), and it replaces the 베스트 VII only when that
// draft rating beats the 베스트 VII's rating as shown - with its stars - (offerBestXI).
// ---------------------------------------------------------------------------

/**
 * teamStats for the 베스트 VII with this save's stars: the same object ({ filled, avg, avgRounded, chem,
 * chemBonus, rating, links }), with each card's enhanced OVR in avg and a rating without the 99 cap
 * (round(avg) + chemBonus). The chemistry is the lineup's own, as in teamStats.
 */
export function bestXIStats(save, formationId, slotIds) {
  return statsOf(formationId, slotIds, (c) => enhancedOvr(save, c.id), OVR_MAX);
}

/**
 * bestXIStats under the copies rule of the automatic 베스트 VII (DEC-0018): a card's stars count in ONE slot
 * (slotStars), every other slot with that card is a plain copy with its base OVR. bestXIView uses it for a
 * lineup marked `auto` - every lineup the game keeps; bestXIStats is the older rule (stars in every slot).
 */
export function autoXIStats(save, formationId, slotIds) {
  const stars = slotStars(save, slotIds);
  return statsOf(formationId, slotIds, (c, i) => c.ovr + stars[i] * enhGain(c.id), OVR_MAX);
}

/**
 * The 강화 stars each slot of a lineup plays with (the user's decision of 2026-12-20, DEC-0018): of a card's
 * copies ONE is the 강화한 card, the others are plain. So the first slot that holds a card id carries its
 * stars and every later slot with the same id is a plain copy: [levels], 0 for an empty slot.
 */
export function slotStars(save, slotIds) {
  const seen = new Set();
  return list(slotIds).map((id) => {
    const c = cardOf(id);
    if (!c) return 0;
    const first = !seen.has(c.id);
    seen.add(c.id);
    return first ? enhLevel(save, c.id) : 0;
  });
}

/** { formation, slots, at, stats } for the current 베스트 VII, or null before the first draft. stats = bestXIStats, or for an
 * automatic lineup (save.bestXI.auto, set by syncBestXI: then `auto: true` here too) autoXIStats. */
export function bestXIView(save) {
  const b = save && save.bestXI;
  if (!isObj(b) || !formationOf(b.formation) || !Array.isArray(b.slots) || b.slots.length !== 7) return null;
  if (b.auto === true) {
    const v = { formation: b.formation, slots: b.slots.slice(), at: b.at || 0, stats: autoXIStats(save, b.formation, b.slots), auto: true };
    if (b.manual === true) v.manual = true;   // the player's own lineup (swapBestXI): the game leaves it alone
    return v;
  }
  return { formation: b.formation, slots: b.slots.slice(), at: b.at || 0, stats: bestXIStats(save, b.formation, b.slots) };
}

/**
 * 도감 cards that fit `slotIndex` of the 베스트 VII (any source; the card already in that slot
 * left out), best first: [{ id, ovr, rating, delta, copies }]. ovr = the card's 베스트 VII OVR (with
 * its stars), rating = the team rating with that card in the slot, delta = rating - the current
 * rating, copies = its copies in the 도감. A card that stands in another slot is listed too (the
 * same card may be used several times).
 */
export function bestXICandidates(save, slotIndex) {
  const v = bestXIView(save);
  const i = Number(slotIndex);
  if (!v || !Number.isInteger(i) || i < 0 || i > 6) return [];
  const pos = FORMATIONS[v.formation].slots[i].pos;
  const base = v.stats.rating;
  return ownedIds(save)
    .map(cardOf)
    .filter((c) => fits(c.pos, pos) && c.id !== v.slots[i])
    .map((c) => {
      const slots = v.slots.slice();
      slots[i] = c.id;
      const r = bestXIStats(save, v.formation, slots).rating;
      return { id: c.id, ovr: enhancedOvr(save, c.id), rating: r, delta: r - base, copies: copiesOf(save, c.id) };
    })
    .sort((a, b) => (b.rating - a.rating) || (b.ovr - a.ovr));
}

/**
 * Puts a 도감 card into a 베스트 VII slot: { ok, reason?, before, after } (team ratings). Copies do
 * not limit it. The card that is already in the slot is an ok no-op (not counted as a swap).
 */
export function replaceBestXI(save, slotIndex, cardId) {
  const v = bestXIView(save);
  if (!v) return { ok: false, reason: '베스트 VII 없음 · 드래프트를 먼저 완성하세요' };
  const i = Number(slotIndex);
  if (!Number.isInteger(i) || i < 0 || i > 6) return { ok: false, reason: '없는 자리예요' };
  const c = cardOf(cardId);
  if (!c || !isOwned(save, c.id)) return { ok: false, reason: '도감에 있는 카드만 넣을 수 있어요' };
  if (!fits(c.pos, FORMATIONS[v.formation].slots[i].pos)) return { ok: false, reason: '포지션이 맞지 않아요' };
  const before = v.stats.rating;
  if (v.slots[i] === c.id) return { ok: true, before, after: before };
  save.bestXI.slots[i] = c.id;
  const after = bestXIStats(save, v.formation, save.bestXI.slots).rating;
  bump(save, 'bestXISwaps'); // playtest data (H5)
  return { ok: true, before, after };
}

/**
 * How often card `id` may stand in a lineup of `formation`: its copies in the 도감, or - where the 도감 has too
 * few cards of a position and the automatic lineup itself repeats a card - as often as that lineup does.
 */
function xiAllowed(save, formation, id, autoSlots) {
  const n = Math.max(0, copiesOf(save, id));
  const a = Array.isArray(autoSlots) ? autoSlots.filter((x) => x === id).length : 0;
  return Math.max(n, a);
}

/** true when the lineup `slots` is one the player may keep: owned cards in fitting slots, no card more often than xiAllowed. */
export function bestXILineupOk(save, formationId, slots) {
  const formation = formationOf(formationId);
  if (!formation || !Array.isArray(slots) || slots.length !== 7) return false;
  const f = FORMATIONS[formation];
  const auto = autoBestXISlots(save, formation);
  const seen = {};
  for (let i = 0; i < 7; i++) {
    const c = cardOf(slots[i]);
    if (!c || !isOwned(save, c.id) || !fits(c.pos, f.slots[i].pos)) return false;
    seen[c.id] = (seen[c.id] || 0) + 1;
  }
  return Object.keys(seen).every((id) => seen[id] <= xiAllowed(save, formation, id, auto));
}

/**
 * 도감 cards the player may put into `slotIndex` of the 베스트 XI by hand (the user's "원하면 선수 바꿀수 있게",
 * 2026-12-20), best first: [{ id, ovr, rating, delta, copies }]. The card already in the slot is left out, and
 * so is a card whose copies all stand in other slots (a card stands as often as the 도감 has copies of it).
 * ovr = the OVR it would play with in that slot (its stars count in one slot only, slotStars), rating = the
 * team rating with it there, delta = rating - the current rating.
 */
export function bestXISwapList(save, slotIndex) {
  const v = bestXIView(save);
  const i = Number(slotIndex);
  if (!v || !Number.isInteger(i) || i < 0 || i > 6) return [];
  const pos = FORMATIONS[v.formation].slots[i].pos;
  const base = autoXIStats(save, v.formation, v.slots).rating;
  const auto = autoBestXISlots(save, v.formation);
  const others = v.slots.filter((id, k) => k !== i);
  return ownedIds(save)
    .map(cardOf)
    .filter((c) => c && fits(c.pos, pos) && c.id !== v.slots[i]
      && others.filter((id) => id === c.id).length < xiAllowed(save, v.formation, c.id, auto))
    .map((c) => {
      const slots = v.slots.slice();
      slots[i] = c.id;
      const r = autoXIStats(save, v.formation, slots).rating;
      const ovr = c.ovr + slotStars(save, slots)[i] * enhGain(c.id);
      return { id: c.id, ovr, rating: r, delta: r - base, copies: copiesOf(save, c.id) };
    })
    .sort((a, b) => (b.rating - a.rating) || (b.ovr - a.ovr));
}

/**
 * Puts a 도감 card into a 베스트 VII slot by hand: { ok, reason?, before, after } (team ratings). From then on
 * the lineup is the player's own (save.bestXI.manual): syncBestXI leaves it alone until resetBestXIAuto, a
 * formation change, or a card of it leaving the 도감. The card that is already in the slot is an ok no-op.
 */
export function swapBestXI(save, slotIndex, cardId) {
  const v = bestXIView(save);
  if (!v) return { ok: false, reason: '베스트 VII 없음 · 드래프트를 먼저 완성하세요' };
  const i = Number(slotIndex);
  if (!Number.isInteger(i) || i < 0 || i > 6) return { ok: false, reason: '없는 자리예요' };
  const c = cardOf(cardId);
  if (!c || !isOwned(save, c.id)) return { ok: false, reason: '도감에 있는 카드만 넣을 수 있어요' };
  if (!fits(c.pos, FORMATIONS[v.formation].slots[i].pos)) return { ok: false, reason: '포지션이 맞지 않아요' };
  const before = autoXIStats(save, v.formation, v.slots).rating;
  if (v.slots[i] === c.id) return { ok: true, before, after: before };
  const slots = v.slots.slice();
  slots[i] = c.id;
  if (!bestXILineupOk(save, v.formation, slots)) return { ok: false, reason: '이 카드는 가진 장수만큼 이미 다른 자리에 들어가 있어요' };
  save.bestXI = { formation: v.formation, slots, at: v.at, auto: true, manual: true };
  const after = autoXIStats(save, v.formation, slots).rating;
  bump(save, 'bestXISwaps'); // playtest data (H5)
  return { ok: true, before, after };
}

/** Back to the automatic lineup: { ok, before, after } (team ratings). */
export function resetBestXIAuto(save) {
  const v = bestXIView(save);
  if (!v) return { ok: false, before: 0, after: 0 };
  const before = v.stats.rating;
  const slots = autoBestXISlots(save, v.formation);
  if (!slots) return { ok: false, before, after: before };
  save.bestXI = { formation: v.formation, slots, at: v.at, auto: true };
  return { ok: true, before, after: autoXIStats(save, v.formation, slots).rating };
}

// 베스트 VII formation change (DEC-0014: the peaks of the formations differ, and a 베스트 VII used to keep the
// formation of its draft for good). Any of the 4 formations; the lineup is rebuilt:
//   1. keep: the current cards (by their own position) go into the new formation's slots of that position -
//      when there are more of them than slots, the best 베스트 VII OVR (with stars) stay, ties by the earlier
//      slot -, in their old slot order;
//   2. fill: every slot still open gets the 도감 card of its position with the best 베스트 VII OVR; between cards
//      with the same OVR the one that gives the whole team the best rating (then chemistry) wins, then card
//      order. Copies never limit it (the same card may fill several slots, SPEC 3.6);
//   3. refuse when a slot cannot be filled: "도감에 미드필더 카드가 없어요".
// Stars belong to the cards (save.enh), so the 베스트 VII keeps its 강화; `at` stays; the auto-replace by a
// better draft (offerBestXI) is unchanged. Choosing the formation it has already changes nothing.

const BX_MSG = {
  none: '베스트 VII 없음 · 드래프트를 먼저 완성하세요',
  formation: '없는 포메이션이에요',
  missing: (pos) => `도감에 ${POS_NAME[pos] || pos} 카드가 없어요`,
};

/** The rebuilt lineup of the 베스트 VII view `v` in `formation` (see above): { slots } | { reason }. */
function rebuildBestXI(save, v, formation) {
  const f = FORMATIONS[formation];
  const slots = Array(7).fill(null);
  const ovr = (id) => enhancedOvr(save, id);
  // 1. keep
  const mine = {};
  v.slots.forEach((id, i) => {
    const c = cardOf(id);
    if (c) (mine[c.pos] || (mine[c.pos] = [])).push({ id: c.id, i, ovr: ovr(c.id) });
  });
  for (const pos of Object.keys(mine)) {
    const targets = [];
    f.slots.forEach((sl, i) => { if (fits(pos, sl.pos)) targets.push(i); });
    mine[pos].sort((a, b) => (b.ovr - a.ovr) || (a.i - b.i));
    mine[pos].slice(0, targets.length).sort((a, b) => a.i - b.i).forEach((k, n) => { slots[targets[n]] = k.id; });
  }
  // 2. fill: the best OVR of the position first (card order), then the ties by the whole team's rating
  const owned = ownedIds(save).map(cardOf);
  const open = [];
  for (let i = 0; i < 7; i++) {
    if (slots[i]) continue;
    const pos = f.slots[i].pos;
    const pool = owned.filter((c) => fits(c.pos, pos));
    if (!pool.length) return { reason: BX_MSG.missing(pos) };
    const top = Math.max(...pool.map((c) => ovr(c.id)));
    const ties = pool.filter((c) => ovr(c.id) === top).map((c) => c.id);
    slots[i] = ties[0];
    open.push({ i, ties });
  }
  for (const { i, ties } of open) {
    let best = null;
    for (const id of ties.length > 1 ? ties : []) {
      const t = slots.slice();
      t[i] = id;
      const st = bestXIStats(save, formation, t);
      if (!best || st.rating > best.rating || (st.rating === best.rating && st.chem > best.chem)) best = { id, rating: st.rating, chem: st.chem };
    }
    if (best) slots[i] = best.id;
  }
  return { slots };
}

/**
 * What the 베스트 VII would be in another formation, without changing anything (the preview the player
 * confirms): { ok: true, formation, slots, stats, reason: '' } (stats = bestXIStats: 강화 included, no 99
 * cap; the formation it has already: its lineup as it is) | { ok: false, formation, slots: null, stats: null,
 * reason } - '베스트 VII 없음 · 드래프트를 먼저 완성하세요' · '없는 포메이션이에요' (formation null) ·
 * '도감에 <포지션> 카드가 없어요'.
 */
export function bestXIFormationPreview(save, formationId) {
  const formation = formationOf(formationId);
  const v = bestXIView(save);
  const no = (reason) => ({ ok: false, formation, slots: null, stats: null, reason });
  if (!v) return no(BX_MSG.none);
  if (!formation) return no(BX_MSG.formation);
  if (formation === v.formation) return { ok: true, formation, slots: v.slots, stats: v.stats, reason: '' };
  const r = rebuildBestXI(save, v, formation);
  if (!r.slots) return no(r.reason);
  return { ok: true, formation, slots: r.slots, stats: bestXIStats(save, formation, r.slots), reason: '' };
}

/**
 * Switches the 베스트 VII to another formation with the lineup bestXIFormationPreview shows:
 * { ok, before, after, reason } (the 베스트 VII ratings; reason '' when ok). The formation it has already is
 * an ok no-op; a refusal (the preview's reasons) changes nothing and has after = before.
 */
export function setBestXIFormation(save, formationId) {
  const v = bestXIView(save);
  const before = v ? v.stats.rating : 0;
  const p = bestXIFormationPreview(save, formationId);
  if (!p.ok) return { ok: false, before, after: before, reason: p.reason };
  if (p.formation !== v.formation) save.bestXI = { formation: p.formation, slots: p.slots.slice(), at: v.at };
  return { ok: true, before, after: p.stats.rating, reason: '' };
}

// ---------------------------------------------------------------------------
// 자동 베스트 XI (the user's requests of 2026-12-20: "베스트 11은 자동으로 정해지게", and one 강화한 card standing in
// two slots was "문제"; DEC-0018). The lineup is no longer the player's to arrange: for the formation the
// 베스트 VII has, it is the strongest lineup the 도감 gives, each COPY in one slot ("일반 사본도 넣기", the user's
// answer of 2026-12-20): a card id stands in as many slots as the 도감 has copies of it, the 강화한 one with its
// stars and the others plain (slotStars). A card stands more often than that only when the 도감 has too few
// cards of a position. The game keeps
// save.bestXI.slots at that lineup (syncBestXI: the shell calls it whenever the save may have changed -
// a new card, a 강화, a card sold); the formation stays the player's choice (setAutoBestXIFormation).
// replaceBestXI / bestXICandidates / bestXIFormationPreview / setBestXIFormation above are the older rules: the
// game no longer calls them. Since the user's "원하면 선수 바꿀수 있게" (2026-12-20) the player may change a slot by
// hand again (bestXISwapList / swapBestXI, under the same copies rule): the lineup is then marked `manual` and stays until 자동 편성 (resetBestXIAuto), a
// formation change, or a card of it leaving the 도감.
// "Strongest": the best cards of each position by 베스트 VII OVR (stars included), then single changes -
// another 도감 card into a slot, or two players of one position changing places - as long as one makes the
// team better: a higher rating, then a higher average OVR + chemistry bonus (what it plays with), then more chemistry. The same 도감, stars and
// formation always give the same lineup.
// ---------------------------------------------------------------------------

const lineupPower = (st) => st.avg + st.chemBonus;   // what the team plays with (league.teamPower), unrounded
const lineupBetter = (a, b) => a.rating > b.rating
  || (a.rating === b.rating && (lineupPower(a) > lineupPower(b) + 1e-9
    || (Math.abs(lineupPower(a) - lineupPower(b)) <= 1e-9 && a.chem > b.chem)));

/**
 * The copies of the 도감 per position of `f`, best OVR first (ties: card order): { [pos]: [ids] }, a card id
 * once per copy - its first entry is the 강화한 card (enhanced OVR), the others its plain copies (base OVR).
 * At most 7 entries per card: a lineup has 7 slots.
 */
function autoPools(save, f) {
  const owned = ownedIds(save).map(cardOf).filter(Boolean);
  const pools = {};
  for (const sl of f.slots) {
    if (pools[sl.pos]) continue;
    const rows = [];
    owned.filter((c) => fits(c.pos, sl.pos)).forEach((c, i) => {
      const n = Math.min(7, Math.max(1, copiesOf(save, c.id)));
      for (let k = 0; k < n; k++) rows.push({ id: c.id, ovr: k === 0 ? enhancedOvr(save, c.id) : c.ovr, i, k });
    });
    pools[sl.pos] = rows.sort((a, b) => (b.ovr - a.ovr) || (a.i - b.i) || (a.k - b.k)).map((x) => x.id);
  }
  return pools;
}

/**
 * The automatic 베스트 VII lineup of this 도감 in `formationId` (see above): [7 card ids], or null when the
 * formation is unknown or the 도감 has no card at all for one of its positions.
 */
export function autoBestXISlots(save, formationId) {
  const formation = formationOf(formationId);
  if (!formation || !isObj(save)) return null;
  const f = FORMATIONS[formation];
  const pools = autoPools(save, f);
  const slots = Array(7).fill(null);
  // a pool lists a card id once per copy: the n-th slot of an id takes its n-th entry
  const left = {};
  for (const pos of Object.keys(pools)) left[pos] = pools[pos].slice();
  const copies = (id) => pools[cardOf(id).pos].filter((x) => x === id).length;
  const count = (id, arr) => arr.filter((x) => x === id).length;
  for (let i = 0; i < 7; i++) {
    const pos = f.slots[i].pos;
    if (!pools[pos].length) return null;
    slots[i] = left[pos].length ? left[pos].shift() : pools[pos][0];
  }
  let cur = autoXIStats(save, formation, slots);
  for (let pass = 0; pass < 12; pass++) {
    let moved = false;
    for (let i = 0; i < 7; i++) {
      for (const id of new Set(pools[f.slots[i].pos])) {
        if (id === slots[i] || count(id, slots) >= copies(id)) continue;
        const t = slots.slice();
        t[i] = id;
        const st = autoXIStats(save, formation, t);
        if (lineupBetter(st, cur)) { slots[i] = id; cur = st; moved = true; }
      }
      for (let j = i + 1; j < 7; j++) {
        if (f.slots[j].pos !== f.slots[i].pos || slots[i] === slots[j]) continue;
        const t = slots.slice();
        t[i] = slots[j];
        t[j] = slots[i];
        const st = autoXIStats(save, formation, t);
        if (lineupBetter(st, cur)) { slots[i] = t[i]; slots[j] = t[j]; cur = st; moved = true; }
      }
    }
    if (!moved) break;
  }
  return slots;
}

/**
 * Puts the 베스트 VII at its automatic lineup: { changed, before, after } (the 베스트 VII ratings; all 0 before
 * the first draft). Nothing changes when it already stands there, or when the 도감 cannot fill the formation.
 */
export function syncBestXI(save) {
  const v = bestXIView(save);
  if (!v) return { changed: false, before: 0, after: 0 };
  const before = v.stats.rating;
  // a lineup the player set by hand stays as long as it can be played (every card still in the 도감)
  if (v.manual && bestXILineupOk(save, v.formation, v.slots)) return { changed: false, before, after: before, manual: true };
  const slots = autoBestXISlots(save, v.formation);
  if (!slots || (v.auto && !v.manual && slots.every((id, i) => id === v.slots[i]))) return { changed: false, before, after: before };
  // the search climbs from the strongest cards and can end a little under the automatic lineup that stands: that one
  // stays then, so a new star never costs 평점 (2026-12-22)
  if (v.auto && !v.manual && bestXILineupOk(save, v.formation, v.slots)
    && !lineupBetter(autoXIStats(save, v.formation, slots), autoXIStats(save, v.formation, v.slots))) return { changed: false, before, after: before };
  save.bestXI = { formation: v.formation, slots, at: v.at, auto: true };
  return { changed: true, before, after: autoXIStats(save, v.formation, slots).rating };
}

/**
 * The automatic 베스트 VII in another formation, without changing anything: the shape and the reasons of
 * bestXIFormationPreview, with autoBestXISlots as the lineup (the current formation: its lineup as it is).
 */
export function autoBestXIPreview(save, formationId) {
  const formation = formationOf(formationId);
  const v = bestXIView(save);
  const no = (reason) => ({ ok: false, formation, slots: null, stats: null, reason });
  if (!v) return no(BX_MSG.none);
  if (!formation) return no(BX_MSG.formation);
  if (formation === v.formation) return { ok: true, formation, slots: v.slots, stats: v.stats, reason: '' };
  const slots = autoBestXISlots(save, formation);
  if (!slots) {
    const pools = autoPools(save, FORMATIONS[formation]);
    const sl = FORMATIONS[formation].slots.find((x) => !pools[x.pos].length);
    return no(BX_MSG.missing(sl ? sl.pos : ''));
  }
  return { ok: true, formation, slots, stats: autoXIStats(save, formation, slots), reason: '' };
}

/** Switches the 베스트 VII to another formation with the lineup autoBestXIPreview shows: setBestXIFormation's result. */
export function setAutoBestXIFormation(save, formationId) {
  const v = bestXIView(save);
  const before = v ? v.stats.rating : 0;
  const p = autoBestXIPreview(save, formationId);
  if (!p.ok) return { ok: false, before, after: before, reason: p.reason };
  if (p.formation !== v.formation) save.bestXI = { formation: p.formation, slots: p.slots.slice(), at: v.at, auto: true };
  return { ok: true, before, after: p.stats.rating, reason: '' };
}

/**
 * The 베스트 VII milestones (SPEC 3.12b; DEC-0014 added 97 · 100 · 105 · 110 · 115 · 119): achievements
 * computed from the current 베스트 VII rating, 강화 included.
 */
export const BEST_XI_GOAL_IDS = ['bx85', 'bx90', 'bx95', 'bx97', 'bx100', 'bx105', 'bx110', 'bx115', 'bx119'];

/**
 * { rating, goals, next }: rating = the current 베스트 VII team rating (0 before the first draft),
 * goals = the rows of achievementList for BEST_XI_GOAL_IDS (in that order; each with its rewardText),
 * next = the first one not reached yet or null.
 */
export function bestXIGoals(save) {
  const v = bestXIView(save);
  const rating = v ? v.stats.rating : 0;
  const rows = achievementList(save);
  const goals = BEST_XI_GOAL_IDS.map((id) => rows.find((a) => a.id === id)).filter(Boolean);
  return { rating, goals, next: goals.find((g) => !g.done) || null };
}

/**
 * Plain text for "베스트 VII 복사" (SPEC 3.12b), like shareText for a draft result; '' without a 베스트 VII.
 * Every number is the 베스트 VII's (enhanced OVRs; a card with stars reads "천서준 108 ★3").
 */
export function shareBestXIText(save) {
  const v = bestXIView(save);
  if (!v) return '';
  const ts = v.stats;
  return [
    `[연구실 드림팀] 베스트 VII 팀 평점 ${ts.rating} · 평균 ${Math.round(ts.avg)} · 케미 ${ts.chem} (+${ts.chemBonus}) · ${FORMATIONS[v.formation].name}`,
    // an automatic lineup: the stars stand on one slot per card, a repeat is a plain copy (slotStars)
    ...lineupLines(v.formation, v.slots, v.auto
      ? ((stars) => (c, i) => ({ ovr: c.ovr + stars[i] * enhGain(c.id), level: stars[i] }))(slotStars(save, v.slots))
      : (c) => ({ ovr: enhancedOvr(save, c.id), level: enhLevel(save, c.id) })),
    '/// LAB FOOTBALL CUP',
  ].join('\n');
}

/**
 * After a draft: it becomes the new 베스트 VII when it rates strictly higher than the current one
 * (with its swaps and its stars: the 베스트 VII rating as shown). The draft's own rating is the plain
 * one (base OVRs, cap 99) - the rating its result shows -, so "베스트 VII 갱신! 평점 A → B" always rises,
 * and a 베스트 VII that 강화 lifted above 99 is kept until the player swaps it.
 * Returns { replaced, from } - from = the 베스트 VII rating it replaced, 0 if none.
 */
function offerBestXI(save, formation, ids, rating, at) {
  const v = bestXIView(save);
  const from = v ? v.stats.rating : 0;
  if (v && (rating <= from || v.manual)) return { replaced: false, from };   // a hand-set lineup is the player's to keep
  save.bestXI = { formation, slots: ids.slice(), at };
  return { replaced: true, from };
}

// ---------------------------------------------------------------------------
// 선물 (2026-12-20, the owner's "TSPS2Y 이 코드의 계정의 편지환 가장 높은 오버롤 카드를 없으면 있게하고 5성으로 해"):
// a card with stars that the game's owner gives to ONE account, named by its friend code (profile.friendCode
// of the account id, which the sign-in gives and nobody chooses). A save lives in its player's own browser,
// so nobody can put the card there from outside: the account's own game takes the gift the first time it
// runs signed in (hub.js), once (save.gifts keeps the ids). The card joins the 도감 when it is not there, and
// its stars go up to the gift's (never down), unless the gift says `set: true`: then the card has exactly that
// many stars afterwards (how the owner takes stars back). A gift with `reset: true` names no card: the account
// starts again from a new save - cards, stars, coins, items, drafts, 베스트 VII, records, missions, the league and
// its 트로피 all go -, keeping only who the player is and what belongs to others too: the name and the friends
// (social), the settings, the 거래소 journal (cards on sale stay on sale) and the gifts already taken, so that
// nothing before the reset is given again. Gifts are taken in the order of the list.
// ---------------------------------------------------------------------------
export const GIFTS = Object.freeze([
  Object.freeze({ id: 'gift-20261220-1', code: 'TSPS2Y', card: 'KL04-1', stars: 5 }),   // 편지환 04경기 (his best card) ★5
  // the owner's "TSPS2Y 이 계정 전체를 강화 5 지급 전으로 되돌려", then "그냥 초기화 ... 확실하니까 진행" the same evening:
  // the whole account starts again (reset: see takeGifts). It cannot be undone.
  Object.freeze({ id: 'gift-20261220-3', code: 'TSPS2Y', reset: true }),
  // the owner's "J4Q622여기에 50만트로피 추가" (2026-12-21): a gift of 트로피 names no card; they are added to what
  // the account has, once
  Object.freeze({ id: 'gift-20261221-1', code: 'J4Q622', trophies: 500000 }),
]);

/** Takes every gift meant for the account with friend code `code` that this save has not had: [{ id, card, stars, added } | { id, trophies } | { id, reset }]. */
export function takeGifts(save, code, gifts = GIFTS) {
  const out = [];
  if (!isObj(save) || typeof code !== 'string' || !code) return out;
  if (!Array.isArray(save.gifts)) save.gifts = [];
  if (!isObj(save.enh)) save.enh = {};
  for (const g of list(gifts)) {
    if (!isObj(g) || g.code !== code || typeof g.id !== 'string' || save.gifts.includes(g.id)) continue;
    if (g.reset === true) {
      const keep = { rev: save.rev, savedAt: save.savedAt, settings: save.settings, social: save.social, trade: save.trade, gifts: save.gifts.concat(g.id) };
      const fresh = newSave();
      for (const k of Object.keys(save)) delete save[k];
      Object.assign(save, fresh);
      for (const k of Object.keys(keep)) if (keep[k] !== undefined && keep[k] !== null) save[k] = keep[k];
      writeNote(save);
      out.push({ id: g.id, reset: true });
      continue;
    }
    if (Number(g.trophies) > 0 && g.card === undefined) {
      // 트로피: added to the league's count (league.js reads the league from it), worth what they were on the lines of
      // the day they were promised (2026-12-21); the answer says how many came
      const n = Math.min(100000000, Math.floor(Number(g.trophies)));
      if (!isObj(save.league)) save.league = {};
      const had = Math.max(0, Math.floor(Number(save.league.tr) || 0));
      save.league.tr = addGiftTrophies(save.league, n);
      save.gifts.push(g.id);
      writeNote(save);
      out.push({ id: g.id, trophies: save.league.tr - had });
      continue;
    }
    const c = cardOf(g.card);
    if (!c) continue;
    const added = !isOwned(save, c.id);
    if (added) addCopy(save, c.id);
    const stars = Math.max(0, Math.min(ENH_MAX, Math.floor(Number(g.stars) || 0)));
    if (g.set === true) {
      // exactly this many: the owner takes stars back as well
      if (stars > 0) save.enh[c.id] = stars; else delete save.enh[c.id];
    } else if (stars > enhLevel(save, c.id)) save.enh[c.id] = stars;
    save.gifts.push(g.id);
    out.push(g.set === true ? { id: g.id, card: c.id, stars: enhLevel(save, c.id), added, set: true } : { id: g.id, card: c.id, stars: enhLevel(save, c.id), added });
  }
  return out;
}

/** Extra: drops one card's NEW badge (detail opened), or all of them (도감 left). */
export function clearNewIds(save, cardId) {
  if (!save) return;
  if (!Array.isArray(save.newIds)) save.newIds = [];
  save.newIds = cardId === undefined || cardId === null ? [] : save.newIds.filter((id) => id !== cardId);
}

/** The plan my team begins a 직접 조작 경기 with (a code of live-tactics.js). */
export const settingPlan = (save) => (save && isObj(save.settings) && isPlan(save.settings.plan) ? save.settings.plan : PLAN_EVEN);
/** After so many matches of the league the computer of a 연습 or a 한 판 is no newcomer's any more. */
const NEWCOMER = 10;
/**
 * How strong the computer plays by hand (연습, 친선 경기, 한 판; a LEVELS id): what was chosen last. Nothing chosen yet: that of the last match by hand, as if it had been
 * chosen (연습, else 한 판); without one 쉬움 for a newcomer, and 보통, which the computer was for everybody until 2026-12-27, for whoever has matches behind him.
 */
export function settingLevel(save) {
  if (save && isObj(save.settings) && isLevel(save.settings.level)) return save.settings.level;
  const last = save ? lastByHand(save.goals)[0] : null, away = save && isObj(save.away) && Array.isArray(save.away.out) ? save.away.out[0] : null;
  if (last) return last.level;
  if (away) return LEVELS[isObj(away) && LEVELS[away.l] ? away.l : 1].id;
  const lg = save && isObj(save.league) && isObj(save.league.stat) ? Number(save.league.stat.p) : 0;
  return LEVELS[lg >= NEWCOMER ? 1 : 0].id;
}
/** 난이도 of an automatic match, by ground or cup: the number chosen there last (league-data.js LEVEL_NAMES), 쉬움 at the beginning. */
const LEVEL_PLACES = [...STADIUMS, ...SPECIALS, ...CUPS].map((d) => d.id);
const isGroundLevel = (v) => Number.isInteger(v) && v >= 0 && v < LEVEL_NAMES.length;
export const groundLevel = (save, id) => { const v = save && isObj(save.settings) && isObj(save.settings.lv) ? save.settings.lv[id] : 0; return LEVEL_PLACES.includes(id) && isGroundLevel(v) ? v : 0; };
export function setGroundLevel(save, id, v) {
  if (!save || !isObj(save.settings) || !LEVEL_PLACES.includes(id) || !isGroundLevel(v)) return false;
  const lv = {};
  for (const p of LEVEL_PLACES) { const x = p === id ? v : groundLevel(save, p); if (x) lv[p] = x; }   // (쉬움 is not written: a save without a choice keeps its shape)
  if (Object.keys(lv).length) save.settings.lv = lv; else delete save.settings.lv;
  return true;
}
const isPlan = (v) => Number.isInteger(v) && v >= 0 && v < PLAN_CODES;
/** How loud the songs, the crowd, the match and the screens are (snd/volumes.js): 0..100, 50 = as the game is meant. */
export const settingVolume = (save, key) => (save && isObj(save.settings) && isObj(save.settings.vol) && isVolume(key, save.settings.vol[key]) ? save.settings.vol[key] : VOLUME_MID);
const isVolume = (key, v) => VOLUMES.some((x) => x.key === key) && Number.isInteger(v) && v >= 0 && v <= 100;

/** Extra: validated settings change ('sound' | 'fast' booleans, 'formation' id, 'plan' code, 'level' id, 'vol' { music | crowd | match | ui: 0..100 }). Returns true if applied. */
export function setSetting(save, key, value) {
  if (!save || !isObj(save.settings)) return false;
  // 'shake' (화면 흔들림과 번쩍임, 2026-12-22) is kept only while it is off, so older saves and their checks stay as they are
  if (key === 'shake' && typeof value === 'boolean') {
    if (value) delete save.settings.shake; else save.settings.shake = false;
    return true;
  }
  // ... and so is the plan (2026-12-23): only while it is not the usual one. The 연습 level is kept from the first choice on (settingLevel)
  if (key === 'plan' && isPlan(value)) {
    if (value === PLAN_EVEN) delete save.settings.plan; else save.settings.plan = value;
    return true;
  }
  if (key === 'level' && isLevel(value)) { save.settings.level = value; return true; }
  // ... and the volumes (2026-12-23), each only while its slider does not stand in the middle
  if (key === 'vol' && isObj(value) && Object.keys(value).length && Object.keys(value).every((k) => isVolume(k, value[k]))) {
    const vol = {};
    for (const { key: k } of VOLUMES) { const v = k in value ? value[k] : settingVolume(save, k); if (v !== VOLUME_MID) vol[k] = v; }
    if (Object.keys(vol).length) save.settings.vol = vol; else delete save.settings.vol;
    return true;
  }
  if ((key === 'sound' || key === 'fast' || key === 'music' || key === 'tutorial') && typeof value === 'boolean') {
    save.settings[key] = value;
    return true;
  }
  if (key === 'formation' && formationOf(value)) {
    save.settings.formation = formationOf(value);
    return true;
  }
  return false;
}

// ---------------------------------------------------------------------------
// Draft (SPEC 3.6)
// ---------------------------------------------------------------------------

function isComplete(cur) {
  return cur.slots.every((id) => id !== null);
}
/** A draft object we can work with (formation known, 7 slots). */
function usable(cur) {
  return isObj(cur) && !!formationOf(cur.formation) && Array.isArray(cur.slots) && cur.slots.length === 7;
}
function openPositions(cur) {
  const f = FORMATIONS[cur.formation];
  const s = new Set();
  cur.slots.forEach((id, i) => { if (id === null) s.add(f.slots[i].pos); });
  return s;
}

/** current.spinSpent as an integer >= 0 (0 for a draft object without a valid one). */
function spentOf(cur) {
  const n = isObj(cur) ? get(cur, 'spinSpent') : 0;
  return typeof n === 'number' && Number.isFinite(n) && n > 0 ? Math.min(MAX, Math.floor(n)) : 0;
}

/**
 * Starts a new draft (clears any pending result). Uses one charm if the player has one.
 * spinSpent = the coins paid for this draft's spins so far (spin adds SPIN_COST per paid spin).
 * startedAt (ms) times the draft and sawLegend marks a 레전드 card shown in any of its packs
 * (playtest data H3 / H4; a draft saved by an older build has neither key). freshIds lists the
 * picked cards that were new to the 도감 (pick adds them right away; finishDraft pays them once).
 */
export function startDraft(save, formationId, now, opts = null) {
  const formation = formationOf(formationId) || '321';
  // 선호 연구실 (2026-12-26, the owner: "선호 연구실 선택하는데 선택한 그 연구실은 좋은 카드 뜰 확률 더 높아짐"): opts.fav = a lab's code
  const fav = isObj(opts) && typeof opts.fav === 'string' && LAB[opts.fav] ? opts.fav : null;
  let charm = false;
  if ((save.inv.charm | 0) > 0) {
    charm = true;
    save.inv.charm -= 1;
  }
  save.current = {
    formation, slots: Array(7).fill(null), freeRerolls: 1, charm, roll: null, spins: 0, spinSpent: 0,
    startedAt: toDate(now).getTime(), sawLegend: false, freshIds: [],
  };
  if (fav) save.current.fav = fav;
  save.lastResult = null;
  save.settings.formation = formation;
  noteDay(save, now);
  return save.current;
}

const isLegendId = (id) => {
  const c = cardOf(id);
  return !!c && c.tier === TOP_TIER;
};

/** Draw weight of a grade: its TIER_WEIGHT (higher grades come up less often), 1 if unusable. */
function tierWeight(tierId) {
  const w = TIER_WEIGHT[tierId];
  return Number.isFinite(w) && w > 0 ? w : 1;
}

/** Draw weight of a card: its grade's weight (only the grade matters - packOdds relies on it). */
function drawWeight(id) {
  return tierWeight(DB.byId[id].tier);
}

/**
 * 리그 보너스 (the user's "플레이어 티어에 따라 드래프트에서 좋은거 뜰 확률 약간 증가하게", 2026-12-21): in a draft spin the
 * draw weight of a card of 에이스 or better is multiplied by DRAFT_LUCK[league] (ours: 1 in the 루키 리그, then 1.15,
 * 1.3, 1.45 and 1.6 in the 레전드 리그). Only the spin's cards feel it (drawCards); card packs keep their odds.
 * draftLuck(save) is the factor of a save; oddsTable takes it, so the 확률표 shows the player's own odds. The rule
 * tests, on the first amounts (COIN_LEGACY), draw without it.
 */
export const DRAFT_LUCK = Object.freeze([1, 1, 1.15, 1.3, 1.45, 1.6]);
const LUCK_TIERS = new Set(['ace', 'star', 'leg']);
export function draftLuck(save) {
  if (COIN_LEGACY) return 1;
  let lv = 1;
  try { lv = Math.trunc(Number(save.league.lv)) || 1; } catch { lv = 1; }
  return DRAFT_LUCK[Math.max(1, Math.min(DRAFT_LUCK.length - 1, lv))];
}
let spinLuck = 1; // the factor of the spin (or the odds table) being worked out
/**
 * 선호 연구실: in a draft with a favourite lab (current.fav) the draw weight of that lab's cards of 에이스 or better is multiplied by FAV_LUCK on top of the league's luck.
 * 드래프트의 강화 카드 ("드래프트에서도 강화된 카드뜰수 잇게 팩 처럼(연구실 선택 여기에도 적용되)"): each card a spin shows comes with stars as a pack's card does
 * (PACK_STAR_ODDS), a card of the favourite lab as often as in a pack and any other DRAFT_STAR_K times as often; who picks it gets it into the 도감 with those stars
 * (the higher of what the card had and what came, addPackCard's rule). The rule tests, on the first amounts (COIN_LEGACY), draw without stars.
 */
export const FAV_LUCK = 2, DRAFT_STAR_K = 0.5;
let spinFav = null;
const spinWeight = (id) => drawWeight(id) * (LUCK_TIERS.has(DB.byId[id].tier) ? (spinLuck > 1 ? spinLuck : 1) * (spinFav && DB.byId[id].lab === spinFav ? FAV_LUCK : 1) : 1);
function draftStars(rng, fav) {
  if (!PACK_STAR_ODDS.length) return 0;
  let x = rand(rng);
  const k = fav ? 1 : DRAFT_STAR_K;
  for (let n = PACK_STAR_ODDS.length; n >= 1; n--) { x -= PACK_STAR_ODDS[n - 1] * k; if (x < 0) return Math.min(ENH_MAX, n); }
  return 0;
}
const withLuck = (luck, fn) => {
  const before = spinLuck;
  spinLuck = Number.isFinite(luck) && luck > 1 ? luck : 1;
  try { return fn(); } finally { spinLuck = before; }
};

/**
 * Up to 4 distinct cards of `squad` (no card twice in one pack), `guaranteeId` first, the rest
 * by a weighted draw without replacement (weights = drawWeight). Cards already on the team are
 * NOT excluded: the same card may be used several times in one team (SPEC 3.6).
 * Fit guarantee: when nothing fits an open slot, the last non-guaranteed card is replaced by a
 * fitting card of the squad (weighted the same way). Returns null when the squad has none.
 */
function drawCards(squad, open, rng, guaranteeId) {
  const eligible = squad.cardIds.slice();
  const chosen = [];
  let pool = eligible;
  if (guaranteeId && eligible.includes(guaranteeId)) {
    chosen.push(guaranteeId);
    pool = eligible.filter((id) => id !== guaranteeId);
  }
  pool = pool.slice();
  while (chosen.length < 4 && pool.length) {
    const k = weightedIndex(rng, pool.map(spinWeight));
    chosen.push(pool.splice(k, 1)[0]);
  }
  const fitsOpen = (id) => open.has(DB.byId[id].pos);
  if (!chosen.some(fitsOpen)) {
    const fitting = eligible.filter((id) => fitsOpen(id) && !chosen.includes(id));
    if (!fitting.length) return null;
    const repl = fitting[weightedIndex(rng, fitting.map(spinWeight))];
    let k = chosen.length - 1;
    while (k >= 0 && chosen[k] === guaranteeId) k--;
    if (k < 0) chosen.push(repl); else chosen[k] = repl;
  }
  return shuffle(chosen, rng);
}

function momCardOf(squad) {
  return squad.cardIds.find((id) => DB.byId[id].mom) || null;
}
// Which MOM squad a MOM 티켓 shows (the user's "이거 레전드를 20%로 나머지는 주전 남경모", 2026-12-21, under the table that
// said 레전드 75% / 주전 25%: three of the four MOM cards are 레전드): the squads whose MOM card is a 레전드 share
// MOM_LEG_SHARE between them, the others (today 남경모's alone) share the rest. Alike for every squad in the rule tests.
export const MOM_LEG_SHARE = COIN_LEGACY ? null : 0.2;
function momWeights(squads) {
  if (MOM_LEG_SHARE === null) return squads.map(() => 1);
  const isLeg = squads.map((s) => { const id = momCardOf(s); return !!id && DB.byId[id].tier === 'leg'; });
  const nLeg = isLeg.filter(Boolean).length, nOther = squads.length - nLeg;
  if (!nLeg || !nOther) return squads.map(() => 1);
  return isLeg.map((leg) => (leg ? MOM_LEG_SHARE / nLeg : (1 - MOM_LEG_SHARE) / nOther));
}
/** The squads in the order they are tried: drawn one after the other by momWeights. */
function momOrder(squads, rng) {
  if (MOM_LEG_SHARE === null) return shuffle(squads.slice(), rng);
  const pool = squads.slice(), out = [];
  while (pool.length) out.push(pool.splice(weightedIndex(rng, momWeights(pool)), 1)[0]);
  return out;
}

function doSpin(save, mode, rng) {
  const before = spinFav;
  spinFav = save.current && typeof save.current.fav === 'string' && LAB[save.current.fav] ? save.current.fav : null;
  try { return withLuck(draftLuck(save), () => doSpinNow(save, mode, rng)); } finally { spinFav = before; }
}
function doSpinNow(save, mode, rng) {
  const cur = save.current;
  const open = openPositions(cur);
  let squad = null;
  let cards = null;

  if (mode === 'mom') {
    // Prefer MOM squads whose MOM card can actually be placed, so a ticket is never wasted.
    const useful = MOM_SQUADS.filter((s) => open.has(DB.personById[s.mom].pos));
    const first = useful.length ? useful : MOM_SQUADS;
    const order = [...momOrder(first, rng), ...momOrder(MOM_SQUADS.filter((s) => !first.includes(s)), rng)];
    for (const s of order) {
      cards = drawCards(s, open, rng, momCardOf(s));
      if (cards) { squad = s; break; }
    }
  } else {
    for (let tries = 0; tries < 50 && !cards; tries++) {
      squad = mode === 'charm' ? SQUADS[weightedIndex(rng, CHARM_WEIGHTS)] : SQUADS[randInt(rng, SQUADS.length)];
      cards = drawCards(squad, open, rng, null);
    }
  }

  if (!cards) {
    // Final fallback: any fitting card in the whole DB (always exists for 7-a-side).
    const fitting = CARDS.filter((c) => open.has(c.pos));
    if (!fitting.length) return null;
    const c = fitting[randInt(rng, fitting.length)];
    squad = DB.squadById[c.squad];
    cards = drawCards(squad, open, rng, c.id);
  }

  if (mode === 'mom') save.inv.mom -= 1;
  cur.roll = { squad: squad.id, cards, mom: mode === 'mom' };
  // (after the draw, so that the cards are the ones the same dice gave before)
  const stars = PACK_STAR_ODDS.length ? cards.map((id) => draftStars(rng, !!cur.fav && DB.byId[id].lab === cur.fav)) : null;
  if (stars && stars.some((n) => n > 0)) cur.roll.stars = stars;
  cur.spins = (cur.spins | 0) + 1;
  if (cards.some(isLegendId)) cur.sawLegend = true; // playtest data (H4)
  return { squad: squad.id, cards: cards.slice(), mom: mode === 'mom', ...(cur.roll.stars ? { stars: cur.roll.stars.slice() } : {}) };
}

/**
 * What the next spin costs: { cost: SPIN_COST, short }. short = the player has fewer coins than
 * SPIN_COST, so the spin is refused. Until 2026-12-19 such a spin was free; the user took that away
 * ("이거 무료 하지마"): a draft now waits until coins come from somewhere else (출석, 미션, 쿠폰, a stadium
 * win). Never throws (a missing save or junk coins read as short).
 */
export function spinCost(save) {
  let coins = NaN;
  try { coins = isObj(save) ? get(save, 'coins') : NaN; } catch { coins = NaN; }
  return { cost: SPIN_COST, short: SPIN_COST > 0 && !(typeof coins === 'number' && coins >= SPIN_COST) };
}

/**
 * Spins the reel: { squad, cards:[ids], mom } or null when not allowed. A spin pays SPIN_COST,
 * a MOM-ticket spin too (plus its ticket); what it paid goes to current.spinSpent and
 * metrics.spinCoins. Only a spin that shows cards pays: a refused spin (no draft, cards already
 * showing, a complete team, no MOM ticket, fewer coins than SPIN_COST - never free, the user's rule
 * of 2026-12-19; the first spin of a draft without a 드래프트 티켓, 2026-12-27) changes nothing. The charge never touches the draw (same rng calls, same odds).
 */
export function spin(save, opts = {}, rng = Math.random) {
  const cur = save && save.current;
  if (!usable(cur) || cur.roll || isComplete(cur)) return null;
  const mom = !!(opts && opts.mom);
  if (mom && !((save.inv.mom | 0) > 0)) return null;
  const price = spinCost(save); // decided on the coins before this spin
  const first = !(cur.spins | 0), free = first ? TK.freeDraft(save) : '';
  if (first && !free && !TK.canDraft(save)) return null; // no 드래프트 티켓: nothing begins (tickets.js)
  if (price.short) return null;  // not enough coins: no spin (never a free one)
  const roll = doSpin(save, mom ? 'mom' : cur.charm ? 'charm' : 'normal', rng);
  if (!roll) return null;
  // a draft costs one 드래프트 티켓 at its first spin, once: before it nobody has seen a card and leaving costs nothing
  if (first) TK.begin(save, free);
  if (free === 'cup') cur.cup = true;
  const paid = price.cost;
  save.coins -= paid;
  bump(save, 'spinCoins', paid); // playtest data
  cur.spinSpent = Math.min(MAX, spentOf(cur) + paid);
  return roll;
}

export function canReroll(save) {
  const cur = save && save.current;
  return !!(usable(cur) && cur.roll && !isComplete(cur) && ((cur.freeRerolls | 0) > 0 || (save.inv.reroll | 0) > 0));
}

/**
 * Rerolls the showing cards (free reroll first, then a ticket). Never a MOM spin, and never costs
 * coins: the free reroll or the ticket is its price (spin is what pays SPIN_COST).
 */
export function reroll(save, rng = Math.random, now) {
  if (!canReroll(save)) return null;
  const cur = save.current;
  if ((cur.freeRerolls | 0) > 0) cur.freeRerolls -= 1;
  else save.inv.reroll -= 1;
  cur.roll = null;
  const roll = doSpin(save, cur.charm ? 'charm' : 'normal', rng);
  save.stats.rerolls += 1;
  track(save, 'rr', 1, now);
  return roll;
}

/** Open slot indices of the current draft that this card fits. */
export function openSlotsFor(save, cardId) {
  const cur = save && save.current;
  const c = cardOf(cardId);
  if (!usable(cur) || !c) return [];
  const f = FORMATIONS[cur.formation];
  const out = [];
  cur.slots.forEach((id, i) => { if (id === null && fits(c.pos, f.slots[i].pos)) out.push(i); });
  return out;
}

/**
 * Places a card from the showing roll into an empty fitting slot:
 * { ok: true, complete, isNew, copies } | { ok: false, complete: false, reason }.
 * The picked card - only it, not the other cards shown - goes into the 도감 at once as one more
 * copy (isNew: it was not in the 도감; copies: its count now). A card new to the 도감 is listed in
 * current.freshIds, so finishDraft pays its 'fresh' reward once, whatever reloads happen between.
 */
export function pick(save, cardId, slotIndex) {
  const cur = save && save.current;
  if (!usable(cur)) return { ok: false, complete: false, reason: '진행 중인 드래프트가 없어요' };
  if (!isObj(cur.roll) || !Array.isArray(cur.roll.cards)) return { ok: false, complete: false, reason: '먼저 스핀해 주세요' };
  const c = cardOf(cardId);
  if (!c || !cur.roll.cards.includes(c.id)) return { ok: false, complete: false, reason: '이번에 나온 카드가 아니에요' };
  const i = Number(slotIndex);
  if (!Number.isInteger(i) || i < 0 || i > 6) return { ok: false, complete: false, reason: '없는 자리예요' };
  if (cur.slots[i] !== null) return { ok: false, complete: false, reason: '이미 채워진 자리예요' };
  if (!fits(c.pos, FORMATIONS[cur.formation].slots[i].pos)) return { ok: false, complete: false, reason: '포지션이 맞지 않아요' };
  // Playtest data (H1): the highest OVR on offer among the pack's cards that fit an open slot now.
  const open = openPositions(cur);
  let top = 0;
  for (const id of cur.roll.cards) {
    const x = cardOf(id);
    if (x && open.has(x.pos) && x.ovr > top) top = x.ovr;
  }
  const legend = cur.roll.cards.some(isLegendId);
  // The same card may already be on the team: repeats are allowed (SPEC 3.6).
  const came = Array.isArray(cur.roll.stars) ? Math.max(0, Math.min(ENH_MAX, Math.trunc(Number(cur.roll.stars[cur.roll.cards.indexOf(c.id)])) || 0)) : 0;
  cur.slots[i] = c.id;
  cur.roll = null;
  if (legend) cur.sawLegend = true; // also for a pack restored from an older save (H4)
  // 도감: one more copy of the picked card now (a later pick of the same card adds another copy)
  const got = addCopy(save, c.id);
  if (!Array.isArray(cur.freshIds)) cur.freshIds = [];
  if (got.isNew && !cur.freshIds.includes(c.id)) cur.freshIds.push(c.id);
  bump(save, 'picks');
  if (c.ovr < top) bump(save, 'nonTopPicks');
  // a 강화 카드: the 도감's card gets its stars when they are more than it had
  let raised = false;
  if (came > enhLevel(save, c.id)) { if (!isObj(save.enh)) save.enh = {}; save.enh[c.id] = came; raised = true; }
  return { ok: true, complete: isComplete(cur), isNew: got.isNew, copies: got.copies, ...(came ? { stars: came, raised } : {}) };
}

// ---------------------------------------------------------------------------
// Chemistry and team rating (SPEC 3.7)
// ---------------------------------------------------------------------------

function linkScore(a, b) {
  if (a.squad === b.squad) return 3;
  if (a.lab === b.lab) return 2;
  if (a.edition !== 'B' && a.edition === b.edition) return 1;
  return 0;
}

/**
 * { filled, avg, avgRounded, chem, chemBonus, rating, links:[{a,b,score}] }
 * avg is exact; rating = min(OVR_MAX, round(avg) + chemBonus) (0 when empty; OVR_MAX = 124 since 2026-12-20, 99 before);
 * links lists only edges with both ends filled and score > 0.
 * The 베스트 VII's numbers come from bestXIStats (enhanced OVRs, no cap); drafts always use this.
 */
export function teamStats(formationId, slotIds) {
  return statsOf(formationId, slotIds, (c) => c.ovr, OVR_MAX);   // 124 since 2026-12-20 (99 before): data.OVR_MAX
}

/** teamStats with each card's OVR from ovrOf(card) and the rating capped at `cap`. */
function statsOf(formationId, slotIds, ovrOf, cap) {
  const f = FORMATIONS[formationOf(formationId) || '321'];
  const ids = list(slotIds);
  const cards = f.slots.map((_, i) => cardOf(ids[i]));
  const filledCards = cards.filter(Boolean);
  const filled = filledCards.length;
  const avg = filled ? cards.reduce((s, c, i) => (c ? s + ovrOf(c, i) : s), 0) / filled : 0;
  const avgRounded = Math.round(avg);
  let sum = 0;
  const links = [];
  for (const [a, b] of f.edges) {
    const ca = cards[a], cb = cards[b];
    if (!ca || !cb) continue;
    const score = linkScore(ca, cb);
    sum += score;
    if (score > 0) links.push({ a, b, score });
  }
  const chem = Math.min(100, Math.round((100 * sum) / (2 * f.edges.length)));
  const chemBonus = chem >= 80 ? 3 : chem >= 50 ? 2 : chem >= 25 ? 1 : 0;
  const rating = filled ? Math.min(cap, avgRounded + chemBonus) : 0;
  return { filled, avg, avgRounded, chem, chemBonus, rating, links };
}

// ---------------------------------------------------------------------------
// Finishing a draft (SPEC 3.8)
// ---------------------------------------------------------------------------

/**
 * Scores the complete team, pays rewards, records it. Result (also save.lastResult) or null.
 * The picks already put their cards into the 도감 (pick); 'fresh' pays the cards that were new to
 * the 도감 in this draft (current.freshIds), once each, listed in slot order in result.newIds.
 * A card on the team that is somehow still missing from the 도감 (a draft object filled without
 * pick) gets its copy here and counts as fresh. result.bestXI: this team became the 베스트 VII;
 * then result.bestXIFrom = the 베스트 VII rating it replaced (0 when there was none).
 * result.spinSpent = the coins this draft's spins cost (current.spinSpent), for the result screen;
 * coins / total stay the reward alone (the penalty bonus and stats.coinsEarned are computed from it).
 */
export function finishDraft(save, now, rng = Math.random) {
  const cur = save && save.current;
  if (!usable(cur) || !cur.slots.every((id) => cardOf(id))) return null;
  const at = toDate(now).getTime();
  const formation = cur.formation;
  const ids = cur.slots.slice();
  const cards = ids.map(cardOf);
  const ts = teamStats(formation, ids);
  const rating = ts.rating;
  const avg = Math.round(ts.avg * 10) / 10;
  const chem = ts.chem;

  const fresh = new Set(Array.isArray(cur.freshIds) ? cur.freshIds : []);
  for (const id of ids) if (!isOwned(save, id) && addCopy(save, id).isNew) fresh.add(id);
  const newIds = [...new Set(ids)].filter((id) => fresh.has(id));
  const prevBest = save.best ? save.best.rating : null;
  const isBest = !save.best || rating > save.best.rating;
  const coins = {
    base: REWARD.base,
    rating: Math.max(0, rating - REWARD.floor) * REWARD.perRating,
    chem: ts.chemBonus * REWARD.perChem,
    fresh: newIds.length * REWARD.perFresh,
    record: isBest ? REWARD.record : 0,
  };
  const total = coins.base + coins.rating + coins.chem + coins.fresh + coins.record;
  const moms = cards.filter((c) => c.mom).length;

  earn(save, total);
  const entry = { rating, avg, chem, formation, ids: ids.slice(), at };
  if (isBest) save.best = { ...entry, ids: ids.slice() };
  const offer = offerBestXI(save, formation, ids, rating, at);
  save.history.unshift(entry);
  if (save.history.length > HISTORY_MAX) save.history.length = HISTORY_MAX;

  const st = save.stats;
  st.drafts += 1;
  st.ratingSum += rating;
  st.moms += moms;
  st.bestChem = Math.max(st.bestChem, chem);

  // Playtest data: H3 time of a draft (only when it is known and sane), H4 a 레전드 seen, H5 the day
  bump(save, 'drafts');
  const started = Number(cur.startedAt);
  const ms = at - started;
  if (Number.isFinite(started) && started > 0 && ms >= 0 && ms <= DRAFT_MS_MAX) {
    bump(save, 'timedDrafts');
    bump(save, 'draftMs', Math.round(ms));
  }
  if (cur.sawLegend === true) bump(save, 'draftsSawLegend');
  noteDay(save, now);

  // Daily missions
  track(save, 'd1', 1, now);
  track(save, 'd3', 1, now);
  if (rating >= 82) track(save, 'r82', 1, now);
  if (chem >= 50) track(save, 'c50', 1, now);
  // s2 "스타 등급 이상": the card's grade from the tier bands in data.js (스타 or 레전드), never an OVR number
  const stars = cards.filter((c) => TIER_INDEX[c.tier] >= STAR_TIER).length;
  if (stars) track(save, 's2', stars, now);
  if (moms) track(save, 'm1', moms, now);
  const { lab } = teamLabs(ids);
  if (lab) track(save, 'l4', 1, now);
  noteGoals(save, { k: 'draft', lab, rating, chem }, now);

  const result = {
    formation, ids, rating, avg, chem, chemBonus: ts.chemBonus,
    coins, total, newIds, isBest, prevBest, moms, at, penalty: null, bestXI: offer.replaced,
  };
  if (offer.replaced) result.bestXIFrom = offer.from; // the update notice: "베스트 VII 86 → 88" (P4)
  result.spinSpent = spentOf(cur); // coins paid for the spins (the net is total - spinSpent)
  if (typeof cur.fav === 'string' && LAB[cur.fav]) result.fav = cur.fav;   // the 선호 연구실 of the draft (league.js startDraftCup)
  if (cur.cup === true) result.cup = true;   // (a new 드래프트 대회 with this team has no free drafts: league.js startDraftCup)
  const tickets = cur.cup === true ? null : TK.drafted(save, rng);   // (the further drafts of a 드래프트 대회 cost none and bring none)
  if (tickets) result.tickets = tickets;
  save.lastResult = result;
  save.current = null;
  return result;
}

/** Drops the draft in progress (no rewards; its 티켓 stays spent once it has spun). Whoever has nothing left to go on with gets two 쉬움 티켓. */
export function abandonDraft(save) {
  const had = !!(save && save.current);
  if (save) save.current = null;
  if (had) TK.again(save);
  return had;
}

/**
 * Bonus penalty, once per result. aim 0 left / 1 centre / 2 right. A goal doubles the draft's coins (bonus =
 * total − coins.record, paid on top); a kick that is saved or goes wide halves them (the user's "이거 실패하면
 * 보상 0.5배되게", 2026-12-21): loss = half of that same sum, rounded down, taken back out of the wallet (never
 * more than the wallet holds). stats.coinsEarned keeps what was earned. Not kicking at all changes nothing.
 */
export function penalty(save, aim, rng = Math.random, now) {
  const r = save && save.lastResult;
  if (!r || r.penalty) return null;
  const a = Number(aim);
  if (a !== 0 && a !== 1 && a !== 2) return null;
  const x = rand(rng);
  const dive = x < PK_DIVE[0] ? 0 : x < PK_DIVE[0] + PK_DIVE[1] ? 1 : 2;
  const miss = a !== 1 && rand(rng) < PK_WIDE;
  const goal = !miss && dive !== a;
  const stake = Math.max(0, r.total - r.coins.record);
  const bonus = goal ? stake : 0;
  const loss = goal ? 0 : Math.max(0, Math.min(Math.floor(stake / 2), Math.floor(Number(save.coins) || 0)));
  save.stats.penTaken += 1;
  if (goal) {
    save.stats.penGoals += 1;
    earn(save, bonus);
    track(save, 'pk', 1, now);
  } else if (loss) {
    save.coins -= loss;
  }
  r.penalty = { aim: a, dive, goal, miss, bonus, loss };
  return { goal, dive, miss, bonus, loss };
}

/**
 * The chance of a penalty in percent, before it is taken: for a way (0 left, 1 centre, 2 right) or without one for any of them. No way is better than another, so
 * a screen says one number: 64. The kicks of a 승부차기 have the same (league.js shootoutOdds).
 */
export function pkChance(way) {
  const goal = (a) => (1 - PK_DIVE[a]) * (a === 1 ? 1 : 1 - PK_WIDE);
  return Math.round(100 * (way === 0 || way === 1 || way === 2 ? goal(way) : (goal(0) + goal(1) + goal(2)) / 3));
}
/** What the bonus penalty of the finished draft would do: { chance, miss (percent), win, lose (coins, both positive) }, or null when there is none to take (penalty books the same). */
export function penaltyOffer(save) {
  const r = isObj(save) ? save.lastResult : null;
  if (!isObj(r) || r.penalty || !isObj(r.coins)) return null;
  const stake = Math.max(0, toNum(r.total) - toNum(r.coins.record)), chance = pkChance();
  return { chance, miss: 100 - chance, win: stake, lose: Math.max(0, Math.min(Math.floor(stake / 2), Math.floor(toNum(save.coins)))) };
}

export function clearResult(save) {
  if (save) save.lastResult = null;
}

/**
 * One line per line of the formation (FW, MF, DF, GK), grouped by the slot each card stands in.
 * enhOf(card) -> { ovr, level } gives the 베스트 VII's numbers (stars as " ★3"); without it, base OVRs.
 */
function lineupLines(formationId, ids, enhOf = null) {
  const f = FORMATIONS[formationOf(formationId) || '321'];
  const groups = { FW: [], MF: [], DF: [], GK: [] };
  list(ids).forEach((id, i) => {
    const c = cardOf(id);
    if (!c) return;
    const pos = (f.slots[i] && f.slots[i].pos) || c.pos;
    groups[pos].push({ c, i });
  });
  const text = ({ c, i }) => {
    const e = enhOf ? enhOf(c, i) : null;
    return `${c.name} ${e ? e.ovr : c.ovr}${e && e.level ? ` ★${e.level}` : ''}${c.mom ? ` (${c.label} MOM)` : ''}`;
  };
  const lines = [];
  for (const pos of ['FW', 'MF', 'DF', 'GK']) {
    if (!groups[pos].length) continue;
    lines.push(`${pos} ${groups[pos].map(text).join(' · ')}`);
  }
  return lines;
}

/** Plain text for "결과 복사" (SPEC 3.10). */
export function shareText(result) {
  if (!result || !Array.isArray(result.ids)) return '';
  return [
    `[연구실 드림팀] 팀 평점 ${result.rating} · 평균 ${Math.round(Number(result.avg) || 0)} · 케미 ${result.chem} (+${result.chemBonus})`,
    ...lineupLines(result.formation, result.ids),
    '/// LAB FOOTBALL CUP',
  ].join('\n');
}

// ---------------------------------------------------------------------------
// Shop (SPEC 3.11) - coins only
// ---------------------------------------------------------------------------

// Card packs, grades 1-5 (the user asked for five graded packs on 2026-12-18). Each pack holds 3
// different cards drawn from all 84 by TIER_WEIGHT (higher grades rarer). Grade g raises the
// floor: 1 card is at least tier g-1 (0-based: 주전 for grade 2 ... 레전드 for grade 5) and the
// other 2 are at least tier g-2. Every card goes into the 도감 as one more copy - a duplicate is
// kept as a copy, no coins come back (the user's rule, 2026-12-18).
// Prices: the user asked to raise them per grade on 2026-12-18 ("등급 당 팩 가격 더 올려"):
// 150 / 400 / 1000 / 2500 / 6000 -> doubled.
// Every price in the shop is ten times what it was (the user's "그냥 상점의 모든 상품 가격 *10", 2026-12-21: the
// stadium's prizes went up ten times the same day). SHOP_SCALE is that factor: the items, the card packs and the
// 오늘의 스카우트 cards. The 거래소's card values (tradeValue) keep their own scale.
export const SHOP_SCALE = 10;
// the items (리롤 티켓, 행운 부적, MOM 티켓) cost twice that again (the user's "이거 4개 가격 2배로" the same day, under a
// picture of the four item counts; the fourth, the 카드 선택권, is not sold): 3,000 / 12,000 / 9,000 / 30,000
export const ITEM_SCALE = 2;
// the card packs cost half of that (the user's "팩 비용 2배 낮춰", 2026-12-21): 1,500 / 4,000 / 10,000 / 25,000 / 60,000
export const PACK_SCALE = 0.5;
const PACK_PRICES = [300, 800, 2000, 5000, 12000].map((p) => Math.round(p * SHOP_SCALE * PACK_SCALE));
/** POOL[i] = ids (canonical order) and draw weights of the cards of grade i (0-based) or better. */
const POOL = TIERS.map((_, i) => {
  const ids = CARDS.filter((c) => TIER_INDEX[c.tier] >= i).map((c) => c.id);
  return { ids, w: ids.map(drawWeight) };
});
/** A pack grade 1..5 from any input (drawPack, packOdds). */
function packGrade(grade) {
  return Math.max(1, Math.min(TIERS.length, Math.round(Number(grade)) || 1));
}
/** The pools of a pack: the guaranteed card's, the other two cards', and all cards (fallback). */
function packPools(g) {
  return { first: POOL[g - 1], rest: POOL[Math.max(0, g - 2)], all: POOL[0] };
}

function packItem(grade) {
  const top = TIERS[Math.min(grade - 1, TIERS.length - 1)];
  const floor = TIERS[Math.max(0, grade - 2)];
  const desc = grade === 1
    ? '카드 3장 · 등급 무작위'
    : `카드 3장 중 1장은 ${top.name}${grade === TIERS.length ? '' : ' 이상'} 확정, 나머지 2장도 ${floor.name} 이상`;
  // Named after the grade it guarantees (the user's naming: 루키 팩 … 레전드 팩).
  return { id: `pack${grade}`, name: `${top.name} 팩`, desc, price: PACK_PRICES[grade - 1], icon: 'pack', pack: grade };
}

// MOM 티켓 1,500 coins (DEC-0014, 2026-12-18; it was 400): a ticket's 레전드 copy cost 410-547 coins, 18-24
// times less than a 레전드 팩's - the hidden shortcut to the peak (docs/05-balance/peak-and-fun.md).
export const SHOP_ITEMS = [
  { id: 'reroll1', name: '리롤 티켓', desc: '카드 4장 다시 뽑기 · 리롤 티켓 1장', price: 150 * SHOP_SCALE * ITEM_SCALE, icon: 'ticket' },
  { id: 'reroll5', name: '리롤 티켓 5장', desc: '리롤 티켓 5장 묶음 · 낱장보다 저렴', price: 600 * SHOP_SCALE * ITEM_SCALE, icon: 'ticket' },
  { id: 'charm', name: '행운 부적', desc: '부적 3개 · 드래프트마다 1개 사용, 강한 스쿼드 확률 상승', price: 450 * SHOP_SCALE * ITEM_SCALE, icon: 'charm' },
  { id: 'mom', name: 'MOM 티켓', desc: 'MOM 경기 스쿼드에서 스핀 1회 · MOM 카드 확정', price: 1500 * SHOP_SCALE * ITEM_SCALE, icon: 'mom' },
  packItem(1), packItem(2), packItem(3), packItem(4), packItem(5),
];

/**
 * 3 different card ids for a pack of `grade` (1-5), see the comment above PACK_PRICES: the first
 * card drawn is the guaranteed one (grade g-1 or better), then two from grade g-2 or better (any
 * card if that pool ran out), each by a weighted draw without replacement (one rng call per card,
 * weights = drawWeight), then shuffled so the guaranteed card is not always first.
 */
export function drawPack(grade, rng = Math.random) {
  const { first, rest, all } = packPools(packGrade(grade));
  const chosen = [];
  // the weighted draw of weightedIndex over the pool's cards not chosen yet, in pool order
  const pickFrom = (pool) => {
    let total = 0;
    let free = 0;
    for (let i = 0; i < pool.ids.length; i++) {
      if (!chosen.includes(pool.ids[i])) { total += pool.w[i]; free += 1; }
    }
    if (!free) return;
    let x = rand(rng) * total;
    let last = null;
    for (let i = 0; i < pool.ids.length; i++) {
      const id = pool.ids[i];
      if (chosen.includes(id)) continue;
      last = id;
      x -= pool.w[i];
      if (x < 0) { chosen.push(id); return; }
    }
    chosen.push(last);
  };
  pickFrom(first);
  while (chosen.length < 3) {
    const before = chosen.length;
    pickFrom(rest);
    if (chosen.length === before) pickFrom(all); // floor pool used up: any card
    if (chosen.length === before) break;
  }
  return shuffle(chosen, rng);
}

const PACK_ODDS = {};

/**
 * Exact grade odds of a card pack (SPEC 3.17, pillar P3: no hidden odds), by enumerating every
 * draw drawPack can make (same pools, weights and no-repeat rule):
 * { guaranteed: [{ tier, name, p, pct }], others: [{ tier, name, p, pct }] }, rows rook -> leg.
 * guaranteed = the grade of the guaranteed card; others = the grade of each of the other two
 * cards (the mean of the 2nd and 3rd card). Each list sums to 1; a grade below its floor has p 0.
 * pct = p in % with one decimal, like oddsTable.
 */
export function packOdds(grade) {
  const g = packGrade(grade);
  if (!PACK_ODDS[g]) PACK_ODDS[g] = computePackOdds(g);
  const rows = (ps) => TIERS.map((t, i) => ({ tier: t.id, name: t.name, p: ps[i], pct: Math.round(ps[i] * 1000) / 10 }));
  return { guaranteed: rows(PACK_ODDS[g].guaranteed), others: rows(PACK_ODDS[g].others) };
}

/**
 * The exact odds by grade. A card's draw weight depends only on its grade (drawWeight), so the
 * chance of the next card's grade depends only on how many cards of each grade are left in the
 * pool drawPack draws from: the three draws are enumerated grade by grade with whole card counts
 * (a grade whose cards are used up, or below the floor, is exactly 0). tests/logic.test.js checks
 * it against an enumeration of every ordered card triple and against drawPack itself.
 */
function computePackOdds(g) {
  const { first, rest, all } = packPools(g);
  const T = TIERS.length;
  const w = TIERS.map((t) => tierWeight(t.id));
  const count = (pool) => {
    const n = Array(T).fill(0);
    for (const id of pool.ids) n[TIER_INDEX[DB.byId[id].tier]] += 1;
    return n;
  };
  const N1 = count(first), NR = count(rest), NA = count(all);
  const sub = (n, used) => n.map((x, t) => Math.max(0, x - used[t]));
  /** Grade odds of the next card after the cards `used` (counts by grade): from rest, else all. */
  const next = (used) => {
    let left = sub(NR, used.map((u, t) => (NR[t] ? u : 0)));
    if (!left.some((x) => x > 0)) left = sub(NA, used);
    const total = left.reduce((a, x, t) => a + x * w[t], 0);
    return total > 0 ? left.map((x, t) => (x * w[t]) / total) : null;
  };
  const W1 = N1.reduce((a, x, t) => a + x * w[t], 0);
  const G = N1.map((x, t) => (x * w[t]) / W1);
  const second = Array(T).fill(0), third = Array(T).fill(0);
  const used = Array(T).fill(0);
  for (let t1 = 0; t1 < T; t1++) {
    if (!G[t1]) continue;
    used[t1] += 1;
    const P2 = next(used);
    for (let t2 = 0; P2 && t2 < T; t2++) {
      if (!P2[t2]) continue;
      const p12 = G[t1] * P2[t2];
      second[t2] += p12;
      used[t2] += 1;
      const P3 = next(used); // null only if the whole DB had fewer than 3 cards
      if (P3) for (let t3 = 0; t3 < T; t3++) third[t3] += p12 * P3[t3];
      used[t2] -= 1;
    }
    used[t1] -= 1;
  }
  return { guaranteed: G, others: second.map((x, t) => (x + third[t]) / 2) };
}

/**
 * 팩의 강화 카드 (the user's "팩깡할떄 낮은 확률로 강화 카드도 최대 5성까지 뜨는데 확률 매우 낮게 5성은", 2026-12-21): each
 * card of an opened pack - a shop pack, a 승리 팩, a tournament's pack - comes with stars with the chance
 * PACK_STAR_ODDS[stars - 1] (ours: ★1 20%, ★2 8%, ★3 3.5%, ★4 1.2%, ★5 0.3%; 33% together - raised three times the same day, from
 * 3 / 1 / 0.4 / 0.1 / 0.02, then 8 / 3 / 1 / 0.3 / 0.05, then 15 / 6 / 2.5 / 0.8 / 0.2, on the user's "이거 확률 올려",
 * "이거 더올려" and "좀 더"). It joins the 도감 as
 * a 강화 카드 from the 거래소 does: one more copy, and the card's stars become the higher of what it had and what
 * came (tradeGive's rule). packStars(rng) rolls one card (one rng call); addPackCard(save, id, rng) adds a card and
 * says { id, isNew, copies } with stars (what it came with) and raised (the 도감's stars went up) when it came
 * with any. The rule tests, on the first amounts (COIN_LEGACY), open packs without it.
 */
export const PACK_STAR_ODDS = Object.freeze(COIN_LEGACY ? [] : [0.2, 0.08, 0.035, 0.012, 0.003]);
export function packStars(rng = Math.random) {
  if (!PACK_STAR_ODDS.length) return 0;
  let x = rand(rng);
  for (let s = PACK_STAR_ODDS.length; s >= 1; s--) {
    x -= PACK_STAR_ODDS[s - 1];
    if (x < 0) return Math.min(ENH_MAX, s);
  }
  return 0;
}
export function addPackCard(save, id, rng = Math.random) {
  const stars = packStars(rng);
  const before = enhLevel(save, id);
  const got = addCopy(save, id);
  const out = { id, isNew: got.isNew, copies: got.copies };
  if (stars > 0) {
    out.stars = stars;
    out.raised = stars > before;
    if (out.raised) { if (!isObj(save.enh)) save.enh = {}; save.enh[id] = stars; }
  }
  return out;
}

export function buy(save, itemId, rng = Math.random, now) {
  const item = SHOP_ITEMS.find((it) => it.id === itemId);
  if (!item) return { ok: false, reason: '없는 상품이에요' };
  if (save.coins < item.price) return { ok: false, reason: '코인이 부족해요' };
  save.coins -= item.price;
  if (item.id === 'reroll1') save.inv.reroll += 1;
  else if (item.id === 'reroll5') save.inv.reroll += 5;
  else if (item.id === 'charm') save.inv.charm += 3;
  else if (item.id === 'mom') save.inv.mom += 1;
  else if (item.pack) {
    // every card goes into the 도감 as one more copy (a duplicate is a copy, no coins back)
    const pack = drawPack(item.pack, rng).map((id) => addPackCard(save, id, rng)); // now and then with stars
    save.stats.packs += 1;
    track(save, 'sp', 1, now);
    notePack(save, item.pack); // playtest data (H6, H5)
    noteDay(save, now);
    const tickets = TK.roll(save, TK.T.shop, rng);   // (after the cards: their chances are what they were)
    return { ok: true, pack, grade: item.pack, ...(tickets ? { tickets } : {}) };
  }
  return { ok: true };
}

function featuredPrice(ovr) {
  return Math.max(50, Math.round((1500 * Math.pow(1.18, ovr - 85)) / 50) * 50);
}

/** 오늘의 스카우트: 3 cards (OVR >= 85, 3 different persons), stable for the local date. */
export function featured(now) {
  const rng = mulberry32(hashStr(todayKey(now) + ':featured'));
  const pool = shuffle(CARDS.filter((c) => c.ovr >= 85), rng);
  const picked = [];
  const persons = new Set();
  for (const c of pool) {
    if (picked.length >= 3) break;
    if (persons.has(c.person)) continue;
    picked.push(c);
    persons.add(c.person);
  }
  if (picked.length < 3) {
    const rest = CARDS.slice().sort((a, b) => b.ovr - a.ovr);
    for (const c of rest) {
      if (picked.length >= 3) break;
      if (persons.has(c.person)) continue;
      picked.push(c);
      persons.add(c.person);
    }
  }
  return picked.map((c) => ({ id: c.id, price: featuredPrice(c.ovr) * SHOP_SCALE }));
}

/** Card ids of 오늘의 스카우트 bought on the local date of `now` (save.scout of another date: none). */
function scoutBought(save, now) {
  const sc = save && isObj(save.scout) ? save.scout : null;
  return sc && sc.date === todayKey(now) && Array.isArray(sc.ids) ? sc.ids : [];
}

/**
 * 오늘의 스카우트 for the shop: [{ id, price, bought, copies, affordable }] in featured order.
 * bought = already bought today (each featured card once per day); copies = its copies in the
 * 도감 (a card already in the 도감 can still be bought: one more copy); affordable = coins >= price.
 */
export function featuredStatus(save, now) {
  const bought = scoutBought(save, now);
  const coins = Number(save && save.coins) || 0;
  return featured(now).map((f) => ({
    id: f.id, price: f.price, bought: bought.includes(f.id), copies: copiesOf(save, f.id), affordable: coins >= f.price,
  }));
}

/**
 * Buys a 오늘의 스카우트 card: one more copy in the 도감 (also when it is there already), each
 * featured card once per local date. { ok: true, isNew, copies } | { ok: false, reason }.
 */
export function buyFeatured(save, cardId, now) {
  const f = featured(now).find((x) => x.id === cardId);
  if (!f) return { ok: false, reason: '오늘의 스카우트 카드가 아니에요' };
  if (scoutBought(save, now).includes(f.id)) return { ok: false, reason: '오늘 이미 데려왔어요' };
  if (save.coins < f.price) return { ok: false, reason: '코인이 부족해요' };
  save.coins -= f.price;
  const today = todayKey(now);
  if (!isObj(save.scout) || save.scout.date !== today || !Array.isArray(save.scout.ids)) save.scout = { date: today, ids: [] };
  save.scout.ids.push(f.id);
  const got = addCopy(save, f.id);
  return { ok: true, isNew: got.isNew, copies: got.copies };
}

// ---------------------------------------------------------------------------
// Daily reward (SPEC 3.15)
// ---------------------------------------------------------------------------

export const DAILY_REWARDS = [100, 150, 200, 250, 300, 400, 600].map((n) => n * COIN_SCALE);

/**
 * { canClaim, day, reward, streak } - the place in the row of 7 and how many days of 출석 there have been: what a claim
 * now would give, or gave today. A day without a visit does not throw the row back, it waits (2026-12-23, decision 11
 * of the rebuild: reasons to come back, not a punishment for staying away). Moving the clock pays what it always did,
 * one place per date.
 */
export function dailyStatus(save, now) {
  const d = isObj(save.daily) ? save.daily : { last: null, streak: 0 };
  const canClaim = d.last !== todayKey(now);
  const had = Math.max(0, d.streak | 0);
  const streak = canClaim ? had + 1 : Math.max(1, had);
  const day = ((streak - 1) % 7) + 1;
  return { canClaim, day, reward: DAILY_REWARDS[day - 1], streak };
}

export function claimDaily(save, now) {
  const st = dailyStatus(save, now);
  if (!st.canClaim) return { ok: false, reward: 0, day: st.day, reason: '오늘은 이미 받았어요' };
  save.daily = { last: todayKey(now), streak: st.streak };
  earn(save, st.reward);
  const tickets = TK.claimed(save, TK.T.attend[st.day], 'a', now);
  writeNote(save);
  return { ok: true, reward: st.reward, day: st.day, ...(tickets ? { tickets } : {}) };
}

// ---------------------------------------------------------------------------
// Daily missions (SPEC 3.14)
// ---------------------------------------------------------------------------

export const MISSION_DEFS = [
  { id: 'd1', text: '드래프트 1회 완료', target: 1, reward: 80 },
  { id: 'd3', text: '드래프트 3회 완료', target: 3, reward: 200 },
  { id: 'r82', text: '팀 평점 82 이상으로 드래프트 완료', target: 1, reward: 150 },
  { id: 'c50', text: '케미 50 이상으로 드래프트 완료', target: 1, reward: 150 },
  { id: 's2', text: '스타 등급 이상 카드 2장 영입', target: 2, reward: 120 },
  { id: 'm1', text: 'MOM 카드 영입', target: 1, reward: 200 },
  { id: 'rr', text: '리롤 사용', target: 1, reward: 60 },
  { id: 'pk', text: '페널티킥 성공', target: 1, reward: 100 },
  { id: 'sp', text: '카드 팩 구매 (아무 등급)', target: 1, reward: 100 },
  { id: 'l4', text: '한 연구실 선수 4명 이상으로 팀 완성', target: 1, reward: 150 },
  // 경기장 리그 (DEC-0016, 2026-12-19): counted by noteLeagueMatch
  { id: 'st1', text: '경기장 경기 출전', target: 1, reward: 100 },
  { id: 'sw1', text: '경기장 경기 승리', target: 1, reward: 150 },
].map((m) => ({ ...m, reward: m.reward * COIN_SCALE }));
const MISSION_BY_ID = Object.fromEntries(MISSION_DEFS.map((m) => [m.id, m]));

function missionIdsFor(dateKey) {
  const rng = mulberry32(hashStr(dateKey + ':missions'));
  const picked = shuffle(MISSION_DEFS.map((m) => m.id), rng).slice(0, 3);
  return MISSION_DEFS.map((m) => m.id).filter((id) => picked.includes(id));
}

function ensureMissions(save, now) {
  const today = todayKey(now);
  const m = save.missions;
  if (!isObj(m) || m.date !== today || !Array.isArray(m.ids) || m.ids.length !== 3 || !m.ids.every((id) => hasOwn(MISSION_BY_ID, id))
    || !isObj(m.prog) || !Array.isArray(m.claimed)) {
    save.missions = { date: today, ids: missionIdsFor(today), prog: {}, claimed: [] };
  }
  return save.missions;
}

function track(save, id, n, now) {
  const m = ensureMissions(save, now);
  if (!m.ids.includes(id)) return;
  const def = MISSION_BY_ID[id];
  m.prog[id] = Math.min(def.target, (m.prog[id] | 0) + n);
}

/** Today's 3 missions (rolls over to a new set when the local date changes). */
export function missionsToday(save, now) {
  const m = ensureMissions(save, now);
  return m.ids.map((id) => {
    const def = MISSION_BY_ID[id];
    const prog = Math.min(def.target, m.prog[id] | 0);
    return { id, text: def.text, target: def.target, prog, reward: def.reward, done: prog >= def.target, claimed: m.claimed.includes(id) };
  });
}

export function claimMission(save, id, now) {
  const m = ensureMissions(save, now);
  const item = missionsToday(save, now).find((x) => x.id === id);
  if (!item) return { ok: false, reward: 0, reason: '오늘의 미션이 아니에요' };
  if (item.claimed) return { ok: false, reward: 0, reason: '이미 받았어요' };
  if (!item.done) return { ok: false, reward: 0, reason: '아직 완료하지 않았어요' };
  m.claimed.push(id);
  earn(save, item.reward);
  const tickets = TK.claimed(save, TK.T.mission, 'm', now);
  return { ok: true, reward: item.reward, ...(tickets ? { tickets } : {}) };
}

// ---------------------------------------------------------------------------
// Achievements (claim once; done-ness computed from best/history/stats/도감)
// A def pays `reward` coins, or (DEC-0014, the 베스트 VII goals from 97 on) `rewardItems` { mom?, pick? }
// (MOM 티켓 / 카드 선택권 into save.inv) and a `rewardTitle` (a 칭호 into save.titles). Every row of
// achievementList (and bestXIGoals) carries the same reward fields - reward (coins, 0 for none),
// rewardItems { mom, pick }, rewardTitle ('' for none) - and rewardText, the Korean line to show
// ("+300 코인", "MOM 티켓 2장", "카드 선택권 3장 · 칭호 정점의 감독").
// ---------------------------------------------------------------------------

export const ACHIEVEMENT_DEFS = [
  { id: 'first', text: '첫 드래프트 완료', target: 1, reward: 100 },
  { id: 'r82', text: '팀 평점 82 달성', target: 82, reward: 200 },
  { id: 'r86', text: '팀 평점 86 달성', target: 86, reward: 500 },
  { id: 'r90', text: '팀 평점 90 달성', target: 90, reward: 1000 },
  { id: 'chem100', text: '케미 100 달성', target: 100, reward: 500 },
  { id: 'alb30', text: '도감 30장', target: 30, reward: 200 },
  { id: 'alb60', text: '도감 60장', target: 60, reward: 500 },
  { id: 'albAll', text: '도감 완성', target: DB.total, reward: 1500 },
  { id: 'mom4', text: `MOM 카드 ${MOM_CARD_IDS.length}장 모두 수집`, target: MOM_CARD_IDS.length, reward: 800 },
  { id: 'squad7', text: '한 스쿼드 7장 모두 수집', target: 7, reward: 300 },
  // 별 도감 (2026-12-22): the cards of the 도감 are found in days, their stars take months (84 cards x 5). Items, like the
  // upper 베스트 VII goals; the last one leaves a 칭호
  { id: 'st100', text: '도감 별 100개', target: 100, rewardItems: { mom: 1 } },
  { id: 'st200', text: '도감 별 200개', target: 200, rewardItems: { pick: 1 } },
  { id: 'st300', text: '도감 별 300개', target: 300, rewardItems: { pick: 2 } },
  { id: 'st360', text: '도감 별 360개', target: 360, rewardItems: { pick: 3 } },
  { id: 'stAll', text: `도감 별 ${DB.total * ENH_MAX}개 모두`, target: DB.total * ENH_MAX, rewardItems: { pick: 5 }, rewardTitle: '별 도감 박사' },
  // 토너먼트 우승 (the 9경기's 드림팀으로 우승 until 2026-12-19: the same id, so an old claim stays claimed)
  { id: 'cupWin', text: '토너먼트 우승', target: 1, reward: 300 },
  // 경기장 리그 (DEC-0016): the first win and the highest league reached (save.league.peak)
  { id: 'lgWin', text: '경기장 첫 승', target: 1, reward: 100 },
  { id: 'lgReg', text: '주전 리그 승격', target: 2, reward: 300 },
  { id: 'lgAce', text: '에이스 리그 승격', target: 3, reward: 1000 },
  { id: 'lgStar', text: '스타 리그 승격', target: 4, reward: 3000 },
  { id: 'lgLeg', text: '레전드 리그 승격', target: 5, reward: 10000 },
  // 베스트 VII milestones (SPEC 3.12b): from the CURRENT 베스트 VII team rating (bestXIView)
  { id: 'bx85', text: '베스트 VII 평점 85 달성', target: 85, reward: 300 },
  { id: 'bx90', text: '베스트 VII 평점 90 달성', target: 90, reward: 800 },
  { id: 'bx95', text: '베스트 VII 평점 95 달성', target: 95, reward: 2000 },
  // ... up to the peak (DEC-0014, 2026-12-18): items, not coins (coins already pile up), and a title at 119
  { id: 'bx97', text: '베스트 VII 평점 97 달성', target: 97, rewardItems: { mom: 1 } },
  { id: 'bx100', text: '베스트 VII 평점 100 달성', target: 100, rewardItems: { mom: 2 } },
  { id: 'bx105', text: '베스트 VII 평점 105 달성', target: 105, rewardItems: { pick: 1 } },
  { id: 'bx110', text: '베스트 VII 평점 110 달성', target: 110, rewardItems: { mom: 3 } },
  { id: 'bx115', text: '베스트 VII 평점 115 달성', target: 115, rewardItems: { pick: 2 } },
  // the last goal was 119 until 2026-12-20: with the stars on one copy only (DEC-0018) the strongest 베스트 VII is 117,
  // and the user chose "117로 낮추기". The id stays bx119, so a claim in an older save is still this goal's.
  { id: 'bx119', text: '베스트 VII 평점 117 달성', target: 117, rewardItems: { pick: 3 }, rewardTitle: '정점의 감독' },
].map((d) => (d.reward ? { ...d, reward: d.reward * COIN_SCALE } : d));

/** The reward fields of a def: { reward (coins), rewardItems: { mom, pick }, rewardTitle, rewardText }. */
function rewardOf(def) {
  const n = (x) => (Number.isInteger(x) && x > 0 ? x : 0);
  const items = isObj(def.rewardItems) ? def.rewardItems : {};
  const out = {
    reward: n(def.reward),
    rewardItems: { mom: n(items.mom), pick: n(items.pick) },
    rewardTitle: typeof def.rewardTitle === 'string' ? def.rewardTitle : '',
  };
  const parts = [];
  if (out.reward) parts.push(`+${fmtKo(out.reward)} 코인`);
  if (out.rewardItems.mom) parts.push(`MOM 티켓 ${out.rewardItems.mom}장`);
  if (out.rewardItems.pick) parts.push(`카드 선택권 ${out.rewardItems.pick}장`);
  if (out.rewardTitle) parts.push(`칭호 ${out.rewardTitle}`);
  out.rewardText = parts.join(' · ');
  return out;
}

/** Every 칭호 an achievement can give (save.titles holds only these). */
const TITLE_NAMES = ACHIEVEMENT_DEFS.map((a) => a.rewardTitle).filter((t) => typeof t === 'string' && t);

/**
 * 칭호 (the user's "칭호 시스템 활성화 시키기", 2026-12-21). Until then the only one was the last 베스트 VII goal's,
 * which next to nobody reaches. Now these achievements leave one each, from the lowest to the highest. A title is
 * had once its achievement's reward was taken (save.ach.claimed) or it is in save.titles (a reward title, DEC-0014),
 * so a player who took those rewards before has them at once. The names are the game's own.
 */
export const TITLE_DEFS = [
  { name: '새내기 감독', ach: 'first' },
  { name: '수집가', ach: 'alb30' },
  { name: '케미 장인', ach: 'chem100' },
  { name: '우승 감독', ach: 'cupWin' },
  { name: '주전 감독', ach: 'lgReg' },
  { name: '에이스 감독', ach: 'lgAce' },
  { name: 'MOM 수집가', ach: 'mom4' },
  { name: '도감 박사', ach: 'albAll' },
  // 감독 수첩 (goal-data.js COUNT_ROWS; 'lab' and 'fm' alone: all four): had as long as the count stands there, and a count
  // never gets smaller. Like the season's they are read from the save and not stored, so an older build cannot drop them
  { name: '도전하는 감독', goal: 'week', n: 8 },
  { name: '직접 뛰는 감독', goal: 'hard', n: 20 },
  { name: '스타 감독', ach: 'lgStar' },
  ...LABS.map((l) => ({ name: `${l.mark} 연구실 감독`, goal: `lab-${l.code}`, n: 200 })),
  { name: '전술가', goal: 'fm', n: 200 },
  { name: '레전드 감독', ach: 'lgLeg' },
  { name: '만능 감독', goal: 'task', n: 12 },
  { name: '연구실 총감독', goal: 'lab', n: 200 },
  { name: '원정 감독', goal: 'ground', n: 52 },
  { name: '우승 수집가', goal: 'cup', n: 17 },
  // 레전드 시즌 (league-data.js SEASON): had for good once the season rank was reached (save.league.sn.best)
  { name: '골드 시즌 감독', season: 3 },
  { name: '다이아 시즌 감독', season: 4 },
  { name: '챔피언 시즌 감독', season: 5 },
  { name: '별 도감 박사', ach: 'stAll' },
  { name: '정점의 감독', ach: 'bx119' },
];
/** save.social.title for "no title shown". */
export const TITLE_NONE = '-';

/** The 칭호 an achievement leaves ('' for none). */
export function achTitle(id) {
  const d = TITLE_DEFS.find((t) => t.ach === id);
  return d ? d.name : '';
}

/** The 칭호 the player has, from the lowest to the highest. */
export function titlesOf(save) {
  if (!isObj(save)) return [];
  const have = list(get(save, 'titles'));
  const ach = get(save, 'ach');
  const claimed = list(isObj(ach) ? get(ach, 'claimed') : null);
  const sn = get(get(save, 'league'), 'sn');
  const season = isObj(sn) ? int(get(sn, 'best'), 0, 0, SEASON.ranks.length) : 0;
  const goals = get(save, 'goals');
  return TITLE_DEFS.filter((t) => have.includes(t.name) || (t.ach ? claimed.includes(t.ach) : t.goal ? goalValue(goals, t.goal) >= t.n : season >= t.season)).map((t) => t.name);
}

/** What the player chose to wear: a title, TITLE_NONE, or '' (the best one they have). */
export function titleChoice(save) {
  const so = isObj(save) ? get(save, 'social') : null;
  const c = isObj(so) ? get(so, 'title') : '';
  return c === TITLE_NONE || isTitle(c) ? c : '';
}

/** The 칭호 the player wears: the chosen one (when they have it), else the best one they have, or ''. */
export function titleOf(save) {
  const mine = titlesOf(save);
  const c = titleChoice(save);
  if (c === TITLE_NONE) return '';
  if (c && mine.includes(c)) return c;
  return mine.length ? mine[mine.length - 1] : '';
}

/** What a title asks for, in words. */
function titleHow(t) {
  if (t.season) return `레전드 시즌 · ${SEASON.ranks[t.season - 1].name} 달성`;
  if (t.ach) { const a = ACHIEVEMENT_DEFS.find((x) => x.id === t.ach); return a ? `업적 · ${a.text}` : ''; }
  const all = { lab: '네 연구실 모두', fm: '네 포메이션 모두' }[t.goal], row = COUNT_ROWS.find((r) => r.id === t.goal || r.group === t.goal);
  return `감독 수첩 · ${all || row.name} ${fmtKo(t.n)}${row.unit}`;
}

/** Every 칭호 for the chooser: [{ name, how (its achievement's text, the season rank or the row of the 감독 수첩), have, on (worn now) }], lowest first. */
export function titleList(save) {
  const mine = titlesOf(save);
  const on = titleOf(save);
  return TITLE_DEFS.map((t) => ({ name: t.name, how: titleHow(t), have: mine.includes(t.name), on: t.name === on }));
}

/**
 * Chooses the 칭호 to wear: a title the player has, TITLE_NONE (none shown) or '' (the best one, as before).
 * { ok: true, title (worn now) } | { ok: false, reason }.
 */
export function setTitle(save, name) {
  if (!isObj(save)) return { ok: false, reason: '저장 데이터가 없어요' };
  const so = socialOf(save);
  if (name === '' || name === null || name === undefined) delete so.title;
  else if (name === TITLE_NONE) so.title = TITLE_NONE;
  else if (titlesOf(save).includes(name)) so.title = name;
  else return { ok: false, reason: '아직 얻지 못한 칭호예요' };
  return { ok: true, title: titleOf(save) };
}

/** Whether `id` is one of the 28 persons on the cards. */
const PERSONS = new Set(Object.values(DB.byId).map((c) => c.person));
const isPerson = (id) => typeof id === 'string' && PERSONS.has(id);

/** The 대표 선수: the strongest card of the 베스트 VII with its stars, { card, slot, ovr, level }, or null before the first draft. */
export function starCard(save) {
  const v = bestXIView(save);
  let best = null;
  (v ? v.slots : []).forEach((id, slot) => {
    const card = cardOf(id), ovr = card ? enhancedOvr(save, id) : 0;
    if (card && (!best || ovr > best.ovr)) best = { card, slot, ovr, level: enhLevel(save, id) };
  });
  return best;
}

/** The persons I have a card of, each with the strongest one: [{ person, card, ovr }], best first. */
export function facesOf(save) {
  const by = new Map();
  for (const id of ownedIds(save)) {
    const card = cardOf(id), ovr = card ? enhancedOvr(save, id) : 0;
    if (card && (!by.has(card.person) || ovr > by.get(card.person).ovr)) by.set(card.person, { person: card.person, card, ovr });
  }
  return [...by.values()].sort((a, b) => b.ovr - a.ovr || (a.person < b.person ? -1 : 1));
}

/** Who is chosen for my round picture ('' = the 대표 선수, whoever that is). */
export function faceChoice(save) {
  const c = isObj(save) && isObj(save.social) ? get(save.social, 'face') : '';
  return isPerson(c) ? c : '';
}

/** The card whose player stands in my round picture: the chosen person's (while I have a card of them), else the 대표 선수; null without both. */
export function faceCard(save) {
  const c = faceChoice(save), mine = c ? facesOf(save).find((f) => f.person === c) : null, star = mine ? null : starCard(save);
  return mine ? mine.card : star ? star.card : null;
}

/** Chooses the player of my round picture: a person I have a card of, or '' for the 대표 선수. { ok } | { ok: false, reason }. */
export function setFace(save, person) {
  if (!isObj(save)) return { ok: false, reason: '저장 데이터가 없어요' };
  if (!person) { delete socialOf(save).face; return { ok: true }; }
  if (!facesOf(save).some((f) => f.person === person)) return { ok: false, reason: '아직 도감에 없는 선수예요' };
  socialOf(save).face = person;
  return { ok: true };
}

function achievementProgress(save) {
  const hist = Array.isArray(save.history) ? save.history : [];
  const bestRating = Math.max(save.best ? save.best.rating : 0, ...hist.map((h) => h.rating | 0), 0);
  const bestChem = Math.max(save.stats.bestChem | 0, save.best ? save.best.chem | 0 : 0, ...hist.map((h) => h.chem | 0), 0);
  const drafts = Math.max(save.stats.drafts | 0, hist.length, save.best ? 1 : 0);
  const owned = ownedCount(save);
  const moms = MOM_CARD_IDS.filter((id) => isOwned(save, id)).length;
  const stars = totalStars(save);
  const squadMax = Math.max(0, ...SQUADS.map((s) => squadOwnedCount(save, s.id)));
  // an official cup won by a team still on record counts too (stats.cupWins is the main source)
  const wonOnRecord = [save.best, ...hist].some((h) => isObj(h) && isObj(h.cup) && h.cup.place === 1) ? 1 : 0;
  // 경기장 리그: tournaments won, matches won and the highest league reached (save.league)
  const lg = isObj(save.league) ? save.league : null;
  const lgStat = lg && isObj(lg.stat) ? lg.stat : {};
  const lgPeak = lg ? Math.max(1, Math.min(5, Math.trunc(Number(lg.peak)) || 1)) : 1;
  const lgWins = Math.max(0, Math.trunc(Number(lgStat.w)) || 0);
  const cupWins = Math.max(save.stats.cupWins | 0, wonOnRecord, Math.max(0, Math.trunc(Number(lgStat.cw)) || 0));
  let bxRating = 0;
  try {
    const bx = bestXIView(save);
    bxRating = bx ? bx.stats.rating : 0;
  } catch { bxRating = 0; }
  const prog = {
    first: drafts, r82: bestRating, r86: bestRating, r90: bestRating, chem100: bestChem,
    alb30: owned, alb60: owned, albAll: owned, mom4: moms, squad7: squadMax, cupWin: cupWins,
    st100: stars, st200: stars, st300: stars, st360: stars, stAll: stars,
    lgWin: lgWins, lgReg: lgPeak, lgAce: lgPeak, lgStar: lgPeak, lgLeg: lgPeak,
  };
  for (const id of BEST_XI_GOAL_IDS) prog[id] = bxRating; // the 베스트 VII goals, 강화 included
  return prog;
}

/**
 * Every achievement in ACHIEVEMENT_DEFS order: [{ id, text, target, prog, reward, rewardItems: { mom, pick },
 * rewardTitle, rewardText, done, claimed }] (reward = coins, 0 for an item reward; see the section comment).
 */
export function achievementList(save) {
  const prog = achievementProgress(save);
  const claimed = isObj(save.ach) && Array.isArray(save.ach.claimed) ? save.ach.claimed : [];
  return ACHIEVEMENT_DEFS.map((a) => {
    const p = Math.min(a.target, prog[a.id] | 0);
    return { id: a.id, text: a.text, target: a.target, prog: p, ...rewardOf(a), done: p >= a.target, claimed: claimed.includes(a.id) };
  });
}

/**
 * Claims a reached achievement once and applies its reward: the coins (earned, stats.coinsEarned too), the
 * items into save.inv (mom / pick), the title into save.titles.
 * { ok: true, reward, rewardItems, rewardTitle, rewardText } | { ok: false, reward: 0, reason }:
 * '없는 업적이에요' · '이미 받았어요' · '아직 달성하지 않았어요' (nothing changes).
 */
export function claimAchievement(save, id) {
  const item = achievementList(save).find((a) => a.id === id);
  if (!item) return { ok: false, reward: 0, reason: '없는 업적이에요' };
  if (item.claimed) return { ok: false, reward: 0, reason: '이미 받았어요' };
  if (!item.done) return { ok: false, reward: 0, reason: '아직 달성하지 않았어요' };
  if (!isObj(save.ach) || !Array.isArray(save.ach.claimed)) save.ach = { claimed: [] };
  save.ach.claimed.push(id);
  if (item.reward) earn(save, item.reward);
  for (const key of ['mom', 'pick']) if (item.rewardItems[key]) invAdd(save, key, item.rewardItems[key]);
  if (item.rewardTitle) {
    if (!Array.isArray(save.titles)) save.titles = [];
    if (!save.titles.includes(item.rewardTitle)) save.titles.push(item.rewardTitle);
  }
  if (NOTE_GOALS.includes(id)) writeNote(save);
  return { ok: true, reward: item.reward, rewardItems: { ...item.rewardItems }, rewardTitle: item.rewardTitle, rewardText: item.rewardText };
}

/**
 * 경기장 리그 (league.js calls it once per match that counts, booked by then): today's missions st1 (a match played) and
 * sw1 (a match won), the save's note, and with `m` = { kind, id, formation, ids, gf, drafted, champion } the goals of the week
 * and of months. Returns what the match reached there (noteGoals), [] without anything.
 */
export function noteLeagueMatch(save, won, now, m = null) {
  if (!save || typeof save !== 'object') return [];
  try {
    track(save, 'st1', 1, now);
    if (won === true) track(save, 'sw1', 1, now);
    writeNote(save);
  } catch { /* missions must never break a match */ }
  return m ? noteGoals(save, { ...m, k: 'match', won: won === true, ...teamLabs(m.ids) }, now) : [];
}

// ---------------------------------------------------------------------------
// 감독 수첩 and 이번 주 도전 (2026-12-23): goal-data.js says what counts and how it is kept, goal-rules.js reads it for the
// screens. Honours, and one MOM 티켓 for a finished week.
// ---------------------------------------------------------------------------

function goalsOf(save) {
  const g = save.goals;
  if (!isObj(g) || ![g.lab, g.fm, g.gr, g.cup, get(g.hand, 'w')].every(isObj) || typeof g.hand.last !== 'string') save.goals = normalizeGoals(g) || newGoals();
  return save.goals;
}

/** The lab with LAB_MEN or more of a team's seven ('' for none) and how many labs are in it. */
function teamLabs(ids) {
  const n = {};
  for (const id of list(ids)) { const c = cardOf(id); if (c) n[c.lab] = (n[c.lab] | 0) + 1; }
  return { lab: Object.keys(n).find((k) => n[k] >= LAB_MEN) || '', labs: Object.keys(n).length };
}

/** From so many of a lab's 21 cards on a 베스트 VII with four of its players is no weak one. */
const LAB_CARDS = 8;
/** What the goals of a week are chosen by (goal-data.js WEEK_DEFS fits), so that nobody is asked for what is out of reach. */
function whoPlays(save) {
  const g = goalsOf(save), league = isObj(save.league) ? save.league : {}, stat = get(league, 'stat');
  const mine = ownedIds(save), cards = (lab) => mine.filter((id) => cardOf(id).lab === lab).length;
  const lv = int(get(league, 'lv'), 1, 1, LEAGUES.length), count = (o, k) => int(get(o, k), 0, 0, MAX);
  let rating = 0;
  try { rating = bestXIView(save).stats.rating; } catch { /* no 베스트 VII yet */ }
  return {
    lv, wins: count(stat, 'w'), cups: count(stat, 'cw'), drafts: count(save.stats, 'drafts'),
    ratings: list(save.history).map((h) => toNum(get(h, 'rating'))),
    usual: [get(save.settings, 'formation'), get(save.bestXI, 'formation')],
    fm: g.fm, lab: g.lab, canLab: LABS.map((l) => l.code).filter((l) => cards(l) >= LAB_CARDS),
    stars: mine.filter((id) => enhanceInfo(save, id).can).length,
    newGround: GOAL_GROUNDS.some((d) => !d.special && d.lv <= lv && d.bx <= rating && !g.gr[d.id]),
    hand: g.hand.last.length, handWins: count(g.hand.w, 'easy') + count(g.hand.w, 'normal') + count(g.hand.w, 'hard'),
    midWins: count(g.hand.w, 'normal'), hardWins: count(g.hand.w, 'hard'),
  };
}

/** The most important news first. */
const NEWS = ['title', 'set', 'step', 'week', 'task', 'stamp'];
/**
 * Books an event for the goals (goal-data.js) and says what it reached, for the screen that shows the event, the best first:
 * [{ kind: 'title' | 'set' | 'step' | 'week' | 'task' | 'stamp', id, text }]. A goal must never break a match: [] then.
 */
function noteGoals(save, ev, now) {
  const out = [], tell = (kind, id, text) => out.push({ kind, id, text });
  try {
    const g = goalsOf(save), had = titlesOf(save), was = COUNT_ROWS.map((r) => stepOf(r, goalValue(g, r.id)));
    const week = turnWeek(g, now, () => whoPlays(save));
    const stamps = () => stampsOf(g, ev.id).filter((s) => s.have);
    const before = ev.k === 'match' ? stamps() : [];
    ev.first = (ev.kind === 's' || ev.kind === 'x') && !before.length;
    for (const g of countWeek(week, ev, now)) tell('week', g.id, g.text);
    if (out.length && week.end !== null) tell('set', 'week', '이번 주 도전 달성');
    if (ev.k === 'match' && ev.won) {
      countWin(g, ev);
      if (stamps().length > before.length) tell('stamp', ev.id, ev.champion && ev.kind === 'c' ? `${LAB[ev.lab].mark} 연구실로 우승` : `${FORMATIONS[ev.formation].name}로 첫 승`);
    }
    if (ev.k === 'hand' && ev.level) for (const t of countHand(g, ev.level, ev)) tell('task', t.id, `연습 과제 · ${t.text}`);   // (its 보통 and 어려움 are those of 연습, not of a stadium)
    COUNT_ROWS.forEach((r, i) => { const s = stepOf(r, goalValue(g, r.id)); if (s > was[i]) tell('step', r.id, `${r.name} ${fmtKo(r.steps[s - 1])}${r.unit}`); });
    for (const t of titlesOf(save)) if (!had.includes(t)) tell('title', t, `칭호 ${t}`);
    writeNote(save);
  } catch { return []; }
  return out.sort((a, b) => NEWS.indexOf(a.kind) - NEWS.indexOf(b.kind));
}

/**
 * A match by hand that was played to its end (goal-rules.js noteHand makes `r` from what live.js gets): counted for the 감독 수첩 and the
 * week, nothing else changes. Returns what it reached, as noteGoals.
 */
export function noteHandMatch(save, r, now) {
  return isObj(save) && isObj(r) ? noteGoals(save, { ...r, k: 'hand' }, now) : [];
}

/** The set of the week as it stands in the save, made or turned over when it is time. For the screens: goal-rules.js weekStatus. */
export function weekSet(save, now) {
  return turnWeek(goalsOf(save), now, () => whoPlays(save));
}

/**
 * Takes the ticket of a finished set, once: { ok: true, reward: 0, rewardItems, rewardTitle, rewardText, n (sets finished) } as
 * claimAchievement | { ok: false, reward: 0, reason }.
 */
export function claimWeek(save, now) {
  if (!isObj(save)) return { ok: false, reward: 0, reason: '저장 데이터가 없어요' };
  const w = weekSet(save, now);
  if (w.got) return { ok: false, reward: 0, reason: '이미 받았어요' };
  if (w.end === null) return { ok: false, reward: 0, reason: '아직 달성하지 않았어요' };
  const had = titlesOf(save);
  w.got = true;
  w.n += 1;
  for (const [key, n] of Object.entries(WEEK_REWARD)) invAdd(save, key, n);
  const tickets = TK.claimed(save, TK.T.week, 'w', now);
  writeNote(save);
  return { ok: true, ...rewardOf({ rewardItems: WEEK_REWARD, rewardTitle: titlesOf(save).find((t) => !had.includes(t)) }), n: w.n, ...(tickets ? { tickets } : {}) };
}

/** Things to claim now: { daily (0|1), missions, achievements, week (0|1), total }. */
export function claimableBreakdown(save, now) {
  const daily = dailyStatus(save, now).canClaim ? 1 : 0;
  const missions = missionsToday(save, now).filter((m) => m.done && !m.claimed).length;
  const achievements = achievementList(save).filter((a) => a.done && !a.claimed).length;
  const w = weekSet(save, now), week = w.end !== null && !w.got ? 1 : 0;
  return { daily, missions, achievements, week, total: daily + missions + achievements + week };
}

/** Daily reward (if claimable) + finished unclaimed missions + achievements + the week's ticket. */
export function claimableCount(save, now) {
  return claimableBreakdown(save, now).total;
}

// ---------------------------------------------------------------------------
// Codes (SPEC 3.16) - trimmed, case-insensitive, once each
// ---------------------------------------------------------------------------

const CODES = {
  LABCUP: { apply: (s) => earn(s, 500 * COIN_SCALE), msg: `코인 ${(500 * COIN_SCALE).toLocaleString('ko-KR')}개를 받았어요` },
  HATTRICK: { apply: (s) => { s.inv.reroll += 3; }, msg: '리롤 티켓 3장을 받았어요' },
  MOM: { apply: (s) => { s.inv.mom += 1; }, msg: 'MOM 티켓 1장을 받았어요' },
};

export function redeemCode(save, code) {
  const key = String(code == null ? '' : code).trim().toUpperCase();
  if (!key) return { ok: false, msg: '코드를 입력해 주세요' };
  if (!hasOwn(CODES, key)) return { ok: false, msg: '없는 코드예요' };
  if (save.codes.includes(key)) return { ok: false, msg: '이미 사용한 코드예요' };
  save.codes.push(key);
  CODES[key].apply(save);
  return { ok: true, msg: CODES[key].msg };
}

// ---------------------------------------------------------------------------
// Odds (SPEC 3.17) - exact per-card tier probability from the DB
// ---------------------------------------------------------------------------

/**
 * Exact inclusion probability of each card when `k` cards are drawn from `ids` by weighted
 * successive sampling without replacement (the draw drawCards does). Enumerates every ordered
 * draw: at most 7·6·5·4 = 840 paths per squad.
 */
function inclusionProbs(ids, k) {
  const pi = Object.fromEntries(ids.map((id) => [id, 0]));
  const rec = (pool, left, p) => {
    if (left <= 0 || !pool.length) return;
    const total = pool.reduce((s, id) => s + spinWeight(id), 0);
    for (let i = 0; i < pool.length; i++) {
      const q = (p * spinWeight(pool[i])) / total;
      pi[pool[i]] += q;
      rec(pool.slice(0, i).concat(pool.slice(i + 1)), left - 1, q);
    }
  };
  rec(ids, k, 1);
  return pi;
}

/**
 * 'base' | 'charm' | 'mom' | 'momRest' -> [{ tier, name, p (0..1), pct (one decimal %) }] rook -> leg.
 * 'momCard' and 'momRest' (2026-12-21, the user's "루키 MOM이 없어서 다른 높은 등급이 저것보다 훨씬 자주 나오는 문제"):
 * the grade of the MOM card a MOM 티켓 spin always shows (the squads by momWeights), and the grades of the three
 * cards beside it. 'mom' mixes the four cards, which reads as if the ticket gave a 루키 half the time.
 * Per-card grade odds of a spin (SPEC 3.17): squad weights × the exact chance each card of the
 * squad is among the 4 shown (weighted by grade, see drawCards). Ignores the rare fit-guarantee swap.
 */
export function oddsTable(mode = 'base', luck = 1) {
  return withLuck(luck, () => oddsTableNow(mode));
}
function oddsTableNow(mode) {
  let squads = SQUADS;
  let weights = SQUADS.map(() => 1);
  if (mode === 'charm') weights = CHARM_WEIGHTS.slice();
  else if (mode === 'mom' || mode === 'momRest' || mode === 'momCard') { squads = MOM_SQUADS; weights = momWeights(MOM_SQUADS); }
  const W = weights.reduce((a, b) => a + b, 0);
  const acc = Object.fromEntries(TIERS.map((t) => [t.id, 0]));
  squads.forEach((s, i) => {
    const w = weights[i] / W;
    const shown = Math.min(4, s.cardIds.length);
    const momId = mode === 'mom' || mode === 'momRest' || mode === 'momCard' ? s.cardIds.find((id) => DB.byId[id].mom) : null;
    let pi;
    if (momId && mode === 'momCard') { acc[DB.byId[momId].tier] += w; return; }
    if (momId && mode === 'momRest') {
      // only the three cards beside the MOM card
      pi = inclusionProbs(s.cardIds.filter((id) => id !== momId), shown - 1);
      for (const [id, p] of Object.entries(pi)) acc[DB.byId[id].tier] += (w * p) / (shown - 1);
      return;
    }
    if (momId) {
      // The MOM card is always one of the 4 shown cards; the other 3 come from the remaining 6.
      pi = inclusionProbs(s.cardIds.filter((id) => id !== momId), shown - 1);
      pi[momId] = 1;
    } else {
      pi = inclusionProbs(s.cardIds, shown);
    }
    for (const [id, p] of Object.entries(pi)) acc[DB.byId[id].tier] += (w * p) / shown;
  });
  return TIERS.map((t) => ({ tier: t.id, name: t.name, p: acc[t.id], pct: Math.round(acc[t.id] * 1000) / 10 }));
}

// ---------------------------------------------------------------------------
// 도감 best 7 (SPEC 3.13)
// ---------------------------------------------------------------------------

/** Greedy best team from owned cards: scarcest slots first, highest OVR that fits, no person twice. */
export function albumBestTeam(save, formationId = '321') {
  const formation = formationOf(formationId) || '321';
  const f = FORMATIONS[formation];
  const owned = ownedIds(save).map(cardOf);
  const personsByPos = {};
  for (const c of owned) {
    if (!personsByPos[c.pos]) personsByPos[c.pos] = new Set();
    personsByPos[c.pos].add(c.person);
  }
  const scarcity = (i) => (personsByPos[f.slots[i].pos] ? personsByPos[f.slots[i].pos].size : 0);
  const order = f.slots.map((_, i) => i).sort((a, b) => scarcity(a) - scarcity(b) || a - b);
  const byOvr = owned.slice().sort((a, b) => b.ovr - a.ovr);
  const used = new Set();
  const slots = Array(7).fill(null);
  for (const i of order) {
    const c = byOvr.find((x) => x.pos === f.slots[i].pos && !used.has(x.person));
    if (c) {
      slots[i] = c.id;
      used.add(c.person);
    }
  }
  const ts = teamStats(formation, slots);
  return {
    formation, slots, rating: ts.rating, avg: Math.round(ts.avg * 10) / 10, chem: ts.chem,
    chemBonus: ts.chemBonus, filled: ts.filled, complete: ts.filled === 7, links: ts.links,
  };
}

// ---------------------------------------------------------------------------
// Backup codes: 'LDT1.' + base64url(utf-8 JSON)
// ---------------------------------------------------------------------------

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const B64_LOOKUP = Object.fromEntries([...B64].map((ch, i) => [ch, i]));

function bytesToB64url(bytes) {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const n = (bytes[i] << 16) | ((i + 1 < bytes.length ? bytes[i + 1] : 0) << 8) | (i + 2 < bytes.length ? bytes[i + 2] : 0);
    out += B64[(n >> 18) & 63] + B64[(n >> 12) & 63];
    if (i + 1 < bytes.length) out += B64[(n >> 6) & 63];
    if (i + 2 < bytes.length) out += B64[n & 63];
  }
  return out;
}

function b64urlToBytes(str) {
  const clean = str.replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
  if (clean.length % 4 === 1) throw new Error('bad base64');
  const out = [];
  let buf = 0;
  let bits = 0;
  for (const ch of clean) {
    const v = B64_LOOKUP[ch];
    if (v === undefined) throw new Error('bad base64');
    buf = ((buf << 6) | v) & 0xffffff;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out.push((buf >> bits) & 255);
    }
  }
  return Uint8Array.from(out);
}

/** The save as every place outside the running game keeps it (store.js, a backup code): migrate reads the same save from it. */
export function storedSave(save) {
  return isObj(save) && isObj(save.league) ? { ...save, league: storedLeague(save.league) } : save;
}

export function exportCode(save) {
  return 'LDT1.' + bytesToB64url(new TextEncoder().encode(JSON.stringify(storedSave(save))));
}

/** Save from a backup code, or null (never throws). */
export function importCode(str) {
  try {
    if (typeof str !== 'string') return null;
    const s = str.replace(/\s+/g, '');
    if (s.slice(0, 5).toUpperCase() !== 'LDT1.') return null;
    const json = new TextDecoder('utf-8', { fatal: true }).decode(b64urlToBytes(s.slice(5)));
    return migrate(JSON.parse(json));
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// migrate: coerce / validate every field of a stored save. Never throws.
// ---------------------------------------------------------------------------

function formationOf(x) {
  const id = typeof x === 'string' || typeof x === 'number' ? String(x) : '';
  return hasOwn(FORMATIONS, id) && FORMATION_IDS.includes(id) ? id : null;
}

/**
 * 7 valid card ids - else null. Used for finished teams (best, history, lastResult): those are
 * records, so a card no longer has to fit its slot - positions in data.js can be corrected later
 * (they were on 2026-12-17) and old records must survive that. Repeated cards are fine (SPEC 3.6).
 * A draft in progress (migrateCurrent) still requires every placed card to fit.
 */
function validTeam(formation, rawIds) {
  const f = FORMATIONS[formation];
  const ids = list(rawIds);
  if (!f || ids.length !== 7) return null;
  const out = [];
  for (let i = 0; i < 7; i++) {
    const c = cardOf(ids[i]);
    if (!c) return null;
    out.push(c.id);
  }
  return out;
}

/**
 * The official 9경기 시뮬레이션 stored on a finished team (SPEC 3.19 / 4.4):
 * { seed: uint32, replaced: lab code, place: 1-4 }, or null when it is not a valid one.
 */
function migrateCup(raw) {
  if (!isObj(raw)) return null;
  const seed = toNum(get(raw, 'seed'));
  const place = toNum(get(raw, 'place'));
  const replaced = get(raw, 'replaced');
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) return null;
  if (!Number.isInteger(place) || place < 1 || place > 4) return null;
  if (typeof replaced !== 'string' || !hasOwn(LAB, replaced)) return null;
  return { seed, replaced, place };
}

function migrateTeamEntry(raw) {
  if (!isObj(raw)) return null;
  const formation = formationOf(get(raw, 'formation'));
  const ids = formation && validTeam(formation, get(raw, 'ids'));
  if (!ids) return null;
  const ts = teamStats(formation, ids);
  const entry = {
    rating: int(get(raw, 'rating'), ts.rating, 0, OVR_MAX),
    avg: dec1(get(raw, 'avg'), Math.round(ts.avg * 10) / 10, 0, OVR_MAX),
    chem: int(get(raw, 'chem'), ts.chem, 0, 100),
    formation, ids,
    at: int(get(raw, 'at'), 0, 0, MAX),
  };
  // history[i].cup / best.cup: present only when valid (sim.cupOfficial adds it last, so a stored
  // save keeps its key order through migrate and backup codes)
  let cup = null;
  try { cup = migrateCup(get(raw, 'cup')); } catch { cup = null; }
  if (cup) entry.cup = cup;
  return entry;
}

function uniqueStrings(rawList, allowed) {
  const out = [];
  for (const x of list(rawList)) {
    if (typeof x !== 'string') continue;
    if (allowed(x) && !out.includes(x)) out.push(x);
  }
  return out;
}

/** Coerces any stored value into a valid Save; null if `raw` is not an object. Never throws. */
export function migrate(raw) {
  try {
    if (!isObj(raw)) return null;
  } catch {
    return null;
  }
  const s = newSave();
  try {
    const note = readNote(raw);
    attempt(() => {
      s.rev = int(get(raw, 'rev'), 0, 0, MAX);
      s.savedAt = int(get(raw, 'savedAt'), 0, 0, MAX);
      s.coins = int(get(raw, 'coins'), START_COINS, 0, 1e9);
    });

    attempt(() => {
      const inv = get(raw, 'inv');
      if (isObj(inv)) {
        s.inv.reroll = int(get(inv, 'reroll'), 0, 0, 99999);
        s.inv.charm = int(get(inv, 'charm'), 0, 0, 99999);
        s.inv.mom = int(get(inv, 'mom'), 0, 0, 99999);
        s.inv.pick = int(get(inv, 'pick'), 0, 0, 99999); // 카드 선택권 (DEC-0014); older saves: 0
      }
    });

    attempt(() => {
      const owned = get(raw, 'owned');
      if (isObj(owned)) {
        for (const k of Object.keys(owned)) {
          if (!SQUAD_IDS.has(k)) continue;
          const n = int(get(owned, k), 0, -1, MAX);
          const mask = n > 0 ? n & 127 : 0;
          if (mask) s.owned[k] = mask;
        }
      }
    });

    attempt(() => {
      // vault (영구 소유, a key of the builds of 2026-12-18 before the 도감 became the permanent
      // collection): same bitmask format, merged into the 도감 - the save keeps no vault key
      const vault = get(raw, 'vault');
      if (isObj(vault)) {
        for (const k of Object.keys(vault)) {
          if (!SQUAD_IDS.has(k)) continue;
          const n = int(get(vault, k), 0, -1, MAX);
          const mask = n > 0 ? n & 127 : 0;
          if (mask) s.owned[k] = ((s.owned[k] | 0) | mask) & 127;
        }
      }
    });

    attempt(() => {
      // copies: { [cardId]: n }, stored key order kept (byte-identical round trips); a count of
      // 1..COPIES_MAX also puts the card in the 도감; 0 / junk counts are dropped (the card then
      // keeps 1 copy below if owned says it is in the 도감)
      const copies = get(raw, 'copies');
      if (!isObj(copies)) return;
      for (const k of Object.keys(copies)) {
        const c = cardOf(k);
        if (!c) continue;
        const n = int(get(copies, k), 0, 0, COPIES_MAX);
        if (n < 1) continue;
        s.copies[c.id] = n;
        s.owned[c.squad] = ((s.owned[c.squad] | 0) | (1 << CARD_IDX[c.id])) & 127;
      }
    });

    attempt(() => {
      // every card in the 도감 has at least 1 copy: an old save's owned (and vault) cards get 1 each
      for (const c of CARDS) if (isOwned(s, c.id) && !hasOwn(s.copies, c.id)) s.copies[c.id] = 1;
    });

    attempt(() => {
      // 강화 stars: { [cardId]: 1..ENH_MAX }, stored key order kept (byte-identical round trips); a
      // level is clamped to 1..ENH_MAX (whole stars); 0 / junk / unknown ids are dropped, and so is the
      // level of a card that is not in the 도감 (stars belong to a card the player holds)
      const enh = get(raw, 'enh');
      if (!isObj(enh)) return;
      for (const k of Object.keys(enh)) {
        const c = cardOf(k);
        if (!c || !isOwned(s, c.id)) continue;
        const n = int(get(enh, k), 0, 0, ENH_MAX);
        if (n >= 1) s.enh[c.id] = n;
      }
    });

    attempt(() => {
      s.newIds = uniqueStrings(get(raw, 'newIds'), (id) => !!cardOf(id) && isOwned(s, id)).slice(0, DB.total);
    });

    attempt(() => {
      const st = get(raw, 'settings');
      if (isObj(st)) {
        s.settings.sound = bool(get(st, 'sound'), true);
        s.settings.fast = bool(get(st, 'fast'), false);
        s.settings.formation = formationOf(get(st, 'formation')) || '321';
        s.settings.music = bool(get(st, 'music'), true);
        s.settings.tutorial = bool(get(st, 'tutorial'), false);
        if (get(st, 'shake') === false) s.settings.shake = false;
        const fav = get(st, 'favLab');   // the 선호 연구실 of the last draft (it was lost with every reload until 2026-12-27)
        if (LABS.some((l) => l.code === fav)) s.settings.favLab = fav;
        setSetting(s, 'plan', get(st, 'plan'));
        setSetting(s, 'level', get(st, 'level'));
        for (const id of LEVEL_PLACES) setGroundLevel(s, id, get(get(st, 'lv'), id));
        const vol = get(st, 'vol');
        for (const { key } of VOLUMES) setSetting(s, 'vol', { [key]: get(vol, key) });
      }
    });

    attempt(() => {
      const st = get(raw, 'stats');
      if (isObj(st)) {
        for (const k of Object.keys(s.stats)) s.stats[k] = int(get(st, k), 0, 0, MAX);
        s.stats.bestChem = Math.min(100, s.stats.bestChem);
      }
    });

    attempt(() => {
      const d = get(raw, 'daily');
      if (isObj(d)) {
        const last = get(d, 'last');
        s.daily.last = typeof last === 'string' && DATE_KEY_RE.test(last) ? last : null;
        s.daily.streak = s.daily.last ? int(get(d, 'streak'), 0, 0, 1e6) : 0;
      }
    });

    attempt(() => {
      const m = get(raw, 'missions');
      if (!isObj(m)) return;
      const date = get(m, 'date');
      const ids = uniqueStrings(get(m, 'ids'), (id) => hasOwn(MISSION_BY_ID, id));
      if (typeof date !== 'string' || !DATE_KEY_RE.test(date) || ids.length !== 3) return;
      const rawProg = get(m, 'prog');
      const prog = {};
      const keys = isObj(rawProg) ? Object.keys(rawProg) : [];
      for (const id of keys) { // keep the stored key order so round trips are byte-identical
        if (!ids.includes(id)) continue;
        const n = int(get(rawProg, id), 0, 0, MISSION_BY_ID[id].target);
        if (n) prog[id] = n;
      }
      const claimed = uniqueStrings(get(m, 'claimed'), (id) => ids.includes(id));
      s.missions = { date, ids, prog, claimed };
    });

    attempt(() => {
      // 오늘의 스카우트 bought on a local date: kept for that date (buyFeatured starts a new list
      // on another date); known card ids only
      const sc = get(raw, 'scout');
      if (!isObj(sc)) return;
      const date = get(sc, 'date');
      if (typeof date !== 'string' || !DATE_KEY_RE.test(date)) return;
      s.scout = { date, ids: uniqueStrings(get(sc, 'ids'), (id) => !!cardOf(id)) };
    });

    // `exch` (DEC-0014's 사본 교환 day count, removed on 2026-12-19) is not read: like every key newSave
    // does not have, an older save's exch is dropped here

    attempt(() => {
      s.ach.claimed = uniqueStrings([...list(get(get(raw, 'ach'), 'claimed')), ...(note ? note.goals : [])], (id) => ACHIEVEMENT_DEFS.some((a) => a.id === id));
    });

    attempt(() => {
      // 선물 already received: known ids only, each once
      s.gifts = uniqueStrings(get(raw, 'gifts'), (id) => GIFTS.some((g) => g.id === id));
    });

    attempt(() => {
      // 칭호 (DEC-0014): known titles only, each once, stored order kept (older saves: [])
      s.titles = uniqueStrings(get(raw, 'titles'), (t) => TITLE_NAMES.includes(t));
    });

    attempt(() => {
      // a claimed achievement always leaves its title (claimAchievement adds both): a missing one is added
      // in achievement order, once - a save written by the game is never changed by this
      for (const a of ACHIEVEMENT_DEFS) {
        const t = rewardOf(a).rewardTitle;
        if (t && s.ach.claimed.includes(a.id) && !s.titles.includes(t)) s.titles.push(t);
      }
    });

    attempt(() => {
      s.codes = uniqueStrings(list(get(raw, 'codes')).map((c) => (typeof c === 'string' ? c.trim().toUpperCase() : c)), (c) => hasOwn(CODES, c));
    });

    attempt(() => {
      s.best = migrateTeamEntry(get(raw, 'best'));
    });

    attempt(() => {
      // 베스트 VII: 7 known cards in a known formation; saves from before it existed start from best
      const b = get(raw, 'bestXI');
      const formation = isObj(b) ? formationOf(get(b, 'formation')) : null;
      const slots = formation ? validTeam(formation, get(b, 'slots')) : null;
      if (formation && slots) {
        s.bestXI = { formation, slots, at: int(get(b, 'at'), 0, 0, MAX) };
        if (get(b, 'auto') === true) s.bestXI.auto = true;   // an automatic lineup (syncBestXI, DEC-0018)
        if (s.bestXI.auto && get(b, 'manual') === true) s.bestXI.manual = true;   // set by hand (swapBestXI)
      } else if (s.best) s.bestXI = { formation: s.best.formation, slots: s.best.ids.slice(), at: s.best.at || 0 };
    });

    attempt(() => {
      s.history = list(get(raw, 'history')).map((h) => {
        try { return migrateTeamEntry(h); } catch { return null; }
      }).filter(Boolean).slice(0, HISTORY_MAX);
    });

    attempt(() => {
      s.current = migrateCurrent(get(raw, 'current'));
      const cur = s.current;
      if (!cur) return;
      // 도감: every card placed in a draft is in the 도감 (pick adds it). A draft saved before picks
      // added copies (no freshIds key) counts each placed card now, once: freshIds is stored from
      // here on, so a later migrate / backup import never counts it again. A newer draft only gets
      // a card that is somehow missing from the 도감.
      const legacy = !Array.isArray(cur.freshIds);
      if (legacy) cur.freshIds = [];
      for (const id of cur.slots) {
        if (id === null || (!legacy && isOwned(s, id))) continue;
        if (addCopy(s, id).isNew && !cur.freshIds.includes(id)) cur.freshIds.push(id);
      }
    });

    attempt(() => {
      s.lastResult = migrateResult(get(raw, 'lastResult'));
    });

    attempt(() => {
      // playtest data (SPEC 3.13b): counters >= 0 (missing -> 0), 5 pack counts, a date key or null
      const m = get(raw, 'metrics');
      if (!isObj(m)) return;
      const out = s.metrics;
      for (const k of METRIC_COUNTS) out[k] = int(get(m, k), 0, 0, MAX);
      const pg = list(get(m, 'packsByGrade'));
      out.packsByGrade = out.packsByGrade.map((_, i) => int(pg[i], 0, 0, MAX));
      const last = get(m, 'lastDay');
      out.lastDay = typeof last === 'string' && DATE_KEY_RE.test(last) ? last : null;
      // parts never exceed their whole (a hand-edited save could say so)
      out.nonTopPicks = Math.min(out.nonTopPicks, out.picks);
      out.timedDrafts = Math.min(out.timedDrafts, out.drafts);
      out.draftsSawLegend = Math.min(out.draftsSawLegend, out.drafts);
      out.enhWins = Math.min(out.enhWins, out.enhTries);
      if (!out.timedDrafts) out.draftMs = 0;
    });

    attempt(() => {
      // 거래소 ledger (trade-net.js normalizeLedger: strict, idempotent, never throws): valid entries
      // kept in its canonical form (an entry holding escrow is never dropped); older saves get an empty one
      s.trade = normalizeLedger(get(raw, 'trade'));
    });

    attempt(() => {
      // 경기장 리그 (league-data.js normalizeLeague: strict, idempotent, never throws); older saves start in
      // the 루키 리그 with 0 트로피, and every finished team still in the history may play its 출전
      s.league = normalizeLeague(get(raw, 'league'), (f, ids) => {
        const formation = formationOf(f);
        return formation ? validTeam(formation, ids) : null;
      }, note);
    });

    attempt(() => {
      // 계정: the name and the friend list (normalizeSocial: strict, idempotent); older saves start empty
      s.social = normalizeSocial(get(raw, 'social'));
    });

    attempt(() => {
      // 감독 수첩, 이번 주 도전 (normalizeGoals: strict, idempotent), with what the notes hold: an older build drops the field and may
      // begin the days of 출석 anew. A save without the field also gets what its last matches prove
      const kept = normalizeGoals(get(raw, 'goals')), note = readGoalNotes(s.social.noticeSeen);
      s.goals = kept || newGoals();
      if (note) s.goals = joinGoals(s.goals, note.goals);
      if (!kept) provenGoals(s.goals, s.league.log, s.settings.formation);
      if (note && s.daily.last) s.daily.streak = Math.max(s.daily.streak, note.days);
    });

    attempt(() => { s.day = normalizeDay(get(raw, 'day')); });
    attempt(() => { s.away = normalizeAway(get(raw, 'away')); });

    attempt(() => { s.tk = TK.readTickets(get(raw, 'tk'), s.social.noticeSeen, s.stats.drafts + s.history.length); });
    attempt(() => { const t = cleanTips(get(raw, 'tips')); if (t) s.tips = t; });
    attempt(() => { writeNote(s); });

    // finishDraft clears current and startDraft clears lastResult: both at once is inconsistent.
    if (s.current && s.lastResult) s.lastResult = null;
    return s;
  } catch {
    return s;
  }
}

/** save.tips of next-line.js (the lobby's line for newcomers; only a save that had one has the field): { at, n, seen } or null. */
export function cleanTips(x) {
  const id = (v) => typeof v === 'string' && /^[a-z]{1,12}$/.test(v), n = isObj(x) ? Number(x.n) : 0;
  if (!isObj(x) || !Array.isArray(x.seen)) return null;
  return { at: id(x.at) ? x.at : '', n: Number.isInteger(n) && n > 0 && n < 100 ? n : 0, seen: [...new Set(x.seen.filter(id))].slice(0, 40) };
}

function migrateCurrent(rc) {
  if (!isObj(rc)) return null;
  const formation = formationOf(get(rc, 'formation'));
  if (!formation) return null;
  const f = FORMATIONS[formation];
  const rawSlots = list(get(rc, 'slots'));
  if (rawSlots.length !== 7) return null;
  const slots = [];
  for (let i = 0; i < 7; i++) {
    const v = rawSlots[i];
    if (v === null || v === undefined) { slots.push(null); continue; }
    const c = cardOf(v);
    // Repeated cards are allowed (SPEC 3.6); every placed card must still fit its slot.
    if (!c || !fits(c.pos, f.slots[i].pos)) return null;
    slots.push(c.id);
  }
  const cur = {
    formation, slots,
    freeRerolls: int(get(rc, 'freeRerolls'), 1, 0, 1),
    charm: bool(get(rc, 'charm'), false),
    roll: null,
    spins: int(get(rc, 'spins'), 0, 0, MAX),
  };
  { let fav = null; try { fav = get(rc, 'fav'); } catch { fav = null; } if (typeof fav === 'string' && LAB[fav]) cur.fav = fav; }
  if (get(rc, 'cup') === true) cur.cup = true;
  // the 베스트 VII before this draft (team-gain.js pack); a draft of an older build has none
  attempt(() => {
    const w = get(rc, 'was'), men = isObj(w) && Array.isArray(w.men) ? w.men : [], f = formationOf(isObj(w) ? w.formation : null);
    if (f && men.length === 7 && men.every((m) => Array.isArray(m) && cardOf(m[0]))) cur.was = { formation: f, rating: int(w.rating, 0, 0, 200), men: men.map((m) => [m[0], int(m[1], 0, 0, 200)]) };
  });
  // Coins paid for this draft's spins (SPIN_COST each, nothing for a free spin or a reroll): an
  // integer >= 0 that can never exceed every spin at full price. A draft saved before spins cost
  // coins has no such key and gets 0 (its earlier spins were free).
  cur.spinSpent = int(get(rc, 'spinSpent'), 0, 0, Math.min(MAX, cur.spins * Math.max(SPIN_COST, SPIN_COST_OLD)));
  // Playtest data (H3 / H4), kept only when stored and valid: a draft started by an older build
  // has neither key and simply is not timed (finishDraft checks startedAt).
  const startedAt = int(get(rc, 'startedAt'), 0, 0, MAX);
  if (startedAt > 0) cur.startedAt = startedAt;
  const sawLegend = get(rc, 'sawLegend');
  if (typeof sawLegend === 'boolean') cur.sawLegend = sawLegend;
  // freshIds (cards new to the 도감 in this draft, SPEC 3.12): placed cards only, each once. A
  // draft without the key comes from a build before picks added copies: migrate counts it.
  let fresh = null;
  try { fresh = get(rc, 'freshIds'); } catch { fresh = null; }
  if (Array.isArray(fresh)) cur.freshIds = uniqueStrings(fresh, (id) => !!cardOf(id) && slots.includes(id));
  const rr = get(rc, 'roll');
  if (isObj(rr) && !isComplete(cur)) {
    const sq = squadOf(get(rr, 'squad'));
    const rawCards = list(get(rr, 'cards'));
    if (sq && rawCards.length >= 1 && rawCards.length <= 4) {
      const ids = [];
      let ok = true;
      for (const v of rawCards) {
        const c = cardOf(v);
        if (!c || c.squad !== sq.id || ids.includes(c.id)) { ok = false; break; }
        ids.push(c.id);
      }
      const open = openPositions(cur);
      // Keep the roll only if it cannot soft-lock the draft (something fits an open slot).
      if (ok && ids.some((id) => open.has(DB.byId[id].pos))) {
        cur.roll = { squad: sq.id, cards: ids, mom: bool(get(rr, 'mom'), false) };
        let rs = null; try { rs = get(rr, 'stars'); } catch { rs = null; }
        if (Array.isArray(rs) && rs.length === ids.length) { const st = rs.map((n) => Math.max(0, Math.min(ENH_MAX, Math.trunc(Number(n)) || 0))); if (st.some((n) => n > 0)) cur.roll.stars = st; }
      }
    }
  }
  return cur;
}

function migrateResult(lr) {
  if (!isObj(lr)) return null;
  const formation = formationOf(get(lr, 'formation'));
  const ids = formation && validTeam(formation, get(lr, 'ids'));
  if (!ids) return null;
  const ts = teamStats(formation, ids);
  const rc = get(lr, 'coins');
  const coins = {
    base: int(get(rc, 'base'), 0, 0, 1e7),
    rating: int(get(rc, 'rating'), 0, 0, 1e7),
    chem: int(get(rc, 'chem'), 0, 0, 1e7),
    fresh: int(get(rc, 'fresh'), 0, 0, 1e7),
    record: int(get(rc, 'record'), 0, 0, 1e7),
  };
  const total = coins.base + coins.rating + coins.chem + coins.fresh + coins.record;
  const rawPen = get(lr, 'penalty');
  let pen = null;
  if (rawPen !== null && rawPen !== undefined && rawPen !== false) {
    // Any trace of a taken penalty keeps it taken (not retryable).
    const aim = int(get(rawPen, 'aim'), 1, 0, 2);
    pen = {
      aim,
      dive: int(get(rawPen, 'dive'), 1, 0, 2),
      goal: bool(get(rawPen, 'goal'), false),
      miss: bool(get(rawPen, 'miss'), false),
      bonus: int(get(rawPen, 'bonus'), 0, 0, 1e7),
      // what a failed kick took back (2026-12-21); results from before that rule lost nothing
      loss: int(get(rawPen, 'loss'), 0, 0, 1e7),
    };
  }
  const prev = get(lr, 'prevBest');
  const out = {
    formation, ids,
    rating: int(get(lr, 'rating'), ts.rating, 0, OVR_MAX),
    avg: dec1(get(lr, 'avg'), Math.round(ts.avg * 10) / 10, 0, OVR_MAX),
    chem: int(get(lr, 'chem'), ts.chem, 0, 100),
    chemBonus: int(get(lr, 'chemBonus'), ts.chemBonus, 0, 3),
    coins, total,
    newIds: uniqueStrings(get(lr, 'newIds'), (id) => ids.includes(id)),
    isBest: bool(get(lr, 'isBest'), false),
    prevBest: prev === null || prev === undefined ? null : int(prev, null, 0, OVR_MAX),
    moms: int(get(lr, 'moms'), ids.filter((id) => DB.byId[id].mom).length, 0, 7),
    at: int(get(lr, 'at'), 0, 0, MAX),
    penalty: pen,
  };
  // result.bestXI (this team became the 베스트 VII): kept when stored; results saved before the
  // 베스트 VII existed have no such key and keep none. bestXIFrom (the 베스트 VII rating it replaced,
  // 0 = none) only goes with bestXI true; results saved before it keep none.
  const bx = get(lr, 'bestXI');
  if (typeof bx === 'boolean') out.bestXI = bx;
  if (bx === true) {
    const from = int(get(lr, 'bestXIFrom'), -1, -1, OVR_MAX);
    if (from >= 0) out.bestXIFrom = from;
  }
  // result.spinSpent (the coins its spins cost): kept when stored as a number >= 0 (whole coins,
  // at most SPIN_SPENT_MAX); results saved before spins cost coins have none and keep none.
  const spent = toNum(get(lr, 'spinSpent'));
  if (spent >= 0) out.spinSpent = Math.min(SPIN_SPENT_MAX, Math.floor(spent)) || 0;
  { let fav = null; try { fav = get(lr, 'fav'); } catch { fav = null; } if (typeof fav === 'string' && LAB[fav]) out.fav = fav; }
  const tk = get(lr, 'tickets'), had = isObj(tk) ? TK.sum(Object.fromEntries(TK.KINDS.map((k) => [k, int(get(tk, k), 0, 0, 99)])), null) : null;
  if (had) out.tickets = had; // what the draft brought (tickets.js)
  if (get(lr, 'cup') === true) out.cup = true;
  return out;
}

// ---------------------------------------------------------------------------
// 거래소 (online card trading; the user's request of 2026-12-18: "WIFI있을떄 되는 카드 거래도 만들어
// (코인또는 카드로 교환, 예 : A카드 = B카드 +5000코인)"; docs/02-systems/card-trading.md, DEC-0011).
// The protocol is trade-net.js (shared market documents, leases, the journal). This module owns the
// save side only: save.trade (the journal; newSave / migrate above) and tradeBank, the moves of 도감
// copies, 강화 stars and coins the protocol makes. Each move is all-or-nothing:
//   has(save, items)   -> { ok: true } | { ok: false, reason }: may `items` leave the save now?
//   take(save, items)  takes them out (into an offer's escrow, or a payment); throws when has() refuses
//   give(save, items)  puts them in (a received card, a payment, a refund); throws for an unknown card,
//                      a full copy count (COPIES_MAX) or coins past TRADE_COINS_MAX - never a silent
//                      partial payout: the protocol then keeps its journal entry pending and retries
//   take / give return undo(): it puts the save back exactly as it was before that move (trade-net runs
//                      it when the step's commit fails); it throws instead of overwriting anything when the
//                      save changed since the move, and when it already ran
//   isCard(id)         a card id this game knows (trade-net's `isCard` option)
// items = { card: cardId | null, coins: integer >= 0, enh?: 0..ENH_MAX } (trade-net's ITEMS: enh only with
// a card; absent = 0). A received card is one more 도감 copy (addCopy: the NEW badge when it is new to
// the 도감). Trade coins are moved, not earned (stats.coinsEarned stays).
// 강화 stars travel with the card (the user's decisions of 2026-12-18: "이것도 거래에 보이게 즉(강화 등급도
// 보이게)", "별도 함께 넘어감", "강화한 카드는 다르게 분류해서 해결해"): a card at ★L is ONE 강화 카드 (one copy
// carrying the stars) and copies - 1 일반 사본.
//   enh = L > 0 (강화째 팔기): the card must be at exactly ★L (a stale screen is refused); one copy leaves
//     and the level goes to 0 - the stars are escrowed with it. The last copy may go this way.
//   enh = 0 (사본만 팔기): a plain copy leaves, the stars stay - so the last copy of a 강화-ed card stays.
//   give with enh = L: one more copy, and the level becomes the higher of the save's and L - the buyer
//     ("받으면 ★3이 돼요" / "내 ★4가 더 높아서 그대로예요") and the refund of a cancelled or expired listing.
// The last copy of a card never leaves while it is in the 베스트 VII (the documented rule) or in the draft
// in progress (a placed card is always in the 도감 - migrate would add it back), stars or not.
// tradeSellInfo / tradeReceiveInfo (after tradeBank) put the same rules in the screen's terms.
// ---------------------------------------------------------------------------

/** Most coins a save holds (migrate clamps save.coins to it): a give past it throws instead of losing coins. */
const TRADE_COINS_MAX = 1e9;

/** The Korean particle after "★n": n read 영 일 이 삼 사 오 육 칠 팔 구 ends in a consonant for 0 1 3 6 7 8. */
const starJosa = (n, withFinal, without) => ([0, 1, 3, 6, 7, 8].includes(Math.abs(Math.trunc(n)) % 10) ? withFinal : without);

const TRADE_MSG = {
  item: '거래할 수 없는 항목이에요',
  card: '알 수 없는 카드예요',
  stars: `강화 단계는 카드 한 장에 0~${ENH_MAX} 사이의 정수여야 해요`, // trade-net's REASONS.badEnh
  coins: '코인이 부족해요',
  none: '도감에 없는 카드예요',
  level: (n) => `★${n}${starJosa(n, '을', '를')} 함께 팔려면 지금 강화 단계가 ★${n}${starJosa(n, '이어야', '여야')} 해요`,
  bestXI: '베스트 VII에 있는 카드의 마지막 한 장은 거래할 수 없어요',
  draft: '드래프트 중인 팀에 있는 카드의 마지막 한 장은 거래할 수 없어요',
  enh: '강화한 카드의 마지막 한 장은 사본만 팔 수 없어요',
  full: `이 카드는 더 모을 수 없어요 (최대 ${COPIES_MAX}장)`,
};

/**
 * { card: cardId | null, coins, enh } of trade items (enh 0 = a plain copy), or { error } (never throws).
 * enh: absent / null = 0, else an integer 0..ENH_MAX, above 0 only with a card (trade-net's normItems).
 */
function tradeItems(items) {
  if (!isObj(items)) return { error: TRADE_MSG.item };
  const rawCard = get(items, 'card');
  const rawCoins = get(items, 'coins');
  const rawEnh = get(items, 'enh');
  const coins = rawCoins === undefined || rawCoins === null ? 0 : rawCoins;
  if (typeof coins !== 'number' || !Number.isSafeInteger(coins) || coins < 0) return { error: TRADE_MSG.item };
  const enh = rawEnh === undefined || rawEnh === null ? 0 : rawEnh;
  const enhOk = typeof enh === 'number' && Number.isInteger(enh) && enh >= 0 && enh <= ENH_MAX;
  if (rawCard === undefined || rawCard === null || rawCard === '') {
    return enhOk && enh === 0 ? { card: null, coins, enh: 0 } : { error: TRADE_MSG.stars };
  }
  const c = cardOf(rawCard);
  if (!c) return { error: TRADE_MSG.card };
  return enhOk ? { card: c.id, coins, enh: enh || 0 } : { error: TRADE_MSG.stars };
}

/** Why one copy of a card - with its stars when `stars` > 0 - may not leave the save now ('' = it may). */
function tradeCardBlock(save, cardId, stars) {
  const n = copiesOf(save, cardId);
  if (n < 1) return TRADE_MSG.none;
  const level = enhLevel(save, cardId);
  if (stars > 0 && level !== stars) return TRADE_MSG.level(stars);
  if (n > 1) return '';
  const slots = (x) => (isObj(x) && Array.isArray(x.slots) ? x.slots : []);
  if (slots(save.bestXI).includes(cardId)) return TRADE_MSG.bestXI;
  if (slots(save.current).includes(cardId)) return TRADE_MSG.draft;
  if (level > 0 && stars === 0) return TRADE_MSG.enh;
  return '';
}

function tradeHas(save, items) {
  try {
    const it = tradeItems(items);
    if (it.error) return { ok: false, reason: it.error };
    if (!isObj(save)) return { ok: false, reason: TRADE_MSG.item };
    const coins = get(save, 'coins');
    if (it.coins > 0 && !(typeof coins === 'number' && coins >= it.coins)) return { ok: false, reason: TRADE_MSG.coins };
    const why = it.card ? tradeCardBlock(save, it.card, it.enh) : '';
    return why ? { ok: false, reason: why } : { ok: true };
  } catch {
    return { ok: false, reason: TRADE_MSG.item };
  }
}

/** The parts of a save a bank move changes: coins and the 도감 (owned bits, copies, NEW badges, stars). */
const TRADE_KEYS = ['coins', 'owned', 'copies', 'newIds', 'enh'];

/** Those parts as they are now (the maps as text: key order included), to put back or to compare. */
function tradeSnap(save) {
  const had = TRADE_KEYS.filter((k) => hasOwn(save, k));
  return { had, coins: save.coins, maps: JSON.stringify(had.map((k) => (k === 'coins' ? 0 : save[k]))) };
}

function tradeRestore(save, snap) {
  const vals = JSON.parse(snap.maps);
  for (const k of TRADE_KEYS) {
    const i = snap.had.indexOf(k);
    if (i < 0) delete save[k];
    else save[k] = k === 'coins' ? snap.coins : vals[i];
  }
}

const sameSnap = (a, b) => a.maps === b.maps && Object.is(a.coins, b.coins) && a.had.join() === b.had.join();

/**
 * Runs one bank move after every check passed; if a write still throws halfway (an exotic save),
 * coins and the 도감 maps are put back as they were before rethrowing: all-or-nothing.
 * Returns undo(): the save exactly as before the move (key order included), once, and only while those
 * parts are still exactly as the move left them - otherwise it throws and changes nothing.
 */
function tradeMove(save, move) {
  const before = tradeSnap(save);
  let after;
  try {
    move();
    after = tradeSnap(save);
  } catch (e) {
    try { tradeRestore(save, before); } catch { /* nothing more can be done */ }
    throw e;
  }
  let undone = false;
  return () => {
    if (undone) throw new Error('tradeBank: this move was already undone');
    if (!sameSnap(tradeSnap(save), after)) throw new Error('tradeBank: the save changed after this move, so it cannot be undone exactly');
    tradeRestore(save, before);
    undone = true;
  };
}

/** Sets a card's stars (0 = no entry in save.enh, as migrate stores it). */
function setStars(save, cardId, n) {
  if (n > 0) {
    if (!isObj(save.enh)) save.enh = {};
    save.enh[cardId] = n;
  } else if (isObj(save.enh) && hasOwn(save.enh, cardId)) {
    delete save.enh[cardId];
  }
}

/**
 * The last copy tradeTake took out in this turn: { save, card, badge } (badge = its index in
 * save.newIds then, -1 = it had none). trade-net undoes a step whose commit failed with the undo
 * function take() returned (exact); a caller without it gives the same items back in the same turn,
 * and that give then puts the NEW badge back exactly where it was (none if it had none) instead of
 * adding a fresh one. Forgotten after the turn: a later refund is a new arrival.
 */
let lastTaken = null;
const afterTurn = typeof queueMicrotask === 'function' ? queueMicrotask : (fn) => { Promise.resolve().then(fn); };

/** One copy of a 도감 card out: the last one leaves the 도감 (owned bit, copies entry, NEW badge), as
 *  migrate stores a save without it (a squad with no card left keeps no owned key). Returns the
 *  lastTaken memo it left (null when copies stay). */
function removeCopy(save, cardId) {
  const c = cardOf(cardId);
  const n = copiesOf(save, c.id);
  if (n > 1) {
    save.copies[c.id] = n - 1;
    return null;
  }
  const mask = ((save.owned[c.squad] | 0) & ~(1 << CARD_IDX[c.id])) & 127;
  if (mask) save.owned[c.squad] = mask;
  else delete save.owned[c.squad];
  if (isObj(save.copies)) delete save.copies[c.id];
  const badge = Array.isArray(save.newIds) ? save.newIds.indexOf(c.id) : -1;
  if (badge >= 0) save.newIds = save.newIds.filter((id) => id !== c.id);
  const memo = { save, card: c.id, badge };
  lastTaken = memo;
  afterTurn(() => { if (lastTaken === memo) lastTaken = null; });
  return memo;
}

/** One more copy (addCopy); the undo of a take in the same turn restores its NEW badge as it was. */
function returnCopy(save, cardId) {
  const memo = lastTaken && lastTaken.save === save && lastTaken.card === cardId && !isOwned(save, cardId) ? lastTaken : null;
  addCopy(save, cardId);
  if (!memo) return;
  lastTaken = null;
  const ids = save.newIds.filter((id) => id !== cardId);
  if (memo.badge >= 0) ids.splice(Math.min(memo.badge, ids.length), 0, cardId);
  save.newIds = ids;
}

function tradeTake(save, items) {
  const h = tradeHas(save, items);
  if (!h.ok) throw new Error(`tradeBank.take refused: ${h.reason}`);
  const it = tradeItems(items);
  let memo = null;
  const undo = tradeMove(save, () => {
    if (it.card) {
      memo = removeCopy(save, it.card);
      // 강화째: the stars leave with the copy (level 0). A card that left the 도감 keeps no stars (as
      // migrate stores it; has() let its last copy go plain only at ★0).
      if (it.enh > 0 || !isOwned(save, it.card)) setStars(save, it.card, 0);
    }
    if (it.coins) save.coins -= it.coins;
  });
  return () => {
    undo();
    if (memo && lastTaken === memo) lastTaken = null;
  };
}

function tradeGive(save, items) {
  const it = tradeItems(items);
  if (it.error) throw new Error(`tradeBank.give refused: ${it.error}`);
  const coins = isObj(save) ? get(save, 'coins') : NaN;
  if (typeof coins !== 'number' || !Number.isFinite(coins)) throw new Error('tradeBank.give refused: the save has no coin count');
  if (coins + it.coins > TRADE_COINS_MAX) throw new Error('tradeBank.give refused: the coins would pass the most a save holds');
  if (it.card && copiesOf(save, it.card) >= COPIES_MAX) throw new Error(`tradeBank.give refused: ${it.card} already has ${COPIES_MAX} copies`);
  return tradeMove(save, () => {
    if (it.coins) save.coins = coins + it.coins;
    if (it.card) {
      const had = isOwned(save, it.card);
      const own = enhLevel(save, it.card); // 0 when it is not in the 도감
      returnCopy(save, it.card);
      // the higher level wins; a card new to the 도감 has exactly the stars it came with
      if (!had || it.enh > own) setStars(save, it.card, Math.max(own, it.enh));
    }
  });
}

/** The save-side moves of the 거래소 for trade-net.js (its `bank` option); see the section comment. */
export const tradeBank = Object.freeze({
  has: tradeHas,
  take: tradeTake,
  give: tradeGive,
  isCard: (cardId) => !!cardOf(cardId),
});

/**
 * 거래소 요구 금액의 하한선과 상한선, 카드별 (the user's "거래소에서 요구 금액 카드별로 하한선과 상한선 설정되게",
 * 2026-12-20). The numbers are our call: the card's 기준가 is its 오늘의 스카우트 price (featuredPrice(ovr): OVR 85 =
 * 1,500, x1.18 a point), times the copies its stars stand for when it is sold as a 강화 카드 (★0..★5 = 1, 2, 4, 7,
 * 11, 16: one copy plus ENH_COPIES up to that star). 하한선 = three quarters of it, 상한선 = one and a half times it
 * (first half and three times; the user's "범위를 더 좁게" the same day), in steps of 50;
 * the 상한선 never passes the most one side of an offer holds (99,999, trade-net's COIN_CAP) and the 하한선 never
 * passes 50,000, so every card can be listed.
 * value (2026-12-20, the user's "카드의 가치 측정을 너무 높게 하는 경향이 잇어"): the 기준가 is that much of the scout
 * price. First half (our call), then a quarter after the user's "더 낮추기" the same day (a quarter is our call
 * too), so the 하한선 and 상한선 of every card are a quarter of what they were at first. Offers already on the
 * market keep their price (only posting checks the range).
 */
// Since 2026-12-21 the 기준가, the steps and the caps follow COIN_SCALE (ten times with the game's other amounts);
// the cap is trade-net's COIN_CAP (999,999 at that scale).
export const TRADE_PRICE = Object.freeze({ value: 0.25, auto: 0.5, autoStep: 5 * COIN_SCALE, low: 0.75, high: 1.5, step: 50 * COIN_SCALE, starCopies: Object.freeze([1, 2, 4, 7, 11, 16]), lowCap: 50000 * COIN_SCALE, cap: COIN_SCALE > 1 ? 999999 : 99999, scale: COIN_SCALE });

/** { min, max, base } for one copy of a card listed with `enh` stars (0 = a 일반 사본); null for an unknown card. Never throws. */
export function tradePriceRange(cardId, enh = 0) {
  try {
    const c = cardOf(cardId);
    if (!c) return null;
    const P = TRADE_PRICE;
    const lv = Math.max(0, Math.min(P.starCopies.length - 1, Math.trunc(Number(enh)) || 0));
    const base = Math.round(featuredPrice(c.ovr) * P.scale * P.starCopies[lv] * P.value);
    const toStep = (n) => Math.round(n / P.step) * P.step;
    const max = Math.max(P.step, Math.min(P.cap, toStep(base * P.high)));
    const min = Math.max(P.step, Math.min(toStep(base * P.low), P.lowCap, max));
    return { min, max, base };
  } catch (err) {
    return null;
  }
}

/**
 * 자동 판매가: what the game itself pays for one copy at once (the user's "카드 자동 판매 되는데 가격은 8분의 1이야",
 * then "정확히는 하한가의 2분의 1에 바로 팔게", then "아 아니다 하한가와 상한가의 중간의 2분의 1로", 2026-12-20; the
 * last one stands): half (TRADE_PRICE.auto) of the middle between the card's 하한선 and 상한선 (tradePriceRange,
 * with its stars), in steps of 5, at least 5 and never above the 하한선. null for an unknown card. Never throws.
 */
export function autoSellPrice(cardId, enh = 0) {
  try {
    const r = tradePriceRange(cardId, enh);
    if (!r) return null;
    const P = TRADE_PRICE;
    const price = Math.round((((r.min + r.max) / 2) * P.auto) / P.autoStep) * P.autoStep;
    return Math.max(P.autoStep, Math.min(price, r.min));
  } catch (err) {
    return null;
  }
}

/**
 * 자동 판매: sells one copy to the game at once - `items` as the 거래소 gives them ({ card } for a 일반 사본,
 * { card, enh } for the 강화 카드 with its stars). The same rules as a 판매 decide whether the copy may leave
 * (tradeBank.has: the last copy in the 베스트 VII or in a draft stays, a 강화 카드 goes only with its stars).
 * { ok: false, reason } | { ok: true, card, enh, coins }. All or nothing; never throws.
 */
export function autoSell(save, items) {
  try {
    const it = tradeItems(items);
    if (it.error) return { ok: false, reason: it.error };
    if (!it.card || it.coins) return { ok: false, reason: TRADE_MSG.item };
    const give = it.enh > 0 ? { card: it.card, coins: 0, enh: it.enh } : { card: it.card, coins: 0 };
    const h = tradeHas(save, give);
    if (!h.ok) return h;
    const price = autoSellPrice(it.card, it.enh);
    const coins = get(save, 'coins');
    if (!(price > 0) || typeof coins !== 'number' || !Number.isFinite(coins)) return { ok: false, reason: TRADE_MSG.item };
    if (coins + price > TRADE_COINS_MAX) return { ok: false, reason: '코인을 더 가질 수 없어요' };
    const undo = tradeTake(save, give);
    try { save.coins = coins + price; } catch (err) { undo(); throw err; }
    return { ok: true, card: it.card, enh: it.enh, coins: price };
  } catch (err) {
    return { ok: false, reason: TRADE_MSG.item };
  }
}

/**
 * A 도감 card in the 거래소's sell picker, classified as the user decided ("강화한 카드는 다르게 분류해서
 * 해결해"): the 강화 카드 (one copy with its stars) and the 일반 사본 (the other copies). Never throws.
 * { card, level, copies, base, gain, ovr, starred, plain } | null for an unknown id:
 *   level / copies = the card's stars and copies now; base = its OVR, gain = OVR a star, ovr = with its stars
 *   starred = 강화째 팔기 (★level 함께): null at ★0, else { items: { card, coins: 0, enh: level }, ok, reason }
 *   plain   = 사본만 팔기 (★ 유지): { items: { card, coins: 0 }, ok, reason, count }, count = the 일반 사본
 *             (the copies, less the 강화 카드 when the card has stars)
 * ok / reason = tradeBank.has for those items (reason '' when ok): post them as `give` with the price.
 */
export function tradeSellInfo(save, cardId) {
  try {
    const c = cardOf(cardId);
    if (!c) return null;
    const level = enhLevel(save, c.id);
    const copies = copiesOf(save, c.id);
    const gain = enhGain(c.id);
    const may = (items) => {
      const h = tradeHas(save, items);
      return { items, ok: h.ok, reason: h.ok ? '' : h.reason };
    };
    return {
      card: c.id, level, copies, base: c.ovr, gain, ovr: c.ovr + level * gain,
      starred: level > 0 ? may({ card: c.id, coins: 0, enh: level }) : null,
      plain: { ...may({ card: c.id, coins: 0 }), count: Math.max(0, copies - (level > 0 ? 1 : 0)) },
    };
  } catch {
    return null;
  }
}

/**
 * What receiving the card of `items` (an offer's card: with its stars, or a plain copy) does to this
 * save - a listing's preview (never throws). null when the items hold no card or are not valid, else
 * { card, stars, base, gain, listedOvr, level, after, ovr, afterOvr, copies, afterCopies, isNew, full, next, note }
 *   stars = the stars that come with it (0 = a plain copy); listedOvr = base + stars × gain (the card as listed)
 *   level / ovr = this save's stars and 베스트 VII OVR of the card now; after / afterOvr = once received (the
 *     higher level wins); copies / afterCopies the same for its copies; isNew = not in the 도감 yet
 *   full = the 도감 already holds COPIES_MAX copies: nothing would come in (the payout would wait)
 *   next = the 강화 attempt after that: { level: after + 1, copies, coins, more } (copies / coins = what it
 *     uses, more = copies still missing for it) | null at ENH_MAX
 *   note = the line to show: '받으면 ★3이 돼요' · '내 ★4가 더 높아서 그대로예요' · '내 ★3과 같아서 그대로예요' ·
 *     '받으면 사본 +1 · 다음 ★3까지 사본 1장 더' · '받으면 사본 +1 · ★3 강화할 사본이 충분해요' ·
 *     '받으면 사본 +1 · 최대 강화예요' · '처음 받는 카드예요 · 다음 ★1까지 사본 1장 더' · '이 카드는 더 모을 수 없어요 (최대 999장)'
 */
export function tradeReceiveInfo(save, items) {
  try {
    const it = tradeItems(items);
    if (it.error || !it.card) return null;
    const c = cardOf(it.card);
    const gain = enhGain(c.id);
    const level = enhLevel(save, c.id);
    const copies = copiesOf(save, c.id);
    const full = copies >= COPIES_MAX;
    const after = full ? level : Math.max(level, it.enh);
    const afterCopies = full ? copies : copies + 1;
    const next = after < ENH_MAX
      ? { level: after + 1, copies: ENH_COPIES[after], coins: enhCoins(c.id, after), more: Math.max(0, ENH_COPIES[after] + 1 - afterCopies) }
      : null;
    const star = (n, withFinal, without) => `★${n}${starJosa(n, withFinal, without)}`;
    let note;
    if (full) note = TRADE_MSG.full;
    else if (it.enh > 0) {
      if (level < it.enh) note = `받으면 ${star(it.enh, '이', '가')} 돼요`;
      else if (level > it.enh) note = `내 ${star(level, '이', '가')} 더 높아서 그대로예요`;
      else note = `내 ${star(level, '과', '와')} 같아서 그대로예요`;
    } else {
      const head = copies ? '받으면 사본 +1' : '처음 받는 카드예요';
      if (!next) note = `${head} · 최대 강화예요`;
      else if (next.more > 0) note = `${head} · 다음 ★${next.level}까지 사본 ${next.more}장 더`;
      else note = `${head} · ★${next.level} 강화할 사본이 충분해요`;
    }
    return {
      card: c.id, stars: it.enh, base: c.ovr, gain, listedOvr: c.ovr + it.enh * gain,
      level, after, ovr: c.ovr + level * gain, afterOvr: c.ovr + after * gain,
      copies, afterCopies, isNew: copies === 0, full, next, note,
    };
  } catch {
    return null;
  }
}

/**
 * The save's 거래소 journal for trade-net.js (its `ledger` option): save.trade. A save without one (a
 * hand-made or older in-memory save) gets an empty one; a broken one gives null - trade-net then
 * refuses with '거래 기록을 읽을 수 없어요' instead of dropping entries that hold escrow.
 */
export function tradeLedger(save) {
  if (!isObj(save)) return null;
  const L = get(save, 'trade');
  if (L === undefined || L === null) {
    save.trade = emptyLedger();
    return save.trade;
  }
  return isObj(L) && Array.isArray(L.entries) ? L : null;
}

