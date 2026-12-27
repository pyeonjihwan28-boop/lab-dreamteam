// node tests/logic.test.js - game/logic.js and game/store.js (SPEC 3.6-3.19, 4.4, 4.5, 7).
// Also the user's rules of 2026-12-18: the 도감 is the permanent collection (every drafted / pack /
// 오늘의 스카우트 card kept, duplicates as copies, any 도감 card in the 베스트 VII), the 5 graded packs
// and their exact odds (packOdds), the 베스트 VII (goals, bestXIFrom, share text) and the playtest data;
// and the 정점 재조정 of DEC-0014 ("1·2·3·5 적용"): 베스트 VII goals up to 119 paid with items and a title,
// the 카드 선택권 (usePick), the MOM 티켓 at 1,500 and the 베스트 VII's formation change
// (bestXIFormationPreview / setBestXIFormation); its 사본 교환 was removed by the user's decision of
// 2026-12-19 (spare copies are sold in the 거래소 instead): no exchange API, an older save's exch dropped.
// Ratings are never typed in: expected values always come from data.js (the user keeps tuning them).
// Runs in Korea time so that "local date" really differs from UTC for early-morning times.
process.env.TZ = 'Asia/Seoul';

import assert from 'node:assert/strict';
import './coin-legacy.js'; // before the game's modules: this file's amounts of coins are the first ones (COIN_SCALE 1)
import { readFileSync } from 'node:fs';
import * as D from '../game/data.js';
import * as TK from '../game/tickets.js';
import * as L from '../game/logic.js';
import * as S from '../game/sim.js'; // the cup's save-level functions (sim.js imports logic.js, never the reverse)
import { beginSave, createStore } from '../game/store.js';

const db = D.buildDB();
const tests = [];
const test = (name, fn) => tests.push([name, fn]);

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const day = (y, m, d, h = 10, min = 0) => new Date(y, m - 1, d, h, min);
const TODAY = day(2026, 12, 17);
const seeded = (seed) => D.mulberry32(seed);
/** Price of a shop item, read from the code (only the PACKS table below pins the prices). */
const priceOf = (id) => L.SHOP_ITEMS.find((i) => i.id === id).price;
/** rng returning the given values in order (then repeating the last one). */
const seq = (...values) => {
  let i = 0;
  return () => values[Math.min(i++, values.length - 1)];
};
const sum = (a) => a.reduce((x, y) => x + y, 0);
const mean = (a) => (a.length ? sum(a) / a.length : 0);
const median = (a) => {
  const s = [...a].sort((x, y) => x - y);
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
};
const clone = (x) => JSON.parse(JSON.stringify(x));
const card = (id) => db.byId[id];
const MOM_SQUADS = db.squads.filter((s) => s.mom).map((s) => s.id);
/** Mean OVR of the 84 cards with today's data.js tuning (MOM_BONUS, OVR_ADJUST). */
const POOL_MEAN = db.cards.reduce((a, c) => a + c.ovr, 0) / db.cards.length;
/** Grade rank 0 (루키) .. 4 (레전드) from the tier bands in data.js. */
const TIER_RANK = Object.fromEntries(D.TIERS.map((t, i) => [t.id, i]));
/** 스타 or 레전드 by the tier bands (the "스타 등급 이상" mission, SPEC 3.14). */
const isStarPlus = (c) => TIER_RANK[c.tier] >= TIER_RANK.star;
/** Every card's copies in the 도감: { [cardId]: n } (0 = not in it). */
const copiesMap = (save) => Object.fromEntries(db.cards.map((c) => [c.id, L.copiesOf(save, c.id)]));
/**
 * The 베스트 XI goals DEC-0014 added (the user's decision of 2026-12-18, "1·2·3·5 적용"), as decided:
 * [id, target, rewardItems, rewardTitle, rewardText]. Items, not coins; the last one also gives a title.
 */
const BX_NEW = [
  ['bx97', 97, { mom: 1, pick: 0 }, '', 'MOM 티켓 1장'],
  ['bx100', 100, { mom: 2, pick: 0 }, '', 'MOM 티켓 2장'],
  ['bx105', 105, { mom: 0, pick: 1 }, '', '카드 선택권 1장'],
  ['bx110', 110, { mom: 3, pick: 0 }, '', 'MOM 티켓 3장'],
  ['bx115', 115, { mom: 0, pick: 2 }, '', '카드 선택권 2장'],
  ['bx119', 117, { mom: 0, pick: 3 }, '정점의 감독', '카드 선택권 3장 · 칭호 정점의 감독'],   // 119 until 2026-12-20 (DEC-0018: the user's "117로 낮추기"); the id is kept
];
/** What claimAchievement returns for a reached, unclaimed achievement row `x` (its reward fields). */
const claimOk = (x) => ({ ok: true, reward: x.reward, rewardItems: x.rewardItems, rewardTitle: x.rewardTitle, rewardText: x.rewardText });
const byteSame = (a, b, msg) => assert.equal(JSON.stringify(a), JSON.stringify(b), msg);

/** Independent re-implementation of SPEC 3.7 for checking. */
function expectedStats(formation, ids) {
  const f = D.FORMATIONS[formation];
  const cs = ids.map((id) => (id ? card(id) : null));
  const filled = cs.filter(Boolean);
  const avg = filled.length ? sum(filled.map((c) => c.ovr)) / filled.length : 0;
  let s = 0;
  for (const [a, b] of f.edges) {
    const x = cs[a], y = cs[b];
    if (!x || !y) continue;
    s += x.squad === y.squad ? 3 : x.lab === y.lab ? 2 : x.edition !== 'B' && x.edition === y.edition ? 1 : 0;
  }
  const chem = Math.min(100, Math.round((100 * s) / (2 * f.edges.length)));
  const chemBonus = chem >= 80 ? 3 : chem >= 50 ? 2 : chem >= 25 ? 1 : 0;
  return { avg, chem, chemBonus, rating: filled.length ? Math.min(124, Math.round(avg) + chemBonus) : 0, sigma: s };
}

/** Finds the first date (from 2026-12-17 on) whose daily missions include all of `ids`. */
function dateWithMissions(...ids) {
  for (let k = 0; k < 400; k++) {
    const d = day(2026, 12, 17 + k);
    const got = L.missionsToday(L.newSave(), d).map((m) => m.id);
    if (ids.every((id) => got.includes(id))) return d;
  }
  throw new Error('no date with missions ' + ids.join(','));
}

/**
 * A hand-made team is a real team: 7 known cards, each fitting its slot. The same card (and the same
 * player in another edition) may stand in several slots: the user's rule from 2026-12-17 (SPEC 3.6).
 */
function assertFits(formation, ids, label = formation) {
  const f = D.FORMATIONS[formation];
  assert.ok(f, `${label}: formation`);
  assert.equal(ids.length, 7, `${label}: 7 cards`);
  ids.forEach((id, i) => {
    assert.ok(card(id), `${label}: ${id} exists`);
    assert.equal(card(id).pos, f.slots[i].pos, `${label}: ${id} (${card(id).name} ${card(id).pos}) fits slot ${i}`);
  });
}
/** Ids that stand in more than one slot / persons that do (SPEC 3.6 repeats). */
const repeatedCards = (ids) => ids.filter((id, i) => id && ids.indexOf(id) !== i);
const repeatedPersons = (ids) => {
  const ps = ids.filter(Boolean).map((id) => card(id).person);
  return ps.filter((p, i) => ps.indexOf(p) !== i);
};

/**
 * A fitting team for `formation` (canonical card order, no person twice) with exactly `k` cards for
 * which pred(card) holds and no card for which never(card) holds, found from the current data.js
 * ratings and tier bands - never typed in by hand. null when there is none.
 */
function teamWith(formation, k, pred, never = () => false) {
  const f = D.FORMATIONS[formation];
  const ids = [];
  const used = new Set();
  let budget = 200000;
  const rec = (i, hits) => {
    if (--budget < 0) throw new Error('teamWith: search budget exhausted');
    if (hits > k || hits + (7 - i) < k) return false;
    if (i === 7) return true;
    for (const c of db.cards) {
      if (c.pos !== f.slots[i].pos || used.has(c.person) || never(c)) continue;
      used.add(c.person);
      ids.push(c.id);
      if (rec(i + 1, hits + (pred(c) ? 1 : 0))) return true;
      used.delete(c.person);
      ids.pop();
    }
    return false;
  };
  return rec(0, 0) ? ids.slice() : null;
}
/** A team with exactly `k` cards of grade 스타 or better (SPEC 3.14 s2). */
const teamWithStars = (formation, k) => teamWith(formation, k, isStarPlus);

/**
 * Shows a hand-made pack of `id`'s squad (with `id` in it) and picks `id` into `slot` - the real
 * pick path, so the card enters the 도감 as in play. Returns the pick result.
 */
function placeCard(save, id, slot) {
  const sq = db.squadById[card(id).squad];
  save.current.roll = { squad: sq.id, cards: [id, ...sq.cardIds.filter((x) => x !== id).slice(0, 3)], mom: false };
  const r = L.pick(save, id, slot);
  assert.equal(r.ok, true, `pick ${id} into slot ${slot}: ${r.reason || ''}`);
  return r;
}

/** A finished draft on `save` with a fixed team, each card picked into its slot (placeCard). */
function finishFixed(save, formation, ids, now = TODAY) {
  assertFits(formation, ids);
  L.startDraft(save, formation, now);
  ids.forEach((id, i) => placeCard(save, id, i));
  return L.finishDraft(save, now);
}

// Hand-made teams. Every card fits its slot under the players' real positions (2026-12-17).
// 2-3-1: FW 천서준 / MF 이석진 · 김건우 · 전종우 / DF 조우성 · 김승수 / GK 문준혁
const TEAM_231 = ['KH01-0', 'KH01-1', 'KHB-4', 'SY02-0', 'PP02-0', 'SY02-4', 'KL01-2'];
// 3-2-1: FW 편지환 (04 MOM) / MF 이석진 · 김건우 / DF 남경모 (03 MOM) · 김규승 (02 MOM) · 김신우 / GK 신모수
const TEAM_321 = ['KL04-1', 'KH01-1', 'KH03-4', 'KH03-5', 'SY02-1', 'KH01-6', 'KH01-2'];
// 3-2-1 from one squad: KH01 in slot order
const TEAM_KH01_321 = ['KH01-0', 'KH01-1', 'KH01-4', 'KH01-3', 'KH01-5', 'KH01-6', 'KH01-2'];
// 3-1-2 from one lab where linked players never share an edition: every link is "same lab"
const TEAM_SY_312 = ['SY02-2', 'SY03-6', 'SYB-0', 'SY02-4', 'SY03-5', 'SY02-1', 'SYB-3'];
// 2-2-2 of 기본 cards where linked players never share a lab: no chemistry at all
const TEAM_B_222 = ['KHB-0', 'SYB-2', 'KLB-6', 'PPB-1', 'KHB-3', 'SYB-4', 'PPB-6'];
// 2-2-2 with three MOM cards: FW 편지환 (04), DF 남경모 (03) and 김규승 (02)
const TEAM_MOM_222 = ['KH03-0', 'KL04-1', 'KH03-1', 'SY03-0', 'KH03-5', 'SY02-1', 'KL04-2'];
// A 2-3-1 drafted before the position change (it fitted the old positions). Today 신모수 is a GK,
// 박준현 a DF, 김주영 and 민길현 are FWs and 권은찬 an MF: five cards no longer fit their slots.
const OLD_TEAM_231 = ['KH01-0', 'KH01-2', 'KHB-3', 'SY02-2', 'PP02-4', 'SY02-4', 'KL01-6'];
// 3-2-1 with repeats (SPEC 3.6, "동일 카드 여러번 쓸 수 있어"): FW 천서준 (01 MOM) / MF 이석진 01 twice
// (the same card) / DF 김규승 02 (MOM) twice + 김규승 기본 (the same player once more) / GK 신모수 01.
// 5 different cards, 3 MOM cards on the pitch (SY02-1 twice).
const TEAM_REPEAT_321 = ['KH01-0', 'KH01-1', 'KH01-1', 'SY02-1', 'SY02-1', 'SYB-1', 'KH01-2'];

// ---------------------------------------------------------------------------
// Save basics
// ---------------------------------------------------------------------------

/** save.metrics of a new save (SPEC 3.13b; spinCoins = coins paid for spins, enhTries / enhWins = 강화 attempts / successes, added 2026-12-18). */
const NEW_METRICS = {
  picks: 0, nonTopPicks: 0, drafts: 0, timedDrafts: 0, draftMs: 0, draftsSawLegend: 0,
  bestXISwaps: 0, activeDays: 0, lastDay: null, packsByGrade: [0, 0, 0, 0, 0], cupOfficial: 0, cupPractice: 0, spinCoins: 0,
  enhTries: 0, enhWins: 0,
};

const TICKET_DAY = Math.floor(Date.UTC(TODAY.getFullYear(), TODAY.getMonth(), TODAY.getDate()) / 86400000);

test('newSave is the SPEC starting save', () => {
  assert.equal(L.SAVE_VERSION, 1);
  const s = L.newSave(TODAY);
  assert.deepEqual(s, {
    v: 1, rev: 0, savedAt: 0, coins: L.START_COINS,
    inv: { reroll: 0, charm: 0, mom: 0, pick: 0 }, // pick = 카드 선택권 (DEC-0014)
    // the 도감 (2026-12-18): which cards (owned bitmasks) and how many copies of each; no vault key;
    // enh = 선수 강화 stars per 도감 card (absent = 0)
    owned: {}, copies: {}, enh: {}, newIds: [], current: null, lastResult: null, best: null, bestXI: null, history: [],
    // cups / cupWins: the 9경기 시뮬레이션 (SPEC 3.19, 4.4)
    stats: { drafts: 0, ratingSum: 0, moms: 0, coinsEarned: 0, penTaken: 0, penGoals: 0, packs: 0, rerolls: 0, bestChem: 0, cups: 0, cupWins: 0 },
    daily: { last: null, streak: 0 },
    missions: { date: null, ids: [], prog: {}, claimed: [] },
    scout: { date: null, ids: [] }, // 오늘의 스카우트 bought today
    // no exch: DEC-0014's 사본 교환 was removed on 2026-12-19 (the user's decision; sell in the 거래소 instead)
    ach: { claimed: [] }, codes: [], gifts: [],
    titles: [], // 칭호 (DEC-0014)
    settings: { sound: true, fast: false, formation: '321', music: true, tutorial: false },
    metrics: NEW_METRICS,
    trade: { v: 1, entries: [] }, // 거래소 journal (trade-net.js emptyLedger)
    // 경기장 리그 (DEC-0016, 2026-12-19; league-data.js newLeague)
    league: {
      v: 1, lv: 1, peak: 1, tr: 0, shield: 0, used: [],
      stat: { p: 0, w: 0, d: 0, l: 0, up: 0, down: 0, cp: 0, cw: 0, won: 0, paid: 0 },
      log: [], run: null, cups: {}, freeRefresh: null, packs: [], pk: null, on: null, dl: null, rb: 10, ln: 23,
    },
    social: { name: '', friends: [], sent: [], chatSeen: {}, noticeSeen: [] }, // 계정 (2026-12-20): the player's name and friend list
    goals: { lab: {}, fm: {}, gr: {}, cup: {}, hand: { w: {}, last: '', done: 0 }, week: null }, // 감독 수첩, 이번 주 도전 (2026-12-23; tests/goals.test.js)
    day: { v: 1, run: null, got: [], n: 0, top: 0, seen: 0, met: 0 }, // 오늘의 드래프트 (2026-12-26; tests/day-rules.test.js)
    away: { v: 1, out: [], run: null, seen: {}, fin: [] }, // 한 판 against somebody who is not there (2026-12-27; tests/away.test.js)
    tk: { e: 70, n: 4, h: 2, d: 8, day: TICKET_DAY, o: 1, a: 0, m: 0, w: 0, c: 0, b: 0 }, // 티켓 (2026-12-27; tests/tickets.test.js), the last key
  });
  assert.deepEqual(Object.keys(s), ['v', 'rev', 'savedAt', 'coins', 'inv', 'owned', 'copies', 'enh', 'newIds', 'current', 'lastResult', 'best', 'bestXI',
    'history', 'stats', 'daily', 'missions', 'scout', 'ach', 'codes', 'gifts', 'titles', 'settings', 'metrics', 'trade', 'league', 'social', 'goals', 'day', 'away', 'tk'], 'key order (byte-identical round trips)');
  assert.deepEqual(Object.keys(s.inv), ['reroll', 'charm', 'mom', 'pick']);
  assert.equal('vault' in s, false, 'the 영구 소유 vault is gone: the 도감 is the permanent collection');
  assert.equal(L.newSave().settings.formation, D.DEFAULT_FORMATION);
  const a = L.newSave(), b = L.newSave();
  a.inv.reroll = 5;
  a.history.push(1);
  a.metrics.packsByGrade[0] = 9;
  a.copies['KHB-0'] = 2;
  a.titles.push('정점의 감독');
  assert.equal(b.inv.reroll, 0);
  assert.equal(b.history.length, 0);
  assert.deepEqual(b.titles, []);
  assert.deepEqual(b.metrics, NEW_METRICS, 'fresh objects every time');
  assert.deepEqual(b.copies, {});
  // the vault functions are gone (nothing may call them); has / addOwned stay as the SPEC 4.4 names
  for (const gone of ['inVault', 'addVault', 'vaultIds', 'PACK_REFUND_BY_TIER']) assert.equal(gone in L, false, gone);
});

test('hand-made teams fit their slots (real positions); 3-2-1 is the default everywhere', () => {
  assertFits('231', TEAM_231, 'TEAM_231');
  assertFits('321', TEAM_321, 'TEAM_321');
  assertFits('321', TEAM_KH01_321, 'TEAM_KH01_321');
  assertFits('312', TEAM_SY_312, 'TEAM_SY_312');
  assertFits('222', TEAM_B_222, 'TEAM_B_222');
  assertFits('222', TEAM_MOM_222, 'TEAM_MOM_222');
  assertFits('321', TEAM_REPEAT_321, 'TEAM_REPEAT_321');
  assert.deepEqual(repeatedCards(TEAM_REPEAT_321), ['KH01-1', 'SY02-1'], 'TEAM_REPEAT_321 uses two cards twice');
  assert.deepEqual(repeatedPersons(TEAM_REPEAT_321), ['KH1', 'SY1', 'SY1'], '... and 김규승 three times (two editions)');
  const f = D.FORMATIONS['231'];
  assert.deepEqual(OLD_TEAM_231.map((id, i) => card(id).pos === f.slots[i].pos), [true, false, false, false, false, true, false],
    'the old team no longer fits (5 misfits)');
  // the default formation: a new save, an unknown id, a missing id, the 도감 best 7, a bad stored setting
  const s = L.newSave();
  for (const bad of [undefined, null, '', '433', 231]) {
    L.startDraft(s, bad);
    assert.equal(s.current.formation, bad === 231 ? '231' : '321', String(bad));
  }
  assert.equal(L.albumBestTeam(L.newSave()).formation, '321');
  assert.equal(L.migrate({ settings: { formation: '433' } }).settings.formation, '321');
  assert.equal(L.migrate({ settings: { formation: '312' } }).settings.formation, '312');
  assert.equal(L.setSetting(s, 'formation', '312'), true);
  assert.equal(s.settings.formation, '312');
});

test('todayKey / yesterdayKey use the local date (KST), never UTC', () => {
  const early = day(2026, 12, 17, 3, 30); // 2026-12-16 18:30 UTC
  assert.equal(early.toISOString().slice(0, 10), '2026-12-16');
  assert.equal(L.todayKey(early), '2026-12-17');
  assert.equal(L.todayKey(day(2026, 12, 17, 0, 0)), '2026-12-17');
  assert.equal(L.todayKey(day(2026, 12, 17, 23, 59)), '2026-12-17');
  assert.equal(L.yesterdayKey(early), '2026-12-16');
  assert.equal(L.yesterdayKey(day(2027, 1, 1)), '2026-12-31');
  assert.equal(L.yesterdayKey(day(2028, 3, 1)), '2028-02-29');
  assert.equal(L.yesterdayKey(day(2027, 3, 1)), '2027-02-28');
  assert.equal(L.todayKey(early.getTime()), '2026-12-17');
  assert.match(L.todayKey(), /^\d{4}-\d{2}-\d{2}$/);
});

test('도감: addCopy / isOwned / copiesOf / totalCopies / counts / newIds (has and addOwned are the SPEC 4.4 names)', () => {
  const s = L.newSave();
  assert.equal(L.isOwned(s, 'KH01-0'), false);
  assert.equal(L.has(s, 'KH01-0'), false);
  assert.equal(L.copiesOf(s, 'KH01-0'), 0);
  assert.deepEqual(L.addCopy(s, 'KH01-0'), { isNew: true, copies: 1 });
  assert.deepEqual(L.addCopy(s, 'KH01-0'), { isNew: false, copies: 2 }, 'a duplicate is one more copy');
  assert.equal(L.addOwned(s, 'KH01-6'), true);
  assert.equal(L.addOwned(s, 'KH01-6'), false, 'addOwned adds a copy too (it is addCopy(...).isNew)');
  for (const bad of ['nope', '__proto__', 'constructor', 'KH01-7', '', null, 5, undefined, {}]) {
    assert.deepEqual(L.addCopy(s, bad), { isNew: false, copies: 0 }, String(bad));
    assert.equal(L.addOwned(s, bad), false);
    assert.equal(L.isOwned(s, bad), false);
    assert.equal(L.copiesOf(s, bad), 0);
  }
  assert.deepEqual(s.owned, { KH01: 0b1000001 });
  assert.deepEqual(s.copies, { 'KH01-0': 2, 'KH01-6': 2 });
  assert.deepEqual(s.newIds, ['KH01-0', 'KH01-6'], 'NEW badge once per card');
  assert.equal(L.isOwned(s, 'KH01-6'), true);
  assert.equal(L.has(s, 'KH01-6'), true);
  assert.equal(L.isOwned(s, 'KH01-1'), false);
  assert.equal(L.ownedCount(s), 2, 'distinct cards');
  assert.equal(L.totalCopies(s), 4, 'copies');
  assert.equal(L.squadOwnedCount(s, 'KH01'), 2);
  assert.equal(L.squadOwnedCount(s, 'XX'), 0);
  assert.deepEqual(L.ownedIds(s), ['KH01-0', 'KH01-6']);
  for (const c of db.cards) L.addCopy(s, c.id);
  assert.equal(L.ownedCount(s), 84);
  assert.equal(L.totalCopies(s), 84 + 2 + 2);
  assert.equal(Object.keys(s.owned).length, 12);
  assert.ok(Object.values(s.owned).every((m) => m === 127));
  assert.equal(s.newIds.length, 84);
  assert.equal(Object.keys(s.copies).length, 84);
  // the count stops at COPIES_MAX
  assert.equal(L.COPIES_MAX, 999);
  for (let i = 0; i < L.COPIES_MAX + 5; i++) L.addCopy(s, 'KHB-0');
  assert.equal(L.copiesOf(s, 'KHB-0'), L.COPIES_MAX);
  assert.deepEqual(L.addCopy(s, 'KHB-0'), { isNew: false, copies: L.COPIES_MAX });
  // owned is the index: a card in owned without a count has 1 copy; a count without owned is not in the 도감
  const t = L.newSave();
  t.owned = { KHB: 0b1 };
  t.copies = { 'KHB-1': 5, 'KHB-0': 'junk' };
  assert.deepEqual([L.copiesOf(t, 'KHB-0'), L.copiesOf(t, 'KHB-1'), L.isOwned(t, 'KHB-1')], [1, 0, false]);
  assert.deepEqual(L.addCopy(t, 'KHB-0'), { isNew: false, copies: 2 });
  assert.deepEqual(L.addCopy(t, 'KHB-1'), { isNew: true, copies: 1 }, 'a stray count without the owned bit starts over');
  // broken containers are repaired, never thrown on
  const u = L.newSave();
  u.owned = 'x';
  u.copies = null;
  u.newIds = 7;
  assert.equal(L.totalCopies(u), 0);
  assert.deepEqual(L.addCopy(u, 'PPB-6'), { isNew: true, copies: 1 });
  assert.deepEqual([u.owned, u.copies, u.newIds], [{ PPB: 64 }, { 'PPB-6': 1 }, ['PPB-6']]);
  assert.deepEqual(L.addCopy(null, 'PPB-6'), { isNew: false, copies: 0 });
});

test('prototype-ish ids never resolve (constructor, __proto__, toString)', () => {
  for (const bad of ['constructor', '__proto__', 'toString', 'hasOwnProperty']) {
    const s = L.newSave();
    L.startDraft(s, bad);
    assert.equal(s.current.formation, '321', bad);
    // falls back to 3-2-1 (TEAM_321 scores differently in 2-3-1 slots, so this tells them apart)
    assert.deepEqual(L.teamStats(bad, TEAM_321), L.teamStats('321', TEAM_321), bad);
    assert.notDeepEqual(L.teamStats(bad, TEAM_321), L.teamStats('231', TEAM_321), bad);
    assert.equal(L.albumBestTeam(s, bad).formation, '321');
    assert.equal(L.setSetting(s, 'formation', bad), false);
    assert.equal(L.has(s, bad), false);
    assert.equal(L.isOwned(s, bad), false);
    assert.equal(L.copiesOf(s, bad), 0);
    assert.deepEqual(L.addCopy(s, bad), { isNew: false, copies: 0 });
    assert.equal(L.squadOwnedCount(s, bad), 0);
    assert.deepEqual(L.openSlotsFor(s, bad), []);
    assert.equal(L.buy(s, bad).ok, false);
    assert.equal(L.buyFeatured(s, bad, TODAY).ok, false);
    assert.equal(L.replaceBestXI(s, 0, bad).ok, false);
    assert.deepEqual(L.bestXICandidates(s, bad), []);
    assert.deepEqual(L.packOdds(bad), L.packOdds(1), 'an unknown grade reads as 루키 팩, like drawPack');
    assert.equal(L.drawPack(bad, seeded(1)).length, 3);
    assert.equal(L.claimMission(s, bad, TODAY).ok, false);
    assert.equal(L.claimAchievement(s, bad).ok, false);
    assert.equal(L.importCode(bad), null);
    s.current.formation = bad; // corrupted in memory: no crash, no spin
    assert.equal(L.spin(s, {}, Math.random), null);
    assert.equal(L.canReroll(s), false);
    assert.equal(L.pick(s, 'KHB-0', 0).ok, false);
    assert.equal(L.finishDraft(s, TODAY), null);
  }
  const s = L.newSave();
  s.missions = { date: L.todayKey(TODAY), ids: ['d1', 'zz', 'd3'], prog: {}, claimed: [] };
  assert.equal(L.missionsToday(s, TODAY).length, 3, 'junk mission ids re-roll');
  s.daily = null;
  assert.equal(L.dailyStatus(s, TODAY).canClaim, true);
  // a copies map with prototype-ish keys never resolves them (JSON.parse makes own __proto__ keys)
  const m = L.migrate(JSON.parse('{"copies":{"__proto__":5,"constructor":3,"toString":2,"KHB-0":2}}'));
  assert.deepEqual(m.copies, { 'KHB-0': 2 });
  assert.equal(Object.getPrototypeOf(m.copies), Object.prototype);
  assert.deepEqual(m.owned, { KHB: 1 });
});

test('extras: clearNewIds / setSetting', () => {
  const s = L.newSave();
  ['KHB-0', 'KHB-1', 'KHB-2'].forEach((id) => L.addOwned(s, id));
  L.clearNewIds(s, 'KHB-1');
  assert.deepEqual(s.newIds, ['KHB-0', 'KHB-2']);
  L.clearNewIds(s);
  assert.deepEqual(s.newIds, []);
  assert.equal(L.has(s, 'KHB-1'), true, 'still owned');
  assert.equal(L.setSetting(s, 'sound', false), true);
  assert.equal(L.setSetting(s, 'fast', 'yes'), false);
  assert.equal(L.setSetting(s, 'formation', '222'), true);
  assert.equal(L.setSetting(s, 'formation', '442'), false);
  assert.equal(L.setSetting(s, 'evil', 1), false);
  assert.deepEqual(s.settings, { sound: false, fast: false, formation: '222', music: true, tutorial: false });
});

// ---------------------------------------------------------------------------
// Chemistry and team rating
// ---------------------------------------------------------------------------

test('teamStats chemistry cases', () => {
  // 3-2-1 from one squad: 12 edges x 3 -> min(100, 150) = 100, bonus 3
  let ts = L.teamStats('321', TEAM_KH01_321);
  assert.equal(ts.filled, 7);
  assert.equal(ts.chem, 100);
  assert.equal(ts.chemBonus, 3);
  assert.equal(ts.links.length, 12);
  assert.ok(ts.links.every((l) => l.score === 3));
  assert.equal(ts.avgRounded, Math.round(db.squadById.KH01.strength));
  assert.equal(ts.rating, Math.min(124, Math.round(db.squadById.KH01.strength) + 3));

  // 3-1-2, one lab, linked players never from the same edition: 11 edges x 2 = 22 -> exactly 100
  ts = L.teamStats('312', TEAM_SY_312);
  assert.equal(ts.chem, 100);
  assert.equal(ts.chemBonus, 3);
  assert.equal(ts.links.length, 11);
  assert.ok(ts.links.every((l) => l.score === 2));

  // 2-2-2 of 기본 cards, linked players never from the same lab: nothing links
  ts = L.teamStats('222', TEAM_B_222);
  assert.equal(ts.chem, 0);
  assert.equal(ts.chemBonus, 0);
  assert.deepEqual(ts.links, []);

  // mixed 2-3-1: 3 + 2 + 2 + 3 + 1 = 11 -> round(1100 / 24) = 46 -> +1
  ts = L.teamStats('231', TEAM_231);
  assert.equal(ts.chem, 46);
  assert.equal(ts.chemBonus, 1);
  assert.deepEqual(ts.links, [
    { a: 0, b: 1, score: 3 }, { a: 0, b: 2, score: 2 }, { a: 1, b: 2, score: 2 },
    { a: 3, b: 5, score: 3 }, { a: 4, b: 5, score: 1 }, // PP02-0 / SY02-4 both from match 02
  ]);
  const avg = sum(TEAM_231.map((id) => card(id).ovr)) / 7;
  assert.ok(Math.abs(ts.avg - avg) < 1e-12);
  assert.equal(ts.rating, Math.round(avg) + 1);

  // mixed 3-2-1: four same-lab links + one same-squad link = 11 -> 46 -> +1 ...
  ts = L.teamStats('321', TEAM_321);
  assert.deepEqual(ts.links, [
    { a: 1, b: 2, score: 2 }, { a: 1, b: 3, score: 2 }, { a: 2, b: 5, score: 2 }, { a: 3, b: 6, score: 2 }, { a: 5, b: 6, score: 3 },
  ]);
  assert.deepEqual([ts.chem, ts.chemBonus], [46, 1]);
  // ... and the same 7 cards in 2-3-1 slots link differently: 2 + 3 + 2 + 2 + 3 = 12 -> 50 -> +2
  ts = L.teamStats('231', TEAM_321);
  assert.deepEqual([ts.chem, ts.chemBonus], [50, 2]);

  // live during the draft: all edges stay in the denominator
  ts = L.teamStats('231', ['KH01-0', 'KH01-1', null, null, null, null, null]);
  assert.equal(ts.filled, 2);
  assert.equal(ts.chem, 13); // round(300 / 24 = 12.5)
  assert.equal(ts.chemBonus, 0);
  assert.equal(ts.avgRounded, Math.round((card('KH01-0').ovr + card('KH01-1').ovr) / 2));

  // empty / garbage
  ts = L.teamStats('231', Array(7).fill(null));
  assert.deepEqual([ts.filled, ts.avg, ts.chem, ts.chemBonus, ts.rating, ts.links.length], [0, 0, 0, 0, 0, 0]);
  ts = L.teamStats('nope', ['junk', 'KH01-2']);
  assert.equal(ts.filled, 1);

  // repeated cards (SPEC 3.6): every slot counts - the same card twice weighs twice in the average,
  // two copies of one card on a linked pair are "same squad" (3), the same player in another edition
  // of their lab is "same lab" (2)
  ts = L.teamStats('321', TEAM_REPEAT_321);
  const rep = expectedStats('321', TEAM_REPEAT_321);
  assert.equal(ts.filled, 7);
  assert.ok(Math.abs(ts.avg - sum(TEAM_REPEAT_321.map((id) => card(id).ovr)) / 7) < 1e-12, 'avg over the 7 slots');
  assert.deepEqual([ts.chem, ts.chemBonus, ts.rating], [rep.chem, rep.chemBonus, rep.rating]);
  assert.deepEqual(ts.links, [
    { a: 0, b: 1, score: 3 }, { a: 0, b: 2, score: 3 }, { a: 1, b: 2, score: 3 }, // KH01-1 twice + 천서준 (KH01)
    { a: 3, b: 4, score: 3 }, { a: 4, b: 5, score: 2 },                            // SY02-1 twice, then 김규승 기본
  ]);
  assert.equal(ts.chem, Math.round(1400 / 24), '3 + 3 + 3 + 3 + 2 = 14 of 24');

  // thresholds and the 99 cap against the independent implementation, on random valid teams
  // (every other team drawn with repeats allowed, as the draft now allows them)
  const rng = seeded(5);
  let withRepeats = 0;
  for (let k = 0; k < 3000; k++) {
    const fid = D.FORMATION_IDS[k % D.FORMATION_IDS.length];
    const f = D.FORMATIONS[fid];
    const used = new Set();
    const ids = f.slots.map((slot) => {
      const options = db.cards.filter((c) => c.pos === slot.pos && (k % 2 === 1 || !used.has(c.person)));
      const c = options[Math.floor(rng() * options.length)];
      used.add(c.person);
      return c.id;
    });
    if (repeatedPersons(ids).length) withRepeats += 1;
    const got = L.teamStats(fid, ids);
    const exp = expectedStats(fid, ids);
    assert.equal(got.chem, exp.chem);
    assert.equal(got.chemBonus, exp.chemBonus);
    assert.equal(got.rating, exp.rating);
    assert.equal(sum(got.links.map((l) => l.score)), exp.sigma);
  }
  assert.ok(withRepeats > 300, `${withRepeats} random teams with a player more than once`);
});

// ---------------------------------------------------------------------------
// Draft rules
// ---------------------------------------------------------------------------

test('draft flow: startDraft / spin / pick / reroll / abandon preconditions', () => {
  const rng = seeded(11);
  const s = L.newSave();
  assert.equal(L.spin(s, {}, rng), null, 'no draft');
  assert.equal(L.finishDraft(s, TODAY), null);
  s.inv.charm = 2;
  s.lastResult = { stale: true };
  L.startDraft(s, '321', TODAY);
  // startedAt / sawLegend: playtest data (SPEC 3.13b); freshIds: the picks new to the 도감 (SPEC 3.12);
  // spinSpent: the coins this draft's spins cost (SPIN_COST each, the user's rule of 2026-12-18)
  assert.deepEqual(s.current, {
    formation: '321', slots: Array(7).fill(null), freeRerolls: 1, charm: true, roll: null, spins: 0, spinSpent: 0,
    startedAt: TODAY.getTime(), sawLegend: false, freshIds: [],
  });
  assert.deepEqual(Object.keys(s.current), ['formation', 'slots', 'freeRerolls', 'charm', 'roll', 'spins', 'spinSpent', 'startedAt', 'sawLegend', 'freshIds']);
  assert.equal(s.inv.charm, 1);
  assert.equal(s.lastResult, null, 'a new draft drops the old result');
  assert.equal(s.settings.formation, '321');
  assert.equal(L.canReroll(s), false);
  assert.equal(L.reroll(s, rng), null);
  assert.equal(L.spin(s, { mom: true }, rng), null, 'MOM spin without a ticket');
  assert.equal(s.current.spins, 0);
  assert.deepEqual([s.coins, s.current.spinSpent], [L.START_COINS, 0], 'refused spins cost nothing');

  const roll = L.spin(s, {}, rng);
  assert.ok(roll && roll.cards.length === 4 && roll.mom === false);
  assert.deepEqual(s.current.roll, roll);
  assert.equal(s.current.spins, 1);
  assert.deepEqual([s.coins, s.current.spinSpent], [L.START_COINS - L.SPIN_COST, L.SPIN_COST], 'a spin costs SPIN_COST');
  assert.equal(L.spin(s, {}, rng), null, 'cards are showing');
  assert.equal(s.coins, L.START_COINS - L.SPIN_COST, '... and that refused spin costs nothing');
  roll.cards.push('KHB-0'); // the returned roll is a copy
  assert.equal(s.current.roll.cards.length, 4);

  // reroll: the free one first, then tickets - neither costs coins
  assert.equal(L.canReroll(s), true);
  const r2 = L.reroll(s, rng, TODAY);
  assert.ok(r2);
  assert.equal(s.current.freeRerolls, 0);
  assert.equal(s.stats.rerolls, 1);
  assert.equal(L.canReroll(s), false);
  assert.equal(L.reroll(s, rng), null);
  s.inv.reroll = 2;
  assert.ok(L.reroll(s, rng, TODAY));
  assert.equal(s.inv.reroll, 1);
  assert.equal(s.stats.rerolls, 2);
  assert.equal(s.current.spins, 3);
  assert.deepEqual([s.coins, s.current.spinSpent], [L.START_COINS - L.SPIN_COST, L.SPIN_COST], 'rerolls are free');

  // pick errors
  const cur = s.current;
  const shown = cur.roll.cards;
  assert.equal(L.pick(s, 'nope', 0).ok, false);
  const notShown = db.cards.find((c) => !shown.includes(c.id)).id;
  assert.equal(L.pick(s, notShown, 0).reason, '이번에 나온 카드가 아니에요');
  const id = shown.find((x) => L.openSlotsFor(s, x).length);
  const open = L.openSlotsFor(s, id);
  const wrong = [0, 1, 2, 3, 4, 5, 6].find((i) => !open.includes(i));
  assert.equal(L.pick(s, id, wrong).reason, '포지션이 맞지 않아요');
  assert.equal(L.pick(s, id, 9).ok, false);
  assert.equal(L.pick(s, id, -1).ok, false);
  assert.equal(L.totalCopies(s), 0, 'a refused pick adds nothing to the 도감');
  const res = L.pick(s, id, open[0]);
  assert.deepEqual(res, { ok: true, complete: false, isNew: true, copies: 1 });
  assert.equal(cur.slots[open[0]], id);
  assert.equal(cur.roll, null);
  // the picked card is in the 도감 right away - only it, not the other cards shown
  assert.deepEqual(L.ownedIds(s), [id]);
  assert.deepEqual(cur.freshIds, [id]);
  assert.equal(L.pick(s, id, open[0]).reason, '먼저 스핀해 주세요');
  // Nothing on the team is excluded (SPEC 3.6, the user's rule from 2026-12-17): the card just placed -
  // and its player in the other editions - keep coming up, a pack still never shows a card twice, and
  // openSlotsFor treats them like any other card (every open slot of their position).
  const person = card(id).person;
  const openOfPos = (cid) => cur.slots.map((x, i) => (x === null && D.FORMATIONS['321'].slots[i].pos === card(cid).pos ? i : -1)).filter((i) => i >= 0);
  let sameCard = 0, samePerson = 0, refused = 0, given = 0;
  for (let k = 0; k < 200; k++) {
    // 200 spins run the player out of coins: SPIN_COST each while they last, then no spin at all (never a
    // free one, the user's rule of 2026-12-19) until coins come from somewhere else
    if (s.coins < L.SPIN_COST) {
      const before = clone(s);
      assert.equal(L.spin(s, {}, rng), null, `spin ${k} with ${s.coins} coins: refused`);
      assert.deepEqual(s, before, 'a refused spin changes nothing');
      refused += 1;
      s.coins += 5 * L.SPIN_COST;
      given += 5 * L.SPIN_COST;
    }
    const coins = s.coins, spent = s.current.spinSpent;
    const paid = L.SPIN_COST;
    const r = L.spin(s, {}, rng);
    assert.deepEqual([s.coins, s.current.spinSpent], [coins - paid, spent + paid], `spin ${k}: paid`);
    assert.equal(r.cards.length, 4, 'a pack shows 4 of the squad\'s 7 cards, players on the team included');
    assert.equal(new Set(r.cards).size, 4, 'a pack never shows the same card twice');
    if (r.cards.includes(id)) sameCard += 1;
    if (r.cards.some((c) => c !== id && card(c).person === person)) samePerson += 1;
    for (const other of db.personById[person].cardIds) assert.deepEqual(L.openSlotsFor(s, other), openOfPos(other), other);
    s.current.roll = null;
  }
  assert.ok(sameCard > 0, `${id} (already on the team) comes up again`);
  assert.ok(samePerson > 0, `${card(id).name} comes up again in another edition`);
  // the first spin and these 200 were all paid: the 300 coins ran out on the way, and each time the spin
  // was refused until more coins came
  assert.deepEqual([s.coins, s.current.spinSpent], [L.START_COINS + given - 201 * L.SPIN_COST, 201 * L.SPIN_COST]);
  assert.equal(refused > 0, L.SPIN_COST > 0, `out of coins ${refused} times (never, now that spins are free)`);
  assert.equal(s.metrics.spinCoins, s.current.spinSpent, 'metrics.spinCoins = the coins paid for spins');
  assert.equal(s.stats.coinsEarned, 0, 'spending is not earning');
  const filledSlot = open[0];
  L.spin(s, {}, rng);
  const fitting = s.current.roll.cards.find((c) => L.openSlotsFor(s, c).length);
  if (card(fitting).pos === D.FORMATIONS['321'].slots[filledSlot].pos) {
    assert.equal(L.pick(s, fitting, filledSlot).reason, '이미 채워진 자리예요');
  }

  assert.equal(L.abandonDraft(s), true);
  assert.equal(s.current, null);
  assert.equal(L.abandonDraft(s), false);
  // unknown formation falls back to 3-2-1 (the default); the last charm is used, then none
  L.startDraft(s, 'bogus');
  assert.equal(s.current.formation, '321');
  assert.equal(s.current.charm, true);
  assert.equal(s.inv.charm, 0);
  L.startDraft(s, '222');
  assert.equal(s.current.charm, false);
  assert.equal(s.inv.charm, 0);
});

// ---------------------------------------------------------------------------
// 3,000+ bot drafts
// ---------------------------------------------------------------------------

function chemGain(save, cardId, slot) {
  const cur = save.current;
  const f = D.FORMATIONS[cur.formation];
  const c = card(cardId);
  let g = 0;
  for (const [a, b] of f.edges) {
    const o = a === slot ? b : b === slot ? a : -1;
    if (o < 0 || !cur.slots[o]) continue;
    const d = card(cur.slots[o]);
    g += d.squad === c.squad ? 3 : d.lab === c.lab ? 2 : d.edition !== 'B' && d.edition === c.edition ? 1 : 0;
  }
  return g;
}

/** Bot: highest OVR + chemistry gain among the placeable cards. */
function botChoice(save, roll) {
  let best = null;
  for (const id of roll.cards) {
    for (const slot of L.openSlotsFor(save, id)) {
      const score = card(id).ovr + chemGain(save, id, slot);
      if (!best || score > best.score) best = { id, slot, score };
    }
  }
  return best;
}

/**
 * Validates a roll against the draft state (SPEC 3.6). Nothing on the team is excluded: a pack is
 * always 4 different cards of the rolled squad (players already on the team included), something in
 * it fits an open slot, and a MOM ticket always shows its MOM card. Returns how many of the pack's
 * cards are already on the team: [same card, same player in another edition].
 */
function checkRoll(save, roll, usedMom) {
  const cur = save.current;
  assert.ok(roll, 'spin returned a roll');
  assert.deepEqual(cur.roll, roll);
  assert.equal(roll.mom, usedMom);
  const squad = db.squadById[roll.squad];
  assert.ok(squad, 'roll squad exists');
  assert.equal(new Set(roll.cards).size, roll.cards.length, 'a pack never shows the same card twice');
  for (const id of roll.cards) {
    assert.ok(card(id), id);
    assert.equal(card(id).squad, roll.squad, 'cards come from the rolled squad');
  }
  assert.equal(roll.cards.length, Math.min(4, squad.cardIds.length), 'nothing on the team is excluded: always 4 of the 7');
  assert.ok(roll.cards.some((id) => L.openSlotsFor(save, id).length > 0), 'no soft-lock: something fits');
  const open = new Set(cur.slots.map((id, i) => (id ? null : D.FORMATIONS[cur.formation].slots[i].pos)).filter(Boolean));
  for (const id of roll.cards) assert.equal(L.openSlotsFor(save, id).length > 0, open.has(card(id).pos), `${id} placeable iff its position is open`);
  if (usedMom) {
    assert.ok(MOM_SQUADS.includes(roll.squad), 'MOM ticket lands on a MOM squad');
    assert.ok(roll.cards.includes(squad.cardIds.find((id) => card(id).mom)), 'MOM card guaranteed (even when it is on the team already)');
    // a ticket is never wasted when some MOM card could be placed
    const usable = MOM_SQUADS.filter((sid) => open.has(db.personById[db.squadById[sid].mom].pos));
    if (usable.length) assert.ok(usable.includes(roll.squad), `MOM squad ${roll.squad} with a placeable MOM card (${usable})`);
  }
  const onTeam = cur.slots.filter(Boolean);
  const persons = new Set(onTeam.map((id) => card(id).person));
  return [
    roll.cards.filter((id) => onTeam.includes(id)).length,
    roll.cards.filter((id) => !onTeam.includes(id) && persons.has(card(id).person)).length,
  ];
}

const SIM = {
  ratings: { normal: [], charm: [], mom: [] }, byFormation: {}, coins: [], coinsWithPk: [], byIndex: [], pk: { taken: 0, goals: 0, bonus: 0 }, drafts: 0,
  // SPEC 3.6 repeats: rolls offering a card / a player already on the team, finished teams with a card
  // or a player more than once, and repeated cards that were new to the 도감 (paid once as "fresh")
  repeats: { rolls: 0, offeredCard: 0, offeredPerson: 0, teamsCard: 0, teamsPerson: 0, freshRepeated: 0, momTwice: 0 },
  // mission s2 (스타 등급 이상 카드 2장, by tier): 스타/레전드 cards per finished team, by mode
  starPlus: { normal: [], charm: [], mom: [] },
  // 도감 after 15 drafts (copies kept): distinct cards and copies per career
  album: { distinct: [], copies: [] },
  // spin costs (SPIN_COST a spin, MOM-ticket spins included, rerolls free; 2026-12-18), per draft by
  // career purse: 'normal' keeps its coins (starts with 300), 'broke' has 0 before every draft (spent
  // everything in the shop), 'low' has 0..7 spins' worth minus one before every draft
  spin: { spent: { normal: [], broke: [], low: [] }, net: { normal: [], broke: [], low: [] }, paid: 0, refused: 0, rerolls: 0 },
};

/** The bot careers' purse before each draft (see SIM.spin): k % 4 = 1 broke, 3 low, else normal. */
const purseOf = (k) => (k % 4 === 1 ? 'broke' : k % 4 === 3 ? 'low' : 'normal');

test('3,000 bot drafts over all formations and modes: valid rolls, no soft-lock, rewards = formula, every spin costs SPIN_COST (refused when broke)', () => {
  const CAREERS = 200, PER_CAREER = 15;
  const MODES = ['normal', 'charm', 'mom'];
  for (let k = 0; k < CAREERS; k++) {
    const rng = seeded(1000 + k);
    const save = L.newSave();
    assert.equal(L.redeemCode(save, 'HATTRICK').ok, true); // 3 reroll tickets per career
    const purse = purseOf(k);
    let expBest = null, careerSpent = 0;
    for (let d = 0; d < PER_CAREER; d++) {
      const formation = D.FORMATION_IDS[(k + d) % D.FORMATION_IDS.length];
      const mode = MODES[(k + 2 * d) % 3];
      if (mode === 'charm') save.inv.charm += 1;
      if (mode === 'mom') save.inv.mom += 1;
      // (the coins never change the draw: the same rng calls whatever the purse)
      if (purse === 'broke') save.coins = 0;
      if (purse === 'low') save.coins = (k + 3 * d) % 70;
      const now = day(2026, 12, 17 + Math.floor(d / 3), 12);
      const bx = L.bestXIView(save);
      const before = {
        coins: save.coins, owned: new Set(L.ownedIds(save)), stats: { ...save.stats }, best: save.best && clone(save.best),
        copies: copiesMap(save), total: L.totalCopies(save), bxRating: bx ? bx.stats.rating : null,
      };

      L.startDraft(save, formation, day(2026, 12, 17 + Math.floor(d / 3), 11, 57));
      assert.equal(save.current.charm, mode === 'charm');
      const momRound = mode === 'mom' ? Math.floor(rng() * 7) : -1;
      let granted = 0; // coins that came from outside during this draft (see the spin loop)
      const seen = (got) => {
        SIM.repeats.rolls += 1;
        if (got[0]) SIM.repeats.offeredCard += 1;
        if (got[1]) SIM.repeats.offeredPerson += 1;
      };
      TK.give(save, { d: 1 });   // (a draft costs a 드래프트 티켓 since 2026-12-27: tests/tickets.test.js; what is tested here are the rolls)
      for (let r = 0; r < 7; r++) {
        const useMom = r === momRound;
        const tickets = save.inv.mom;
        // every spin pays SPIN_COST (a MOM-ticket spin too); with fewer coins the spin is refused and nothing
        // changes (the user's rule of 2026-12-19: never free) - the bot then gets one spin's coins from
        // outside, as a player would from 출석 or a mission, and those are booked in `granted`
        assert.deepEqual(L.spinCost(save), { cost: L.SPIN_COST, short: save.coins < L.SPIN_COST });
        if (save.coins < L.SPIN_COST) {
          const snap = clone(save);
          assert.equal(L.spin(save, { mom: useMom }, seeded(1)), null, 'no coins, no spin');
          assert.deepEqual(save, snap, 'a refused spin changes nothing (no ticket used either)');
          SIM.spin.refused += 1;
          const top = L.SPIN_COST - save.coins;
          save.coins += top;
          granted += top;
        }
        const coins = save.coins, spent = save.current.spinSpent;
        const paid = L.SPIN_COST;
        let roll = L.spin(save, { mom: useMom }, rng);
        seen(checkRoll(save, roll, useMom));
        assert.equal(save.inv.mom, tickets - (useMom ? 1 : 0));
        assert.deepEqual([save.coins, save.current.spinSpent], [coins - paid, spent + paid], `spin ${r}: paid`);
        SIM.spin.paid += 1;
        let choice = botChoice(save, roll);
        if (card(choice.id).ovr < 77 && L.canReroll(save)) {
          const c1 = save.coins, s1 = save.current.spinSpent;
          roll = L.reroll(save, rng, now);
          seen(checkRoll(save, roll, false));
          assert.deepEqual([save.coins, save.current.spinSpent], [c1, s1], 'a reroll costs no coins');
          SIM.spin.rerolls += 1;
          choice = botChoice(save, roll);
        }
        if (k % 25 === 0 && r === 3) {
          // a reload mid-draft keeps the same cards, the 도감 and the draft's fresh list, byte for byte
          const reloaded = L.migrate(clone(save));
          assert.deepEqual(reloaded, save);
          byteSame(reloaded, save, 'mid-draft reload');
        }
        // 도감 (2026-12-18): the pick adds one copy of the picked card - and of no other card shown
        const shown = roll.cards.map((id) => L.copiesOf(save, id));
        const res = L.pick(save, choice.id, choice.slot);
        const had = shown[roll.cards.indexOf(choice.id)];
        assert.deepEqual(res, { ok: true, complete: r === 6, isNew: had === 0, copies: had + 1 });
        roll.cards.forEach((id, j) => { if (id !== choice.id) assert.equal(L.copiesOf(save, id), shown[j], `${id} was only shown`); });
        assert.equal(save.current.freshIds.includes(choice.id), !before.owned.has(choice.id), 'freshIds = picks new to the 도감 in this draft');
      }
      assert.equal(L.spin(save, {}, rng), null, 'complete team: no more spins');

      const ids = save.current.slots.slice();
      const result = L.finishDraft(save, now);
      SIM.drafts += 1;
      assert.ok(result);
      // repeated cards are a valid team (SPEC 3.6): count them, the team is scored like any other
      if (repeatedCards(ids).length) SIM.repeats.teamsCard += 1;
      if (repeatedPersons(ids).length) SIM.repeats.teamsPerson += 1;
      if (repeatedCards(ids).some((id) => !before.owned.has(id))) SIM.repeats.freshRepeated += 1;
      if (repeatedCards(ids).some((id) => card(id).mom)) SIM.repeats.momTwice += 1;
      assert.deepEqual(result.ids, ids);
      ids.forEach((id, i) => assert.ok(D.fits(card(id).pos, D.FORMATIONS[formation].slots[i].pos)));

      const exp = expectedStats(formation, ids);
      assert.equal(result.rating, exp.rating);
      assert.equal(result.chem, exp.chem);
      assert.equal(result.chemBonus, exp.chemBonus);
      assert.equal(result.avg, Math.round(exp.avg * 10) / 10);
      // new to the 도감: every different card once, in slot order (a card placed twice is one new card)
      const fresh = [...new Set(ids)].filter((id) => !before.owned.has(id));
      const isBest = !before.best || exp.rating > before.best.rating;
      const coins = {
        base: 40, rating: Math.max(0, exp.rating - 72) * 6, chem: exp.chemBonus * 10, fresh: fresh.length * 6, record: isBest ? 100 : 0,
      };
      assert.deepEqual(result.coins, coins);
      assert.equal(result.total, sum(Object.values(coins)));
      assert.deepEqual(result.newIds, fresh);
      assert.equal(result.isBest, isBest);
      assert.equal(result.prevBest, before.best ? before.best.rating : null);
      assert.equal(result.moms, ids.filter((id) => card(id).mom).length);
      assert.equal(result.at, now.getTime());
      assert.equal(result.penalty, null);
      assert.equal(result.formation, formation);
      // spin costs: every one of the 7 spins pays SPIN_COST (never free since 2026-12-19); a player short
      // of coins had to get them from outside first (`granted`); the reward is paid in full on top, and
      // result.spinSpent says what the spins cost
      assert.equal(result.spinSpent, 7 * L.SPIN_COST);
      if (purse === 'broke') assert.equal(granted, 7 * L.SPIN_COST, 'from 0 coins every spin needed coins from outside');
      if (purse === 'normal') assert.equal(granted, 0, 'a player with coins pays every spin from the purse');
      assert.equal(save.coins, before.coins + granted - result.spinSpent + result.total);
      careerSpent += result.spinSpent;
      SIM.spin.spent[purse].push(result.spinSpent);
      SIM.spin.net[purse].push(result.total - result.spinSpent);
      assert.equal(save.lastResult, result);
      assert.equal(save.current, null);
      for (const id of ids) assert.ok(L.isOwned(save, id));
      for (const id of fresh) assert.ok(save.newIds.includes(id));
      assert.equal(L.ownedCount(save), before.owned.size + fresh.length, 'a card placed twice is one new card ...');
      // ... and one copy per slot: the 7 picks added 7 copies, finishDraft added none
      for (const id of new Set(ids)) assert.equal(L.copiesOf(save, id), before.copies[id] + ids.filter((x) => x === id).length, id);
      assert.equal(L.totalCopies(save), before.total + 7);
      // 베스트 VII: replaced only by a strictly better team; bestXIFrom = the rating it replaced (0 = none)
      const becameXI = before.bxRating === null || exp.rating > before.bxRating;
      assert.equal(result.bestXI, becameXI);
      if (becameXI) {
        assert.equal(result.bestXIFrom, before.bxRating === null ? 0 : before.bxRating);
        assert.deepEqual(save.bestXI, { formation, slots: ids, at: now.getTime() });
      } else {
        assert.equal('bestXIFrom' in result, false);
      }
      SIM.starPlus[mode].push(ids.filter((id) => isStarPlus(card(id))).length);
      if (isBest) expBest = { rating: exp.rating, ids };
      assert.equal(save.best.rating, expBest.rating);
      assert.deepEqual(save.best.ids, expBest.ids);
      assert.deepEqual(save.history[0], { rating: result.rating, avg: result.avg, chem: result.chem, formation, ids, at: result.at });
      assert.equal(save.history.length, Math.min(12, d + 1));
      assert.equal(save.stats.drafts, before.stats.drafts + 1);
      assert.equal(save.stats.ratingSum, before.stats.ratingSum + result.rating);
      assert.equal(save.stats.moms, before.stats.moms + result.moms);
      assert.equal(save.stats.coinsEarned, before.stats.coinsEarned + result.total);
      assert.equal(save.stats.bestChem, Math.max(before.stats.bestChem, result.chem));

      SIM.ratings[mode].push(result.rating);
      (SIM.byFormation[formation] ||= []).push(result.rating);
      SIM.coins.push(result.total);
      SIM.byIndex[d] = (SIM.byIndex[d] || 0) + result.total;
      let pkBonus = 0;
      if (d % 2 === 0) {
        const coinsBefore = save.coins;
        const pk = L.penalty(save, Math.floor(rng() * 3), rng, now);
        assert.ok(pk);
        assert.equal(pk.bonus, pk.goal ? result.total - result.coins.record : 0);
        assert.equal(pk.loss, pk.goal ? 0 : Math.min(coinsBefore, Math.floor((result.total - result.coins.record) / 2)), 'a failed kick halves the draft coins');
        assert.equal(save.coins, coinsBefore + pk.bonus - pk.loss);
        assert.equal(L.penalty(save, 1, rng, now), null, 'penalty once');
        SIM.pk.taken += 1;
        SIM.pk.goals += pk.goal ? 1 : 0;
        SIM.pk.bonus += pk.bonus;
        pkBonus = pk.bonus;
      }
      SIM.coinsWithPk.push(result.total + pkBonus);
      // a valid save survives migrate unchanged (reload / backup), byte for byte
      if (d % 5 === 4) {
        assert.deepEqual(L.migrate(clone(save)), save);
        byteSame(L.migrate(clone(save)), save, 'reload after a draft');
      }
      L.clearResult(save);
      assert.equal(save.lastResult, null);
    }
    SIM.album.distinct.push(L.ownedCount(save));
    SIM.album.copies.push(L.totalCopies(save));
    assert.equal(L.totalCopies(save), 7 * PER_CAREER, 'every pick of the career is a copy in the 도감');
    assert.equal(save.metrics.spinCoins, careerSpent, 'metrics.spinCoins = every coin paid for spins');
  }
  assert.ok(SIM.drafts >= 3000, `${SIM.drafts} drafts`);
  assert.deepEqual(Object.keys(SIM.byFormation).sort(), [...D.FORMATION_IDS].sort(), 'every formation was drafted');
  // SPEC 3.6: repeats are not only allowed, they actually happen in ordinary play - packs offer cards
  // and players already on the team, and the bot (best OVR + chemistry) places them again
  const R = SIM.repeats;
  assert.ok(R.offeredCard > 0 && R.offeredPerson > 0, `packs with a card (${R.offeredCard}) / a player (${R.offeredPerson}) already on the team`);
  assert.ok(R.teamsCard > 0, `${R.teamsCard} finished teams with the same card twice`);
  assert.ok(R.teamsPerson > R.teamsCard, `${R.teamsPerson} finished teams with a player twice (some in two editions)`);
  assert.ok(R.freshRepeated > 0, `${R.freshRepeated} teams where a card placed twice was new to the 도감 (paid once)`);
  // Every rating and reward above is checked exactly against SPEC 3.7 / 3.8. The SPEC 3.8 balance
  // target "median rating about 80-83" was set for a plain draft and a card pool averaging 78.0 OVR
  // (MOM_BONUS 8, no OVR_ADJUST). The user now tunes OVRs in data.js on purpose, and every team rating
  // moves with them, so that median is reported (with a NOTE when it leaves 80-83), not asserted here.
  // What the game code controls is asserted: bought boosts help, and the coin economy stays on target.
  const coinMean = mean(SIM.coins);
  assert.ok(mean(SIM.ratings.charm) > mean(SIM.ratings.normal), 'the charm (strong squads more often) raises team ratings');
  assert.ok(coinMean >= 120 && coinMean <= 220, `mean coins per draft ${coinMean.toFixed(1)} (target 120-220)`);
  // spins cost coins (2026-12-18) but drafting stays worth it: on average a player who pays all 7 spins
  // still gains coins from a draft; a player without coins gets no spin (refused, never free)
  const S2 = SIM.spin;
  assert.equal(S2.paid, 7 * SIM.drafts, 'one paid spin of the spin button per pick');
  assert.ok((S2.refused > 0) === (L.SPIN_COST > 0) && S2.rerolls > 0, `refused spins ${S2.refused}, rerolls ${S2.rerolls}`);
  assert.ok(S2.spent.broke.length > 0 && S2.spent.low.length > 0, 'broke and short drafts happened');
  const netMean = mean(S2.net.normal);
  assert.ok(netMean > 0, `net coins per draft after spin costs ${netMean.toFixed(1)} (a draft must stay worth it)`);
});

test('MOM ticket guarantee', () => {
  const waits = { yes: 0, no: 0 };
  for (let seed = 1; seed <= 400; seed++) {
    const rng = seeded(seed);
    const s = L.newSave();
    s.inv.mom = 3;
    L.startDraft(s, D.FORMATION_IDS[seed % D.FORMATION_IDS.length]);
    // fill a random number of rounds normally first
    const rounds = seed % 7;
    for (let r = 0; r < rounds; r++) {
      const roll = L.spin(s, {}, rng);
      const ch = botChoice(s, roll);
      L.pick(s, ch.id, ch.slot);
    }
    // what the draft's MOM button asks (draft.js momCardFits): is there an open slot for any MOM card?
    const fits = db.momCardIds.some((id) => L.openSlotsFor(s, id).length > 0);
    waits[fits ? 'no' : 'yes'] += 1;
    const roll = L.spin(s, { mom: true }, rng);
    checkRoll(s, roll, true);
    assert.equal(s.inv.mom, 2);
    // the ticket brings a MOM card that can be placed exactly when the button says so
    assert.equal(L.openSlotsFor(s, roll.cards.find((id) => card(id).mom)).length > 0, fits, `seed ${seed}`);
    assert.equal(L.spin(s, { mom: true }, rng), null, 'not while cards are showing');
    assert.equal(s.inv.mom, 2);
  }
  assert.ok(waits.yes > 5 && waits.no > 100, `both cases came up: ${JSON.stringify(waits)}`);
  // all four MOM squads come up from an empty team (MOM cards: 천서준 FW, 편지환 FW, 김규승 DF, 남경모 DF)
  assert.deepEqual(db.momCardIds.map((id) => `${card(id).name} ${card(id).pos}`).sort(),
    ['김규승 DF', '남경모 DF', '천서준 FW', '편지환 FW']);
  for (const fid of D.FORMATION_IDS) {
    const seen = new Set();
    for (let seed = 1; seed <= 200; seed++) {
      const s = L.newSave();
      s.inv.mom = 1;
      L.startDraft(s, fid);
      const roll = L.spin(s, { mom: true }, seeded(seed));
      seen.add(roll.squad);
      assert.ok(roll.cards.includes(db.squadById[roll.squad].cardIds.find((id) => card(id).mom)));
    }
    assert.deepEqual([...seen].sort(), [...MOM_SQUADS].sort(), fid);
  }
  // FW slot taken (천서준 and 편지환 are FWs) and 김규승 already on the team: both DF MOM cards can still
  // be placed - 김규승 may be used again (SPEC 3.6) - so the ticket lands on SY02 or KH03, never on a
  // FW MOM squad, and both come up
  const dfMom = new Set();
  for (let seed = 1; seed <= 50; seed++) {
    const s = L.newSave();
    s.inv.mom = 1;
    L.startDraft(s, '321');
    s.current.slots[0] = 'PPB-4'; // 민길현 FW
    s.current.slots[3] = 'SYB-1'; // 김규승 DF
    const roll = L.spin(s, { mom: true }, seeded(seed));
    checkRoll(s, roll, true);
    assert.ok(['SY02', 'KH03'].includes(roll.squad), roll.squad);
    const mc = roll.squad === 'SY02' ? 'SY02-1' : 'KH03-5';
    assert.ok(roll.cards.includes(mc));
    assert.deepEqual(L.openSlotsFor(s, mc), [4, 5], `${mc} fits the open DF slots`);
    dfMom.add(roll.squad);
  }
  assert.deepEqual([...dfMom].sort(), ['KH03', 'SY02'], '김규승 on the team does not keep SY02 away');
  // the MOM card itself already on the team: the ticket still shows it, and it can go in again
  let again = 0;
  for (let seed = 1; seed <= 60; seed++) {
    const s = L.newSave();
    s.inv.mom = 1;
    L.startDraft(s, '321');
    s.current.slots[0] = 'KH01-0'; // 천서준 (01 MOM) in the FW slot
    s.current.slots[3] = 'SY02-1'; // 김규승 (02 MOM) in a DF slot
    L.addCopy(s, 'KH01-0'); // (as their picks would have)
    L.addCopy(s, 'SY02-1');
    const roll = L.spin(s, { mom: true }, seeded(seed));
    checkRoll(s, roll, true);
    if (roll.squad !== 'SY02') continue;
    again += 1;
    assert.ok(roll.cards.includes('SY02-1'), 'the same MOM card again');
    const slot = L.openSlotsFor(s, 'SY02-1')[0];
    assert.deepEqual(L.pick(s, 'SY02-1', slot), { ok: true, complete: false, isNew: false, copies: 2 }, 'a second copy of the MOM card');
    assert.deepEqual(repeatedCards(s.current.slots), ['SY02-1']);
  }
  assert.ok(again > 0, 'SY02 came up with 김규승 already on the team');
  // nothing placeable for any MOM card (FW and both DF slots of a 2-3-1 taken): still a MOM squad,
  // its MOM card shown, and something fits
  for (let seed = 1; seed <= 50; seed++) {
    const s = L.newSave();
    s.inv.mom = 1;
    L.startDraft(s, '231');
    s.current.slots = ['PPB-4', null, null, null, 'PPB-0', 'PPB-5', null];
    const roll = L.spin(s, { mom: true }, seeded(seed));
    checkRoll(s, roll, true);
    assert.ok(roll.cards.some((id) => card(id).mom));
  }
});

test('fit guarantee in tight spots; players already on the team still come (no soft-lock)', () => {
  // 3-1-2 with only the GK slot open and six SY players on the team (all but 이지환, the GK): every
  // pack is still 4 cards and always holds its squad's GK (the fit guarantee); an SY pack shows 이지환
  // plus 3 players who are on the team already (nothing is excluded any more, SPEC 3.6)
  const GK_IDX = { KH: 2, SY: 3, KL: 2, PP: 6 };
  let sy = 0;
  for (let seed = 1; seed <= 300; seed++) {
    const s = L.newSave();
    L.startDraft(s, '312');
    s.current.slots = ['SYB-2', 'SY02-6', 'SY03-0', 'SYB-1', 'SY02-4', 'SY03-5', null];
    const team = new Set(s.current.slots.filter(Boolean).map((id) => card(id).person));
    const roll = L.spin(s, {}, seeded(seed));
    checkRoll(s, roll, false);
    const gk = `${roll.squad}-${GK_IDX[roll.squad.slice(0, 2)]}`;
    assert.equal(card(gk).pos, 'GK');
    assert.ok(roll.cards.includes(gk), `${roll.squad}: the squad's only GK is in the pack`);
    assert.deepEqual(roll.cards.filter((id) => L.openSlotsFor(s, id).length), [gk], 'only the GK can be placed');
    if (roll.squad.startsWith('SY')) {
      sy += 1;
      assert.equal(roll.cards.filter((id) => team.has(card(id).person)).length, 3, 'SY pack: 이지환 + 3 players on the team');
    }
  }
  assert.ok(sy > 0, 'some SY squads came up');
  // charm spins too: 3-2-1 of KH01 with one DF slot open (charm favours strong squads like KH01). Any
  // DF fits - also 박준현 and 남경모 who are on the team already, even as the very same KH01 cards
  let sameCard = 0;
  for (let seed = 1; seed <= 300; seed++) {
    const s = L.newSave();
    s.inv.charm = 1;
    L.startDraft(s, '321');
    s.current.slots = ['KH01-0', 'KH01-1', 'KH01-4', 'KH01-3', 'KH01-5', null, 'KH01-2'];
    const roll = L.spin(s, {}, seeded(seed));
    const [card2] = checkRoll(s, roll, false);
    assert.ok(roll.cards.some((id) => card(id).pos === 'DF'));
    assert.deepEqual(roll.cards.filter((id) => L.openSlotsFor(s, id).length), roll.cards.filter((id) => card(id).pos === 'DF'), 'every DF fits slot 5');
    if (roll.squad === 'KH01') assert.ok(card2 >= 3, 'KH01 pack: at least 3 of the cards on the team come again');
    if (card2) sameCard += 1;
  }
  assert.ok(sameCard > 50, `${sameCard} of 300 charm packs offered a card that is on the team`);
});

test('the same card several times in one team (SPEC 3.6): pick, score, rewards, 도감 copies, records, share text', () => {
  const s = L.newSave();
  L.startDraft(s, '321', TODAY);
  const cur = s.current;
  // 이석진 (KH01-1) in one MF slot; a pack of KH01 offers him again for the other MF slot
  assert.deepEqual(L.pick(s, 'KH01-1', 1).ok, false, 'no roll yet');
  cur.roll = { squad: 'KH01', cards: ['KH01-1', 'KH01-0', 'KH01-4', 'KH01-2'], mom: false };
  assert.deepEqual(L.openSlotsFor(s, 'KH01-1'), [1, 2]);
  assert.deepEqual(L.pick(s, 'KH01-1', 1), { ok: true, complete: false, isNew: true, copies: 1 });
  cur.roll = { squad: 'KH01', cards: ['KH01-1', 'KH01-0', 'KH01-4', 'KH01-2'], mom: false };
  assert.deepEqual(L.openSlotsFor(s, 'KH01-1'), [2], 'the same card fits the other MF slot');
  assert.equal(L.pick(s, 'KH01-1', 1).reason, '이미 채워진 자리예요', 'not on top of itself');
  // the second pick of the same card: one more copy in the 도감, not new again
  assert.deepEqual(L.pick(s, 'KH01-1', 2), { ok: true, complete: false, isNew: false, copies: 2 });
  assert.deepEqual(cur.slots, [null, 'KH01-1', 'KH01-1', null, null, null, null]);
  assert.deepEqual(cur.freshIds, ['KH01-1']);
  // a reload keeps the draft with the repeat (and counts nothing again)
  assert.deepEqual(L.migrate(clone(s)).current, cur);
  assert.equal(L.copiesOf(L.migrate(clone(s)), 'KH01-1'), 2);
  // the rest of TEAM_REPEAT_321 through packs: 천서준, 김규승 02 twice, 김규승 기본, 신모수
  const plan = [[0, 'KH01-0', 'KH01'], [3, 'SY02-1', 'SY02'], [4, 'SY02-1', 'SY02'], [5, 'SYB-1', 'SYB'], [6, 'KH01-2', 'KH01']];
  const picks = [];
  for (const [slot, id, squad] of plan) {
    cur.roll = { squad, cards: [id, ...db.squadById[squad].cardIds.filter((x) => x !== id).slice(0, 3)], mom: false };
    assert.equal(L.migrate(clone(s)).current.roll !== null, true, `the pack with ${id} survives a reload`);
    const res = L.pick(s, id, slot);
    assert.deepEqual([res.ok, res.complete], [true, slot === 6]);
    picks.push([id, res.isNew, res.copies]);
  }
  assert.deepEqual(picks, [['KH01-0', true, 1], ['SY02-1', true, 1], ['SY02-1', false, 2], ['SYB-1', true, 1], ['KH01-2', true, 1]]);
  assert.deepEqual(cur.slots, TEAM_REPEAT_321);
  const copiesBefore = copiesMap(s);
  const before = s.coins;
  const r = L.finishDraft(s, TODAY);
  const exp = expectedStats('321', TEAM_REPEAT_321);
  assert.deepEqual([r.rating, r.chem, r.chemBonus, r.avg], [exp.rating, exp.chem, exp.chemBonus, Math.round(exp.avg * 10) / 10]);
  assert.deepEqual(r.ids, TEAM_REPEAT_321);
  // 5 different cards: each is new once (listed in slot order), paid once
  assert.deepEqual(r.newIds, ['KH01-0', 'KH01-1', 'SY02-1', 'SYB-1', 'KH01-2']);
  assert.equal(r.coins.fresh, 5 * 6);
  assert.equal(L.ownedCount(s), 5);
  // ... and kept as 7 copies (one per pick): finishDraft adds none
  assert.deepEqual(copiesMap(s), copiesBefore);
  assert.deepEqual(s.copies, { 'KH01-1': 2, 'KH01-0': 1, 'SY02-1': 2, 'SYB-1': 1, 'KH01-2': 1 });
  assert.equal(L.totalCopies(s), 7);
  assert.deepEqual(s.newIds, ['KH01-1', 'KH01-0', 'SY02-1', 'SYB-1', 'KH01-2'], 'NEW badges in pick order');
  assert.equal(r.moms, 3, '천서준 01 + 김규승 02 twice: every MOM card on the pitch counts');
  assert.equal(s.stats.moms, 3);
  assert.equal(s.coins, before + r.total);
  assert.equal(r.total, 40 + Math.max(0, exp.rating - 72) * 6 + exp.chemBonus * 10 + 30 + 100);
  assert.deepEqual(s.history[0].ids, TEAM_REPEAT_321);
  assert.deepEqual(s.best.ids, TEAM_REPEAT_321);
  assert.deepEqual(s.bestXI, { formation: '321', slots: TEAM_REPEAT_321, at: TODAY.getTime() }, 'and the 베스트 VII');
  // a finished team with repeats is a valid record: reload, backup code
  assert.deepEqual(L.migrate(clone(s)), s);
  assert.deepEqual(L.importCode(L.exportCode(s)), s);
  byteSame(L.importCode(L.exportCode(s)), s);
  // the share text lists every slot, the repeats included
  const lines = L.shareText(r).split('\n');
  const c = (id) => `${card(id).name} ${card(id).ovr}`;
  assert.equal(lines[2], `MF ${c('KH01-1')} · ${c('KH01-1')}`);
  assert.equal(lines[3], `DF ${c('SY02-1')} (02경기 MOM) · ${c('SY02-1')} (02경기 MOM) · ${c('SYB-1')}`);
  // and the 9경기 시뮬레이션 takes the team as it is (sim.js accepts repeats)
  const cupRun = S.cupOfficial(s, r.at, null, seeded(77));
  assert.ok(cupRun && !cupRun.stored);
  assert.deepEqual(cupRun.cup.teams.DT.players.map((p) => p.id), TEAM_REPEAT_321);
});

// ---------------------------------------------------------------------------
// Spin costs (the user's rule, 2026-12-18: "스핀한번 하는데도 코인들게"). The lead's decision: SPIN_COST
// coins a spin of the spin button (MOM-ticket spins included), rerolls free, and no dead end - with
// fewer coins than SPIN_COST the spin is free. Expected coins are derived from L.SPIN_COST.
// ---------------------------------------------------------------------------

/** Picks the bot's choice from the showing roll into its slot (the real pick path). */
function pickBot(save) {
  const ch = botChoice(save, save.current.roll);
  const res = L.pick(save, ch.id, ch.slot);
  assert.equal(res.ok, true, res.reason);
  return res;
}

test('spins are free (the user\'s "스핀할떄 돈 안들게", 2026-12-20): no price, no refusal for coins, the draw stays the same', () => {
  assert.equal(L.SPIN_COST, 0);
  const withCoins = (coins) => ({ ...L.newSave(), coins });
  const boom = Object.defineProperty({}, 'coins', { get() { throw new Error('boom'); }, enumerable: true });
  const revoked = Proxy.revocable({}, {});
  revoked.revoke();
  // spinCost: nothing to pay and never short, whatever the purse or the junk it is asked about
  for (const x of [withCoins(300), withCoins(0), null, undefined, 7, 'x', [], {}, { coins: '300' }, { coins: NaN }, boom, revoked.proxy]) {
    assert.deepEqual(L.spinCost(x), { cost: 0, short: false }, typeof x);
  }

  // a spin takes no coins, with 300 or with none; nothing is booked as spent
  const s = L.newSave();
  L.startDraft(s, '321', TODAY);
  const roll = L.spin(s, {}, seeded(5));
  assert.ok(roll && roll.cards.length === 4);
  assert.deepEqual([s.coins, s.current.spinSpent, s.metrics.spinCoins, s.stats.coinsEarned], [L.START_COINS, 0, 0, 0]);

  // a spin refused for another reason still changes nothing at all
  const noTicket = L.newSave();
  L.startDraft(noTicket, '321', TODAY);
  const complete = L.newSave();
  L.startDraft(complete, '321', TODAY);
  complete.current.slots = TEAM_KH01_321.slice();
  const corrupt = L.newSave();
  L.startDraft(corrupt, '321', TODAY);
  corrupt.current.formation = '433';
  s.inv.mom = 1;
  for (const [name, save, opts] of [
    ['no draft', L.newSave(), {}],
    ['cards showing', s, {}],
    ['a MOM spin while cards are showing', s, { mom: true }],
    ['a MOM spin without a ticket', noTicket, { mom: true }],
    ['a complete team', complete, {}],
    ['a corrupted draft', corrupt, {}],
  ]) {
    const before = clone(save);
    assert.equal(L.spin(save, opts, seeded(6)), null, name);
    assert.deepEqual(save, before, `${name}: nothing changes`);
  }

  // rerolls cost no coins either (the free reroll, then a ticket)
  s.inv.reroll = 1;
  assert.ok(L.reroll(s, seeded(7), TODAY));
  s.coins = 0;
  assert.ok(L.reroll(s, seeded(8), TODAY));
  assert.deepEqual([s.coins, s.current.spinSpent, s.current.freeRerolls, s.inv.reroll, s.current.spins], [0, 0, 0, 0, 3]);

  // with no coins at all the draft goes on; a MOM-ticket spin takes its ticket and nothing else
  pickBot(s);
  assert.ok(L.spin(s, {}, seeded(9)), 'a spin with 0 coins');
  pickBot(s);
  const m1 = L.spin(s, { mom: true }, seeded(10));
  assert.ok(m1 && m1.mom);
  assert.deepEqual([s.coins, s.inv.mom, s.current.spinSpent, s.metrics.spinCoins], [0, 0, 0, 0]);

  // the purse never touches the draw (same rng calls, same odds): plain, charm and MOM-ticket spins
  for (const mode of ['normal', 'charm', 'mom']) {
    for (let seed = 1; seed <= 20; seed++) {
      const drafts = [300, 0].map((coins) => {
        const x = L.newSave();
        x.coins = coins;
        if (mode === 'charm') x.inv.charm = 1;
        if (mode === 'mom') x.inv.mom = 7;
        L.startDraft(x, D.FORMATION_IDS[seed % D.FORMATION_IDS.length], TODAY);
        const rng = seeded(seed);
        const rolls = [];
        for (let r = 0; r < 7; r++) {
          rolls.push(L.spin(x, { mom: mode === 'mom' }, rng));
          pickBot(x);
        }
        assert.deepEqual([x.coins, x.current.spinSpent], [coins, 0], `${mode} ${seed} from ${coins} coins`);
        return rolls;
      });
      assert.deepEqual(drafts[0], drafts[1], `${mode} ${seed}: the same 7 packs`);
    }
  }
});

test('free spins over a whole draft: a draft from 0 coins finishes, nothing is spent, the reward is paid in full', () => {
  const rng = seeded(21);
  const z = L.newSave();
  z.coins = 0;
  L.startDraft(z, '312', TODAY);
  for (let k = 0; k < 7; k++) {
    assert.ok(L.spin(z, {}, rng), `spin ${k} with 0 coins`);
    if (k === 2) assert.ok(L.reroll(z, rng, TODAY), 'the free reroll');
    assert.deepEqual([z.coins, z.current.spinSpent], [0, 0]);
    pickBot(z);
  }
  assert.equal(z.current.spins, 8, '7 spins and a reroll');
  const earned = z.stats.coinsEarned;
  const r = L.finishDraft(z, TODAY);
  assert.equal(r.spinSpent, 0);
  assert.equal(r.total, sum(Object.values(r.coins)), 'the reward itself does not change');
  assert.equal(z.coins, r.total, 'the reward is paid in full');
  assert.equal(z.stats.coinsEarned, earned + r.total);
  assert.equal(z.metrics.spinCoins, 0);
  assert.equal(Object.keys(r).filter((k) => k !== 'tickets').at(-1), 'spinSpent', 'the key stays last (but for the 티켓 a draft may bring)');
  byteSame(L.migrate(clone(z)), z, 'a reload with the result');
  byteSame(L.importCode(L.exportCode(z)), z, 'a backup code with the result');
  const pk = L.penalty(z, 1, seq(0), TODAY); // the keeper dives left, the shot goes down the middle
  assert.deepEqual([pk.goal, pk.bonus], [true, r.total - r.coins.record]);

  // a new draft starts from 0 spent; abandoning takes and gives no coins
  L.startDraft(z, '222', TODAY);
  assert.equal(z.current.spinSpent, 0);
  assert.ok(L.spin(z, {}, rng));
  const left = z.coins;
  assert.equal(L.abandonDraft(z), true);
  assert.equal(z.coins, left);
});

test('spin costs from before 2026-12-20 through migrate: a draft keeps what it paid (at most 10 a spin), a result keeps its spinSpent', () => {
  const OLD = 10; // what a spin cost until the user made spins free
  const rng = seeded(31);
  const s = L.newSave();
  L.startDraft(s, '231', TODAY);
  L.spin(s, {}, rng);
  pickBot(s);
  L.spin(s, {}, rng);
  pickBot(s);
  L.spin(s, {}, rng);
  assert.ok(L.reroll(s, rng, TODAY));
  assert.deepEqual([s.current.spins, s.current.spinSpent], [4, 0]);
  for (const t of [L.migrate(clone(s)), L.importCode(L.exportCode(s))]) byteSame(t, s, 'a mid-draft reload / backup');
  // a draft keeps an integer 0 .. spins x 10 (a draft begun while spins cost coins)
  for (const [v, want, why] of [
    [undefined, 0, 'no key'], [null, 0], ['x', 0], [true, 0], [-5, 0], [[30], 0], [12.7, 12],
    [String(2 * OLD), 2 * OLD], [3 * OLD, 3 * OLD, 'three paid spins stay booked'], [1e9, 4 * OLD, 'never more than every spin at the old price'],
  ]) {
    const t = clone(s);
    if (v === undefined) delete t.current.spinSpent; else t.current.spinSpent = v;
    const m = L.migrate(t);
    assert.equal(m.current.spinSpent, want, why || JSON.stringify(v));
    assert.deepEqual(Object.keys(m.current), Object.keys(s.current), 'key order kept');
    byteSame(L.migrate(clone(m)), m, 'then stable');
  }
  const few = clone(s);
  few.current.spins = 1;
  few.current.spinSpent = 99;
  assert.equal(L.migrate(few).current.spinSpent, OLD, 'one spin: at most 10');
  // a reloaded draft that paid 30 goes on for free, and its result says what it paid
  const paid = clone(s);
  paid.current.spinSpent = 3 * OLD;
  const m = L.migrate(paid);
  const coins = m.coins;
  pickBot(m);
  for (let k = 0; k < 4; k++) {
    assert.ok(L.spin(m, {}, rng));
    pickBot(m);
  }
  assert.equal(m.coins, coins, 'the later spins are free');
  const r = L.finishDraft(m, TODAY);
  assert.equal(r.spinSpent, 3 * OLD);
  byteSame(L.migrate(clone(m)), m, 'a pending result with spinSpent');
  byteSame(L.importCode(L.exportCode(m)), m);
  // result.spinSpent: kept when stored as a number >= 0 (whole coins); junk and older results have none
  for (const [v, want, why] of [
    [undefined, null, 'a result from before spins cost coins'], [null, null], ['x', null], [true, null], [-1, null], [-0.5, null],
    [[10], null], [0, 0], [25.9, 25], ['40', 40], [1e12, 1e7],
  ]) {
    const t = clone(m);
    if (v === undefined) delete t.lastResult.spinSpent; else t.lastResult.spinSpent = v;
    const lr = L.migrate(t).lastResult;
    if (want === null) assert.equal('spinSpent' in lr, false, why || JSON.stringify(v));
    else assert.ok(Object.is(lr.spinSpent, want), `${JSON.stringify(v)} -> ${lr.spinSpent}`);
    byteSame(L.migrate(clone(L.migrate(t))), L.migrate(t), 'then stable');
  }
});

// ---------------------------------------------------------------------------
// 도감 = the permanent collection (the user's rule, 2026-12-18: "팩에서 뽑은거 + roll 해서 뽑은거 다
// 도감에 한장다 여러개 저장되게 즉 영구 소유 카드를 도감으로")
// ---------------------------------------------------------------------------

test('도감 rule: a pick adds one copy of the picked card at once (not the cards only shown); fresh pays once per card new to the 도감', () => {
  const s = L.newSave();
  // 김규승 기본 (SYB-1) is in the 도감 already, from a card pack
  L.addCopy(s, 'SYB-1');
  L.startDraft(s, '321', TODAY);
  const cur = s.current;
  // a KH01 pack: 천서준 FW, 이석진 MF, 김건우 MF, 신모수 GK - 이석진 is picked
  cur.roll = { squad: 'KH01', cards: ['KH01-0', 'KH01-1', 'KH01-4', 'KH01-2'], mom: false };
  assert.deepEqual(L.pick(s, 'KH01-1', 1), { ok: true, complete: false, isNew: true, copies: 1 });
  assert.deepEqual(L.ownedIds(s), ['KH01-1', 'SYB-1'], 'the three cards only shown are not kept');
  assert.deepEqual([cur.freshIds, s.newIds], [['KH01-1'], ['SYB-1', 'KH01-1']]);
  // 이석진 again (the other MF slot): a second copy, not new again
  cur.roll = { squad: 'KH01', cards: ['KH01-1', 'KH01-0', 'KH01-4', 'KH01-2'], mom: false };
  assert.deepEqual(L.pick(s, 'KH01-1', 2), { ok: true, complete: false, isNew: false, copies: 2 });
  // a card that was in the 도감 before the draft: one more copy, never fresh
  assert.deepEqual(placeCard(s, 'SYB-1', 3), { ok: true, complete: false, isNew: false, copies: 2 });
  assert.deepEqual(placeCard(s, 'SYB-1', 4), { ok: true, complete: false, isNew: false, copies: 3 });
  assert.deepEqual(placeCard(s, 'KH01-3', 5), { ok: true, complete: false, isNew: true, copies: 1 });
  assert.deepEqual(placeCard(s, 'KH01-0', 0), { ok: true, complete: false, isNew: true, copies: 1 });
  assert.deepEqual(placeCard(s, 'KH01-2', 6), { ok: true, complete: true, isNew: true, copies: 1 });
  assert.deepEqual(cur.freshIds, ['KH01-1', 'KH01-3', 'KH01-0', 'KH01-2'], 'in pick order');
  const copies = copiesMap(s);
  assert.equal(L.totalCopies(s), 1 + 7, 'the pack card + one copy per pick');
  // finishDraft adds nothing more: it pays fresh for the 4 cards new to the 도감, listed in slot order
  const coins = s.coins;
  const r = L.finishDraft(s, TODAY);
  assert.deepEqual(copiesMap(s), copies);
  assert.deepEqual(r.newIds, ['KH01-0', 'KH01-1', 'KH01-3', 'KH01-2']);
  assert.equal(r.coins.fresh, 4 * 6);
  const exp = expectedStats('321', r.ids);
  assert.equal(r.total, 40 + Math.max(0, exp.rating - 72) * 6 + exp.chemBonus * 10 + 4 * 6 + 100);
  assert.equal(s.coins, coins + r.total);
  // the next draft: the same cards are copies, never fresh again
  L.clearResult(s);
  const r2 = finishFixed(s, '321', r.ids, TODAY);
  assert.deepEqual([r2.newIds, r2.coins.fresh], [[], 0]);
  assert.equal(L.copiesOf(s, 'KH01-1'), 4);
  assert.equal(L.copiesOf(s, 'SYB-1'), 5);
  assert.equal(L.totalCopies(s), 1 + 14);
  assert.equal(L.ownedCount(s), 5, 'distinct cards (album progress, alb30 / alb60 / albAll)');
  assert.equal(L.achievementList(s).find((a) => a.id === 'alb30').prog, 5);
});

test('도감 rule: a reload or a backup code mid-draft never counts a pick twice; abandoning keeps the picked cards', () => {
  const s = L.newSave();
  L.startDraft(s, '231', TODAY);
  placeCard(s, 'KH01-0', 0);
  placeCard(s, 'KH01-1', 1);
  placeCard(s, 'KH01-1', 2);
  const reloaded = L.migrate(clone(s));
  const imported = L.importCode(L.exportCode(s));
  for (const [name, t] of [['reload', reloaded], ['backup code', imported]]) {
    byteSame(t, s, name);
    assert.deepEqual([L.copiesOf(t, 'KH01-0'), L.copiesOf(t, 'KH01-1')], [1, 2], name);
    // the draft goes on: later picks count once, the fresh list is the one of the whole draft
    for (const [i, id] of [[3, 'KH01-4'], [4, 'KH01-3'], [5, 'KH01-5'], [6, 'KH01-2']]) placeCard(t, id, i);
    const again = L.migrate(clone(t));
    byteSame(again, t, `${name}: a second reload`);
    const r = L.finishDraft(again, TODAY);
    assert.deepEqual(r.newIds, ['KH01-0', 'KH01-1', 'KH01-4', 'KH01-3', 'KH01-5', 'KH01-2'], name);
    assert.equal(r.coins.fresh, 6 * 6, name);
    assert.equal(L.totalCopies(again), 7, `${name}: 7 picks, 7 copies`);
    assert.equal(L.copiesOf(again, 'KH01-1'), 2);
  }
  // abandoning a draft: no coins, the picked cards stay in the 도감 (a later pick of them is not fresh)
  const a = L.newSave();
  L.startDraft(a, '321', TODAY);
  placeCard(a, 'KH01-0', 0);
  assert.equal(L.abandonDraft(a), true);
  assert.deepEqual([a.coins, L.copiesOf(a, 'KH01-0'), a.newIds], [L.START_COINS, 1, ['KH01-0']]);
  const r = finishFixed(a, '321', TEAM_KH01_321, TODAY);
  assert.equal(r.newIds.includes('KH01-0'), false);
  assert.equal(L.copiesOf(a, 'KH01-0'), 2);
  // a draft object filled without pick (an older build kept in memory): finishDraft counts its missing
  // cards once, as fresh
  const b = L.newSave();
  L.startDraft(b, '231', TODAY);
  b.current.slots = TEAM_231.slice();
  delete b.current.freshIds;
  const rb = L.finishDraft(b, TODAY);
  assert.deepEqual(rb.newIds, TEAM_231);
  assert.equal(L.totalCopies(b), 7);
});

test('도감 migrate: owned + 영구 소유 (vault) of older saves become copies, a draft saved before picks added copies counts once, copies are clamped', () => {
  // a save of the round-1 build (2026-12-18 morning): owned + vault bitmasks, no copies, a draft in progress
  const old = clone(L.newSave());
  delete old.copies;
  delete old.scout;
  old.owned = { KHB: 0b0000011 };
  old.vault = { KHB: 0b0000110, SY02: 0b0000010, XX01: 1, KL04: 'junk' };
  old.newIds = ['KHB-0', 'SY02-1', 'KH01-0'];
  old.current = { formation: '321', slots: ['KH01-0', null, null, 'KHB-3', 'KHB-3', null, null], freeRerolls: 1, charm: false, roll: null, spins: 3, startedAt: TODAY.getTime(), sawLegend: false };
  old.coins = 1234;
  const m = L.migrate(clone(old));
  assert.equal('vault' in m, false, 'no vault key any more');
  // every card of owned ∪ vault keeps 1 copy (canonical order), then the draft's 3 picks are counted
  assert.deepEqual(m.owned, { KHB: 0b0001111, SY02: 0b0000010, KH01: 0b0000001 });
  assert.deepEqual(m.copies, { 'KHB-0': 1, 'KHB-1': 1, 'KHB-2': 1, 'SY02-1': 1, 'KH01-0': 1, 'KHB-3': 2 });
  assert.deepEqual(m.current.freshIds, ['KH01-0', 'KHB-3']);
  assert.deepEqual(m.newIds, ['KHB-0', 'SY02-1', 'KH01-0', 'KHB-3'], 'the stored NEW badges stay, the new card joins');
  assert.equal(m.coins, 1234);
  assert.deepEqual(m.scout, { date: null, ids: [] });
  // idempotent, byte-identical from then on (reload, backup code) - nothing is counted twice
  byteSame(L.migrate(clone(m)), m, 'migrate twice');
  byteSame(L.importCode(L.exportCode(m)), m, 'backup code');
  // the vault cards are 도감 cards: usable in the 베스트 VII, never paid back
  for (const id of ['KHB-1', 'KHB-2', 'SY02-1']) assert.equal(L.isOwned(m, id), true, id);
  // finishing the migrated draft pays fresh for the cards new to the 도감 in it, once
  for (const [i, id] of [[1, 'KH01-1'], [2, 'KH01-4'], [5, 'KH01-5'], [6, 'KH01-2']]) placeCard(m, id, i);
  const r = L.finishDraft(m, TODAY);
  assert.deepEqual(r.newIds, ['KH01-0', 'KH01-1', 'KH01-4', 'KHB-3', 'KH01-5', 'KH01-2']);
  assert.equal(L.copiesOf(m, 'KHB-3'), 2, 'placed twice: two copies');

  // copies: stored order kept, counts clamped to 1..COPIES_MAX; 0 / junk / unknown ids dropped; an
  // owned card without a valid count keeps 1 copy
  const raw = JSON.parse(JSON.stringify({
    owned: { KHB: 0b0001000 },
    copies: { 'KHB-0': 5000, 'KHB-1': '7', 'KHB-2': 2.9, 'KHB-3': 0, 'KHB-4': -1, 'KHB-5': 'abc', 'XX-1': 3, 'KH01-0': true, 'SY02-1': null },
  }));
  const c = L.migrate(raw);
  assert.deepEqual(c.copies, { 'KHB-0': L.COPIES_MAX, 'KHB-1': 7, 'KHB-2': 2, 'KHB-3': 1 });
  assert.deepEqual(Object.keys(c.copies), ['KHB-0', 'KHB-1', 'KHB-2', 'KHB-3'], 'stored order, the repaired one last');
  assert.deepEqual(c.owned, { KHB: 0b0001111 }, 'a valid count puts the card in the 도감');
  byteSame(L.migrate(clone(c)), c, 'stable');
  // a later build that stores only copies (no owned): nothing is lost either
  assert.deepEqual(L.migrate({ copies: { 'PP04-2': 3 } }).owned, { PP04: 0b0000100 });
  // a stored draft of this build (freshIds) is never counted again; its freshIds keep placed cards only
  const t = L.newSave();
  L.startDraft(t, '321', TODAY);
  placeCard(t, 'KH01-0', 0);
  const tampered = clone(t);
  tampered.current.freshIds = ['KH01-0', 'KH01-0', 'SY02-1', 'XX-1', 5];
  const tm = L.migrate(tampered);
  assert.deepEqual([tm.current.freshIds, L.copiesOf(tm, 'KH01-0'), L.isOwned(tm, 'SY02-1')], [['KH01-0'], 1, false]);
});

// ---------------------------------------------------------------------------
// Penalty, share text
// ---------------------------------------------------------------------------

test('penalty: once per result, goal doubles the draft coins (minus record bonus)', () => {
  const s = L.newSave();
  assert.equal(L.penalty(s, 0, Math.random), null, 'no result');
  const result = finishFixed(s, '231', TEAM_231);
  assert.equal(result.coins.record, 100);
  const coins = s.coins;
  assert.equal(L.penalty(s, 3, Math.random), null, 'bad aim');
  assert.equal(L.penalty(s, 'x', Math.random), null);
  assert.equal(result.penalty, null);
  const pk = L.penalty(s, 0, seq(0.9, 0.5), TODAY); // keeper dives right, no wide miss
  assert.deepEqual(pk, { goal: true, dive: 2, miss: false, bonus: result.total - 100, loss: 0 });
  assert.equal(s.coins, coins + result.total - 100);
  assert.deepEqual(result.penalty, { aim: 0, dive: 2, goal: true, miss: false, bonus: result.total - 100, loss: 0 });
  assert.equal(L.penalty(s, 1, Math.random), null, 'not retryable');
  assert.deepEqual([s.stats.penTaken, s.stats.penGoals], [1, 1]);

  const t = L.newSave();
  // a kick that fails halves the draft's coins (the user's "이거 실패하면 보상 0.5배되게", 2026-12-21)
  const rt = finishFixed(t, '231', TEAM_231);
  const half = Math.floor((rt.total - 100) / 2);
  const tCoins = t.coins;
  const tEarned = t.stats.coinsEarned;
  assert.deepEqual(L.penalty(t, 0, seq(0.1, 0.5)), { goal: false, dive: 0, miss: false, bonus: 0, loss: half }, 'saved');
  assert.deepEqual([t.coins, t.stats.coinsEarned, t.lastResult.penalty.loss], [tCoins - half, tEarned, half], 'half is taken back out of the wallet');
  const u = L.newSave();
  finishFixed(u, '231', TEAM_231);
  assert.deepEqual(L.penalty(u, 2, seq(0.1, 0.03)), { goal: false, dive: 0, miss: true, bonus: 0, loss: half }, 'wide');
  // a wallet that holds less loses only what it holds
  const poor = L.newSave();
  finishFixed(poor, '231', TEAM_231);
  poor.coins = 7;
  assert.equal(L.penalty(poor, 0, seq(0.1, 0.5)).loss, 7);
  assert.equal(poor.coins, 0);
  const v = L.newSave();
  finishFixed(v, '231', TEAM_231);
  assert.deepEqual(L.penalty(v, 1, seq(0.9, 0.01)), { goal: true, dive: 2, miss: false, bonus: v.lastResult.total - 100, loss: 0 }, 'centre never goes wide');
  assert.deepEqual([u.stats.penTaken, u.stats.penGoals], [1, 0]);

  // probabilities: dive 0.32 / 0.36 / 0.32, corners wide 6 %
  const rng = seeded(99);
  const N = 30000;
  const rates = [0, 1, 2].map((aim) => {
    let goals = 0;
    for (let i = 0; i < N; i++) {
      const w = L.newSave();
      w.lastResult = { total: 100, coins: { record: 0 }, penalty: null };
      if (L.penalty(w, aim, rng).goal) goals++;
    }
    return goals / N;
  });
  assert.ok(Math.abs(rates[0] - 0.68 * 0.94) < 0.015, `left ${rates[0]}`);
  assert.ok(Math.abs(rates[1] - 0.64) < 0.015, `centre ${rates[1]}`);
  assert.ok(Math.abs(rates[2] - 0.68 * 0.94) < 0.015, `right ${rates[2]}`);
  // no aim is the better one (the centre scored 72 % against 60 % with the dives at 0.36 / 0.28 / 0.36, so it was
  // no guessing game): counted exactly, every aim against an even grid of the two draws
  const exact = [0, 1, 2].map((aim) => {
    let goals = 0;
    for (let i = 0; i < 100; i++) {
      for (let j = 0; j < 50; j++) {
        const w = L.newSave();
        w.lastResult = { total: 100, coins: { record: 0 }, penalty: null };
        if (L.penalty(w, aim, seq((i + 0.5) / 100, (j + 0.5) / 50), TODAY).goal) goals++;
      }
    }
    return goals / 5000;
  });
  assert.ok(exact.every((x) => Math.abs(x - 0.64) < 0.01), `every aim scores about 64 %: ${exact.join(' / ')}`);
});

test('shareText format (SPEC 3.10)', () => {
  const s = L.newSave();
  const r = finishFixed(s, '231', TEAM_231);
  const n = (id) => `${card(id).name} ${card(id).ovr}`;
  const expected = [
    `[연구실 드림팀] 팀 평점 ${r.rating} · 평균 ${Math.round(r.avg)} · 케미 ${r.chem} (+${r.chemBonus})`,
    `FW ${n('KH01-0')} (01경기 MOM)`,
    `MF ${n('KH01-1')} · ${n('KHB-4')} · ${n('SY02-0')}`,
    `DF ${n('PP02-0')} · ${n('SY02-4')}`,
    `GK ${n('KL01-2')}`,
    '/// LAB FOOTBALL CUP',
  ].join('\n');
  assert.equal(L.shareText(r), expected);
  assert.equal(L.shareText(r).split('\n')[1], `FW 천서준 ${card('KH01-0').ovr} (01경기 MOM)`);
  assert.equal(L.shareText(r).split('\n')[4], `GK 문준혁 ${card('KL01-2').ovr}`);
  assert.match(L.shareText(r).split('\n')[0], /^\[연구실 드림팀\] 팀 평점 \d+ · 평균 \d+ · 케미 \d+ \(\+[0-3]\)$/);
  const t = L.newSave();
  const r2 = finishFixed(t, '222', TEAM_MOM_222);
  const lines = L.shareText(r2).split('\n');
  assert.equal(lines[1], `FW ${n('KH03-0')} · ${n('KL04-1')} (04경기 MOM)`);
  assert.equal(lines[2], `MF ${n('KH03-1')} · ${n('SY03-0')}`);
  assert.equal(lines[3], `DF ${n('KH03-5')} (03경기 MOM) · ${n('SY02-1')} (02경기 MOM)`);
  assert.equal(lines[4], `GK ${n('KL04-2')}`);
  assert.equal(L.shareText(null), '');
});

// ---------------------------------------------------------------------------
// Daily, missions, achievements, codes
// ---------------------------------------------------------------------------

test('daily reward: 7-day cycle across dates, a day without a visit waits', () => {
  const s = L.newSave();
  assert.deepEqual(L.DAILY_REWARDS, [100, 150, 200, 250, 300, 400, 600]);
  assert.deepEqual(L.dailyStatus(s, day(2026, 12, 17)), { canClaim: true, day: 1, reward: 100, streak: 1 });
  assert.deepEqual(L.claimDaily(s, day(2026, 12, 17)), { ok: true, reward: 100, day: 1 });
  assert.equal(s.coins, L.START_COINS + 100);
  assert.deepEqual(s.daily, { last: '2026-12-17', streak: 1 });
  assert.equal(L.claimDaily(s, day(2026, 12, 17, 23, 59)).ok, false);
  assert.equal(s.coins, L.START_COINS + 100);
  assert.deepEqual(L.dailyStatus(s, day(2026, 12, 17, 20)), { canClaim: false, day: 1, reward: 100, streak: 1 });
  const expect = [150, 200, 250, 300, 400, 600, 100, 150];
  for (let i = 0; i < expect.length; i++) {
    const d = day(2026, 12, 18 + i, 1); // 01:00 KST is still the previous UTC day
    const r = L.claimDaily(s, d);
    assert.deepEqual(r, { ok: true, reward: expect[i], day: ((i + 1) % 7) + 1 });
    assert.equal(s.daily.streak, i + 2);
  }
  // 2026-12-25 claimed last (day 2 of the second row); five days away: the row waits at day 3
  assert.equal(s.daily.last, '2026-12-25');
  for (const d of [26, 27, 31]) assert.deepEqual(L.dailyStatus(s, day(2026, 12, d)), { canClaim: true, day: 3, reward: 200, streak: 10 });
  assert.deepEqual(L.claimDaily(s, day(2026, 12, 31)), { ok: true, reward: 200, day: 3 });
  assert.deepEqual(L.claimDaily(s, day(2027, 1, 1)), { ok: true, reward: 250, day: 4 }, 'year boundary');
  // half a year away, then once a week: every visit is one place further, the row of 7 pays the same as day after day
  const got = [];
  for (let i = 0; i < 7; i++) got.push(L.claimDaily(s, new Date(2027, 6, 1 + i * 7, 9)).reward);
  assert.deepEqual(got, [300, 400, 600, 100, 150, 200, 250]);
  assert.equal(sum(got), sum(L.DAILY_REWARDS));
  assert.equal(s.stats.coinsEarned, sum([100, ...expect, 200, 250, ...got]));
  // a clock set back a year and right again: one place per date, never a lock-out and never back to day 1
  assert.deepEqual(L.claimDaily(s, day(2026, 1, 5)), { ok: true, reward: 300, day: 5 });
  assert.deepEqual(L.claimDaily(s, new Date(2027, 7, 13, 9)), { ok: true, reward: 400, day: 6 });
  // an older save goes on where its row stood; a damaged one starts at day 1
  assert.deepEqual(L.dailyStatus({ daily: { last: '2026-12-01', streak: 27 } }, day(2026, 12, 23)), { canClaim: true, day: 7, reward: 600, streak: 28 });
  for (const daily of [null, 'x', { last: 5, streak: -3 }, { last: null, streak: 'a' }]) {
    assert.deepEqual(L.dailyStatus({ daily }, day(2026, 12, 23)), { canClaim: true, day: 1, reward: 100, streak: 1 });
  }
});

test('missions: 3 per local date, deterministic, roll over, track and claim once', () => {
  const ids = L.MISSION_DEFS.map((m) => m.id);
  // st1 / sw1: the 경기장 리그's two (DEC-0016, 2026-12-19; tests/league.test.js plays them)
  assert.deepEqual(ids, ['d1', 'd3', 'r82', 'c50', 's2', 'm1', 'rr', 'pk', 'sp', 'l4', 'st1', 'sw1']);
  assert.deepEqual(L.MISSION_DEFS.map((m) => [m.target, m.reward]), [[1, 80], [3, 200], [1, 150], [1, 150], [2, 120], [1, 200], [1, 60], [1, 100], [1, 100], [1, 150], [1, 100], [1, 150]]);
  const seen = new Set();
  let changes = 0;
  let prev = null;
  for (let k = 0; k < 60; k++) {
    const d = day(2026, 12, 17 + k);
    const a = L.missionsToday(L.newSave(), d).map((m) => m.id);
    const b = L.missionsToday(L.newSave(), new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 30)).map((m) => m.id);
    assert.deepEqual(a, b, 'same set all day');
    assert.equal(new Set(a).size, 3);
    assert.ok(a.every((id) => ids.includes(id)));
    a.forEach((id) => seen.add(id));
    if (prev && prev.join() !== a.join()) changes++;
    prev = a;
  }
  assert.equal(seen.size, ids.length, 'every mission shows up');
  assert.ok(changes > 30, 'sets vary by date');

  // rollover
  const s = L.newSave();
  const d1 = dateWithMissions('rr');
  const list1 = L.missionsToday(s, d1);
  assert.ok(list1.every((m) => m.prog === 0 && !m.done && !m.claimed));
  assert.deepEqual(L.claimMission(s, 'rr', d1).ok, false);
  L.startDraft(s, '231');
  L.spin(s, {}, seeded(1));
  L.reroll(s, seeded(2), d1);
  let rr = L.missionsToday(s, d1).find((m) => m.id === 'rr');
  assert.deepEqual([rr.prog, rr.done, rr.claimed], [1, true, false]);
  const coins = s.coins;
  assert.deepEqual(L.claimMission(s, 'rr', d1), { ok: true, reward: 60 });
  assert.equal(s.coins, coins + 60);
  assert.equal(L.claimMission(s, 'rr', d1).ok, false, 'once');
  rr = L.missionsToday(s, d1).find((m) => m.id === 'rr');
  assert.equal(rr.claimed, true);
  const notToday = ids.find((id) => !list1.some((m) => m.id === id));
  assert.equal(L.claimMission(s, notToday, d1).ok, false);
  const next = new Date(d1.getFullYear(), d1.getMonth(), d1.getDate() + 1, 9);
  L.missionsToday(s, next);
  assert.equal(s.missions.date, L.todayKey(next));
  assert.deepEqual(s.missions.prog, {});
  assert.deepEqual(s.missions.claimed, []);

  // finishDraft-tracked missions
  const dd = dateWithMissions('d1', 'd3');
  const t = L.newSave();
  finishFixed(t, '231', TEAM_231, dd);
  let m = L.missionsToday(t, dd);
  assert.deepEqual(m.filter((x) => x.id === 'd1' || x.id === 'd3').map((x) => [x.id, x.prog, x.done]), [['d1', 1, true], ['d3', 1, false]]);
  finishFixed(t, '231', TEAM_231, dd);
  finishFixed(t, '231', TEAM_231, dd);
  finishFixed(t, '231', TEAM_231, dd);
  m = L.missionsToday(t, dd);
  assert.deepEqual(m.find((x) => x.id === 'd3').prog, 3, 'capped at target');
  assert.equal(L.claimMission(t, 'd3', dd).reward, 200);

  const dm = dateWithMissions('m1');
  const u = L.newSave();
  assert.equal(finishFixed(u, '222', TEAM_MOM_222, dm).moms, 3);
  assert.equal(L.missionsToday(u, dm).find((x) => x.id === 'm1').done, true);
  // exactly 4 KH players (천서준, 이석진, 김건우, 박준현) is enough for 'l4'; 3 is not
  const dl = dateWithMissions('l4');
  const w = L.newSave();
  finishFixed(w, '222', ['KHB-0', 'SYB-2', 'KH01-1', 'KH03-4', 'SYB-4', 'PPB-3', 'PPB-6'], dl);
  assert.equal(L.missionsToday(w, dl).find((x) => x.id === 'l4').done, false, '3 KH players');
  finishFixed(w, '222', ['KHB-0', 'SYB-2', 'KH01-1', 'KH03-4', 'KHB-3', 'SYB-4', 'PPB-6'], dl);
  assert.equal(L.missionsToday(w, dl).find((x) => x.id === 'l4').done, true, '4 KH players');
  // s2: 스타 등급 이상 카드 2장 - by the tier bands of data.js (스타 / 레전드); one such card is not
  // enough, two are (teams built from data.js). The rest of s2 is in its own test below.
  const ds = dateWithMissions('s2');
  const x = L.newSave();
  const one = teamWithStars('321', 1);
  const two = teamWithStars('321', 2);
  assert.ok(one && two, 'data.js has teams with exactly one and exactly two 스타+ cards');
  assert.deepEqual([one, two].map((t) => t.filter((id) => isStarPlus(card(id))).length), [1, 2]);
  finishFixed(x, '321', one, ds);
  assert.deepEqual(['prog', 'done'].map((k) => L.missionsToday(x, ds).find((y) => y.id === 's2')[k]), [1, false], 'one star card');
  const y2 = L.newSave();
  finishFixed(y2, '321', two, ds);
  assert.deepEqual(['prog', 'done'].map((k) => L.missionsToday(y2, ds).find((y) => y.id === 's2')[k]), [2, true], 'two star cards');
  // r82 / c50: tracked from the finished team's rating and chemistry (expected values from data.js)
  const drc = dateWithMissions('r82', 'c50');
  const rc = L.newSave();
  const rcExp = expectedStats('321', TEAM_KH01_321);
  finishFixed(rc, '321', TEAM_KH01_321, drc);
  const rcm = L.missionsToday(rc, drc);
  assert.equal(rcm.find((q) => q.id === 'r82').done, rcExp.rating >= 82, `r82 with rating ${rcExp.rating}`);
  assert.equal(rcm.find((q) => q.id === 'c50').done, true, 'c50 with chem 100');
  const rb = L.newSave();
  finishFixed(rb, '222', TEAM_B_222, drc); // chem 0
  assert.equal(L.missionsToday(rb, drc).find((q) => q.id === 'c50').done, false, 'c50 with chem 0');
  assert.equal(L.missionsToday(rb, drc).find((q) => q.id === 'r82').done, expectedStats('222', TEAM_B_222).rating >= 82);
  // sp: any of the 5 graded packs
  const dsp = dateWithMissions('sp');
  for (const grade of [1, 2, 3, 4, 5]) {
    const y = L.newSave();
    y.coins = priceOf('reroll1') + priceOf(`pack${grade}`);
    assert.equal(L.buy(y, 'reroll1', seeded(3), dsp).ok, true);
    assert.equal(L.missionsToday(y, dsp).find((z) => z.id === 'sp').done, false, 'an item is not a pack');
    assert.equal(L.buy(y, `pack${grade}`, seeded(3), dsp).ok, true);
    assert.equal(L.missionsToday(y, dsp).find((z) => z.id === 'sp').done, true, `pack${grade}`);
  }
  // 오늘의 스카우트 is not a card pack
  const yf = L.newSave();
  yf.coins = 1e6;
  assert.equal(L.buyFeatured(yf, L.featured(dsp)[0].id, dsp).ok, true);
  assert.equal(L.missionsToday(yf, dsp).find((z) => z.id === 'sp').done, false);
  const dpk = dateWithMissions('pk');
  const z = L.newSave();
  finishFixed(z, '231', TEAM_231, dpk);
  L.penalty(z, 0, seq(0.9, 0.5), dpk);
  assert.equal(L.missionsToday(z, dpk).find((q) => q.id === 'pk').done, true);
});

test('mission s2 (스타 등급 이상 카드 2장) counts 스타 / 레전드 cards by the tier bands, not OVR 85', () => {
  const def = L.MISSION_DEFS.find((m) => m.id === 's2');
  assert.deepEqual([def.text, def.target, def.reward], ['스타 등급 이상 카드 2장 영입', 2, 120]);
  const ds = dateWithMissions('s2');
  const prog = (save) => L.missionsToday(save, ds).find((m) => m.id === 's2').prog;
  // the old threshold (OVR 85) is stale since the bands moved: cards of OVR 85+ below 스타 (주전 85, 에이스)
  const below = db.cards.filter((c) => c.ovr >= 85 && !isStarPlus(c));
  const starMin = D.TIERS.find((t) => t.id === 'star').min;
  if (starMin <= 85) assert.equal(below.length, 0, 'with 스타 from 85 down, OVR 85+ is 스타+');
  if (below.length) {
    // a team with two OVR 85+ cards, none of them 스타 or better: the mission does not move
    const team = teamWith('321', 2, (c) => c.ovr >= 85, isStarPlus);
    assert.ok(team, 'data.js has such a team');
    const s = L.newSave();
    finishFixed(s, '321', team, ds);
    assert.equal(prog(s), 0, `${team.filter((id) => card(id).ovr >= 85).map((id) => `${card(id).name} ${card(id).ovr} ${card(id).tier}`).join(', ')}: not 스타`);
  }
  // every 스타+ card counts, repeats included (the same 레전드 card in three slots is three cards)
  const s = L.newSave();
  const legDf = db.cards.find((c) => c.pos === 'DF' && c.tier === 'leg');
  assert.ok(legDf, 'a 레전드 DF card');
  const team = teamWith('321', 0, isStarPlus);
  team[3] = legDf.id;
  team[4] = legDf.id;
  team[5] = legDf.id;
  finishFixed(s, '321', team, ds);
  assert.equal(prog(s), 2, 'capped at the target');
  const t = L.newSave();
  const oneLeg = teamWith('321', 0, isStarPlus);
  oneLeg[3] = legDf.id;
  finishFixed(t, '321', oneLeg, ds);
  assert.equal(prog(t), 1);
  finishFixed(t, '321', oneLeg, ds);
  assert.equal(prog(t), 2, 'two drafts with one 스타+ card each complete it');
  assert.equal(L.claimMission(t, 's2', ds).reward, 120);
});

test('achievements: computed from best / stats / 도감, claim once', () => {
  const s = L.newSave();
  let list = L.achievementList(s);
  // SPEC 3.14 + cupWin + the 베스트 VII goals; DEC-0014 (2026-12-18) added bx97 ... bx119, rewarded with items; the 별 도감
  // goals st100 ... stAll came on 2026-12-22, items too
  assert.deepEqual(list.map((a) => a.id), ['first', 'r82', 'r86', 'r90', 'chem100', 'alb30', 'alb60', 'albAll', 'mom4', 'squad7', 'st100', 'st200', 'st300', 'st360', 'stAll', 'cupWin', 'lgWin', 'lgReg', 'lgAce', 'lgStar', 'lgLeg', 'bx85', 'bx90', 'bx95',
    ...BX_NEW.map(([id]) => id)]);
  assert.deepEqual(list.map((a) => a.reward), [100, 200, 500, 1000, 500, 200, 500, 1500, 800, 300, 0, 0, 0, 0, 0, 300, 100, 300, 1000, 3000, 10000, 300, 800, 2000, ...BX_NEW.map(() => 0)]);
  assert.deepEqual(L.BEST_XI_GOAL_IDS, ['bx85', 'bx90', 'bx95', 'bx97', 'bx100', 'bx105', 'bx110', 'bx115', 'bx119']);
  // every row has the same reward fields; coin rewards read "+n 코인"
  for (const a of list) {
    assert.deepEqual(Object.keys(a), ['id', 'text', 'target', 'prog', 'reward', 'rewardItems', 'rewardTitle', 'rewardText', 'done', 'claimed'], a.id);
    if (a.reward) assert.deepEqual([a.rewardItems, a.rewardTitle, a.rewardText], [{ mom: 0, pick: 0 }, '', `+${a.reward.toLocaleString('en-US')} 코인`], a.id);
  }
  assert.equal(list.find((a) => a.id === 'bx95').rewardText, '+2,000 코인');
  assert.ok(list.every((a) => !a.done && !a.claimed));
  assert.equal(L.claimAchievement(s, 'first').ok, false);
  assert.equal(L.claimAchievement(s, 'bogus').ok, false);

  // KH01 as a 3-2-1: chem 100 (+3); the rating comes from data.js (the user keeps tuning OVRs)
  const exp = expectedStats('321', TEAM_KH01_321);
  assert.equal(exp.chem, 100);
  finishFixed(s, '321', TEAM_KH01_321);
  list = L.achievementList(s);
  const ach = (id) => list.find((a) => a.id === id);
  assert.equal(s.best.rating, exp.rating);
  assert.deepEqual(['first', 'chem100', 'squad7'].map((id) => ach(id).done), [true, true, true]);
  for (const [id, target] of [['r82', 82], ['r86', 86], ['r90', 90]]) {
    assert.equal(ach(id).done, exp.rating >= target, `${id} with rating ${exp.rating}`);
    assert.equal(ach(id).prog, Math.min(target, exp.rating), `${id} progress`);
  }
  // claim the highest rating achievement reached (or chem100), once
  const claimId = ['r90', 'r86', 'r82'].find((id) => ach(id).done) || 'chem100';
  const reward = ach(claimId).reward;
  const coins = s.coins;
  assert.deepEqual(L.claimAchievement(s, claimId), { ok: true, reward, rewardItems: { mom: 0, pick: 0 }, rewardTitle: '', rewardText: `+${reward.toLocaleString('en-US')} 코인` });
  assert.equal(L.claimAchievement(s, claimId).ok, false);
  assert.equal(s.coins, coins + reward);
  assert.deepEqual(s.ach.claimed, [claimId]);
  const notYet = ['r90', 'r86', 'r82'].find((id) => !ach(id).done);
  if (notYet) assert.deepEqual(L.claimAchievement(s, notYet), { ok: false, reward: 0, reason: '아직 달성하지 않았어요' });

  const t = L.newSave();
  db.cards.slice(0, 30).forEach((c) => L.addOwned(t, c.id));
  assert.equal(L.achievementList(t).find((a) => a.id === 'alb30').done, true);
  assert.equal(L.achievementList(t).find((a) => a.id === 'alb60').done, false);
  for (const id of ['KH01-0', 'SY02-1', 'KH03-5']) L.addOwned(t, id);
  assert.equal(L.achievementList(t).find((a) => a.id === 'mom4').prog, 3);
  L.addOwned(t, 'KL04-1');
  assert.equal(L.achievementList(t).find((a) => a.id === 'mom4').done, true);
  db.cards.forEach((c) => L.addOwned(t, c.id));
  list = L.achievementList(t);
  assert.ok(['alb60', 'albAll', 'squad7'].every((id) => list.find((a) => a.id === id).done));
  assert.equal(list.find((a) => a.id === 'albAll').target, 84);
  // 별 도감: the stars of every 도감 card together; the last goal is every card at ★5 and leaves a 칭호
  const star = (id) => L.achievementList(t).find((a) => a.id === id);
  assert.deepEqual([L.totalStars(t), star('st100').prog, star('stAll').target], [0, 0, 84 * L.ENH_MAX]);
  db.cards.slice(0, 25).forEach((c) => { t.enh[c.id] = 4; });
  assert.deepEqual([L.totalStars(t), star('st100').done, star('st200').done], [100, true, false]);
  const pick = t.inv.pick;
  db.cards.forEach((c) => { t.enh[c.id] = L.ENH_MAX; });
  assert.equal(L.totalStars(t), 420);
  assert.deepEqual(L.claimAchievement(t, 'stAll'), { ok: true, reward: 0, rewardItems: { mom: 0, pick: 5 }, rewardTitle: '별 도감 박사', rewardText: '카드 선택권 5장 · 칭호 별 도감 박사' });
  assert.deepEqual([t.inv.pick, L.titleOf(t), L.migrate(clone(t)).titles], [pick + 5, '별 도감 박사', ['별 도감 박사']]);
  delete t.enh[db.cards[0].id];
  assert.equal(star('stAll').claimed, true, 'a claimed goal stays claimed when a starred card is sold');
});

test('codes: trimmed, case-insensitive, once each', () => {
  const s = L.newSave();
  assert.deepEqual(L.redeemCode(s, 'LABCUP'), { ok: true, msg: '코인 500개를 받았어요' });
  assert.equal(s.coins, L.START_COINS + 500);
  assert.deepEqual(L.redeemCode(s, '  labcup '), { ok: false, msg: '이미 사용한 코드예요' });
  assert.equal(s.coins, L.START_COINS + 500);
  assert.equal(L.redeemCode(s, 'hattrick').ok, true);
  assert.equal(s.inv.reroll, 3);
  assert.equal(L.redeemCode(s, 'HatTrick').msg, '이미 사용한 코드예요');
  assert.equal(L.redeemCode(s, ' Mom').ok, true);
  assert.equal(s.inv.mom, 1);
  assert.deepEqual(L.redeemCode(s, 'NOPE'), { ok: false, msg: '없는 코드예요' });
  assert.deepEqual(L.redeemCode(s, '__proto__'), { ok: false, msg: '없는 코드예요' });
  assert.equal(L.redeemCode(s, '').ok, false);
  assert.equal(L.redeemCode(s, null).ok, false);
  assert.deepEqual(s.codes, ['LABCUP', 'HATTRICK', 'MOM']);
});

// ---------------------------------------------------------------------------
// Shop
// ---------------------------------------------------------------------------

/** The 5 graded packs of SPEC 3.11 (the user's request, 2026-12-18; prices doubled at the user's request the same day): [id, name, price, grade]. */
// every price in the shop is ten times what it was (2026-12-21, L.SHOP_SCALE)
// and the packs half of that again (L.PACK_SCALE, the same day)
const PACKS = [['pack1', '루키 팩', 1500, 1], ['pack2', '주전 팩', 4000, 2], ['pack3', '에이스 팩', 10000, 3], ['pack4', '스타 팩', 25000, 4], ['pack5', '레전드 팩', 60000, 5]];

test('shop: items, too few coins, effects (the MOM 티켓 costs 1,500 since DEC-0014)', () => {
  assert.deepEqual(L.SHOP_ITEMS.map((i) => [i.id, i.price]), [['reroll1', 3000], ['reroll5', 12000], ['charm', 9000], ['mom', 30000], ...PACKS.map(([id, , price]) => [id, price])]);
  assert.equal(L.ITEM_SCALE, 2, 'the items cost twice the shop scale (2026-12-21)');
  assert.equal(L.SHOP_SCALE, 10);
  assert.deepEqual(L.SHOP_ITEMS.map((i) => i.name), ['리롤 티켓', '리롤 티켓 5장', '행운 부적', 'MOM 티켓', ...PACKS.map(([, name]) => name)]);
  assert.ok(L.SHOP_ITEMS.every((i) => i.desc && i.icon));
  assert.equal(L.SHOP_ITEMS.some((i) => i.id === 'pack'), false, 'the single 300-coin 스카우트 팩 is gone');
  const s = L.newSave();
  s.coins = 2999;
  assert.deepEqual(L.buy(s, 'reroll1'), { ok: false, reason: '코인이 부족해요' });
  assert.deepEqual([s.coins, s.inv.reroll], [2999, 0]);
  assert.equal(L.buy(s, 'nope').ok, false);
  assert.deepEqual(L.buy(s, 'pack'), { ok: false, reason: '없는 상품이에요' });
  s.coins = 3000;
  assert.deepEqual(L.buy(s, 'reroll1'), { ok: true });
  assert.deepEqual(L.buy(s, 'reroll1'), { ok: false, reason: '코인이 부족해요' }, 'the price is the same at every buy');
  assert.deepEqual([s.coins, s.inv.reroll], [0, 1]);
  s.coins = 12000 + 9000 + 30000 - 1;
  L.buy(s, 'reroll5');
  L.buy(s, 'charm');
  assert.deepEqual(L.buy(s, 'mom'), { ok: false, reason: '코인이 부족해요' }, 'the MOM 티켓 at 30,000: 29,999 coins are not enough');
  assert.deepEqual([s.coins, s.inv.mom], [29999, 0]);
  s.coins += 1;
  assert.deepEqual(L.buy(s, 'mom'), { ok: true });
  assert.deepEqual([s.coins, s.inv.reroll, s.inv.charm, s.inv.mom, s.inv.pick], [0, 6, 3, 1, 0]);
  assert.equal(L.SHOP_ITEMS.some((i) => /pick|선택권/.test(i.id + i.name)), false, 'the 카드 선택권 is never sold (goal rewards only)');
  for (const [id] of PACKS) assert.equal(L.buy(s, id).reason, '코인이 부족해요');
  assert.deepEqual([s.stats.packs, L.totalCopies(s), s.metrics.packsByGrade], [0, 0, [0, 0, 0, 0, 0]], 'a refused pack changes nothing');
});

test('카드 팩 5종 (루키 팩 ~ 레전드 팩): 3 different cards, the guarantee and the floors, one more 도감 copy each, no refunds', () => {
  const items = L.SHOP_ITEMS.filter((i) => i.pack);
  assert.deepEqual(items.map((i) => [i.id, i.name, i.price, i.pack]), PACKS);
  for (const [id, name, price, g] of PACKS) {
    // named after the grade it guarantees (TIERS), its description says what it guarantees
    assert.equal(name, `${D.TIERS[g - 1].name} 팩`);
    if (g >= 2) assert.ok(items[g - 1].desc.includes(D.TIERS[g - 1].name) && items[g - 1].desc.includes(D.TIERS[g - 2].name), items[g - 1].desc);
    const s = L.newSave();
    const N = 400;
    s.coins = price * N;
    const rng = seeded(60 + g);
    let dupes = 0;
    for (let k = 0; k < N; k++) {
      const before = { coins: s.coins, total: L.totalCopies(s), owned: L.ownedCount(s), copies: copiesMap(s) };
      const r = L.buy(s, id, rng, TODAY);
      assert.deepEqual(Object.keys(r).filter((k) => k !== 'tickets'), ['ok', 'pack', 'grade'], 'no refund field any more');   // (tickets: now and then one on top, tests/tickets.test.js)
      assert.deepEqual([r.ok, r.grade, r.pack.length], [true, g, 3]);
      const ids = r.pack.map((p) => p.id);
      assert.equal(new Set(ids).size, 3, 'a pack never holds the same card twice');
      const ranks = ids.map((x) => TIER_RANK[card(x).tier]);
      assert.ok(ranks.some((x) => x >= g - 1), `${name}: one card ${D.TIERS[g - 1].name} or better (${ranks})`);
      assert.ok(ranks.every((x) => x >= Math.max(0, g - 2)), `${name}: the others ${D.TIERS[Math.max(0, g - 2)].name} or better (${ranks})`);
      // every card is one more copy in the 도감; a duplicate is a copy, no coins come back
      for (const p of r.pack) {
        assert.deepEqual(Object.keys(p), ['id', 'isNew', 'copies']);
        assert.equal(p.copies, before.copies[p.id] + 1);
        assert.equal(p.isNew, before.copies[p.id] === 0);
        assert.equal(L.copiesOf(s, p.id), p.copies);
        if (!p.isNew) dupes += 1;
      }
      assert.equal(s.coins, before.coins - price, 'price paid, nothing refunded');
      assert.equal(L.totalCopies(s), before.total + 3);
      assert.equal(L.ownedCount(s), before.owned + r.pack.filter((p) => p.isNew).length);
    }
    assert.equal(s.coins, 0);
    assert.ok(dupes > 0, `${name}: duplicates happen (${dupes}) and are kept as copies`);
    assert.equal(s.stats.packs, N);
    assert.deepEqual(s.metrics.packsByGrade, D.TIERS.map((_, i) => (i === g - 1 ? N : 0)), 'playtest data H6');
    assert.equal(L.totalCopies(s), 3 * N);
    assert.deepEqual(L.migrate(clone(s)), s, 'a reload keeps every copy');
  }
  // the same draw twice: new cards first, then the same three as second copies (no coins back)
  const t = L.newSave();
  t.coins = 2 * priceOf('pack1');
  const a = L.buy(t, 'pack1', () => 0, TODAY);
  const b = L.buy(t, 'pack1', () => 0, TODAY);
  assert.deepEqual(b.pack.map((p) => p.id), a.pack.map((p) => p.id));
  assert.ok(a.pack.every((p) => p.isNew && p.copies === 1));
  assert.ok(b.pack.every((p) => !p.isNew && p.copies === 2));
  assert.equal(t.coins, 0);
  assert.deepEqual(t.newIds, a.pack.map((p) => p.id), 'NEW badges once');
  // drawPack: grades are clamped like the shop items, and pack cards come from the weighted draw
  // (exact odds and a Monte Carlo of drawPack: the packOdds test)
  for (const [g, as] of [[0, 1], ['3', 3], [9, 5], [-2, 1], [2.6, 3], [NaN, 1]]) {
    let calls = 0;
    const base = seeded(5);
    const ids = L.drawPack(g, () => { calls += 1; return base(); });
    const ranks = ids.map((x) => TIER_RANK[card(x).tier]);
    assert.ok(ranks.some((x) => x >= as - 1) && ranks.every((x) => x >= Math.max(0, as - 2)), `grade ${g} draws as ${as}`);
    assert.equal(calls, 5, 'one rng call per card + 2 shuffle steps');
  }
});

/**
 * Exact grade odds of a pack, independent of logic.js: every ordered draw (first card from grade g-1+,
 * then two from grade g-2+, without replacement, weighted by TIER_WEIGHT), straight from SPEC 3.11.
 * { G, O }: the guaranteed card's grade shares and the mean of the 2nd and 3rd card's.
 */
function exactPackOdds(g) {
  const rank = (id) => TIER_RANK[card(id).tier];
  const w = (id) => D.TIER_WEIGHT[card(id).tier];
  const ids = db.cards.map((c) => c.id);
  const P1 = ids.filter((id) => rank(id) >= g - 1);
  const P2 = ids.filter((id) => rank(id) >= Math.max(0, g - 2));
  assert.ok(P2.length >= 3, 'the floor pool never runs out with this DB');
  const G = D.TIERS.map(() => 0), O = D.TIERS.map(() => 0);
  const W1 = sum(P1.map(w));
  for (const a of P1) {
    const pa = w(a) / W1;
    G[rank(a)] += pa;
    const R2 = P2.filter((id) => id !== a);
    const W2 = sum(R2.map(w));
    for (const b of R2) {
      const pb = (pa * w(b)) / W2;
      O[rank(b)] += pb / 2;
      const R3 = R2.filter((id) => id !== b);
      const W3 = sum(R3.map(w));
      for (const c of R3) O[rank(c)] += (pb * w(c)) / W3 / 2;
    }
  }
  return { G, O };
}

const PACK_MC = {};

test('packOdds: exact by enumeration, sums to 1, zero below each floor, matches 200,000 opens of drawPack per grade', () => {
  for (const [, name, , g] of PACKS) {
    const o = L.packOdds(g);
    assert.deepEqual(Object.keys(o), ['guaranteed', 'others']);
    for (const rows of [o.guaranteed, o.others]) {
      assert.deepEqual(rows.map((r) => [r.tier, r.name]), D.TIERS.map((t) => [t.id, t.name]));
      assert.ok(Math.abs(sum(rows.map((r) => r.p)) - 1) < 1e-12, `${name}: sums to 1`);
      for (const r of rows) assert.equal(r.pct, Math.round(r.p * 1000) / 10);
    }
    // zero below each floor: the guaranteed card is grade g-1+, the others g-2+
    o.guaranteed.forEach((r, i) => { if (i < g - 1) assert.equal(r.p, 0, `${name} guaranteed ${r.name}`); else assert.ok(r.p > 0, `${name} guaranteed ${r.name}`); });
    o.others.forEach((r, i) => { if (i < g - 2) assert.equal(r.p, 0, `${name} others ${r.name}`); else assert.ok(r.p > 0, `${name} others ${r.name}`); });
    // exact: an independent enumeration of every ordered draw
    const exact = exactPackOdds(g);
    o.guaranteed.forEach((r, i) => assert.ok(Math.abs(r.p - exact.G[i]) < 1e-9, `${name} guaranteed ${r.name}: ${r.p} vs ${exact.G[i]}`));
    o.others.forEach((r, i) => assert.ok(Math.abs(r.p - exact.O[i]) < 1e-9, `${name} others ${r.name}: ${r.p} vs ${exact.O[i]}`));
    // higher grades come up less often among the cards the pack does not guarantee
    const shown = o.others.filter((r) => r.p > 0).map((r) => r.p);
    for (let i = 1; i < shown.length; i++) assert.ok(shown[i] < shown[i - 1], `${name}: others ${shown}`);

    // Monte Carlo of the real drawPack. drawPack makes 3 draws (guaranteed card first) and then 2
    // shuffle steps; an rng that answers ~1 to the shuffle steps leaves the cards in draw order.
    const N = 200000;
    const base = seeded(7000 + g);
    let k = 0;
    const inOrder = () => (k++ % 5 < 3 ? base() : 1 - 1e-12);
    const G = D.TIERS.map(() => 0), O = D.TIERS.map(() => 0);
    for (let i = 0; i < N; i++) {
      const p = L.drawPack(g, inOrder);
      G[TIER_RANK[card(p[0]).tier]] += 1;
      O[TIER_RANK[card(p[1]).tier]] += 1;
      O[TIER_RANK[card(p[2]).tier]] += 1;
    }
    PACK_MC[g] = { G: G.map((x) => x / N), O: O.map((x) => x / (2 * N)) };
    o.guaranteed.forEach((r, i) => {
      assert.ok(Math.abs(PACK_MC[g].G[i] - r.p) < 0.004, `${name} guaranteed ${r.name}: ${N} opens ${PACK_MC[g].G[i]} vs ${r.p}`);
      if (r.p === 0) assert.equal(G[i], 0, `${name}: never a guaranteed ${r.name}`);
    });
    o.others.forEach((r, i) => {
      assert.ok(Math.abs(PACK_MC[g].O[i] - r.p) < 0.004, `${name} others ${r.name}: ${N} opens ${PACK_MC[g].O[i]} vs ${r.p}`);
      if (r.p === 0) assert.equal(O[i], 0, `${name}: never another ${r.name}`);
    });
    // and the shuffled packs as the shop opens them: per card (guaranteed + 2 others) / 3
    const M = 50000;
    const rng = seeded(9000 + g);
    const all = D.TIERS.map(() => 0);
    for (let i = 0; i < M; i++) for (const id of L.drawPack(g, rng)) all[TIER_RANK[card(id).tier]] += 1;
    D.TIERS.forEach((t, i) => {
      const p = (o.guaranteed[i].p + 2 * o.others[i].p) / 3;
      assert.ok(Math.abs(all[i] / (3 * M) - p) < 0.004, `${name} per card ${t.name}: ${all[i] / (3 * M)} vs ${p}`);
    });
  }
  // grades read like drawPack's; callers get their own copies
  assert.deepEqual(L.packOdds('4'), L.packOdds(4));
  assert.deepEqual(L.packOdds(0), L.packOdds(1));
  assert.deepEqual(L.packOdds(99), L.packOdds(5));
  const mine = L.packOdds(3);
  mine.guaranteed[2].p = 7;
  assert.notEqual(L.packOdds(3).guaranteed[2].p, 7);
  // 레전드 팩: its guaranteed card is always 레전드
  assert.ok(Math.abs(L.packOdds(5).guaranteed[4].p - 1) < 1e-12);
});

test('오늘의 스카우트: stable per local date, OVR >= 85, 3 persons, price formula; one more copy per purchase, each card once a day', () => {
  const price = (ovr) => Math.max(50, Math.round((1500 * 1.18 ** (ovr - 85)) / 50) * 50) * 10; // ten times since 2026-12-21
  // SPEC 3.11: OVR >= 85 cards of 3 different persons; the top cards by OVR only if fewer exist
  // (the user keeps tuning OVRs, so which case applies comes from data.js)
  const starPersons = new Set(db.cards.filter((c) => c.ovr >= 85).map((c) => c.person)).size;
  const sets = new Set();
  for (let k = 0; k < 120; k++) {
    const d = day(2026, 12, 17 + k, 0, 10);
    const f = L.featured(d);
    assert.deepEqual(f, L.featured(new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 50)));
    assert.equal(f.length, 3);
    assert.equal(new Set(f.map((x) => card(x.id).person)).size, 3);
    assert.equal(f.filter((x) => card(x.id).ovr >= 85).length, Math.min(3, starPersons));
    for (const x of f) assert.equal(x.price, price(card(x.id).ovr));
    sets.add(f.map((x) => x.id).join());
  }
  assert.ok(starPersons < 4 || sets.size > 10, 'varies by date');
  assert.equal(L.featured(TODAY)[0].price % 50, 0);

  const s = L.newSave();
  const f = L.featured(TODAY);
  const [a, b] = f;
  const status = (save, now = TODAY) => L.featuredStatus(save, now);
  assert.deepEqual(status(s), f.map((x) => ({ id: x.id, price: x.price, bought: false, copies: 0, affordable: L.START_COINS >= x.price })));
  // a card already in the 도감 (drafted) can still be bought: one more copy
  L.addCopy(s, a.id);
  s.coins = a.price - 1;
  assert.deepEqual(L.buyFeatured(s, a.id, TODAY), { ok: false, reason: '코인이 부족해요' });
  assert.deepEqual([s.coins, s.scout, L.copiesOf(s, a.id)], [a.price - 1, { date: null, ids: [] }, 1], 'a refused purchase changes nothing');
  s.coins = a.price + b.price + 10;
  assert.deepEqual(status(s).map((x) => [x.bought, x.copies, x.affordable]), f.map((x) => [false, x.id === a.id ? 1 : 0, true]));
  assert.deepEqual(L.buyFeatured(s, a.id, TODAY), { ok: true, isNew: false, copies: 2 });
  assert.equal(s.coins, b.price + 10);
  // each featured card once per local date (also late the same day), whatever the coins
  s.coins = 1e6;
  assert.deepEqual(L.buyFeatured(s, a.id, TODAY), { ok: false, reason: '오늘 이미 데려왔어요' });
  assert.deepEqual(L.buyFeatured(s, a.id, new Date(TODAY.getFullYear(), TODAY.getMonth(), TODAY.getDate(), 23, 59)), { ok: false, reason: '오늘 이미 데려왔어요' });
  assert.equal(L.copiesOf(s, a.id), 2);
  // a card new to the 도감: NEW badge
  assert.deepEqual(L.buyFeatured(s, b.id, TODAY), { ok: true, isNew: true, copies: 1 });
  assert.ok(s.newIds.includes(b.id));
  assert.deepEqual(s.scout, { date: L.todayKey(TODAY), ids: [a.id, b.id] });
  assert.deepEqual(status(s).map((x) => [x.id, x.bought, x.copies]), f.map((x) => [x.id, x.id === a.id || x.id === b.id, x.id === a.id ? 2 : x.id === b.id ? 1 : 0]));
  assert.equal(s.coins, 1e6 - b.price);
  // a reload keeps today's list
  assert.deepEqual(L.migrate(clone(s)).scout, s.scout);
  assert.deepEqual(L.buyFeatured(L.migrate(clone(s)), a.id, TODAY).reason, '오늘 이미 데려왔어요');
  // another day starts a new list: a card featured again can be bought again
  let d2 = null;
  for (let k = 1; k < 400 && !d2; k++) {
    const d = day(2026, 12, 17 + k);
    if (L.featured(d).some((x) => x.id === a.id)) d2 = d;
  }
  assert.ok(d2, `${a.id} is featured again within 400 days`);
  assert.equal(status(s, d2).find((x) => x.id === a.id).bought, false);
  assert.deepEqual(L.buyFeatured(s, a.id, d2), { ok: true, isNew: false, copies: 3 });
  assert.deepEqual(s.scout, { date: L.todayKey(d2), ids: [a.id] });
  // not featured today
  const notFeatured = db.cards.find((c) => !f.some((x) => x.id === c.id)).id;
  assert.deepEqual(L.buyFeatured(s, notFeatured, TODAY), { ok: false, reason: '오늘의 스카우트 카드가 아니에요' });
  // the 오늘의 스카우트 card can go into the 베스트 VII right away (any 도감 card can)
  finishFixed(s, '321', TEAM_KH01_321, TODAY);
  const slot = D.FORMATIONS['321'].slots.findIndex((x, i) => x.pos === card(b.id).pos && TEAM_KH01_321[i] !== b.id);
  if (slot >= 0) { // (none when b is the very card in the only slot of its position)
    assert.ok(L.bestXICandidates(s, slot).some((x) => x.id === b.id && x.copies === L.copiesOf(s, b.id)));
    assert.equal(L.replaceBestXI(s, slot, b.id).ok, true);
    assert.equal(L.bestXIView(s).slots[slot], b.id);
  }
  // migrate: junk scout lists are dropped, unknown ids too
  assert.deepEqual(L.migrate({ scout: { date: '2026/12/18', ids: [a.id] } }).scout, { date: null, ids: [] });
  assert.deepEqual(L.migrate({ scout: { date: '2026-12-18', ids: [a.id, 'XX-1', a.id, 7] } }).scout, { date: '2026-12-18', ids: [a.id] });
  assert.deepEqual(L.migrate({ scout: 'x' }).scout, { date: null, ids: [] });
  // a save without scout (older build) reads as nothing bought today
  const old = L.newSave();
  delete old.scout;
  assert.ok(L.featuredStatus(old, TODAY).every((x) => !x.bought));
  old.coins = 1e6;
  assert.equal(L.buyFeatured(old, a.id, TODAY).ok, true);
  assert.deepEqual(old.scout, { date: L.todayKey(TODAY), ids: [a.id] });
});

// ---------------------------------------------------------------------------
// Odds, best 7, claimable
// ---------------------------------------------------------------------------

/**
 * SPEC 3.6 (2026-12-18): the 4 cards of a spin are drawn one by one without replacement; each draw takes a
 * remaining card with chance weight / (sum of the remaining weights), weight = TIER_WEIGHT of its grade.
 * The exact chance that each of `ids` is among the `k` drawn, re-implemented here as a dynamic programme
 * over the drawn sets (logic.js enumerates ordered draws instead). Returns { [id]: chance }.
 */
function shownChance(ids, k, weight = (id) => D.TIER_WEIGHT[card(id).tier]) {
  const n = ids.length;
  const w = ids.map(weight);
  const total = sum(w);
  let layer = new Map([[0, 1]]); // drawn set (bitmask) -> chance that exactly these were drawn so far
  for (let step = 0; step < Math.min(k, n); step++) {
    const next = new Map();
    for (const [mask, pr] of layer) {
      let rest = total;
      for (let i = 0; i < n; i++) if (mask & (1 << i)) rest -= w[i];
      for (let j = 0; j < n; j++) {
        if (mask & (1 << j)) continue;
        next.set(mask | (1 << j), (next.get(mask | (1 << j)) || 0) + (pr * w[j]) / rest);
      }
    }
    layer = next;
  }
  const out = Object.fromEntries(ids.map((id) => [id, 0]));
  for (const [mask, pr] of layer) ids.forEach((id, i) => { if (mask & (1 << i)) out[id] += pr; });
  return out;
}

/**
 * Per-card grade shares of a spin in `mode` from the DB and SPEC 3.6 / 3.17, independent of logic.js: squad
 * weights (uniform, charm exp((strength - 78) / 2), or the 4 MOM squads) x each card's chance to be shown / 4.
 * A MOM ticket always shows the squad's MOM card; the other 3 come from the remaining 6 by the same draw.
 */
function expectedOdds(mode) {
  const squads = mode === 'mom' ? db.squads.filter((s) => s.mom) : db.squads;
  const sw = squads.map((s) => (mode === 'charm' ? Math.exp((s.strength - 78) / 2) : 1));
  const W = sum(sw);
  const acc = Object.fromEntries(D.TIERS.map((t) => [t.id, 0]));
  squads.forEach((s, i) => {
    let pi;
    if (mode === 'mom') {
      const momId = s.cardIds.find((id) => card(id).mom);
      pi = { ...shownChance(s.cardIds.filter((id) => id !== momId), 3), [momId]: 1 };
    } else {
      pi = shownChance(s.cardIds, 4);
    }
    for (const id of s.cardIds) acc[card(id).tier] += (sw[i] / W) * (pi[id] / 4);
  });
  return acc;
}

/**
 * Real spins (logic.spin) from an empty 3-2-1, `n` times: every position is open, so the fit guarantee never
 * steps in and each spin is exactly the draw the odds table describes. Grade shares + per-squad counts.
 */
function realSpins(mode, n, seed) {
  const rng = seeded(seed);
  const s = L.newSave();
  s.coins = (n + 1) * L.SPIN_COST; // every spin is paid (never free): enough for all of them, the draw is the same
  if (mode === 'charm') s.inv.charm = 1;
  L.startDraft(s, '321');
  assert.equal(s.current.charm, mode === 'charm');
  const tiers = Object.fromEntries(D.TIERS.map((t) => [t.id, 0]));
  const bySquad = {};
  for (let i = 0; i < n; i++) {
    if (mode === 'mom') s.inv.mom = 1;
    const roll = L.spin(s, { mom: mode === 'mom' }, rng);
    assert.ok(roll && roll.cards.length === 4 && new Set(roll.cards).size === 4 && roll.mom === (mode === 'mom'), `${mode} spin ${i}`);
    const b = (bySquad[roll.squad] ||= { spins: 0, shown: {} });
    b.spins += 1;
    for (const id of roll.cards) {
      tiers[card(id).tier] += 1;
      b.shown[id] = (b.shown[id] || 0) + 1;
    }
    s.current.roll = null;
  }
  for (const t of Object.keys(tiers)) tiers[t] /= 4 * n;
  return { tiers, bySquad };
}

const ODDS = { real: {}, perCard: {} };

test('oddsTable: exact per-card grade shares under the weighted draw; higher grades come up less often', () => {
  const MODES = ['base', 'charm', 'mom'];
  for (const mode of MODES) {
    const t = L.oddsTable(mode);
    assert.deepEqual(t.map((r) => r.tier), ['rook', 'reg', 'ace', 'star', 'leg']);
    assert.deepEqual(t.map((r) => r.name), ['루키', '주전', '에이스', '스타', '레전드']);
    assert.ok(Math.abs(sum(t.map((r) => r.p)) - 1) < 1e-9, mode);
    for (const r of t) assert.equal(r.pct, Math.round(r.p * 1000) / 10);
    const exp = expectedOdds(mode);
    for (const r of t) assert.ok(Math.abs(r.p - exp[r.tier]) < 1e-12, `${mode} ${r.tier}: ${r.p} vs ${exp[r.tier]}`);
  }
  assert.deepEqual(L.oddsTable('???'), L.oddsTable('base'));

  // The user's rule (2026-12-18, "높은 등급일수록 확률 더 낮게"): each grade's draw weight is below the one of
  // the grade under it (the values are a tuning knob in data.js), so inside every squad a card of a higher
  // grade is less likely to be among the 4 shown, and cards of one grade are equally likely ...
  const w = D.TIERS.map((x) => D.TIER_WEIGHT[x.id]);
  w.forEach((x, i) => assert.ok(Number.isFinite(x) && x > 0 && (i === 0 || x < w[i - 1]), `TIER_WEIGHT ${D.TIERS[i].id} ${x}`));
  for (const s of db.squads) {
    const pi = shownChance(s.cardIds, 4);
    assert.ok(Math.abs(sum(Object.values(pi)) - 4) < 1e-12, `${s.id}: 4 cards shown`);
    for (const a of s.cardIds) {
      for (const b of s.cardIds) {
        const ra = TIER_RANK[card(a).tier], rb = TIER_RANK[card(b).tier];
        if (ra < rb) assert.ok(pi[a] > pi[b] + 1e-9, `${s.id}: ${a} (${card(a).tier}) ${pi[a]} vs ${b} (${card(b).tier}) ${pi[b]}`);
        if (ra === rb) assert.ok(Math.abs(pi[a] - pi[b]) < 1e-12, `${s.id}: ${a} and ${b} share a grade, so a chance`);
      }
    }
  }
  // ... and per card the grades come up in order, 루키 most and 레전드 least, for plain and charm spins (a MOM
  // ticket always shows its MOM card, which is 레전드 in most MOM squads: that is the ticket's promise)
  for (const mode of ['base', 'charm']) {
    const p = L.oddsTable(mode).map((r) => r.p);
    for (let i = 1; i < p.length; i++) assert.ok(p[i] < p[i - 1], `${mode}: ${D.TIERS[i].name} ${p[i]} should be below ${D.TIERS[i - 1].name} ${p[i - 1]}`);
  }
  // against the old uniform draw (every card 4 of its squad's 7): 루키 comes up more, 레전드 less
  const share = (tier) => db.cards.filter((c) => c.tier === tier).length / db.cards.length;
  const base = Object.fromEntries(L.oddsTable('base').map((r) => [r.tier, r.p]));
  assert.ok(base.rook > share('rook') && base.leg < share('leg'), `base ${JSON.stringify(base)} vs card shares`);

  // SPEC 3.17: the table matches the grade share of real spins
  const N = { base: 40000, charm: 20000, mom: 20000 };
  MODES.forEach((mode, k) => {
    const real = realSpins(mode, N[mode], 4242 + k);
    ODDS.real[mode] = real.tiers;
    for (const r of L.oddsTable(mode)) {
      assert.ok(Math.abs(real.tiers[r.tier] - r.p) < 0.01, `${mode} ${r.name}: real spins ${real.tiers[r.tier]} vs the table ${r.p}`);
    }
    if (mode === 'mom') {
      assert.deepEqual(Object.keys(real.bySquad).sort(), [...MOM_SQUADS].sort(), 'every MOM squad comes up');
      for (const [sid, b] of Object.entries(real.bySquad)) {
        assert.equal(b.shown[db.squadById[sid].cardIds.find((id) => card(id).mom)], b.spins, `${sid}: the MOM card is in every pack`);
      }
    }
    if (mode === 'base') {
      // every squad ~1/12 of the time, and every card shown as often as its exact chance says
      for (const s of db.squads) {
        const b = real.bySquad[s.id];
        assert.ok(b && Math.abs(b.spins / N.base - 1 / 12) < 0.01, `${s.id} came up ${b && b.spins} times`);
        const pi = shownChance(s.cardIds, 4);
        for (const id of s.cardIds) {
          assert.ok(Math.abs((b.shown[id] || 0) / b.spins - pi[id]) < 0.045, `${id} (${card(id).tier}): shown ${b.shown[id] || 0} of ${b.spins} vs ${pi[id]}`);
        }
      }
      for (const t of D.TIERS) {
        const ids = db.cards.filter((c) => c.tier === t.id).map((c) => c.id);
        ODDS.perCard[t.id] = mean(ids.map((id) => shownChance(db.squadById[card(id).squad].cardIds, 4)[id]));
      }
    }
  });
});

test('albumBestTeam: greedy best 7 from owned cards', () => {
  const empty = L.albumBestTeam(L.newSave());
  assert.deepEqual(empty.slots, Array(7).fill(null));
  assert.deepEqual([empty.rating, empty.filled, empty.complete], [0, 0, false]);
  const s = L.newSave();
  db.cards.forEach((c) => L.addOwned(s, c.id));
  // Expected from data.js: every person has one position, so each slot simply takes the next best
  // card of its position (highest OVR first, ties in canonical order, one card per person).
  const byOvr = db.cards.slice().sort((a, b) => b.ovr - a.ovr);
  const bestOf = (fid) => {
    const used = new Set();
    return D.FORMATIONS[fid].slots.map((slot) => {
      const c = byOvr.find((x) => x.pos === slot.pos && !used.has(x.person));
      used.add(c.person);
      return c.id;
    });
  };
  for (const fid of D.FORMATION_IDS) {
    const b = L.albumBestTeam(s, fid);
    assert.equal(b.complete, true);
    assert.deepEqual(b.slots, bestOf(fid), fid);
    assert.equal(new Set(b.slots.map((id) => card(id).person)).size, 7);
    b.slots.forEach((id, i) => assert.equal(card(id).pos, D.FORMATIONS[fid].slots[i].pos));
    const exp = expectedStats(fid, b.slots);
    assert.equal(b.rating, exp.rating);
    assert.equal(b.chem, exp.chem);
  }
  const b = L.albumBestTeam(s);
  assert.equal(b.formation, '321', 'SPEC 3.13: 도감 베스트 7 is a 3-2-1');
  const top = (pos) => Math.max(...db.cards.filter((c) => c.pos === pos).map((c) => c.ovr));
  assert.equal(card(b.slots[0]).ovr, top('FW'), 'best FW');
  assert.equal(card(b.slots[6]).ovr, top('GK'), 'best GK');
  // 3-1-2 from 4 cards: two FW slots, and one person may stand in only one of them. P owns the best
  // FW card; Q's card rates below P's second card, so on OVR alone P would take both FW slots.
  const fws = byOvr.filter((c) => c.pos === 'FW');
  const [p1, p2] = fws.filter((c) => c.person === fws[0].person);
  const q = fws.find((c) => c.person !== p1.person && c.ovr < p2.ovr);
  const gk = db.cards.find((c) => c.pos === 'GK');
  assert.ok(p2 && q, `some forward rates below ${p1.name}'s second card`);
  const t = L.newSave();
  [p2.id, p1.id, q.id, gk.id].forEach((id) => L.addOwned(t, id));
  const p = L.albumBestTeam(t, '312');
  assert.equal(p.formation, '312');
  assert.deepEqual(p.slots, [p1.id, q.id, null, null, null, null, gk.id], `one person once: ${p2.id} is the same person as ${p1.id}`);
  assert.equal(p.filled, 3);
  assert.equal(p.complete, false);
  // the default 3-2-1 has one FW slot
  assert.deepEqual(L.albumBestTeam(t).slots, [p1.id, null, null, null, null, null, gk.id]);
});

test('claimableCount: daily + finished missions + achievements', () => {
  const d = dateWithMissions('d1');
  const s = L.newSave();
  assert.equal(L.claimableCount(s, d), 1, 'daily only');
  L.claimDaily(s, d);
  assert.equal(L.claimableCount(s, d), 0);
  finishFixed(s, '231', TEAM_231, d); // d1 done + 'first' achievement (+ r82 if rated so)
  const br = L.claimableBreakdown(s, d);
  assert.equal(br.missions, L.missionsToday(s, d).filter((m) => m.done && !m.claimed).length);
  assert.ok(br.missions >= 1);
  assert.ok(br.achievements >= 1);
  assert.equal(L.claimableCount(s, d), br.missions + br.achievements);
  L.claimMission(s, 'd1', d);
  assert.equal(L.claimableCount(s, d), br.total - 1);
});

// ---------------------------------------------------------------------------
// 베스트 VII (SPEC 3.12b): replaced only by a strictly better draft, swaps from any 도감 card, goals,
// share text
// ---------------------------------------------------------------------------

/** The hand-made teams from the lowest to the highest rating (ratings from data.js). */
function teamsByRating() {
  return [['231', TEAM_231], ['321', TEAM_321], ['321', TEAM_KH01_321], ['312', TEAM_SY_312], ['222', TEAM_B_222], ['222', TEAM_MOM_222]]
    .map(([f, ids]) => ({ f, ids, rating: expectedStats(f, ids).rating }))
    .sort((a, b) => a.rating - b.rating);
}

/** Swaps the best candidate into every slot until nothing improves (the strongest 베스트 VII the 도감 allows). */
function climbBestXI(save, dir = 1) {
  for (let round = 0; round < 30; round++) {
    let changed = false;
    for (let i = 0; i < 7; i++) {
      const list = L.bestXICandidates(save, i);
      const c = dir > 0 ? list[0] : list[list.length - 1];
      if (c && c.delta * dir > 0) {
        assert.equal(L.replaceBestXI(save, i, c.id).ok, true);
        changed = true;
      }
    }
    if (!changed) return L.bestXIView(save).stats.rating;
  }
  throw new Error('climbBestXI did not settle');
}

test('베스트 VII: replaced only by a strictly better draft (bestXIFrom), compared with its current rating after swaps', () => {
  const s = L.newSave();
  assert.equal(L.bestXIView(s), null);
  assert.deepEqual(L.bestXICandidates(s, 0), []);
  assert.deepEqual(L.replaceBestXI(s, 0, 'KHB-0'), { ok: false, reason: '베스트 VII 없음 · 드래프트를 먼저 완성하세요' });
  const teams = teamsByRating();
  const low = teams[0], high = teams[teams.length - 1];
  assert.ok(low.rating < high.rating, `${low.rating} < ${high.rating}`);
  // the first draft is the 베스트 VII (there was none: bestXIFrom 0)
  const r1 = finishFixed(s, low.f, low.ids, day(2026, 12, 17, 9));
  assert.deepEqual([r1.bestXI, r1.bestXIFrom], [true, 0]);
  assert.deepEqual(s.bestXI, { formation: low.f, slots: low.ids, at: r1.at });
  const v = L.bestXIView(s);
  assert.deepEqual(v, { formation: low.f, slots: low.ids, at: r1.at, stats: L.teamStats(low.f, low.ids) });
  v.slots[0] = 'KHB-0';
  assert.deepEqual(L.bestXIView(s).slots, low.ids, 'the view is a copy');
  // an equal rating does not replace it (strictly better only); no bestXIFrom then
  const r2 = finishFixed(s, low.f, low.ids, day(2026, 12, 17, 10));
  assert.equal(r2.bestXI, false);
  assert.equal('bestXIFrom' in r2, false);
  assert.equal(s.bestXI.at, r1.at);
  // a better draft does: bestXIFrom = the rating it replaced
  const r3 = finishFixed(s, high.f, high.ids, day(2026, 12, 17, 11));
  assert.deepEqual([r3.bestXI, r3.bestXIFrom], [true, low.rating]);
  assert.deepEqual(s.bestXI, { formation: high.f, slots: high.ids, at: r3.at });
  // a worse one does not
  const r4 = finishFixed(s, low.f, low.ids, day(2026, 12, 17, 12));
  assert.equal(r4.bestXI, false);
  assert.equal(s.bestXI.at, r3.at);
  // the comparison uses the CURRENT rating (with swaps): weakened by swaps below `low`, a `low` draft
  // replaces it, and bestXIFrom tells the weakened rating
  db.cards.forEach((c) => L.addCopy(s, c.id));
  const weak = climbBestXI(s, -1);
  assert.ok(weak < low.rating, `the 베스트 VII swapped down to ${weak}`);
  const r5 = finishFixed(s, low.f, low.ids, day(2026, 12, 17, 13));
  assert.deepEqual([r5.bestXI, r5.bestXIFrom], [true, weak]);
  // strengthened by swaps above `high`, even a `high` draft no longer replaces it
  const strong = climbBestXI(s, 1);
  assert.ok(strong > high.rating, `the 베스트 VII swapped up to ${strong}`);
  const r6 = finishFixed(s, high.f, high.ids, day(2026, 12, 17, 14));
  assert.equal(r6.bestXI, false);
  assert.equal(L.bestXIView(s).stats.rating, strong);
  // migrate keeps bestXI / bestXIFrom on the pending result, byte for byte
  const r7s = L.newSave();
  finishFixed(r7s, low.f, low.ids, TODAY);
  L.clearResult(r7s);
  finishFixed(r7s, high.f, high.ids, TODAY);
  byteSame(L.migrate(clone(r7s)).lastResult, r7s.lastResult);
  assert.deepEqual([r7s.lastResult.bestXI, r7s.lastResult.bestXIFrom], [true, low.rating]);
});

test('베스트 VII: candidates are every 도감 card of the slot position (any source), copies never limit a swap', () => {
  const s = L.newSave();
  finishFixed(s, '321', TEAM_KH01_321, TODAY);
  // a card pack card and a 오늘의 스카우트-like card, plus the drafted ones
  L.addCopy(s, 'SY02-1');
  L.addCopy(s, 'PPB-3');
  const v = L.bestXIView(s);
  const base = v.stats.rating;
  for (let i = 0; i < 7; i++) {
    const pos = D.FORMATIONS['321'].slots[i].pos;
    const list = L.bestXICandidates(s, i);
    const expected = L.ownedIds(s).filter((id) => card(id).pos === pos && id !== v.slots[i]);
    assert.deepEqual(list.map((c) => c.id).sort(), expected.sort(), `slot ${i} (${pos}): every 도감 card of that position but the one in it`);
    for (const c of list) {
      const slots = v.slots.slice();
      slots[i] = c.id;
      const rating = expectedStats('321', slots).rating;
      assert.deepEqual(c, { id: c.id, ovr: card(c.id).ovr, rating, delta: rating - base, copies: L.copiesOf(s, c.id) });
    }
    for (let k = 1; k < list.length; k++) {
      assert.ok(list[k - 1].rating > list[k].rating || (list[k - 1].rating === list[k].rating && list[k - 1].ovr >= list[k].ovr), 'best first');
    }
  }
  // drafted cards are candidates too (no 영구 소유 any more), also one standing in another slot:
  // 김신우 (KH01-6, drafted, in slot 5) for slot 3
  assert.ok(L.bestXICandidates(s, 3).some((c) => c.id === 'KH01-6'));
  // refusals
  assert.deepEqual(L.replaceBestXI(s, 3, 'KLB-3'), { ok: false, reason: '도감에 있는 카드만 넣을 수 있어요' });
  assert.deepEqual(L.replaceBestXI(s, 3, 'KH01-0'), { ok: false, reason: '포지션이 맞지 않아요' });
  for (const bad of [7, -1, 1.5, 'x', undefined]) assert.deepEqual(L.replaceBestXI(s, bad, 'SY02-1'), { ok: false, reason: '없는 자리예요' });
  assert.equal(s.metrics.bestXISwaps, 0, 'refusals are not swaps');
  // one copy of 김규승 02 (SY02-1) fills all three DF slots: copies never limit it
  assert.equal(L.copiesOf(s, 'SY02-1'), 1);
  for (const i of [3, 4, 5]) {
    const before = L.bestXIView(s).stats.rating;
    const r = L.replaceBestXI(s, i, 'SY02-1');
    assert.deepEqual(r, { ok: true, before, after: L.bestXIView(s).stats.rating });
  }
  assert.deepEqual(s.bestXI.slots.slice(3, 6), ['SY02-1', 'SY02-1', 'SY02-1']);
  assert.equal(L.copiesOf(s, 'SY02-1'), 1, 'a swap uses no copy up');
  assert.equal(s.metrics.bestXISwaps, 3);
  // the card already in the slot: an ok no-op, not counted
  const same = L.replaceBestXI(s, 3, 'SY02-1');
  assert.deepEqual([same.ok, same.before === same.after, s.metrics.bestXISwaps], [true, true, 3]);
  // a reload keeps the swapped 베스트 VII
  assert.deepEqual(L.migrate(clone(s)).bestXI, s.bestXI);
});

test('베스트 VII: migrate keeps a valid one, starts older saves from best, drops a broken one', () => {
  const s = L.newSave();
  finishFixed(s, '321', TEAM_REPEAT_321, TODAY);
  assert.deepEqual(L.migrate(clone(s)).bestXI, s.bestXI);
  // a save from before the 베스트 VII: it starts as the best team
  const old = clone(s);
  delete old.bestXI;
  assert.deepEqual(L.migrate(old).bestXI, { formation: '321', slots: TEAM_REPEAT_321, at: s.best.at });
  // broken ones: unknown card, bad formation, 6 slots -> the best team again; no best -> none
  for (const bad of [{ ...s.bestXI, slots: ['XX-1', ...TEAM_REPEAT_321.slice(1)] }, { ...s.bestXI, formation: '433' }, { ...s.bestXI, slots: TEAM_REPEAT_321.slice(1) }, 'x', [1]]) {
    const b = clone(s);
    b.bestXI = bad;
    assert.deepEqual(L.migrate(b).bestXI, { formation: '321', slots: TEAM_REPEAT_321, at: s.best.at }, JSON.stringify(bad));
  }
  assert.equal(L.migrate({ bestXI: s.bestXI }).bestXI !== null, true, 'a valid one stays without best');
  assert.equal(L.migrate({ bestXI: 'x' }).bestXI, null);
  // a 베스트 VII swapped to a card that no longer fits its slot (positions in data.js can change) is a
  // record like best: kept
  const misfit = clone(s);
  misfit.bestXI.slots[0] = 'KHB-3'; // a DF in the FW slot
  assert.deepEqual(L.migrate(misfit).bestXI.slots[0], 'KHB-3');
  // in memory, a broken 베스트 VII reads as none
  const t = clone(s);
  t.bestXI.formation = '433';
  assert.equal(L.bestXIView(t), null);
  assert.deepEqual(L.bestXIGoals(t).rating, 0);
});

test('베스트 VII goals: bx85 ... bx119 from the current rating, claim once, bestXIGoals next', () => {
  const s = L.newSave();
  let g = L.bestXIGoals(s);
  assert.deepEqual([g.rating, g.goals.map((x) => x.id), g.next && g.next.id], [0, L.BEST_XI_GOAL_IDS, 'bx85']);
  assert.deepEqual(g.goals.map((x) => [x.target, x.reward, x.rewardText]),
    [[85, 300, '+300 코인'], [90, 800, '+800 코인'], [95, 2000, '+2,000 코인'], ...BX_NEW.map(([, target, , , text]) => [target, 0, text])]);
  // own every card, draft a team, then swap the 베스트 VII as high as the 도감 allows
  db.cards.forEach((c) => L.addCopy(s, c.id));
  finishFixed(s, '321', TEAM_KH01_321, TODAY);
  const top = climbBestXI(s, 1);
  g = L.bestXIGoals(s);
  assert.equal(g.rating, top);
  for (const x of g.goals) {
    assert.equal(x.done, top >= x.target, `${x.id} at ${top}`);
    assert.equal(x.prog, Math.min(x.target, top));
  }
  assert.equal(g.next, g.goals.find((x) => !x.done) || null);
  // claim the reached ones once each
  const reached = g.goals.filter((x) => x.done);
  assert.ok(reached.length >= 1, `the strongest 베스트 VII reaches ${top}`);
  for (const x of reached) {
    const coins = s.coins;
    const inv = { ...s.inv };
    assert.deepEqual(L.claimAchievement(s, x.id), claimOk(x));
    assert.equal(s.coins, coins + x.reward);
    assert.deepEqual([s.inv.mom, s.inv.pick], [inv.mom + x.rewardItems.mom, inv.pick + x.rewardItems.pick]);
    assert.deepEqual(L.claimAchievement(s, x.id), { ok: false, reward: 0, reason: '이미 받았어요' });
  }
  // swapped down: the claimed goals stay claimed (done is computed from the current rating)
  const low = climbBestXI(s, -1);
  g = L.bestXIGoals(s);
  assert.equal(g.rating, low);
  assert.ok(g.goals.every((x) => x.done === (low >= x.target)));
  assert.ok(reached.every((x) => g.goals.find((y) => y.id === x.id).claimed));
  assert.equal(g.next.id, 'bx85');
  // reached goals count as claimable; an unclaimed goal that is no longer reached cannot be claimed
  const t = L.newSave();
  db.cards.forEach((c) => L.addCopy(t, c.id));
  finishFixed(t, '321', TEAM_KH01_321, TODAY);
  const before = L.claimableBreakdown(t, TODAY).achievements;
  const reachedBefore = L.bestXIGoals(t).goals.filter((x) => x.done).length;
  climbBestXI(t, 1);
  const up = L.claimableBreakdown(t, TODAY).achievements;
  assert.equal(up, before - reachedBefore + reached.length, 'the 베스트 VII goals are claimable');
  climbBestXI(t, -1);
  assert.equal(L.claimableBreakdown(t, TODAY).achievements, up - reached.length);
  assert.deepEqual(L.claimAchievement(t, 'bx85'), { ok: false, reward: 0, reason: '아직 달성하지 않았어요' });
  // a claimed goal survives a reload
  assert.deepEqual(L.migrate(clone(s)).ach.claimed, s.ach.claimed);
});

test('shareBestXIText (SPEC 3.12b): the 베스트 VII as plain text next to an unchanged shareText', () => {
  const s = L.newSave();
  assert.equal(L.shareBestXIText(s), '');
  const r = finishFixed(s, '231', TEAM_231);
  const ts = expectedStats('231', TEAM_231);
  const text = L.shareBestXIText(s);
  const lines = text.split('\n');
  assert.equal(lines[0], `[연구실 드림팀] 베스트 VII 팀 평점 ${ts.rating} · 평균 ${Math.round(ts.avg)} · 케미 ${ts.chem} (+${ts.chemBonus}) · 2-3-1`);
  assert.deepEqual(lines.slice(1), L.shareText(r).split('\n').slice(1), 'the same lineup lines and closing line as shareText');
  assert.equal(lines[lines.length - 1], '/// LAB FOOTBALL CUP');
  assert.equal(L.shareText(r).split('\n')[0], `[연구실 드림팀] 팀 평점 ${r.rating} · 평균 ${Math.round(r.avg)} · 케미 ${r.chem} (+${r.chemBonus})`, 'shareText unchanged');
  // after a swap with repeats: every slot listed, grouped by the slot each card stands in
  L.addCopy(s, 'SY02-1');
  L.replaceBestXI(s, 4, 'SY02-1');
  L.replaceBestXI(s, 5, 'SY02-1');
  const n = (id) => `${card(id).name} ${card(id).ovr}${card(id).mom ? ` (${card(id).label} MOM)` : ''}`;
  const after = L.shareBestXIText(s).split('\n');
  const ts2 = expectedStats('231', s.bestXI.slots);
  assert.equal(after[0], `[연구실 드림팀] 베스트 VII 팀 평점 ${ts2.rating} · 평균 ${Math.round(ts2.avg)} · 케미 ${ts2.chem} (+${ts2.chemBonus}) · 2-3-1`);
  assert.equal(after[3], `DF ${n('SY02-1')} · ${n('SY02-1')}`);
  assert.equal(after.length, 6);
  assert.ok(!/undefined|NaN/.test(L.shareBestXIText(s)));
});

// ---------------------------------------------------------------------------
// 선수 강화 (the user's requests of 2026-12-18: "선수 강화도 넣어 (5강 까지 있고 강화등급은 별로 표시)",
// "99넘어도 되고 카드 등급 마다 강화시 OVR 상승 (레전드 : 강화 시 OVR+5) 그리고 각 단계마다 강화 성공률 20%
// 감소, 처음 100%"). Costs, chances and the OVR per star are read from logic.js (balance knobs); only
// the user's own numbers are pinned: 5 stars, 100 % first and 20 points less each step, 레전드 +5.
// ---------------------------------------------------------------------------

/** What the 강화 tests measured (printed at the end) and fixtures they could not find (printed, not failed). */
const ENH_REPORT = {};
const PENDING_ENH = [];
/** OVR one star adds to a card, recomputed from the exported table and data.js's tier bands. */
const starGain = (id) => L.ENH_OVR_BY_TIER[card(id).tier];
/** A save holding `id` with `copies` copies, `stars` stars and `coins` coins (through logic.js). */
function enhSave(id, { copies = 1, stars = 0, coins = 0 } = {}) {
  const s = L.newSave();
  for (let i = 0; i < copies; i++) L.addCopy(s, id);
  if (stars) s.enh[id] = stars;
  s.coins = coins;
  return s;
}
/** Raises `id` to `stars` with forced successes (rng 0), adding the copies and coins each step needs. */
function enhanceTo(s, id, stars) {
  while (L.enhLevel(s, id) < stars) {
    const n = L.enhLevel(s, id);
    while (L.copiesOf(s, id) < L.ENH_COPIES[n] + 1) L.addCopy(s, id);
    if (s.coins < L.ENH_COINS[n]) s.coins = L.ENH_COINS[n];
    const r = L.enhance(s, id, () => 0);
    assert.equal(r.ok && r.success, true, `enhance ${id} ${n} -> ${n + 1}: ${r.reason || ''}`);
  }
}
/** Independent 베스트 VII numbers (SPEC 3.12c): each slot's OVR + stars × gain, chemistry by SPEC 3.7, no 99 cap. */
function expectedXI(save, formation, ids) {
  const e = expectedStats(formation, ids);
  const avg = sum(ids.map((id) => card(id).ovr + L.enhLevel(save, id) * starGain(id))) / ids.length;
  return { avg, chem: e.chem, chemBonus: e.chemBonus, rating: Math.round(avg) + e.chemBonus };
}

test('강화: the user\'s numbers, the cost of every step, enhanceInfo, and the refusals (max, the keep-1 copies rule, coins, not in the 도감)', () => {
  // the user's rules (pinned): 5강, 100 % first and 20 points less each step, 레전드 +5 a star
  assert.equal(L.ENH_MAX, 5);
  assert.equal(L.ENH_RATE[0], 1);
  L.ENH_RATE.forEach((r, n) => assert.ok(Math.abs(r - (1 - 0.2 * n)) < 1e-9, `step ${n}: ${r}`));
  assert.equal(L.ENH_OVR_BY_TIER.leg, 5);
  // the balance knobs are well formed: one entry per step, positive whole numbers, every grade a gain
  for (const arr of [L.ENH_COPIES, L.ENH_COINS, L.ENH_RATE]) assert.equal(arr.length, L.ENH_MAX);
  for (const arr of [L.ENH_COPIES, L.ENH_COINS]) assert.ok(arr.every((x) => Number.isInteger(x) && x > 0));
  for (const t of D.TIERS) assert.ok(Number.isInteger(L.ENH_OVR_BY_TIER[t.id]) && L.ENH_OVR_BY_TIER[t.id] > 0, t.id);
  for (let i = 1; i < D.TIERS.length; i++) assert.ok(L.ENH_OVR_BY_TIER[D.TIERS[i].id] > L.ENH_OVR_BY_TIER[D.TIERS[i - 1].id], 'higher grades gain more');

  // one card from ★0 to ★5 with forced successes: every step's cost and numbers
  const id = 'KH01-0';
  const c = card(id);
  const g = starGain(id);
  const total = sum(L.ENH_COPIES) + 1;
  const s = enhSave(id, { copies: total, coins: sum(L.ENH_COINS) });
  let calls = 0;
  for (let n = 0; n < L.ENH_MAX; n++) {
    const info = L.enhanceInfo(s, id);
    const copies = L.copiesOf(s, id);
    const coins = s.coins;
    assert.deepEqual(info, {
      level: n, max: L.ENH_MAX, gain: g, rate: L.ENH_RATE[n], next: { copies: L.ENH_COPIES[n], coins: L.ENH_COINS[n] },
      have: { copies, coins }, can: true, reason: '', base: c.ovr, ovr: c.ovr + n * g, nextOvr: c.ovr + (n + 1) * g,
    }, `step ${n}`);
    const r = L.enhance(s, id, () => { calls += 1; return 0; });
    assert.deepEqual(r, {
      ok: true, success: true, level: n + 1, ovr: c.ovr + (n + 1) * g, from: n, before: c.ovr + n * g,
      spent: { copies: L.ENH_COPIES[n], coins: L.ENH_COINS[n] }, copies: copies - L.ENH_COPIES[n],
    });
    assert.deepEqual([L.copiesOf(s, id), s.coins, L.enhLevel(s, id), L.enhancedOvr(s, id)],
      [copies - L.ENH_COPIES[n], coins - L.ENH_COINS[n], n + 1, c.ovr + (n + 1) * g]);
    assert.equal(calls, n + 1, 'one rng call per attempt');
  }
  assert.deepEqual([L.copiesOf(s, id), s.coins, s.enh[id]], [1, 0, L.ENH_MAX], 'all paid; the card itself stays');
  assert.deepEqual([s.metrics.enhTries, s.metrics.enhWins], [L.ENH_MAX, L.ENH_MAX]);
  assert.equal(L.isOwned(s, id), true);
  // ★5: 최대 강화, nothing to pay, nothing changes
  L.addCopy(s, id);
  s.coins = 99999;
  const top = L.enhanceInfo(s, id);
  assert.deepEqual([top.level, top.rate, top.next, top.can, top.reason, top.nextOvr], [L.ENH_MAX, null, null, false, '최대 강화예요', null]);
  const frozen = clone(s);
  assert.deepEqual(L.enhance(s, id, () => 0), { ok: false, success: false, level: L.ENH_MAX, ovr: c.ovr + L.ENH_MAX * g, reason: '최대 강화예요' });
  byteSame(s, frozen, 'a refused attempt changes nothing');

  // the keep-1 rule: the attempt from n needs ENH_COPIES[n] + 1 copies; "n장 더 필요" counts what is missing
  for (let n = 0; n < L.ENH_MAX; n++) {
    for (const have of [1, L.ENH_COPIES[n]]) {
      const t = enhSave(id, { copies: have, stars: n, coins: L.ENH_COINS[n] });
      const missing = L.ENH_COPIES[n] + 1 - have;
      const info = L.enhanceInfo(t, id);
      assert.deepEqual([info.can, info.reason], [false, `강화할 사본이 부족해요 (${missing}장 더 필요)`], `★${n} with ${have} copies`);
      const before = clone(t);
      assert.equal(L.enhance(t, id, () => 0).reason, info.reason);
      byteSame(t, before);
    }
    const ok = enhSave(id, { copies: L.ENH_COPIES[n] + 1, stars: n, coins: L.ENH_COINS[n] });
    assert.equal(L.enhance(ok, id, () => 0).ok, true);
    assert.deepEqual([L.copiesOf(ok, id), ok.coins, L.isOwned(ok, id)], [1, 0, true], `★${n}: exactly enough copies and coins`);
  }
  // coins: one short is refused (copies are checked first when both are short)
  const poor = enhSave(id, { copies: 9, stars: 2, coins: L.ENH_COINS[2] - 1 });
  assert.deepEqual([L.enhanceInfo(poor, id).reason, L.enhance(poor, id, () => 0).ok, poor.coins], ['코인이 부족해요', false, L.ENH_COINS[2] - 1]);
  assert.equal(L.enhanceInfo(enhSave(id, { copies: 1, coins: 0 }), id).reason, `강화할 사본이 부족해요 (${L.ENH_COPIES[0]}장 더 필요)`);
  // not in the 도감 / unknown ids / no save: never throws, nothing changes
  const none = L.newSave();
  none.coins = 99999;
  assert.equal(L.enhanceInfo(none, id).reason, '도감에 없는 카드예요');
  for (const bad of ['XX-1', null, undefined, 42, 'constructor', '__proto__']) {
    const info = L.enhanceInfo(none, bad);
    assert.deepEqual([info.can, info.reason, info.level, info.base, info.gain], [false, '도감에 없는 카드예요', 0, 0, 0], String(bad));
    assert.equal(L.enhance(none, bad, () => 0).ok, false);
  }
  for (const s0 of [null, undefined, 'x', {}]) {
    assert.equal(L.enhance(s0, id, () => 0).ok, false);
    assert.equal(L.enhLevel(s0, id), 0);
    assert.equal(L.enhancedOvr(s0, id), c.ovr);
  }
  assert.equal(none.coins, 99999);
});

test('강화 chance: a forced roll below ENH_RATE[n] adds a star, at or above it fails and still pays; 20,000 attempts per step match ENH_RATE within 1 point', () => {
  const id = 'SY02-1';
  const g = starGain(id);
  for (let n = 0; n < L.ENH_MAX; n++) {
    const rate = L.ENH_RATE[n];
    // just below the chance: success
    const s = enhSave(id, { copies: 50, stars: n, coins: 99999 });
    const r = L.enhance(s, id, () => rate - 1e-9);
    assert.deepEqual([r.ok, r.success, r.level, L.enhLevel(s, id)], [true, true, n + 1, n + 1], `★${n} below ${rate}`);
    // at the chance (and the highest roll): a failure keeps the stars but spends the copies and coins
    for (const roll of [rate, 0.999999]) {
      const f = enhSave(id, { copies: 50, stars: n, coins: 99999 });
      const res = L.enhance(f, id, () => roll);
      if (rate >= 1) {
        assert.equal(res.success, true, 'the first step always succeeds (100 %)');
        continue;
      }
      assert.deepEqual(res, {
        ok: true, success: false, level: n, ovr: card(id).ovr + n * g, from: n, before: card(id).ovr + n * g,
        spent: { copies: L.ENH_COPIES[n], coins: L.ENH_COINS[n] }, copies: 50 - L.ENH_COPIES[n],
      }, `★${n} roll ${roll}`);
      assert.deepEqual([L.enhLevel(f, id), L.copiesOf(f, id), f.coins], [n, 50 - L.ENH_COPIES[n], 99999 - L.ENH_COINS[n]]);
      assert.deepEqual([f.metrics.enhTries, f.metrics.enhWins], [1, 0]);
      assert.equal(n === 0 ? 'enh' in f && !(id in f.enh) : f.enh[id] === n, true, 'no downgrade');
    }
  }
  // Monte Carlo: 20,000 attempts from every step on a seeded rng
  const N = 20000;
  const shares = [];
  for (let n = 0; n < L.ENH_MAX; n++) {
    const s = enhSave(id, { copies: L.COPIES_MAX, coins: 1e9 });
    const rng = seeded(777 + n);
    let wins = 0;
    for (let k = 0; k < N; k++) {
      if (n) s.enh[id] = n; else delete s.enh[id];
      s.copies[id] = L.COPIES_MAX;
      const r = L.enhance(s, id, rng);
      assert.equal(r.ok, true);
      if (r.success) wins += 1;
    }
    const share = wins / N;
    shares.push(share);
    assert.ok(Math.abs(share - L.ENH_RATE[n]) <= 0.01, `★${n} -> ★${n + 1}: ${(share * 100).toFixed(2)} % vs ENH_RATE ${L.ENH_RATE[n] * 100} %`);
    assert.deepEqual([s.metrics.enhTries, s.metrics.enhWins], [N, wins]);
  }
  ENH_REPORT.shares = shares;
});

test('강화 재료 (2026-12-21): up to five other cards fill a gauge, each (its OVR - the card\'s OVR now) + 5, 20 points at most; only cards above OVR - 5; spare copies only; used up win or lose; all or none', () => {
  assert.equal(L.ENH_MAT_MAX, 5);
  assert.equal(L.ENH_MAT_BONUS_MAX, 20);
  assert.equal(L.ENH_MAT_GAP, 5);
  assert.deepEqual([0, 1, 2, 3, 4].map((n) => L.enhRateWith(n, 0)), [1, 0.8, 0.6, 0.4, 0.2]);
  assert.deepEqual([0, 1, 2, 3, 4].map((n) => L.enhRateWith(n, 20)), [1, 1, 0.8, 0.6, 0.4]);
  assert.deepEqual([L.enhRateWith(4, 7), L.enhRateWith(4, 99), L.enhRateWith(4, -3), L.enhRateWith(9, 5)], [0.27, 0.4, 0.2, 0]);
  // one material: the same OVR fills 5, four under fills 1, five under may not go in ("같게 X"), a stronger card fills more
  assert.deepEqual([L.enhMatPoints(90, 90), L.enhMatPoints(90, 86), L.enhMatPoints(90, 85), L.enhMatPoints(90, 70), L.enhMatPoints(90, 95)], [5, 1, 0, 0, 10]);
  // the card to raise is the weakest of all, so every other card is strong enough to be its material
  const cards = D.buildDB().cards.slice().sort((x, y) => (x.ovr - y.ovr) || (x.id < y.id ? -1 : 1));
  const id = cards[0].id, m1 = cards[1].id, m2 = cards[2].id, m3 = cards[3].id;
  const s = enhSave(id, { copies: 20, stars: 4, coins: 100000 });
  for (let i = 0; i < 4; i++) L.addCopy(s, m1);   // three spare
  L.addCopy(s, m2);                               // its only copy: not a material
  for (let i = 0; i < 9; i++) L.addCopy(s, m3);   // eight spare, five at most go in
  s.coins = 100000;
  const now = L.enhancedOvr(s, id);
  const pts = (mid) => L.enhMatPoints(now, D.buildDB().byId[mid].ovr);
  assert.equal(L.enhMatMinOvr(s, id), now - 4, 'the lowest OVR that may go in is above OVR - 5');
  if (pts(m1) > 0 && pts(m3) > 0) {
    assert.deepEqual(L.enhMaterialList(s, id).map((x) => [x.id, x.left, x.points]).sort(), [[m1, 3, pts(m1)], [m3, 5, pts(m3)]].sort());
    assert.deepEqual(L.enhMaterialList(s, id, [m1, m1]).find((x) => x.id === m1), { id: m1, left: 1, points: pts(m1) });
    assert.equal(L.enhMaterialList(s, id, [m1, m1, m1]).some((x) => x.id === m1), false);
    assert.equal(L.enhMatBonus(s, id, [m1, m3]), Math.min(20, pts(m1) + pts(m3)));
    assert.equal(L.enhMatBonus(s, id, [m3, m3, m3, m3, m3, m3, m3, m3]), Math.min(20, 5 * pts(m3)), 'five materials and 20 points at most');
  } else {
    assert.fail('the fixture cards should all be strong enough');
  }
  assert.equal(L.enhMaterialList(s, id).some((x) => x.id === id), false, 'the card itself is not a material');
  assert.deepEqual(L.enhMaterialList(null, id), []);
  assert.equal(L.enhMatBonus(s, 'nope', [m1]), 0);
  // refusals change nothing
  const before = JSON.stringify(s);
  assert.equal(L.enhance(s, id, () => 0, 0, [m1, m1, m1, m3, m3, m3]).reason, '강화 재료는 5장까지예요');
  assert.equal(L.enhance(s, id, () => 0, 0, [m1, m2]).reason, '재료로 쓸 수 없는 카드가 있어요', 'the last copy of a card stays');
  assert.equal(L.enhance(s, id, () => 0, 0, [m1, m1, m1, m1]).reason, '재료로 쓸 수 없는 카드가 있어요', 'more copies than are spare');
  assert.equal(L.enhance(s, id, () => 0, 0, [id]).reason, '재료로 쓸 수 없는 카드가 있어요');
  assert.equal(L.enhance(s, id, () => 0, 0, ['nope']).reason, '재료로 쓸 수 없는 카드가 있어요');
  assert.equal(JSON.stringify(s), before);
  // the chance is ENH_RATE + the gauge: a roll just under it wins, a roll at it fails, and both use the materials up
  const r1 = Math.min(1, 0.2 + Math.min(20, pts(m1) + pts(m3)) / 100);
  const fail = L.enhance(s, id, () => r1, 0, [m1, m3]);
  assert.deepEqual([fail.ok, fail.success, fail.rate, fail.spent.mats], [true, false, Math.round(r1 * 100) / 100, 2]);
  assert.deepEqual([L.copiesOf(s, m1), L.copiesOf(s, m3)], [3, 8], 'a failed attempt uses the materials up');
  const r2 = Math.min(1, 0.2 + Math.min(20, 2 * pts(m1) + 3 * pts(m3)) / 100);
  const win = L.enhance(s, id, () => r2 - 0.001, 0, [m1, m1, m3, m3, m3]);
  assert.deepEqual([win.ok, win.success, win.rate, win.level, win.spent.mats], [true, true, Math.round(r2 * 100) / 100, 5, 5]);
  assert.deepEqual([L.copiesOf(s, m1), L.copiesOf(s, m3), L.copiesOf(s, m2)], [1, 5, 1]);
  // a card five or more under the OVR the card has now is no material: not listed, and refused
  {
    const top = cards[cards.length - 1], low = cards[0];
    const u = enhSave(top.id, { copies: 9, stars: 1, coins: 99999 });
    for (let i = 0; i < 3; i++) L.addCopy(u, low.id);
    u.coins = 99999;
    assert.equal(L.enhMatMinOvr(u, top.id), top.ovr + L.enhGain(top.id) - 4);
    assert.equal(L.enhMaterialList(u, top.id).some((x) => x.id === low.id), false, 'a far weaker card is not offered');
    const keep = JSON.stringify(u);
    assert.equal(L.enhance(u, top.id, () => 0, 0, [low.id]).reason, '재료로 쓸 수 없는 카드가 있어요');
    assert.equal(JSON.stringify(u), keep);
  }
  // without materials the attempt is what it was
  const t = enhSave(id, { copies: 9, stars: 1, coins: 9999 });
  const plain = L.enhance(t, id, () => 0.79);
  assert.deepEqual([plain.success, plain.rate, plain.spent.mats], [true, undefined, undefined], 'an attempt without materials answers as it always did');
});

test('강화 OVR by grade: one card of every tier gains ENH_OVR_BY_TIER a star (레전드 +5), past 99; the grade stays the base one', () => {
  for (const t of D.TIERS) {
    const c = db.cards.find((x) => x.tier === t.id);
    assert.ok(c, `a ${t.name} card`);
    const s = enhSave(c.id, { copies: 1 });
    assert.deepEqual([L.enhLevel(s, c.id), L.enhGain(c.id), L.enhancedOvr(s, c.id)], [0, L.ENH_OVR_BY_TIER[t.id], c.ovr]);
    for (let n = 1; n <= L.ENH_MAX; n++) {
      enhanceTo(s, c.id, n);
      assert.equal(L.enhancedOvr(s, c.id), c.ovr + n * L.ENH_OVR_BY_TIER[t.id], `${t.name} ★${n}`);
      assert.equal(L.enhBonus(s, c.id), n * L.ENH_OVR_BY_TIER[t.id]);
    }
    assert.equal(db.byId[c.id].tier, t.id, 'the card keeps its grade');
    assert.equal(D.buildDB().byId[c.id].ovr, c.ovr, 'data.js OVRs never change');
  }
  // 레전드: +5 a star; every 레전드 card passes 99 at ★5 (no cap)
  for (const c of db.cards.filter((x) => x.tier === 'leg')) {
    const s = enhSave(c.id, { copies: 1 });
    enhanceTo(s, c.id, L.ENH_MAX);
    assert.equal(L.enhancedOvr(s, c.id), c.ovr + 5 * L.ENH_MAX);
    assert.ok(L.enhancedOvr(s, c.id) > 99, `${c.id} ${L.enhancedOvr(s, c.id)}`);
  }
  // stars count only for a card in the 도감: a stored level of a card not in it reads 0
  const s = L.newSave();
  s.enh['KL04-1'] = 3;
  assert.deepEqual([L.enhLevel(s, 'KL04-1'), L.enhancedOvr(s, 'KL04-1')], [0, card('KL04-1').ovr]);
  s.enh['KL04-1'] = 9;
  L.addCopy(s, 'KL04-1');
  assert.equal(L.enhLevel(s, 'KL04-1'), L.ENH_MAX, 'clamped to ENH_MAX');
});

test('강화 in the 베스트 VII: rating / avg with enhanced OVRs (a card used twice counts twice, past 99), candidates, swaps, goals reached by 강화, share text; drafts keep base OVRs', () => {
  const s = L.newSave();
  db.cards.forEach((c) => L.addCopy(s, c.id));
  const r0 = finishFixed(s, '321', TEAM_REPEAT_321, day(2026, 12, 18, 9));
  const ids = TEAM_REPEAT_321;
  // no stars yet: the same numbers as teamStats
  assert.deepEqual(L.bestXIView(s).stats, L.teamStats('321', ids));
  assert.deepEqual(L.bestXIStats(s, '321', ids), L.teamStats('321', ids));
  // one star on the card used twice (SY02-1, slots 3 and 4): both slots gain
  const avg0 = L.bestXIView(s).stats.avg;
  enhanceTo(s, 'SY02-1', 1);
  assert.ok(Math.abs(L.bestXIView(s).stats.avg - (avg0 + (2 * starGain('SY02-1')) / 7)) < 1e-9, 'the bonus counts in both slots');
  assert.equal(L.bestXIView(s).stats.rating, expectedXI(s, '321', ids).rating);
  // every card to ★5 (the card used twice counts twice): the rating follows step by step and passes 99
  for (const id of [...new Set(ids)].sort((a, b) => starGain(b) - starGain(a))) {
    for (let n = L.enhLevel(s, id) + 1; n <= L.ENH_MAX; n++) {
      enhanceTo(s, id, n);
      const want = expectedXI(s, '321', ids);
      const v = L.bestXIView(s);
      assert.deepEqual([v.stats.rating, v.stats.chem, v.stats.chemBonus], [want.rating, want.chem, want.chemBonus]);
      assert.ok(Math.abs(v.stats.avg - want.avg) < 1e-9);
      assert.equal(L.bestXIGoals(s).rating, want.rating);
    }
  }
  const top = L.bestXIView(s).stats.rating;
  assert.ok(top > 99, `the 베스트 VII rating passes 99: ${top}`);
  ENH_REPORT.bestXI = { base: L.teamStats('321', ids).rating, top };

  // the bx goals are reached by 강화 alone (no draft, no swap): a 베스트 VII below 90 / 95 whose cards
  // at ★5 pass 95 (found from data.js among the fixture teams), raised star by star
  const gs = L.newSave();
  db.cards.forEach((c) => L.addCopy(gs, c.id));
  const fixture = teamsByRating().find((t) => {
    const probe = clone(gs);
    for (const id of t.ids) probe.enh[id] = L.ENH_MAX;
    return t.rating < 95 && expectedXI(probe, t.f, t.ids).rating >= 95;
  });
  assert.ok(fixture, 'a fixture team below 95 that reaches 95 with stars');
  finishFixed(gs, fixture.f, fixture.ids, day(2026, 12, 18, 8));
  const goals0 = L.bestXIGoals(gs);
  const open = goals0.goals.filter((x) => !x.done);
  assert.ok(open.length >= 1 && goals0.rating === fixture.rating, `goals left before 강화 at ${goals0.rating}`);
  const claim0 = L.claimableBreakdown(gs, TODAY).achievements;
  for (const id of [...new Set(fixture.ids)].sort((a, b) => starGain(b) - starGain(a))) {
    for (let n = L.enhLevel(gs, id) + 1; n <= L.ENH_MAX; n++) {
      enhanceTo(gs, id, n);
      const want = expectedXI(gs, fixture.f, fixture.ids);
      const g = L.bestXIGoals(gs);
      assert.equal(g.rating, want.rating);
      for (const x of g.goals) assert.equal(x.done, want.rating >= x.target, `${x.id} at ${want.rating}`);
    }
  }
  // every goal up to the ★5 rating is reached through 강화 alone (the ladder goes on to 119, DEC-0014)
  const gTop = L.bestXIGoals(gs);
  const gained = gTop.goals.filter((x) => x.done && open.some((y) => y.id === x.id));
  assert.ok(gTop.rating >= 95 && gained.some((x) => x.id === 'bx95'), `bx95 reached through 강화 (${fixture.rating} -> ${gTop.rating})`);
  assert.equal(gTop.next, gTop.goals.find((x) => x.target > gTop.rating) || null, 'next = the first goal above the ★5 rating');
  assert.equal(L.claimableBreakdown(gs, TODAY).achievements, claim0 + gained.length, 'the goals reached by 강화 are claimable');
  for (const x of gained) assert.deepEqual(L.claimAchievement(gs, x.id), claimOk(x));
  ENH_REPORT.goals = { team: fixture.rating, top: gTop.rating, ids: gained.map((x) => x.id) };
  // teamStats (drafts) is unchanged: base OVRs, cap 99
  assert.deepEqual(L.teamStats('321', ids), (() => {
    const e = expectedStats('321', ids);
    const t = L.teamStats('321', ids);
    assert.deepEqual([t.rating, t.chem, t.chemBonus], [e.rating, e.chem, e.chemBonus]);
    return t;
  })());
  assert.ok(L.teamStats('321', ids).rating <= 99);
  // candidates: ratings and OVRs with the stars, best first
  const v = L.bestXIView(s);
  for (const i of [0, 3, 6]) {
    const list = L.bestXICandidates(s, i);
    assert.ok(list.length > 0);
    for (const c of list) {
      const slots = v.slots.slice();
      slots[i] = c.id;
      const want = expectedXI(s, '321', slots).rating;
      assert.deepEqual(c, { id: c.id, ovr: card(c.id).ovr + L.enhLevel(s, c.id) * starGain(c.id), rating: want, delta: want - v.stats.rating, copies: L.copiesOf(s, c.id) });
    }
    for (let k = 1; k < list.length; k++) assert.ok(list[k - 1].rating > list[k].rating || (list[k - 1].rating === list[k].rating && list[k - 1].ovr >= list[k].ovr));
  }
  // a swap reports the 베스트 VII ratings before / after
  const pick = L.bestXICandidates(s, 6)[0];
  const sw = L.replaceBestXI(s, 6, pick.id);
  assert.deepEqual(sw, { ok: true, before: v.stats.rating, after: pick.rating });
  L.replaceBestXI(s, 6, ids[6]);
  // share text: the 베스트 VII's numbers, a starred card reads "name OVR ★n"
  const lines = L.shareBestXIText(s).split('\n');
  const want = expectedXI(s, '321', ids);
  assert.equal(lines[0], `[연구실 드림팀] 베스트 VII 팀 평점 ${want.rating} · 평균 ${Math.round(want.avg)} · 케미 ${want.chem} (+${want.chemBonus}) · 3-2-1`);
  const txt = (id) => `${card(id).name} ${L.enhancedOvr(s, id)} ★${L.enhLevel(s, id)}${card(id).mom ? ` (${card(id).label} MOM)` : ''}`;
  assert.equal(lines[1], `FW ${txt(ids[0])}`);
  assert.equal(lines[3], `DF ${txt(ids[3])} · ${txt(ids[4])} · ${txt(ids[5])}`);
  assert.ok(!/undefined|NaN/.test(lines.join('\n')));
  // drafts keep their base OVRs: the same cards drafted again rate as teamStats says, share text plain,
  // and the plain draft rating does not beat the 베스트 VII with its stars
  const r1 = finishFixed(s, '321', ids, day(2026, 12, 18, 10));
  const plain = expectedStats('321', ids);
  assert.deepEqual([r1.rating, r1.avg, r1.chem], [plain.rating, Math.round(plain.avg * 10) / 10, plain.chem]);
  assert.deepEqual(L.shareText(r1).split('\n').slice(1), L.shareText(r0).split('\n').slice(1), 'shareText has no stars');
  assert.ok(!L.shareText(r1).includes('★'));
  assert.deepEqual([r1.bestXI, 'bestXIFrom' in r1], [false, false]);
  assert.equal(L.bestXIView(s).stats.rating, top);
  assert.deepEqual([s.history[0].rating, s.best.rating], [plain.rating, plain.rating]);
  // ... while a draft that beats the 베스트 VII's rating with its stars replaces it (bestXIFrom = that rating)
  const t = L.newSave();
  const teams = teamsByRating();
  const low = teams[0], high = teams[teams.length - 1];
  db.cards.forEach((c) => L.addCopy(t, c.id));
  finishFixed(t, low.f, low.ids, day(2026, 12, 18, 9));
  const firstFree = low.ids.find((id) => L.enhGain(id) > 0);
  enhanceTo(t, firstFree, 1);
  const lowStars = L.bestXIView(t).stats.rating;
  assert.equal(lowStars, expectedXI(t, low.f, low.ids).rating);
  if (high.rating > lowStars) {
    const r2 = finishFixed(t, high.f, high.ids, day(2026, 12, 18, 10));
    assert.deepEqual([r2.bestXI, r2.bestXIFrom], [true, lowStars], 'compared with the rating it shows (with stars)');
    assert.ok(r2.bestXIFrom < r2.rating, '"평점 A → B" always rises');
  } else {
    PENDING_ENH.push(`no fixture draft beats ${lowStars}`);
  }
  // the 도감 best 7 and the odds are untouched (base OVRs)
  const ab = L.albumBestTeam(s, '321');
  assert.equal(ab.rating, expectedStats('321', ab.slots).rating);
});

test('강화 save: newSave enh {}; migrate keeps stars byte for byte, clamps junk and drops unknown ids and cards not in the 도감; backup round trip; idempotent', () => {
  assert.deepEqual(L.newSave().enh, {});
  assert.deepEqual(L.migrate({}).enh, {}, 'older saves start without stars');
  const s = L.newSave();
  for (const c of db.cards) L.addCopy(s, c.id);
  enhanceTo(s, 'PP04-2', 2);
  enhanceTo(s, 'KHB-0', 5);
  enhanceTo(s, 'SY02-1', 1);
  assert.deepEqual(Object.keys(s.enh), ['PP04-2', 'KHB-0', 'SY02-1']);
  for (const t of [L.migrate(clone(s)), L.importCode(L.exportCode(s))]) {
    byteSame(t, s, 'a reload / backup keeps the stars byte for byte (stored key order)');
    assert.deepEqual([L.enhLevel(t, 'KHB-0'), L.enhancedOvr(t, 'KHB-0')], [5, card('KHB-0').ovr + 5 * starGain('KHB-0')]);
  }
  assert.deepEqual([s.metrics.enhTries, s.metrics.enhWins], [8, 8]);
  // junk: clamped to whole stars 1..ENH_MAX; 0 / negative / text / unknown ids / prototype keys dropped
  const raw = clone(s);
  raw.enh = JSON.parse('{"KHB-0": 9, "KHB-1": 0, "KHB-2": -3, "KHB-3": 2.9, "KHB-4": "3", "KHB-5": "x", "XX-1": 3, "constructor": 2, "__proto__": 4, "KHB-6": null, "KH01-0": true}');
  const m = L.migrate(raw);
  assert.deepEqual(m.enh, { 'KHB-0': L.ENH_MAX, 'KHB-3': 2, 'KHB-4': 3 });
  assert.equal(Object.getPrototypeOf(m.enh), Object.prototype);
  byteSame(L.migrate(clone(m)), m, 'idempotent');
  for (const bad of ['x', 5, null, [1, 2], true]) {
    const b = clone(s);
    b.enh = bad;
    assert.deepEqual(L.migrate(b).enh, {}, JSON.stringify(bad));
  }
  // a card that is not in the 도감 (any more) loses its stars
  const gone = clone(s);
  gone.owned.PP04 &= ~(1 << 2);
  delete gone.copies['PP04-2'];
  const gm = L.migrate(gone);
  assert.deepEqual([L.isOwned(gm, 'PP04-2'), 'PP04-2' in gm.enh, gm.enh['KHB-0']], [false, false, L.ENH_MAX]);
  assert.equal(L.enhLevel(gone, 'PP04-2'), 0, 'in memory too');
  // the 베스트 VII with stars survives a reload with the same rating
  const t = L.newSave();
  for (const c of db.cards) L.addCopy(t, c.id);
  finishFixed(t, '321', TEAM_321, TODAY);
  for (const id of TEAM_321) enhanceTo(t, id, 3);
  const back = L.migrate(clone(t));
  assert.deepEqual(L.bestXIView(back), L.bestXIView(t));
  assert.ok(L.bestXIView(back).stats.rating > L.teamStats('321', TEAM_321).rating);
  // metrics: successes never exceed attempts
  assert.deepEqual(L.migrate({ metrics: { enhTries: 2, enhWins: 5 } }).metrics.enhWins, 2);
});

// ---------------------------------------------------------------------------
// 정점 재조정 (DEC-0014, the user's decision of 2026-12-18 "1·2·3·5 적용"): the 베스트 VII goals up to 119 paid
// with items and a title, the 카드 선택권 (usePick), the MOM 티켓 at 1,500 (the shop test) and the 베스트 VII's
// formation change. Only the decided numbers are pinned (the goal targets and rewards); every rating comes
// from data.js. DEC-0014's 사본 교환 was removed by the user's decision of 2026-12-19 ("아니 카드 교환 말고
// 카드를 코인 가격에 파는걸로" -> "거래소에 팔기"): logic exports no exchange API and drops an older save's exch.
// ---------------------------------------------------------------------------

/** Goal id -> target rating as decided (bx85 / bx90 / bx95 of SPEC 3.12b, then BX_NEW). */
const GOAL_TARGET = { bx85: 85, bx90: 90, bx95: 95, ...Object.fromEntries(BX_NEW.map(([id, target]) => [id, target])) };
/** What the nine goals pay together, as decided: coins (bx85 - bx95), MOM 티켓, 카드 선택권 and the title. */
const GOAL_PAY = { coins: 300 + 800 + 2000, mom: 1 + 2 + 3, pick: 1 + 2 + 3, titles: ['정점의 감독'] };
const LEG_TIER = D.TIERS[D.TIERS.length - 1].id;
/** Card ids of one grade (base tier), in canonical card order. */
const cardsOfTier = (tier) => db.cards.filter((c) => c.tier === tier).map((c) => c.id);
const NO_BX = '베스트 VII 없음 · 드래프트를 먼저 완성하세요';
const FULL_MSG = `이 카드는 더 모을 수 없어요 (최대 ${L.COPIES_MAX}장)`;
/** What the DEC-0014 tests measured (printed at the end). */
const DEC14 = {};

/** The 베스트 VII rating of `ids` in `formation` with stars { [id]: n } (SPEC 3.12c; independent of logic.js). */
function starRating(formation, ids, stars = {}) {
  const avg = sum(ids.map((id) => card(id).ovr + (stars[id] || 0) * starGain(id))) / ids.length;
  return Math.round(avg) + expectedStats(formation, ids).chemBonus;
}

/** Every card of `ids` at ★5: { [id]: ENH_MAX }. */
const allStars = (ids) => Object.fromEntries(ids.map((id) => [id, L.ENH_MAX]));

/** A save holding one copy of every card, `ids` drafted as its 베스트 VII in `formation` (the real path), then `stars`. */
function xiSave(formation, ids, stars = {}) {
  const s = L.newSave();
  db.cards.forEach((c) => L.addCopy(s, c.id));
  finishFixed(s, formation, ids, TODAY);
  for (const [id, n] of Object.entries(stars)) if (n) s.enh[id] = n;
  return s;
}

/** Sets a card's 도감 copies directly (n >= 1, the shape addCopy keeps) - to build many random saves quickly. */
function setCopies(save, id, n) {
  const c = card(id);
  save.owned[c.squad] = (save.owned[c.squad] | 0) | (1 << Number(id.slice(id.lastIndexOf('-') + 1)));
  save.copies[id] = n;
}

/** Takes a card out of the 도감 by hand - owned bit, copies, stars, NEW badge (a save from before the 도감 kept every pick). */
function dropCard(save, id) {
  const c = card(id);
  const m = (save.owned[c.squad] | 0) & ~(1 << Number(id.slice(id.lastIndexOf('-') + 1)));
  if (m) save.owned[c.squad] = m;
  else delete save.owned[c.squad];
  delete save.copies[id];
  delete save.enh[id];
  save.newIds = save.newIds.filter((x) => x !== id);
}

/** A copy of `arr` in a seeded random order (Fisher-Yates). */
function seededShuffle(arr, rng) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

let LADDER = null;
/**
 * A 베스트 VII with stars for every rating 강화 can give: { byRating: Map rating -> { f, ids, stars }, peak }. All
 * found from data.js, never typed in: the strongest lineup at ★5 (peak = { f, ids, r }: per slot one of the 3
 * cards of its position best at ★5, every formation) with every combination of its cards' stars, and 400
 * seeded random lineups raised one star at a time.
 */
function ratingLadder() {
  if (LADDER) return LADDER;
  const byRating = new Map();
  const note = (f, ids, stars) => {
    const r = starRating(f, ids, stars);
    if (!byRating.has(r)) byRating.set(r, { f, ids: ids.slice(), stars: { ...stars } });
  };
  const at5 = (id) => card(id).ovr + L.ENH_MAX * starGain(id);
  let peak = null;
  for (const f of D.FORMATION_IDS) {
    const tops = D.FORMATIONS[f].slots.map((sl) => db.cards.filter((c) => c.pos === sl.pos).map((c) => c.id).sort((a, b) => at5(b) - at5(a)).slice(0, 3));
    const ids = [];
    const rec = (i) => {
      if (i === 7) {
        const r = starRating(f, ids, allStars(ids));
        if (!peak || r > peak.r) peak = { f, ids: ids.slice(), r };
        return;
      }
      for (const id of tops[i]) {
        ids.push(id);
        rec(i + 1);
        ids.pop();
      }
    };
    rec(0);
  }
  const distinct = [...new Set(peak.ids)];
  const stars = {};
  const grid = (k) => {
    if (k === distinct.length) {
      note(peak.f, peak.ids, stars);
      return;
    }
    for (let n = 0; n <= L.ENH_MAX; n++) {
      stars[distinct[k]] = n;
      grid(k + 1);
    }
  };
  if (distinct.length <= 6) grid(0);
  const rng = seeded(97119);
  for (let k = 0; k < 400; k++) {
    const f = k === 0 ? peak.f : D.FORMATION_IDS[Math.floor(rng() * D.FORMATION_IDS.length)];
    const ids = k === 0 ? peak.ids.slice() : D.FORMATIONS[f].slots.map((sl) => {
      const pool = db.cards.filter((c) => c.pos === sl.pos);
      return pool[Math.floor(rng() * pool.length)].id;
    });
    const st = {};
    note(f, ids, st);
    for (const id of seededShuffle([...new Set(ids)].flatMap((x) => Array(L.ENH_MAX).fill(x)), rng)) {
      st[id] = (st[id] || 0) + 1;
      note(f, ids, st);
    }
  }
  LADDER = { byRating, peak };
  return LADDER;
}

/**
 * Independent model of the 베스트 VII formation change (DEC-0014): { slots, tieBroken } | { reason }.
 * Keep: the current cards of each position (their own position) go to the new formation's slots of it - the best
 * 베스트 VII OVR (stars included) first, ties by the earlier slot - in their old slot order. Fill: every open slot
 * gets the 도감 card of its position with the best 베스트 VII OVR (one card may fill several); between equal OVRs
 * the best team rating, then chemistry, then card order (the open slots in slot order, each tried against the
 * others' first choice). An open slot whose position the 도감 lacks: "도감에 <포지션> 카드가 없어요".
 * tieBroken = a tie went to a card other than the first in card order (the team rating decided).
 */
function formationModel(save, formation) {
  const f = D.FORMATIONS[formation];
  const stars = Object.fromEntries(db.cards.map((c) => [c.id, L.enhLevel(save, c.id)]));
  const ovr = (id) => card(id).ovr + stars[id] * starGain(id);
  const slots = Array(7).fill(null);
  for (const pos of D.POSITIONS) {
    const targets = f.slots.map((sl, i) => (sl.pos === pos ? i : -1)).filter((i) => i >= 0);
    save.bestXI.slots.map((id, i) => ({ id, i })).filter((x) => card(x.id) && card(x.id).pos === pos)
      .sort((a, b) => ovr(b.id) - ovr(a.id) || a.i - b.i)
      .slice(0, targets.length)
      .sort((a, b) => a.i - b.i)
      .forEach((x, n) => { slots[targets[n]] = x.id; });
  }
  const owned = db.cards.filter((c) => L.isOwned(save, c.id));
  const open = [];
  for (let i = 0; i < 7; i++) {
    if (slots[i]) continue;
    const pos = f.slots[i].pos;
    const pool = owned.filter((c) => c.pos === pos);
    if (!pool.length) return { reason: `도감에 ${D.POS_NAME[pos]} 카드가 없어요` };
    const top = Math.max(...pool.map((c) => ovr(c.id)));
    const ties = pool.filter((c) => ovr(c.id) === top).map((c) => c.id);
    slots[i] = ties[0];
    open.push({ i, ties });
  }
  let tieBroken = false;
  for (const { i, ties } of open) {
    let best = null;
    for (const id of ties) {
      const t = slots.slice();
      t[i] = id;
      const r = starRating(formation, t, stars);
      const chem = expectedStats(formation, t).chem;
      if (!best || r > best.r || (r === best.r && chem > best.chem)) best = { id, r, chem };
    }
    if (best.id !== ties[0]) tieBroken = true;
    slots[i] = best.id;
  }
  return { slots, tieBroken };
}

test('DEC-0014 베스트 VII goals 97 · 100 · 105 · 110 · 115 · 119: the decided item / title rewards, exact thresholds (stars count), claimed once into inv / titles, titleOf, the next-goal row', () => {
  assert.deepEqual(L.BEST_XI_GOAL_IDS.map((id) => GOAL_TARGET[id]), [85, 90, 95, 97, 100, 105, 110, 115, 117]);
  // the rows as decided: coins up to 95 (unchanged), then MOM 티켓 / 카드 선택권, and the title 정점의 감독 at 119
  const rows = L.bestXIGoals(L.newSave()).goals;
  assert.deepEqual(rows.map((x) => [x.id, x.text, x.target, x.reward, x.rewardItems, x.rewardTitle, x.rewardText]), [
    ['bx85', '베스트 VII 평점 85 달성', 85, 300, { mom: 0, pick: 0 }, '', '+300 코인'],
    ['bx90', '베스트 VII 평점 90 달성', 90, 800, { mom: 0, pick: 0 }, '', '+800 코인'],
    ['bx95', '베스트 VII 평점 95 달성', 95, 2000, { mom: 0, pick: 0 }, '', '+2,000 코인'],
    ...BX_NEW.map(([id, target, items, title, text]) => [id, `베스트 VII 평점 ${target} 달성`, target, 0, items, title, text]),
  ]);
  assert.deepEqual(L.ACHIEVEMENT_DEFS.filter((a) => a.rewardTitle).map((a) => [a.id, a.rewardTitle]), [['stAll', '별 도감 박사'], ['bx119', '정점의 감독']], 'two reward titles');
  assert.equal(L.titleOf(L.newSave()), '');
  for (const junk of [null, undefined, 5, 'x', { titles: 'x' }, { titles: ['nope', 7] }]) assert.equal(L.titleOf(junk), '', JSON.stringify(junk));

  const { byRating, peak } = ratingLadder();
  DEC14.peak = peak;
  assert.ok(peak.r >= 119, `the strongest 베스트 VII at ★5 rates ${peak.r}: every goal can be reached`);
  // exact thresholds: a 베스트 VII of rating T - 1 has not reached goal T, one of rating T has (and every lower one)
  for (const id of L.BEST_XI_GOAL_IDS) {
    const T = GOAL_TARGET[id];
    for (const r of [T - 1, T]) {
      const cfg = byRating.get(r);
      assert.ok(cfg, `a 베스트 VII of rating ${r} (through stars)`);
      const s = xiSave(cfg.f, cfg.ids, cfg.stars);
      const where = `${id} at ${r}: ${cfg.f} ${cfg.ids.join(' ')} ${JSON.stringify(cfg.stars)}`;
      const g = L.bestXIGoals(s);
      assert.deepEqual([g.rating, L.bestXIView(s).stats.rating], [r, r], where);
      for (const x of g.goals) assert.deepEqual([x.done, x.prog, x.claimed], [r >= x.target, Math.min(x.target, r), false], `${x.id} ${where}`);
      // the next-goal row (the band's "다음 목표: 평점 T · <reward>"): the first goal above the rating, none past 119
      assert.equal(g.next, g.goals.find((x) => x.target > r) || null, where);
      if (r < T) {
        assert.equal(g.next.id, id);
        assert.deepEqual(L.claimAchievement(s, id), { ok: false, reward: 0, reason: '아직 달성하지 않았어요' }, where);
        continue;
      }
      // reached: claimed once, the reward lands - coins (earned), items into save.inv, the title into save.titles
      const row = g.goals.find((x) => x.id === id);
      const b = clone(s);
      assert.deepEqual(L.claimAchievement(s, id), claimOk(row), where);
      assert.deepEqual([s.coins, s.stats.coinsEarned, s.inv, s.titles, s.ach.claimed], [
        b.coins + row.reward, b.stats.coinsEarned + row.reward,
        { ...b.inv, mom: b.inv.mom + row.rewardItems.mom, pick: b.inv.pick + row.rewardItems.pick },
        row.rewardTitle ? [row.rewardTitle] : [], [id]], where);
      assert.equal(L.titleOf(s), row.rewardTitle);
      assert.deepEqual(L.claimAchievement(s, id), { ok: false, reward: 0, reason: '이미 받았어요' });
      assert.equal(L.bestXIGoals(s).goals.find((x) => x.id === id).claimed, true);
    }
  }

  // at the peak (every card ★5) every goal is reached; claimed in order they pay the decided rewards together
  const top = xiSave(peak.f, peak.ids, allStars(peak.ids));
  let g = L.bestXIGoals(top);
  assert.deepEqual([g.rating, g.next, g.goals.every((x) => x.done && !x.claimed)], [peak.r, null, true]);
  const claimable = L.claimableBreakdown(top, TODAY).achievements;
  const b = clone(top);
  for (const id of L.BEST_XI_GOAL_IDS) assert.equal(L.claimAchievement(top, id).ok, true, id);
  assert.deepEqual([top.coins - b.coins, top.inv.mom - b.inv.mom, top.inv.pick - b.inv.pick, top.titles],
    [GOAL_PAY.coins, GOAL_PAY.mom, GOAL_PAY.pick, GOAL_PAY.titles]);
  assert.deepEqual([top.inv.reroll, top.inv.charm], [b.inv.reroll, b.inv.charm]);
  assert.equal(L.claimableBreakdown(top, TODAY).achievements, claimable - L.BEST_XI_GOAL_IDS.length);
  assert.equal(L.titleOf(top), '정점의 감독');
  for (const id of L.BEST_XI_GOAL_IDS) assert.deepEqual(L.claimAchievement(top, id), { ok: false, reward: 0, reason: '이미 받았어요' });
  // the 카드 선택권 they paid work at once (here: one more copy of a 레전드 each)
  const legs = cardsOfTier(LEG_TIER);
  for (let k = 0; k < GOAL_PAY.pick; k++) {
    const id = legs[k % legs.length];
    const n = L.copiesOf(top, id);
    assert.deepEqual(L.usePick(top, id), { ok: true, isNew: false, copies: n + 1, reason: '' });
  }
  assert.deepEqual([top.inv.pick, L.usePick(top, legs[0]).reason], [0, '카드 선택권이 없어요']);
  // the stars taken away (a lower 베스트 VII): the claims, the items and the title stay, nothing to claim again
  top.enh = {};
  g = L.bestXIGoals(top);
  assert.equal(g.rating, starRating(peak.f, peak.ids));
  assert.ok(g.goals.every((x) => x.claimed && x.done === (g.rating >= x.target)));
  assert.equal(g.next, g.goals.find((x) => x.target > g.rating) || null);
  assert.equal(L.titleOf(top), '정점의 감독');
  assert.equal(L.claimableBreakdown(top, TODAY).achievements, claimable - L.BEST_XI_GOAL_IDS.length);
  // a reload and a backup code keep every claim, the items and the title, byte for byte
  for (const t of [L.migrate(clone(top)), L.importCode(L.exportCode(top))]) {
    byteSame(t, top);
    assert.equal(L.titleOf(t), '정점의 감독');
  }
});

test('DEC-0014 goals in older saves: every claim kept (bx85 - bx95 too), the new goals join unclaimed and are claimable when reached; a claimed bx119 always leaves its title', () => {
  const cfg = ratingLadder().byRating.get(105);
  assert.ok(cfg, 'a 베스트 VII of rating 105');
  const s = xiSave(cfg.f, cfg.ids, cfg.stars);
  for (const id of ['first', 'bx85', 'bx90', 'bx95']) assert.equal(L.claimAchievement(s, id).ok, true, id);
  // the same save as the build before DEC-0014 stored it: no inv.pick or titles; ids it does not know are dropped
  const old = clone(s);
  delete old.inv.pick;
  delete old.titles;
  old.ach.claimed.push('bx120', 'zz');
  const m = L.migrate(old);
  assert.deepEqual([m.ach.claimed, m.inv, m.titles, 'exch' in m], [['first', 'bx85', 'bx90', 'bx95'], { ...s.inv, pick: 0 }, [], false]);
  assert.deepEqual(Object.keys(m), Object.keys(L.newSave()));
  assert.deepEqual(Object.keys(m.inv), ['reroll', 'charm', 'mom', 'pick']);
  const g = L.bestXIGoals(m);
  assert.equal(g.rating, 105);
  assert.deepEqual(g.goals.map((x) => [x.id, x.done, x.claimed]),
    L.BEST_XI_GOAL_IDS.map((id) => [id, GOAL_TARGET[id] <= 105, ['bx85', 'bx90', 'bx95'].includes(id)]));
  assert.equal(g.next.id, 'bx110');
  // the new goals reached (97 / 100 / 105) are claimable and pay their items; the old ones stay claimed
  const before = L.claimableBreakdown(m, TODAY).achievements;
  const inv = { ...m.inv };
  for (const id of ['bx97', 'bx100', 'bx105']) assert.equal(L.claimAchievement(m, id).ok, true, id);
  assert.equal(L.claimableBreakdown(m, TODAY).achievements, before - 3);
  assert.deepEqual([m.inv.mom - inv.mom, m.inv.pick - inv.pick, m.titles], [1 + 2, 1, []]);
  for (const id of ['bx85', 'bx90', 'bx95', 'bx105']) assert.deepEqual(L.claimAchievement(m, id), { ok: false, reward: 0, reason: '이미 받았어요' });
  assert.deepEqual(L.claimAchievement(m, 'bx110'), { ok: false, reward: 0, reason: '아직 달성하지 않았어요' });
  byteSame(L.migrate(clone(m)), m, 'the claims survive a reload');
  // a claimed bx119 always leaves its title (claimAchievement adds both): a save that lost it gets it back, once
  const t = clone(m);
  t.ach.claimed.push('bx119');
  delete t.titles;
  const tm = L.migrate(t);
  assert.deepEqual([tm.titles, L.titleOf(tm)], [['정점의 감독'], '정점의 감독']);
  byteSame(L.migrate(clone(tm)), tm, 'idempotent');
  for (const junk of ['x', null, 5, ['정점의 감독', '정점의 감독', 'x', 3]]) {
    t.titles = junk;
    assert.deepEqual(L.migrate(t).titles, ['정점의 감독'], JSON.stringify(junk));
  }
});

test('DEC-0014 카드 선택권 (usePick): one ticket = one copy of any of the 84 cards, 레전드 included (a new one gets the NEW badge); refusals (unknown card, no ticket, a full card) spend nothing', () => {
  const s = L.newSave();
  let snap = clone(s);
  assert.deepEqual(L.usePick(s, cardsOfTier(LEG_TIER)[0]), { ok: false, isNew: false, copies: 0, reason: '카드 선택권이 없어요' });
  assert.deepEqual(s, snap);
  assert.equal(L.SHOP_ITEMS.some((i) => /pick|선택권/.test(i.id + i.name)), false, 'never sold: the 베스트 VII goals give it');
  // one ticket a card: all 84 come in, 레전드 too
  s.inv.pick = db.cards.length + 2;
  for (const c of db.cards) {
    const total = L.totalCopies(s);
    assert.deepEqual(L.usePick(s, c.id), { ok: true, isNew: true, copies: 1, reason: '' }, c.id);
    assert.equal(L.totalCopies(s), total + 1);
  }
  assert.deepEqual([L.ownedCount(s), s.inv.pick, s.newIds], [db.cards.length, 2, db.cards.map((c) => c.id)]);
  assert.ok(cardsOfTier(LEG_TIER).every((id) => L.isOwned(s, id)), '레전드 too');
  // a card already in the 도감: one more copy; only that card and the ticket change
  L.clearNewIds(s);
  snap = clone(s);
  const leg = cardsOfTier(LEG_TIER)[0];
  assert.deepEqual(L.usePick(s, leg), { ok: true, isNew: false, copies: 2, reason: '' });
  snap.inv.pick -= 1;
  snap.copies[leg] = 2;
  assert.deepEqual(s, snap, 'coins, stats, metrics, achievements and the rest of the 도감 stay');
  assert.equal(L.usePick(s, 'KHB-6').ok, true);
  assert.equal(s.inv.pick, 0);
  // refusals, checked in this order: unknown card, no ticket, a full card (COPIES_MAX); nothing changes
  s.copies['KHB-0'] = L.COPIES_MAX;
  snap = clone(s);
  for (const bad of ['nope', 'XX-1', '__proto__', 'constructor', '', null, undefined, 5, {}]) {
    assert.deepEqual(L.usePick(s, bad), { ok: false, isNew: false, copies: 0, reason: '알 수 없는 카드예요' }, String(bad));
  }
  assert.deepEqual(L.usePick(s, 'KHB-0'), { ok: false, isNew: false, copies: L.COPIES_MAX, reason: '카드 선택권이 없어요' });
  s.inv.pick = snap.inv.pick = 1;
  assert.deepEqual(L.usePick(s, 'KHB-0'), { ok: false, isNew: false, copies: L.COPIES_MAX, reason: FULL_MSG });
  assert.deepEqual(L.usePick(s, 'nope').reason, '알 수 없는 카드예요');
  assert.deepEqual(s, snap, 'a refusal spends no ticket');
  // junk inventories read as no ticket; never a throw; an older in-memory inventory without the key reads as 0
  for (const inv of [null, 'x', [], { pick: -2 }, { pick: 'x' }, { pick: 0.5 }, { pick: null }, { reroll: 1 }]) {
    const t = L.newSave();
    t.inv = inv;
    assert.equal(L.usePick(t, 'KHB-1').reason, '카드 선택권이 없어요', JSON.stringify(inv));
    assert.equal(L.isOwned(t, 'KHB-1'), false);
  }
  for (const bad of [null, undefined, 5, 'x']) assert.equal(L.usePick(bad, 'KHB-1').ok, false);
  const t = L.newSave();
  t.inv.pick = '2';
  assert.deepEqual([L.usePick(t, 'KHB-1').ok, t.inv.pick, L.copiesOf(t, 'KHB-1')], [true, 1, 1]);
});

test('DEC-0014 베스트 VII formation change, all 4 formations: the current cards stay where their position fits (best 베스트 VII OVR first, stars count), open slots get the best 도감 cards; preview first, then set (at, stars, the 도감 unchanged); the auto-replace is unchanged', () => {
  // no 베스트 VII yet: nothing to change
  const e = L.newSave();
  for (const f of D.FORMATION_IDS) {
    assert.deepEqual(L.bestXIFormationPreview(e, f), { ok: false, formation: f, slots: null, stats: null, reason: NO_BX });
    assert.deepEqual(L.setBestXIFormation(e, f), { ok: false, before: 0, after: 0, reason: NO_BX });
  }
  assert.deepEqual(e, L.newSave());
  // TEAM_321 drafted; the 도감 holds just its 7 cards
  const s = L.newSave();
  const r0 = finishFixed(s, '321', TEAM_321, TODAY);
  const v0 = L.bestXIView(s);
  for (const bad of ['433', '', null, undefined, '__proto__', 'constructor', {}, [], 4]) {
    assert.deepEqual(L.bestXIFormationPreview(s, bad), { ok: false, formation: null, slots: null, stats: null, reason: '없는 포메이션이에요' }, String(bad));
    assert.deepEqual(L.setBestXIFormation(s, bad), { ok: false, before: v0.stats.rating, after: v0.stats.rating, reason: '없는 포메이션이에요' });
  }
  assert.equal(L.bestXIFormationPreview(s, 312).formation, '312', 'a number id works like the string');
  // what each formation keeps and fills, derived from data.js (TEAM_321: FW, MF, MF, DF, DF, DF, GK)
  const [fw, mf1, mf2, df1, df2, df3, gk] = TEAM_321;
  assert.notEqual(card(mf1).ovr, card(mf2).ovr, 'fixture: the two MF differ in OVR');
  const bestMf = card(mf2).ovr > card(mf1).ovr ? mf2 : mf1;
  const weakDf = [df1, df2, df3].reduce((w, id) => (card(id).ovr <= card(w).ovr ? id : w)); // the later one on a tie
  const keptDf = [df1, df2, df3].filter((id) => id !== weakDf);
  const want = {
    321: TEAM_321, // its own formation: as it is
    312: [fw, fw, bestMf, df1, df2, df3, gk], // a 2nd FW slot: the 도감's only FW again (copies never limit it); 1 MF slot: the better MF
    231: [fw, mf1, mf2, bestMf, ...keptDf, gk], // a 3rd MF slot: the 도감's best MF; 2 DF slots: the 2 best DF stay, in slot order
    222: [fw, fw, mf1, mf2, ...keptDf, gk],
  };
  for (const f of D.FORMATION_IDS) {
    const p = L.bestXIFormationPreview(s, f);
    assert.deepEqual(p, { ok: true, formation: f, slots: want[f], stats: L.bestXIStats(s, f, want[f]), reason: '' }, f);
    assertFits(f, p.slots, `preview ${f}`);
    assert.deepEqual(p.slots, formationModel(s, f).slots, `the model agrees (${f})`);
    assert.equal(p.stats.rating, starRating(f, want[f]));
  }
  assert.deepEqual(L.bestXIView(s), v0, 'previews change nothing');
  // set: the previewed lineup becomes the 베스트 VII - formation and slots change, `at` stays, and so do the 도감,
  // stars, coins, settings (the draft formation) and metrics; the formation it has already is an ok no-op
  for (const f of ['312', '231', '222', '321', '321', '231']) {
    const v = L.bestXIView(s);
    const p = L.bestXIFormationPreview(s, f);
    const m = f === v.formation ? v.slots : formationModel(s, f).slots;
    const snap = clone(s);
    assert.deepEqual(L.setBestXIFormation(s, f), { ok: true, before: v.stats.rating, after: p.stats.rating, reason: '' }, f);
    assert.deepEqual(s, { ...snap, bestXI: { formation: f, slots: m, at: r0.at } }, `only the 베스트 VII changed (${f})`);
    assert.deepEqual([p.slots, L.bestXIGoals(s).rating], [m, p.stats.rating]);
  }
  assert.deepEqual([s.settings.formation, s.metrics.bestXISwaps], ['321', 0]);
  byteSame(L.migrate(clone(s)), s, 'a reload keeps the new formation');

  // keep: with fewer slots of a position, the best 베스트 VII OVR stays - stars count (TEAM_231 has 3 MF, 3-1-2 one)
  const t = L.newSave();
  finishFixed(t, '231', TEAM_231, TODAY);
  const mfs = TEAM_231.slice(1, 4);
  const [hi, lo] = mfs.slice().sort((a, b) => card(b).ovr - card(a).ovr || mfs.indexOf(a) - mfs.indexOf(b));
  assert.equal(L.bestXIFormationPreview(t, '312').slots[2], hi);
  const n = Math.floor((card(hi).ovr - card(lo).ovr) / starGain(lo)) + 1; // the stars `lo` needs to pass `hi`
  if (n <= L.ENH_MAX) {
    t.enh[lo] = n;
    const p = L.bestXIFormationPreview(t, '312');
    assert.equal(p.slots[2], lo, `${lo} ★${n} passes ${hi}`);
    assert.equal(p.stats.rating, starRating('312', p.slots, { [lo]: n }));
  } else PENDING_ENH.push(`no MF of TEAM_231 passes ${hi} with stars`);
  // fill: the open slot takes the 도감 card with the best 베스트 VII OVR - stars count - and the kept card stays even
  // when the 도감 has a better one now
  const u = L.newSave();
  finishFixed(u, '321', TEAM_321, TODAY);
  const rival = db.cards.find((c) => c.pos === 'FW' && c.ovr < card(fw).ovr && card(fw).ovr - c.ovr < L.ENH_MAX * starGain(c.id));
  if (rival) {
    L.addCopy(u, rival.id);
    assert.deepEqual(L.bestXIFormationPreview(u, '312').slots.slice(0, 2), [fw, fw], 'at ★0 the kept FW is the 도감\'s best');
    const k = Math.floor((card(fw).ovr - rival.ovr) / starGain(rival.id)) + 1;
    u.enh[rival.id] = k;
    assert.deepEqual(L.bestXIFormationPreview(u, '312').slots.slice(0, 2), [fw, rival.id], `${rival.id} ★${k} fills the open FW slot; ${fw} stays`);
  } else PENDING_ENH.push(`no FW passes ${fw} with stars`);

  // the 베스트 VII keeps its stars: the peak lineup at ★5 changes formation and back, every rating with stars (past 99)
  const { peak } = ratingLadder();
  const w = xiSave(peak.f, peak.ids, allStars(peak.ids));
  const enh0 = clone(w.enh);
  for (const f of [...D.FORMATION_IDS.filter((x) => x !== peak.f), peak.f]) {
    const before = L.bestXIView(w).stats.rating;
    const m = formationModel(w, f).slots;
    const after = starRating(f, m, w.enh);
    assert.deepEqual([L.setBestXIFormation(w, f), w.bestXI.slots], [{ ok: true, before, after, reason: '' }, m], f);
    assert.ok(after > 99, `${f}: ${after} with the stars`);
    assert.deepEqual(w.enh, enh0, 'the stars stay');
  }

  // the auto-replace by a better draft is unchanged: a draft replaces the 베스트 VII only when it rates higher than
  // the 베스트 VII after the change (bestXIFrom = that rating)
  const teams = teamsByRating();
  const low = teams[0], high = teams[teams.length - 1];
  for (const full of [false, true]) {
    const x = L.newSave();
    if (full) db.cards.forEach((c) => L.addCopy(x, c.id));
    finishFixed(x, low.f, low.ids, day(2026, 12, 18, 9));
    const ch = L.setBestXIFormation(x, D.FORMATION_IDS.find((f) => f !== low.f));
    assert.equal(ch.ok, true, ch.reason);
    const r = finishFixed(x, high.f, high.ids, day(2026, 12, 18, 10));
    assert.equal(r.bestXI, high.rating > ch.after, `draft ${high.rating} vs 베스트 VII ${ch.after}`);
    if (r.bestXI) assert.deepEqual([r.bestXIFrom, x.bestXI.formation], [ch.after, high.f]);
  }
});

test('DEC-0014 formation change refused when the 도감 lacks a position ("도감에 미드필더 카드가 없어요" and the others), changing nothing; a record lineup from before the position change comes back fitting', () => {
  // [the 베스트 VII's formation, its team, the position taken out of the 도감]: the formations with more slots of it
  // than the team has cards of it are refused, the others are fine
  for (const [f0, team, pos] of [['312', TEAM_SY_312, 'MF'], ['321', TEAM_321, 'FW'], ['222', TEAM_B_222, 'DF']]) {
    const s = L.newSave();
    finishFixed(s, f0, team, TODAY);
    for (const id of new Set(team)) if (card(id).pos === pos) dropCard(s, id);
    assert.ok(!L.ownedIds(s).some((id) => card(id).pos === pos), `no ${pos} card in the 도감`);
    const msg = `도감에 ${D.POS_NAME[pos]} 카드가 없어요`;
    const v = L.bestXIView(s);
    const mine = team.filter((id) => card(id).pos === pos).length;
    let refused = 0;
    for (const f of D.FORMATION_IDS) {
      const snap = clone(s);
      const p = L.bestXIFormationPreview(s, f);
      if (D.FORMATIONS[f].slots.filter((sl) => sl.pos === pos).length > mine) {
        refused += 1;
        assert.deepEqual(p, { ok: false, formation: f, slots: null, stats: null, reason: msg }, `${f0} -> ${f}`);
        assert.deepEqual(L.setBestXIFormation(s, f), { ok: false, before: v.stats.rating, after: v.stats.rating, reason: msg });
        assert.deepEqual(s, snap, 'a refusal changes nothing');
      } else {
        assert.equal(p.ok, true, `${f0} -> ${f}: ${p.reason}`);
        assert.deepEqual(p.slots, f === f0 ? team : formationModel(s, f).slots);
      }
    }
    assert.ok(refused >= 2, `${pos}: ${refused} formations refused`);
    // a reload keeps the refusal (nothing to fill it with); one card of that position in the 도감 again fixes it
    const back = L.migrate(clone(s));
    assert.equal(L.bestXIFormationPreview(back, D.FORMATION_IDS.find((f) => D.FORMATIONS[f].slots.filter((sl) => sl.pos === pos).length > mine)).reason, msg);
    L.addCopy(s, db.cards.find((c) => c.pos === pos).id);
    for (const f of D.FORMATION_IDS) assert.equal(L.bestXIFormationPreview(s, f).ok, true, `${f} with a ${pos} card`);
  }
  // the user's example, word for word
  const m = L.newSave();
  finishFixed(m, '312', TEAM_SY_312, TODAY);
  dropCard(m, TEAM_SY_312[2]);
  assert.equal(L.bestXIFormationPreview(m, '231').reason, '도감에 미드필더 카드가 없어요');
  // a record lineup kept from before the position change (SPEC 3.12b) counts its cards by their real positions:
  // without a GK card in it or in the 도감 it cannot change ("도감에 골키퍼 카드가 없어요") ...
  const g = L.newSave();
  TEAM_321.slice(0, 6).forEach((id) => L.addCopy(g, id));
  g.bestXI = { formation: '321', slots: [...TEAM_321.slice(0, 6), TEAM_321[5]], at: 7 }; // a DF in the GK slot
  const gm = L.migrate(g);
  assert.deepEqual(gm.bestXI, g.bestXI, 'kept as a record');
  for (const f of D.FORMATION_IDS) {
    const p = L.bestXIFormationPreview(gm, f);
    assert.deepEqual([p.ok, p.reason], f === '321' ? [true, ''] : [false, '도감에 골키퍼 카드가 없어요'], f);
  }
  // ... and OLD_TEAM_231 (five cards off their slots) with every card in the 도감 comes back as a fitting lineup
  const o = L.newSave();
  db.cards.forEach((c) => L.addCopy(o, c.id));
  o.bestXI = { formation: '231', slots: OLD_TEAM_231.slice(), at: 7 };
  const om = L.migrate(o);
  assert.deepEqual(L.bestXIFormationPreview(om, '231').slots, OLD_TEAM_231, 'its own formation: as it is');
  for (const f of D.FORMATION_IDS.filter((x) => x !== '231')) {
    const p = L.bestXIFormationPreview(om, f);
    assertFits(f, p.slots, `record -> ${f}`);
    assert.deepEqual(p.slots, formationModel(om, f).slots);
  }
});

test('DEC-0014 formation change on 600 random 도감s with stars: every preview matches an independent model (all 16 pairs of formations) and changes nothing; set applies exactly it or refuses and changes nothing', () => {
  const rng = seeded(4142);
  const R = (n) => Math.floor(rng() * n);
  const tally = { ok: 0, refused: 0, ties: 0 };
  for (let k = 0; k < 600; k++) {
    const s = L.newSave();
    const p = 0.08 + 0.85 * rng();
    for (const c of db.cards) if (rng() < p) setCopies(s, c.id, 1 + R(3));
    for (const id of L.ownedIds(s)) if (rng() < 0.3) s.enh[id] = 1 + R(L.ENH_MAX);
    const f0 = D.FORMATION_IDS[R(D.FORMATION_IDS.length)];
    const slots = D.FORMATIONS[f0].slots.map((sl) => {
      const all = db.cards.filter((c) => c.pos === sl.pos);
      const mine = all.filter((c) => L.isOwned(s, c.id));
      const pool = mine.length && rng() >= 0.05 ? mine : all; // now and then a card the 도감 lacks (an older save)
      return pool[R(pool.length)].id;
    });
    s.bestXI = { formation: f0, slots, at: 1000 + k };
    const snap = clone(s);
    const before = L.bestXIView(s).stats.rating;
    assert.equal(before, starRating(f0, slots, s.enh));
    for (const f of D.FORMATION_IDS) {
      const where = `#${k} ${f0} -> ${f}`;
      const pv = L.bestXIFormationPreview(s, f);
      assert.deepEqual(s, snap, `${where}: a preview changes nothing`);
      const m = f === f0 ? { slots } : formationModel(s, f);
      if (m.reason) {
        tally.refused += 1;
        assert.deepEqual(pv, { ok: false, formation: f, slots: null, stats: null, reason: m.reason }, where);
        assert.deepEqual(L.setBestXIFormation(s, f), { ok: false, before, after: before, reason: m.reason }, where);
        assert.deepEqual(s, snap, where);
        continue;
      }
      tally.ok += 1;
      if (m.tieBroken) tally.ties += 1;
      assert.deepEqual(pv, { ok: true, formation: f, slots: m.slots, stats: L.bestXIStats(s, f, m.slots), reason: '' }, where);
      assert.equal(pv.stats.rating, starRating(f, m.slots, s.enh), where);
      assertFits(f, pv.slots, where);
      assert.deepEqual(L.setBestXIFormation(s, f), { ok: true, before, after: pv.stats.rating, reason: '' }, where);
      assert.deepEqual(s, { ...snap, bestXI: { formation: f, slots: m.slots, at: 1000 + k } }, where);
      s.bestXI = clone(snap.bestXI);
    }
  }
  DEC14.formation = { saves: 600, ...tally };
  assert.ok(tally.ok > 1500 && tally.refused > 0 && tally.ties > 0, JSON.stringify(tally));
});

test('칭호 (2026-12-21): a title for each of these achievements once its reward was taken, the one worn can be chosen', () => {
  assert.deepEqual(L.TITLE_DEFS.map((d) => d.ach || d.season || d.goal), ['first', 'alb30', 'chem100', 'cupWin', 'lgReg', 'lgAce', 'mom4', 'albAll', 'week', 'hard', 'lgStar',
    'lab-KH', 'lab-SY', 'lab-KL', 'lab-PP', 'fm', 'lgLeg', 'task', 'lab', 'ground', 'cup', 3, 4, 5, 'stAll', 'bx119']);
  assert.equal(new Set(L.TITLE_DEFS.map((d) => d.name)).size, L.TITLE_DEFS.length, 'every name once');
  for (const d of L.TITLE_DEFS) {
    assert.ok(L.isTitle(d.name));
    if (d.season || d.goal) continue; // had with a rank of the 레전드 시즌 (tests/season.test.js) or a row of the 감독 수첩 (tests/goals.test.js)
    assert.ok(L.ACHIEVEMENT_DEFS.some((a) => a.id === d.ach), d.ach);
    assert.equal(L.achTitle(d.ach), d.name);
  }
  assert.equal(L.achTitle('r82'), '');
  assert.equal(L.TITLE_DEFS[L.TITLE_DEFS.length - 1].name, '정점의 감독', 'the old one stays the highest');
  const s = L.newSave();
  assert.deepEqual([L.titlesOf(s), L.titleOf(s), L.titleChoice(s)], [[], '', '']);
  assert.ok(L.titleList(s).every((r) => !r.have && !r.on && r.how));
  assert.equal(L.setTitle(s, '우승 감독').ok, false, 'not without having it');
  // rewards taken (in any order): the titles in rank order, the best one worn
  s.ach.claimed.push('cupWin', 'first');
  assert.deepEqual(L.titlesOf(s), ['새내기 감독', '우승 감독']);
  assert.equal(L.titleOf(s), '우승 감독');
  assert.deepEqual(L.titleList(s).filter((r) => r.on).map((r) => r.name), ['우승 감독']);
  // choosing: an earned one, none, automatic again
  assert.deepEqual(L.setTitle(s, '새내기 감독'), { ok: true, title: '새내기 감독' });
  assert.deepEqual([L.titleOf(s), L.titleChoice(s), s.social.title], ['새내기 감독', '새내기 감독', '새내기 감독']);
  assert.deepEqual(L.migrate(JSON.parse(JSON.stringify(s))).social.title, '새내기 감독', 'kept through a reload');
  assert.deepEqual(L.setTitle(s, L.TITLE_NONE), { ok: true, title: '' });
  assert.equal(L.titleOf(s), '');
  assert.equal(L.migrate(JSON.parse(JSON.stringify(s))).social.title, L.TITLE_NONE);
  assert.deepEqual(L.setTitle(s, ''), { ok: true, title: '우승 감독' });
  assert.ok(!('title' in s.social), 'automatic: nothing kept');
  // a reward title (save.titles) counts as before; a chosen title I do not have (a hand-made save) is not worn
  const t = L.newSave();
  t.titles.push('정점의 감독');
  t.social.title = '레전드 감독';
  assert.deepEqual([L.titlesOf(t), L.titleOf(t)], [['정점의 감독'], '정점의 감독']);
  for (const junk of ['x', 5, null, {}, ['우승 감독']]) assert.ok(!('title' in L.normalizeSocial({ title: junk })), JSON.stringify(junk));
  assert.equal(L.setTitle(null, '').ok, false);
});

test('DEC-0014 save: newSave inv.pick 0 / titles []; migrate validates them (older saves, garbage), idempotent and byte for byte through reloads and backup codes', () => {
  const n = L.newSave();
  assert.deepEqual([n.inv.pick, n.titles, 'exch' in n], [0, [], false]);
  // a save of the build before DEC-0014: no inv.pick or titles
  const old = L.migrate({ coins: 5, inv: { reroll: 2, charm: 1, mom: 3 }, ach: { claimed: ['bx85', 'bx95'] } });
  assert.deepEqual([old.inv, old.titles, 'exch' in old, old.ach.claimed], [{ reroll: 2, charm: 1, mom: 3, pick: 0 }, [], false, ['bx85', 'bx95']]);
  assert.deepEqual([Object.keys(old), Object.keys(old.inv)], [Object.keys(n), ['reroll', 'charm', 'mom', 'pick']]);
  const again = (m, msg) => byteSame(L.migrate(clone(m)), m, `idempotent, byte for byte: ${msg}`);
  again(old, 'old');
  // inv.pick: a whole number 0..99999 like the other tickets
  for (const [raw, want] of [[3, 3], ['7', 7], [2.9, 2], [-4, 0], ['x', 0], [null, 0], [true, 0], [[5], 0], [{}, 0], [1e12, 99999], [Infinity, 0], [NaN, 0]]) {
    const m = L.migrate({ inv: { reroll: 1, pick: raw } });
    assert.deepEqual(m.inv, { reroll: 1, charm: 0, mom: 0, pick: want }, String(raw));
    again(m, String(raw));
  }
  // titles: known titles only, each once, in the stored order
  for (const [raw, want] of [[undefined, []], [null, []], ['정점의 감독', []], [{ 0: '정점의 감독' }, []], [['정점의 감독'], ['정점의 감독']],
    [['x', 5, null, ' 정점의 감독', '정점의 감독', '정점의 감독', '__proto__'], ['정점의 감독']]]) {
    const m = L.migrate({ titles: raw });
    assert.deepEqual(m.titles, want, JSON.stringify(raw));
    again(m, JSON.stringify(raw));
  }
  // ... and a claimed achievement with a title always leaves that title (bx119 claimed on a save that lost it)
  assert.deepEqual(L.migrate({ ach: { claimed: ['bx119'] } }).titles, ['정점의 감독']);
  assert.deepEqual(L.migrate({ ach: { claimed: ['bx119'] }, titles: ['정점의 감독', '정점의 감독'] }).titles, ['정점의 감독']);
  // a save that used all of it in play - every goal claimed (items, the title), a 카드 선택권 used, the
  // formation changed - reloads and backs up byte for byte
  const { peak } = ratingLadder();
  const s = xiSave(peak.f, peak.ids, allStars(peak.ids));
  for (const id of L.BEST_XI_GOAL_IDS) assert.equal(L.claimAchievement(s, id).ok, true, id);
  const legs = cardsOfTier(LEG_TIER);
  assert.equal(L.usePick(s, legs[0]).ok, true);
  assert.equal(L.setBestXIFormation(s, D.FORMATION_IDS.find((f) => f !== peak.f)).ok, true);
  assert.deepEqual([s.inv.pick, s.titles], [GOAL_PAY.pick - 1, ['정점의 감독']]);
  for (const t of [L.migrate(clone(s)), L.importCode(L.exportCode(s))]) {
    byteSame(t, s, 'a reload / backup code keeps it byte for byte');
    assert.deepEqual([L.titleOf(t), L.bestXIView(t)], [L.titleOf(s), L.bestXIView(s)]);
  }
  // never a throw: getters that throw and proxies in the new fields
  const trap = () => { throw new Error('trap'); };
  const proxy = new Proxy({}, { get: trap, ownKeys: trap, getOwnPropertyDescriptor: trap, has: trap, getPrototypeOf: trap });
  assert.doesNotThrow(() => L.migrate({ inv: proxy, titles: proxy, ach: proxy }));
  const evil = { coins: 9 };
  Object.defineProperty(evil, 'titles', { get() { throw new Error('boom'); }, enumerable: true });
  const ev = L.migrate(evil);
  assert.deepEqual([ev.coins, ev.titles], [9, []]);
});

test('사본 교환 removed (the user\'s decision of 2026-12-19: "아니 카드 교환 말고 카드를 코인 가격에 파는걸로" -> 거래소에 팔기): logic exports no exchange API; an older save with exch - used, unused, junk or throwing - migrates without it, idempotent and byte for byte through reloads and backup codes', () => {
  // the exchange API is gone (nothing a screen could still call); the selling path that replaced it is there
  for (const k of ['EXCHANGE_NEED', 'EXCHANGE_LEG_DAILY', 'exchangeInfo', 'exchange']) assert.equal(k in L, false, `logic.${k}`);
  assert.deepEqual(Object.keys(L).filter((k) => /exch/i.test(k)), []);
  assert.equal(typeof L.tradeSellInfo, 'function', 'the 도감 card detail\'s 거래소에 팔기 reads logic.tradeSellInfo');
  assert.equal('exch' in L.newSave(), false);
  const again = (m, msg) => byteSame(L.migrate(clone(m)), m, `idempotent, byte for byte: ${msg}`);
  // every exch the DEC-0014 build could have stored (a day with a 레전드 exchange, an unused day, its null) and junk:
  // dropped; the rest of the save is read as before, in newSave's key order
  for (const exch of [{ date: '2026-12-18', leg: 1 }, { date: '2026-12-19', leg: 0 }, null, 'x', 5, [], {}, { leg: 9 }, { date: '2026/12/18', leg: 1 }]) {
    const raw = { coins: 7, inv: { reroll: 1, charm: 0, mom: 2, pick: 3 }, scout: { date: '2026-12-18', ids: ['KHB-0'] }, exch, titles: ['정점의 감독'] };
    const m = L.migrate(raw);
    const where = JSON.stringify(exch);
    assert.equal('exch' in m, false, where);
    assert.deepEqual(Object.keys(m), Object.keys(L.newSave()), `${where}: newSave's keys and order`);
    assert.deepEqual([m.coins, m.inv, m.scout, m.titles], [7, raw.inv, raw.scout, ['정점의 감독']], `${where}: the rest as before`);
    assert.deepEqual(m, L.migrate({ ...raw, exch: undefined }), `${where}: the same save as without the key`);
    again(m, where);
  }
  // a played save as the DEC-0014 build stored it - exch right after scout, a 레전드 exchanged that day - loads as
  // today's save without the key and nothing else changed; reloads and backup codes (old and new) keep it byte for byte
  const { peak } = ratingLadder();
  const s = xiSave(peak.f, peak.ids, allStars(peak.ids));
  for (const id of L.BEST_XI_GOAL_IDS) assert.equal(L.claimAchievement(s, id).ok, true, id);
  const legs = cardsOfTier(LEG_TIER);
  assert.equal(L.usePick(s, legs[0]).ok, true);
  const had = L.copiesOf(s, legs[1]);
  for (let k = 0; k < 4; k++) L.addCopy(s, legs[1]); // spare 레전드 copies: now for the 거래소, not an exchange
  assert.equal(L.copiesOf(s, legs[1]), had + 4);
  byteSame(L.migrate(clone(s)), s, 'the save as this build writes it');
  const stored = {};
  for (const [k, v] of Object.entries(clone(s))) {
    stored[k] = v;
    if (k === 'scout') stored.exch = { date: '2026-12-18', leg: 1 };
  }
  assert.deepEqual(Object.keys(stored).slice(Object.keys(stored).indexOf('scout'), Object.keys(stored).indexOf('scout') + 3), ['scout', 'exch', 'ach']);
  const m = L.migrate(clone(stored));
  byteSame(m, s, 'the older save = this save without exch');
  again(m, 'the older played save');
  for (const t of [L.importCode(L.exportCode(stored)), L.importCode(L.exportCode(m))]) byteSame(t, s, 'an older backup code and a new one');
  assert.deepEqual([L.copiesOf(m, legs[1]), L.titleOf(m), L.bestXIView(m)], [had + 4, '정점의 감독', L.bestXIView(s)]);
  // never a throw: an exch that is a proxy or whose getter throws is dropped like any other
  const trap = () => { throw new Error('trap'); };
  const proxy = new Proxy({}, { get: trap, ownKeys: trap, getOwnPropertyDescriptor: trap, has: trap, getPrototypeOf: trap });
  assert.doesNotThrow(() => L.migrate({ coins: 4, exch: proxy }));
  assert.deepEqual(L.migrate({ coins: 4, exch: proxy }), { ...L.newSave(), coins: 4 });
  const evil = { coins: 9 };
  Object.defineProperty(evil, 'exch', { get() { throw new Error('boom'); }, enumerable: true });
  assert.deepEqual(L.migrate(evil), { ...L.newSave(), coins: 9 });
});

// ---------------------------------------------------------------------------
// Playtest data (SPEC 3.13b)
// ---------------------------------------------------------------------------

test('metrics: picks / nonTopPicks, sawLegend, timed drafts, activeDays, packsByGrade, bestXISwaps, noteCupRun - and never a throw', () => {
  const t0 = day(2026, 12, 17, 9, 0);
  const LEG = D.TIERS[D.TIERS.length - 1].id;
  /** Fills every open slot with a card of a squad without 레전드 cards (placeCard shows a pack of it). */
  const plain = db.squads.find((q) => q.cardIds.every((id) => card(id).tier !== LEG));
  assert.ok(plain, 'a squad without 레전드 cards');
  const fillPlain = (save) => {
    const f = D.FORMATIONS[save.current.formation];
    for (let i = 0; i < 7; i++) {
      if (!save.current.slots[i]) placeCard(save, plain.cardIds.find((id) => card(id).pos === f.slots[i].pos), i);
    }
  };

  // H1: a pick counts as "not the top" when a card of higher OVR on offer fits an open slot now
  const s = L.newSave();
  L.startDraft(s, '321', t0);
  assert.deepEqual([s.metrics.activeDays, s.metrics.lastDay], [1, '2026-12-17']);
  const cur = s.current;
  const pack = ['KH01-0', 'KH01-1', 'KH01-4', 'KH01-2'];
  const top = Math.max(...pack.map((id) => card(id).ovr));
  const topId = pack.find((id) => card(id).ovr === top);
  const lowId = pack.filter((id) => card(id).ovr < top).sort((a, b) => card(a).ovr - card(b).ovr)[0];
  cur.roll = { squad: 'KH01', cards: pack.slice(), mom: false };
  L.pick(s, topId, L.openSlotsFor(s, topId)[0]);
  assert.deepEqual([s.metrics.picks, s.metrics.nonTopPicks], [1, 0], 'picked the top card');
  cur.roll = { squad: 'KH01', cards: pack.slice(), mom: false };
  L.pick(s, lowId, L.openSlotsFor(s, lowId)[0]);
  assert.deepEqual([s.metrics.picks, s.metrics.nonTopPicks], [2, 1], 'picked a lower card');
  // a card that fits no open slot is not "on offer": every slot of the top card's position is taken,
  // so the best card that still fits is the top
  D.FORMATIONS['321'].slots.forEach((x, i) => { if (!cur.slots[i] && x.pos === card(topId).pos) cur.slots[i] = topId; });
  const fitting = pack.filter((id) => L.openSlotsFor(s, id).length).sort((a, b) => card(b).ovr - card(a).ovr);
  assert.ok(fitting.length && !fitting.includes(topId));
  cur.roll = { squad: 'KH01', cards: pack.slice(), mom: false };
  L.pick(s, fitting[0], L.openSlotsFor(s, fitting[0])[0]);
  assert.deepEqual([s.metrics.picks, s.metrics.nonTopPicks], [3, 1], 'the best card that fits is the top');

  // H4: a 레전드 card shown in any pack of the draft marks it (shown is enough, picked or not)
  const h = L.newSave();
  L.startDraft(h, '321', t0);
  h.current.roll = { squad: plain.id, cards: plain.cardIds.slice(0, 4), mom: false };
  const f1 = h.current.roll.cards.find((id) => L.openSlotsFor(h, id).length);
  L.pick(h, f1, L.openSlotsFor(h, f1)[0]);
  assert.equal(h.current.sawLegend, false);
  const legend = db.cards.find((c) => c.tier === LEG);
  const lsq = db.squadById[legend.squad];
  h.current.roll = { squad: lsq.id, cards: [legend.id, ...lsq.cardIds.filter((x) => x !== legend.id).slice(0, 3)], mom: false };
  const f2 = h.current.roll.cards.find((id) => id !== legend.id && L.openSlotsFor(h, id).length);
  L.pick(h, f2, L.openSlotsFor(h, f2)[0]);
  assert.equal(h.current.sawLegend, true);
  // H3: finished 3 min 12 s after the start: a timed draft (that saw a 레전드)
  fillPlain(h);
  L.finishDraft(h, new Date(t0.getTime() + 192000));
  assert.deepEqual([h.metrics.drafts, h.metrics.timedDrafts, h.metrics.draftMs, h.metrics.draftsSawLegend], [1, 1, 192000, 1]);
  // a draft whose packs never showed a 레전드, finished after 1 minute
  L.startDraft(h, '321', t0);
  fillPlain(h);
  assert.equal(h.current.sawLegend, false);
  L.finishDraft(h, new Date(t0.getTime() + 60000));
  assert.deepEqual([h.metrics.drafts, h.metrics.timedDrafts, h.metrics.draftMs, h.metrics.draftsSawLegend], [2, 2, 252000, 1]);
  // a spin that shows a 레전드 marks the draft too
  const sp = L.newSave();
  sp.coins = 5001 * L.SPIN_COST; // every spin is paid (never free)
  L.startDraft(sp, '321', t0);
  const rng = seeded(31);
  let spins = 0;
  while (!sp.current.sawLegend && spins < 5000) {
    sp.current.roll = null;
    const roll = L.spin(sp, {}, rng);
    spins += 1;
    assert.equal(sp.current.sawLegend, roll.cards.some((id) => card(id).tier === LEG), `spin ${spins}`);
  }
  assert.ok(sp.current.sawLegend, `a 레전드 came up within ${spins} spins`);
  // left open for more than 2 hours, finished "before" it started, an older draft without startedAt:
  // all count as drafts, none is timed
  L.startDraft(h, '321', t0);
  fillPlain(h);
  L.finishDraft(h, new Date(t0.getTime() + 2 * 3600 * 1000 + 1));
  L.startDraft(h, '321', t0);
  fillPlain(h);
  L.finishDraft(h, new Date(t0.getTime() - 1));
  L.startDraft(h, '321', t0);
  delete h.current.startedAt;
  fillPlain(h);
  L.finishDraft(h, t0);
  assert.deepEqual([h.metrics.drafts, h.metrics.timedDrafts, h.metrics.draftMs], [5, 2, 252000]);
  assert.equal(h.stats.drafts, 5, 'stats.drafts counts them all too');
  // H5: distinct local dates with a draft or a pack (KST: 00:30 on the 18th is still the 17th in UTC)
  assert.equal(s.metrics.activeDays, 1);
  s.coins = 1e6;
  L.buy(s, 'pack1', seeded(1), day(2026, 12, 18, 0, 30));
  assert.deepEqual([s.metrics.activeDays, s.metrics.lastDay], [2, '2026-12-18']);
  L.buy(s, 'pack3', seeded(1), day(2026, 12, 18, 23, 59));
  L.buy(s, 'pack3', seeded(1), day(2026, 12, 18, 23, 59));
  assert.equal(s.metrics.activeDays, 2);
  L.buy(s, 'reroll1', seeded(1), day(2026, 12, 19)); // an item is not a pack
  assert.equal(s.metrics.activeDays, 2);
  L.startDraft(s, '222', day(2026, 12, 20));
  assert.deepEqual([s.metrics.activeDays, s.metrics.lastDay], [3, '2026-12-20']);
  L.abandonDraft(s);
  // H6: packs by grade; a refused buy counts nothing
  s.coins = 0;
  L.buy(s, 'pack5', seeded(1), TODAY);
  assert.deepEqual(s.metrics.packsByGrade, [1, 0, 2, 0, 0]);
  // H5: 베스트 VII swaps (ok ones only)
  L.addCopy(h, 'SY02-1');
  assert.equal(h.metrics.bestXISwaps, 0);
  L.replaceBestXI(h, 3, 'XX-1');
  L.replaceBestXI(h, 0, 'SY02-1'); // a DF in the FW slot
  assert.equal(h.metrics.bestXISwaps, 0, 'refused swaps do not count');
  assert.equal(L.replaceBestXI(h, 3, 'SY02-1').ok, true);
  L.replaceBestXI(h, 3, 'SY02-1'); // already there: no swap
  assert.equal(h.metrics.bestXISwaps, 1);
  // H7: cup.js reports each run
  L.noteCupRun(s, true);
  L.noteCupRun(s, false);
  L.noteCupRun(s);
  L.noteCupRun(s, 'yes');
  assert.deepEqual([s.metrics.cupOfficial, s.metrics.cupPractice], [1, 3], 'only true is official');
  assert.doesNotThrow(() => L.noteCupRun(null, true));
  assert.doesNotThrow(() => L.noteCupRun(undefined, false));
  // a broken metrics object never breaks the game: it is repaired on the next count
  const u = L.newSave();
  u.metrics = 'junk';
  L.startDraft(u, '321', TODAY);
  assert.deepEqual([u.metrics.activeDays, u.metrics.picks], [1, 0]);
  u.metrics = { picks: 'x', packsByGrade: 'y', lastDay: 5 };
  placeCard(u, 'KH01-0', 0);
  assert.equal(u.metrics.picks, 1);
  u.coins = priceOf('pack1');
  assert.equal(L.buy(u, 'pack1', seeded(2), TODAY).ok, true);
  assert.deepEqual(u.metrics.packsByGrade, [1, 0, 0, 0, 0]);
  Object.freeze(u.metrics);
  assert.doesNotThrow(() => placeCard(u, 'KH01-1', 1), 'a frozen metrics object: the pick still works');
  assert.equal(u.current.slots[1], 'KH01-1');
});

test('metrics migrate: garbage -> 0, parts <= whole; a reload / backup keeps metrics, startedAt, sawLegend, freshIds, bestXI / bestXIFrom byte for byte', () => {
  const g = L.migrate({
    metrics: {
      picks: -3, nonTopPicks: 9, drafts: '4', timedDrafts: 10, draftMs: 5000, draftsSawLegend: 99, bestXISwaps: 1.7,
      activeDays: 'x', lastDay: '2026/12/18', packsByGrade: [1, -1, '2', null], cupOfficial: 1e20, cupPractice: true, spinCoins: '70.9',
      enhTries: '3', enhWins: 8, junk: 1,
    },
  }).metrics;
  assert.deepEqual(g, {
    picks: 0, nonTopPicks: 0, drafts: 4, timedDrafts: 4, draftMs: 5000, draftsSawLegend: 4, bestXISwaps: 1, activeDays: 0,
    lastDay: null, packsByGrade: [1, 0, 2, 0, 0], cupOfficial: Number.MAX_SAFE_INTEGER, cupPractice: 0, spinCoins: 70,
    enhTries: 3, enhWins: 3, // 강화 successes never exceed the attempts
  });
  assert.equal(L.migrate({ metrics: { spinCoins: -10 } }).metrics.spinCoins, 0);
  assert.deepEqual(Object.keys(g), Object.keys(NEW_METRICS), 'key order');
  assert.equal(L.migrate({ metrics: { timedDrafts: 0, draftMs: 777 } }).metrics.draftMs, 0, 'no timed draft: no time');
  assert.deepEqual(L.migrate({ metrics: 'x' }).metrics, NEW_METRICS);
  assert.deepEqual(L.migrate({}).metrics, NEW_METRICS, 'older saves start at 0');
  assert.equal(L.migrate({ metrics: { lastDay: '2026-12-18' } }).metrics.lastDay, '2026-12-18');
  // a mid-draft reload and a backup code keep everything byte for byte
  const s = playedSave(8);
  L.startDraft(s, '312', TODAY);
  placeCard(s, 'KL04-1', 0);
  s.current.sawLegend = true;
  for (const t of [L.migrate(clone(s)), L.importCode(L.exportCode(s))]) {
    byteSame(t, s);
    assert.deepEqual([t.current.startedAt, t.current.sawLegend, t.current.freshIds], [TODAY.getTime(), true, s.current.freshIds]);
  }
  // drafts from older builds keep no startedAt / sawLegend (not timed); junk values are dropped
  const old = clone(s);
  delete old.current.startedAt;
  delete old.current.sawLegend;
  const om = L.migrate(old);
  assert.equal('startedAt' in om.current, false);
  assert.equal('sawLegend' in om.current, false);
  const junk = clone(s);
  junk.current.startedAt = 'yesterday';
  junk.current.sawLegend = 'yes';
  const jm = L.migrate(junk);
  assert.equal('startedAt' in jm.current, false);
  assert.equal('sawLegend' in jm.current, false);
  // results: bestXI (and bestXIFrom with bestXI true) kept; results from older builds keep none
  const r = L.newSave();
  finishFixed(r, '321', TEAM_KH01_321, TODAY);
  const res = r.lastResult;
  assert.deepEqual([res.bestXI, res.bestXIFrom], [true, 0]);
  const variants = [
    [(x) => { delete x.bestXI; delete x.bestXIFrom; }, [false, false]],
    [(x) => { x.bestXI = false; x.bestXIFrom = 80; }, [true, false]],
    [(x) => { x.bestXIFrom = 'x'; }, [true, false]],
    [(x) => { x.bestXIFrom = -4; }, [true, false]],
    [(x) => { x.bestXIFrom = 87.9; }, [true, 87]],
    [(x) => { x.bestXIFrom = 300; }, [true, 124]],   // data.OVR_MAX (2026-12-20; 99 before)
    [(x) => { delete x.bestXIFrom; }, [true, false]],
    [(x) => { x.bestXI = 'true'; }, [false, false]],
  ];
  for (const [mutate, [hasBx, from]] of variants) {
    const t = clone(r);
    mutate(t.lastResult);
    const m = L.migrate(t).lastResult;
    assert.equal('bestXI' in m, hasBx, JSON.stringify(t.lastResult.bestXI));
    if (from === false) assert.equal('bestXIFrom' in m, false, JSON.stringify(t.lastResult.bestXIFrom));
    else assert.equal(m.bestXIFrom, from);
  }
});

test('metricsText: the 기록실 플레이 데이터 as plain text (same numbers), never undefined / NaN', () => {
  const early = day(2026, 12, 18, 3, 30); // still the 17th in UTC
  const fresh = L.metricsText(L.newSave(), early);
  assert.equal(fresh, [
    '[연구실 드림팀] 플레이 데이터 · 2026-12-18',
    'H1 고민한 픽 비율: – (아직 고른 카드가 없어요)',
    'H3 평균 한 판 시간: – (아직 시간을 잰 판이 없어요)',
    'H4 레전드를 본 판 비율: – (아직 마친 판이 없어요)',
    'H5 베스트 VII 교체 횟수 · 플레이한 날: 0번 · 0일',
    'H6 팩 구매 (등급별): 0팩 (루키 0 · 주전 0 · 에이스 0 · 스타 0 · 레전드 0)',
    'H7 경기장 경기 (출전/승리): 출전 0번 · 승리 0번',
    '/// 연구실 드림팀 플레이 데이터',
  ].join('\n'));
  // hand-set numbers: the same rounding and words as the 기록실 section (meta.js playtestHTML)
  const s = L.newSave();
  s.metrics = {
    picks: 49, nonTopPicks: 6, drafts: 7, timedDrafts: 7, draftMs: 7 * 192000, draftsSawLegend: 2,
    bestXISwaps: 2, activeDays: 3, lastDay: '2026-12-18', packsByGrade: [2, 1, 1, 0, 0], cupOfficial: 1, cupPractice: 3,
  };
  s.stats.drafts = 7;
  s.stats.rerolls = 3;
  s.league.stat.p = 4;
  s.league.stat.w = 3;
  assert.equal(L.metricsText(s, TODAY), [
    '[연구실 드림팀] 플레이 데이터 · 2026-12-17',
    'H1 고민한 픽 비율: 12% (픽 49번 중 6번 · 리롤 판당 0.4회)',
    'H3 평균 한 판 시간: 3분 12초 (시간을 잰 판 7번)',
    'H4 레전드를 본 판 비율: 29% (7판 중 2판)',
    'H5 베스트 VII 교체 횟수 · 플레이한 날: 2번 · 3일',
    'H6 팩 구매 (등급별): 4팩 (루키 2 · 주전 1 · 에이스 1 · 스타 0 · 레전드 0)',
    'H7 경기장 경기 (출전/승리): 출전 4번 · 승리 3번',
    '/// 연구실 드림팀 플레이 데이터',
  ].join('\n'));
  // big numbers get thousands separators; H7 reads the 경기장 리그's own counters (save.league.stat)
  s.metrics.picks = 12345;
  s.metrics.timedDrafts = 1;
  s.metrics.draftMs = 45000;
  s.league.stat.p = 1234;
  s.stats.drafts = 0;
  const lines = L.metricsText(s, TODAY).split('\n');
  assert.equal(lines[1], 'H1 고민한 픽 비율: 0% (픽 12,345번 중 6번)', 'no 리롤 line without drafts in stats');
  assert.equal(lines[2], 'H3 평균 한 판 시간: 45초 (시간을 잰 판 1번)');
  assert.equal(lines[6], 'H7 경기장 경기 (출전/승리): 출전 1,234번 · 승리 3번');
  // junk and missing values: never undefined / NaN
  for (const junk of [{ metrics: null, stats: null }, { metrics: { picks: 'x', nonTopPicks: 99, packsByGrade: 'y', draftMs: NaN, timedDrafts: 2 } }, { metrics: [1, 2] }]) {
    const t = { ...L.newSave(), ...junk };
    const text = L.metricsText(t, TODAY);
    assert.ok(!/undefined|NaN|null|Infinity/.test(text), text);
    assert.equal(text.split('\n').length, 8);
  }
  assert.ok(!/undefined|NaN/.test(L.metricsText(null, TODAY)));
  // a played save: the numbers are the metrics of that save
  const p = playedSave(4);
  const text = L.metricsText(p, TODAY);
  assert.ok(!/undefined|NaN/.test(text), text);
  const m = p.metrics;
  const pct = (a, b) => Math.round((a / b) * 100);
  assert.ok(text.includes(`고민한 픽 비율: ${pct(m.nonTopPicks, m.picks)}% (픽 ${m.picks}번 중 ${m.nonTopPicks}번`));
  assert.ok(text.includes(`레전드를 본 판 비율: ${pct(m.draftsSawLegend, m.drafts)}% (${m.drafts}판 중 ${m.draftsSawLegend}판)`));
  assert.ok(text.includes(`${m.packsByGrade.reduce((a, b) => a + b, 0)}팩 (루키 ${m.packsByGrade[0]} · 주전 ${m.packsByGrade[1]}`));
  assert.equal(m.timedDrafts, 4, 'playedSave times its 4 drafts');
  assert.ok(text.includes('평균 한 판 시간: 2분 30초 (시간을 잰 판 4번)'));
  assert.equal(text.split('\n').at(-1), '/// 연구실 드림팀 플레이 데이터');
});

// ---------------------------------------------------------------------------
// migrate, export / import
// ---------------------------------------------------------------------------

/**
 * A save after real play: 4 drafts, a penalty, a 루키 팩 and a 주전 팩, a 오늘의 스카우트 card, a
 * 베스트 VII swap - every part of the save holds data (도감 copies, scout, metrics, 베스트 VII).
 */
function playedSave(seed = 3) {
  const rng = seeded(seed);
  const s = L.newSave();
  L.redeemCode(s, 'LABCUP');
  L.claimDaily(s, TODAY);
  for (let d = 0; d < 4; d++) {
    L.startDraft(s, D.FORMATION_IDS[d % D.FORMATION_IDS.length], new Date(TODAY.getTime() - (4 - d) * 200000));
    for (let r = 0; r < 7; r++) {
      const roll = L.spin(s, {}, rng);
      const ch = botChoice(s, roll);
      L.pick(s, ch.id, ch.slot);
    }
    L.finishDraft(s, new Date(TODAY.getTime() - (4 - d) * 200000 + 150000));
  }
  L.penalty(s, 0, rng, TODAY);
  s.coins += priceOf('pack1') + priceOf('pack2') + L.featured(TODAY)[0].price; // (rich enough for the shop)
  L.buy(s, 'pack1', rng, TODAY);
  L.buy(s, 'pack2', rng, TODAY);
  assert.equal(L.buyFeatured(s, L.featured(TODAY)[0].id, TODAY).ok, true);
  const top = L.bestXICandidates(s, 6)[0];
  if (top) assert.equal(L.replaceBestXI(s, 6, top.id).ok, true);
  L.missionsToday(s, TODAY);
  return s;
}

test('migrate: garbage and partial saves', () => {
  // A finished record with a player twice is valid (SPEC 3.6); its missing avg / chem are recomputed
  // from data.js, its stored rating kept, its missing at becomes 0.
  const TWICE_231 = [...TEAM_231.slice(0, 6), 'KHB-0'];
  const twice = expectedStats('231', TWICE_231);
  for (const bad of [null, undefined, 0, 42, 'x', '', true, [], [1, 2], () => 1, Symbol('s')]) assert.equal(L.migrate(bad), null);
  assert.deepEqual(L.migrate({}), L.newSave());
  assert.deepEqual(L.migrate(L.newSave()), L.newSave());
  assert.deepEqual(L.migrate({ coins: 1234 }), { ...L.newSave(), coins: 1234 });

  const raw = JSON.parse(JSON.stringify({
    v: 'x', rev: -5, savedAt: 'abc', coins: -100,
    inv: { reroll: '3', charm: 1e12, mom: 'NaN', pick: '2.7', extra: 1 },
    exch: { date: '2026/12/18', leg: 1 }, // DEC-0014's 사본 교환 count, removed on 2026-12-19: dropped
    titles: ['정점의 감독', 'nope', 5, '정점의 감독', '__proto__'], // known titles only, once
    owned: { KHB: 999, KH01: -1, XX01: 5, KH03: '7', SY02: 3.7, PP04: 'abc', KL04: 0 },
    newIds: ['KHB-0', 'KHB-0', 'XX-1', 5, 'KH01-0', 'KHB-3'],
    current: 'abc', lastResult: 5,
    best: { rating: 90, ids: ['bad'], formation: '231' },
    history: [null, 5, { rating: 81, avg: 80.57, chem: 46, formation: '231', ids: TEAM_231, at: 7 },
      { rating: 99, formation: '231', ids: TWICE_231 }, // 천서준 twice (01 and 기본, the 기본 card in the GK slot): kept
      { rating: 98, formation: '231', ids: [...TEAM_231.slice(0, 6), 'XX-6'] }, // unknown card
      { rating: 97, formation: '433', ids: TEAM_231 }], // unknown formation
    stats: { drafts: -1, ratingSum: '10', moms: 1.9, coinsEarned: 'Infinity', bestChem: 500, junk: 3, cups: '2', cupWins: -3 },
    daily: { last: '2026/12/17', streak: 5 },
    missions: { date: '2026-12-17', ids: ['d1', 'd1', 'zz'], prog: { d1: 5 }, claimed: ['d1'] },
    ach: { claimed: ['first', 'nope', 'first'] },
    codes: ['labcup', 'NOPE', 'LABCUP', 7],
    settings: { sound: 'yes', fast: 1, formation: '442' },
    junk: { a: 1 },
  }));
  raw.owned = JSON.parse('{"KHB":999,"KH01":-1,"XX01":5,"KH03":"7","SY02":3.7,"PP04":"abc","KL04":0,"__proto__":127}');
  assert.ok(Object.keys(raw.owned).includes('__proto__'), 'own __proto__ key like JSON.parse makes');
  const m = L.migrate(raw);
  // every card in the 도감 gets 1 copy (no copies stored), in canonical order
  const owned = { KHB: 999 & 127, KH03: 7, SY02: 3 };
  const ownedCards = db.cards.filter((c) => owned[c.squad] & (1 << Number(c.id.split('-')[1]))).map((c) => c.id);
  assert.deepEqual(ownedCards, ['KHB-0', 'KHB-1', 'KHB-2', 'KHB-5', 'KHB-6', 'KH03-0', 'KH03-1', 'KH03-2', 'SY02-0', 'SY02-1']);
  assert.deepEqual(m, {
    v: 1, rev: 0, savedAt: 0, coins: 0,
    inv: { reroll: 3, charm: 99999, mom: 0, pick: 2 },
    owned,
    copies: Object.fromEntries(ownedCards.map((id) => [id, 1])),
    enh: {},
    newIds: ['KHB-0'],
    current: null, lastResult: null, best: null, bestXI: null,
    history: [{ rating: 81, avg: 80.6, chem: 46, formation: '231', ids: TEAM_231, at: 7 },
      { rating: 99, avg: Math.round(twice.avg * 10) / 10, chem: twice.chem, formation: '231', ids: TWICE_231, at: 0 }],
    stats: { drafts: 0, ratingSum: 10, moms: 1, coinsEarned: 0, penTaken: 0, penGoals: 0, packs: 0, rerolls: 0, bestChem: 100, cups: 2, cupWins: 0 },
    daily: { last: null, streak: 0 },
    missions: { date: null, ids: [], prog: {}, claimed: [] },
    scout: { date: null, ids: [] },
    ach: { claimed: ['first'] },
    codes: ['LABCUP'], gifts: [],
    titles: ['정점의 감독'],
    settings: { sound: true, fast: false, formation: '321', music: true, tutorial: false },
    metrics: NEW_METRICS,
    trade: { v: 1, entries: [] },
    league: L.newSave().league, // 경기장 리그: a save without it starts a fresh league
    social: { name: '', friends: [], sent: [], chatSeen: {}, noticeSeen: [m.social.noticeSeen[0]] }, // 계정: a save without it starts with no name and no friends (the one id: its tickets, noted)
    goals: L.newSave().goals, // 감독 수첩: a save without it starts counting now
    day: L.newSave().day, // 오늘의 드래프트: an old save begins with none
    away: L.newSave().away, // 한 판: the same
    tk: { ...L.newSave().tk, e: 100, n: 7, h: 3, d: 23 }, // 티켓: what a save from before them begins with
  });
  byteSame(L.migrate(clone(m)), m, 'a migrated save migrates to itself, byte for byte');
  assert.deepEqual(Object.keys(m), Object.keys(L.newSave()), 'the same key order as newSave');
  assert.equal(L.has(m, 'KHB-3'), false, 'KHB mask 999&127 = 0b1100111');
  assert.equal(Object.getPrototypeOf(m.owned), Object.prototype);
  assert.equal(Object.getPrototypeOf(m.copies), Object.prototype);

  // valid missions survive, progress clamped to the target
  const mm = L.migrate({ missions: { date: '2026-12-17', ids: ['d1', 'd3', 'rr'], prog: { d3: 9, rr: -2, zz: 1 }, claimed: ['d1', 'x'] } });
  assert.deepEqual(mm.missions, { date: '2026-12-17', ids: ['d1', 'd3', 'rr'], prog: { d3: 3 }, claimed: ['d1'] });

  // a real played save round-trips unchanged; and migrate does not mutate its input
  const p = playedSave();
  assert.ok(L.totalCopies(p) > L.ownedCount(p) && p.scout.ids.length === 1 && p.metrics.picks === 28, 'the played save has copies, scout and metrics');
  const frozen = clone(p);
  const deepFreeze = (o) => { Object.values(o).forEach((v) => v && typeof v === 'object' && deepFreeze(v)); return Object.freeze(o); };
  deepFreeze(frozen);
  const again = L.migrate(frozen);
  assert.deepEqual(again, p);
  byteSame(again, p, 'byte-identical, key order included');
  again.coins += 1; // result is not frozen
  again.history.push(null);
  again.copies['KHB-0'] = 5;

  // getters that throw / proxies
  const evil = { coins: 50 };
  Object.defineProperty(evil, 'inv', { get() { throw new Error('boom'); }, enumerable: true });
  const e = L.migrate(evil);
  assert.equal(e.coins, 50);
  assert.deepEqual(e.inv, { reroll: 0, charm: 0, mom: 0, pick: 0 });
  const trap = () => { throw new Error('trap'); };
  const proxy = new Proxy({}, { get: trap, ownKeys: trap, getOwnPropertyDescriptor: trap, has: trap, getPrototypeOf: trap });
  assert.doesNotThrow(() => L.migrate(proxy));
  const revocable = Proxy.revocable({}, {});
  revocable.revoke();
  assert.doesNotThrow(() => L.migrate(revocable.proxy));
  assert.doesNotThrow(() => L.migrate({ owned: proxy, history: [proxy], current: proxy, lastResult: proxy, missions: proxy }));
  assert.doesNotThrow(() => L.migrate({ copies: proxy, vault: proxy, scout: proxy, metrics: proxy, bestXI: proxy, current: { formation: '321', slots: Array(7).fill(null), freshIds: proxy } }));
  const half = L.migrate({ coins: 70, copies: proxy, owned: { KHB: 1 } });
  assert.deepEqual([half.coins, half.owned, half.copies], [70, { KHB: 1 }, { 'KHB-0': 1 }], 'a broken copies map: the owned cards keep 1 copy');

  // long history is capped at 12
  const many = L.migrate({ history: Array.from({ length: 40 }, (_, i) => ({ rating: 80, avg: 80, chem: 10, formation: '231', ids: TEAM_231, at: i })) });
  assert.equal(many.history.length, 12);
});

test('migrate: current / lastResult consistency', () => {
  const base = () => {
    const s = L.newSave();
    L.startDraft(s, '231', TODAY);
    placeCard(s, 'KH01-0', 0);
    placeCard(s, 'KH01-1', 1);
    L.spin(s, {}, seeded(4));
    return s;
  };
  const ok = base();
  assert.ok(ok.current.roll);
  assert.deepEqual(ok.current.freshIds, ['KH01-0', 'KH01-1']);
  assert.deepEqual(L.migrate(clone(ok)), ok, 'valid draft with a roll is kept as is');
  byteSame(L.migrate(clone(ok)), ok, 'byte for byte');
  const variants = [
    ['bad formation', (c) => { c.formation = '433'; }, null],
    ['6 slots', (c) => { c.slots.pop(); }, null],
    ['wrong position', (c) => { c.slots[6] = 'KHB-0'; }, null],
    ['wrong position (신모수 is a GK)', (c) => { c.slots[2] = 'KH03-2'; }, null],
    ['unknown id', (c) => { c.slots[6] = 'XX-1'; }, null],
  ];
  for (const [name, mutate] of variants) {
    const s = clone(ok);
    mutate(s.current);
    assert.equal(L.migrate(s).current, null, name);
  }
  // repeats are a valid draft (SPEC 3.6): the same card in two slots, the same player in two editions,
  // and packs that offer cards / players already on the team are all kept as they are
  const keep = [
    ['the same card twice', (c) => { c.slots[2] = 'KH01-1'; }],
    ['the same player twice (이석진 01 and 03)', (c) => { c.slots[3] = 'KH03-1'; }],
    ['a pack with a player on the team (천서준 기본)', (c) => { c.roll = { squad: 'KHB', cards: ['KHB-0', 'KHB-4'], mom: false }; }],
    ['a pack with the very cards on the team', (c) => { c.roll = { squad: 'KH01', cards: ['KH01-0', 'KH01-1', 'KH01-4'], mom: false }; }],
  ];
  for (const [name, mutate] of keep) {
    const s = clone(ok);
    mutate(s.current);
    for (const id of s.current.slots) if (id && !L.isOwned(s, id)) L.addCopy(s, id); // (as its pick would have)
    assert.ok(s.current.roll.cards.some((id) => L.openSlotsFor(s, id).length), `${name}: the pack still fits somewhere`);
    assert.deepEqual(L.migrate(clone(s)).current, s.current, name);
    assert.deepEqual(L.migrate(clone(s)).copies, s.copies, `${name}: nothing counted again`);
  }
  // a placed card that is missing from the 도감 (a hand-edited save) is put in: it counts as fresh
  const missing = clone(ok);
  missing.current.slots[3] = 'KH03-1';
  const mm = L.migrate(missing);
  assert.deepEqual([mm.current.freshIds, L.copiesOf(mm, 'KH03-1'), L.copiesOf(mm, 'KH01-0')], [['KH01-0', 'KH01-1', 'KH03-1'], 1, 1]);
  byteSame(L.migrate(clone(mm)), mm, 'then stable');
  const dropRoll = [
    ['a pack showing the same card twice', (c) => { c.roll = { squad: 'KHB', cards: ['KHB-4', 'KHB-4'], mom: false }; }],
    ['roll card from another squad', (c) => { c.roll = { squad: 'KHB', cards: ['SYB-4'], mom: false }; }],
    // only the GK slot is open; 전종우 (MF) and 김규승 (DF) fit nowhere
    ['roll with nothing that fits', (c) => { c.slots = ['PPB-4', 'KH01-1', 'PPB-1', 'PPB-2', 'PPB-0', 'PPB-3', null]; c.roll = { squad: 'SYB', cards: ['SYB-0', 'SYB-1'], mom: false }; }],
    ['5 cards', (c) => { c.roll = { squad: 'PPB', cards: ['PPB-0', 'PPB-1', 'PPB-2', 'PPB-3', 'PPB-4'], mom: false }; }],
    ['roll squad unknown', (c) => { c.roll = { squad: 'ZZ', cards: ['PPB-0'], mom: false }; }],
  ];
  for (const [name, mutate] of dropRoll) {
    const s = clone(ok);
    mutate(s.current);
    const m = L.migrate(s);
    assert.ok(m.current, name);
    assert.equal(m.current.roll, null, name);
  }
  const extra = clone(ok);
  extra.current.freeRerolls = 5;
  extra.current.charm = 'x';
  delete extra.current.spins;
  const em = L.migrate(extra);
  assert.deepEqual([em.current.freeRerolls, em.current.charm, em.current.spins], [1, false, 0]);
  const full = clone(ok);
  full.current.slots = TEAM_231.slice();
  assert.equal(L.migrate(full).current.roll, null, 'complete team shows no roll');

  // lastResult (its bestXI / bestXIFrom included)
  const s = L.newSave();
  const r = finishFixed(s, '231', TEAM_231);
  assert.deepEqual([r.bestXI, r.bestXIFrom], [true, 0]);
  assert.deepEqual(L.migrate(clone(s)).lastResult, r);
  byteSame(L.migrate(clone(s)).lastResult, r);
  // a result with a player twice is a valid record (SPEC 3.6): kept, its stored numbers too; newIds
  // keeps only the cards still in the team
  const twice = clone(s);
  twice.lastResult.ids[0] = 'KHB-1'; // 이석진 twice (KH01-1 is in slot 1), the 기본 card in the FW slot
  const tm = L.migrate(twice).lastResult;
  assert.deepEqual(tm, { ...r, ids: twice.lastResult.ids, newIds: r.newIds.filter((id) => id !== 'KH01-0') });
  // a pending result of a team with the same card twice survives a reload unchanged
  const rs = L.newSave();
  const rr = finishFixed(rs, '321', TEAM_REPEAT_321);
  assert.deepEqual(L.migrate(clone(rs)).lastResult, rr);
  assert.deepEqual(L.migrate(clone(rs)), rs);
  const unknown = clone(s);
  unknown.lastResult.ids[3] = 'SY09-0';
  assert.equal(L.migrate(unknown).lastResult, null);
  const wrongTotal = clone(s);
  wrongTotal.lastResult.total = 99999;
  assert.equal(L.migrate(wrongTotal).lastResult.total, r.total, 'total recomputed from the parts');
  const taken = clone(s);
  taken.lastResult.penalty = 'x';
  assert.notEqual(L.migrate(taken).lastResult.penalty, null, 'a penalty trace stays taken');
  const notTaken = clone(s);
  notTaken.lastResult.penalty = false;
  assert.equal(L.migrate(notTaken).lastResult.penalty, null);
  const both = clone(s);
  both.current = clone(ok.current);
  const bm = L.migrate(both);
  assert.ok(bm.current);
  assert.equal(bm.lastResult, null, 'current and lastResult together: the result is dropped');
});

test('migrate: finished teams from before the position change survive; a draft with a misfit card is dropped', () => {
  // A save stored before 2026-12-17: the team fitted the old positions, five of its cards no longer fit.
  const entry = { rating: 83, avg: 80.4, chem: 46, formation: '231', ids: OLD_TEAM_231.slice(), at: 1765800000000 };
  const older = { ...entry, rating: 79, avg: 78.1, chem: 21, at: entry.at - 86400000 };
  const lastResult = {
    ...entry, chemBonus: 1, coins: { base: 40, rating: 66, chem: 10, fresh: 42, record: 100 }, total: 258,
    newIds: OLD_TEAM_231.slice(), isBest: true, prevBest: null, moms: 1,
    penalty: { aim: 2, dive: 0, goal: true, miss: false, bonus: 158 },
  };
  const raw = clone({
    ...L.newSave(), rev: 41, savedAt: 1765800001000, coins: 777,
    best: entry, history: [entry, older], lastResult,
    stats: { ...L.newSave().stats, drafts: 2, ratingSum: 162, moms: 2, coinsEarned: 400, bestChem: 46 },
    settings: { sound: false, fast: true, formation: '231' }, // the old default stays remembered
  });
  const m = L.migrate(raw);
  assert.deepEqual(m.best, entry, 'best kept as stored (rating / avg / chem are not recomputed)');
  assert.deepEqual(m.history, [entry, older], 'history kept as stored');
  assert.deepEqual(m.lastResult, { ...lastResult, penalty: { ...lastResult.penalty, loss: 0 } }, 'the pending result is kept, its penalty included (a kick from before 2026-12-21 lost nothing)');
  assert.deepEqual(m.settings, { sound: false, fast: true, formation: '231', music: true, tutorial: false });
  assert.deepEqual(L.migrate(clone(m)), m, 'stable from then on');
  assert.deepEqual(L.importCode(L.exportCode(m)), m, 'and through a backup code');
  // what the screens do with it keeps working
  assert.equal(L.shareText(m.lastResult).split('\n')[0], '[연구실 드림팀] 팀 평점 83 · 평균 80 · 케미 46 (+1)');
  assert.equal(L.shareText(m.lastResult).split('\n').length, 6, 'grouped by the slots it was drafted for');
  assert.equal(L.achievementList(m).find((a) => a.id === 'r82').done, true, 'the record still counts');
  assert.equal(L.penalty(m, 0, Math.random), null, 'a taken penalty stays taken');
  // a record with a player twice is kept too (repeats are allowed, SPEC 3.6); one with an unknown
  // card is still dropped
  const broken = clone(raw);
  broken.best.ids[6] = 'KHB-0'; // 천서준 twice
  broken.history[1].ids[2] = 'NOPE-1';
  const bm = L.migrate(broken);
  assert.deepEqual(bm.best, { ...entry, ids: [...OLD_TEAM_231.slice(0, 6), 'KHB-0'] });
  assert.deepEqual(bm.history, [entry]);

  // A draft in progress with a misfit card (신모수, now a GK, in an MF slot) is dropped ...
  const cur = { formation: '231', slots: ['KH01-0', 'KH01-2', null, null, null, null, null], freeRerolls: 0, charm: true, roll: null, spins: 3 };
  assert.equal(L.migrate({ current: cur }).current, null);
  const withRoll = { ...cur, roll: { squad: 'PPB', cards: ['PPB-0', 'PPB-1', 'PPB-2', 'PPB-3'], mom: false } };
  const dm = L.migrate({ ...clone(raw), lastResult: null, current: withRoll });
  assert.equal(dm.current, null, 'with its roll');
  assert.deepEqual(dm.best, entry, 'the records next to it stay');
  // ... the same draft with a card that fits is kept, roll included. It comes from a build before
  // picks added copies (no freshIds): its placed cards enter the 도감 now, once, as fresh cards. It
  // also comes from before spins cost coins: its 3 spins were free (spinSpent 0, right after spins).
  const fine = { ...withRoll, slots: ['KH01-0', 'KH01-1', null, null, null, null, null] };
  const fm = L.migrate({ current: fine });
  assert.deepEqual(fm.current, { ...fine, spinSpent: 0, freshIds: ['KH01-0', 'KH01-1'] });
  assert.deepEqual(Object.keys(fm.current), ['formation', 'slots', 'freeRerolls', 'charm', 'roll', 'spins', 'spinSpent', 'freshIds']);
  assert.deepEqual([fm.copies, fm.newIds], [{ 'KH01-0': 1, 'KH01-1': 1 }, ['KH01-0', 'KH01-1']]);

  // an old record that already played its official 9경기 시뮬레이션 keeps the stored cup
  const cup = { seed: 4242, replaced: 'KL', place: 2 };
  const withCup = clone({ ...raw, best: { ...entry, cup }, history: [{ ...entry, cup }, older] });
  const cm = L.migrate(withCup);
  assert.deepEqual(cm.best.cup, cup);
  assert.deepEqual(cm.history[0].cup, cup);
  assert.equal('cup' in cm.history[1], false);
});

// ---------------------------------------------------------------------------
// 9경기 시뮬레이션: save schema (SPEC 3.19, 4.4) and the cupWin achievement
// ---------------------------------------------------------------------------

/** A save with 2 finished drafts (older one first): [save, olderEntry, newerEntry]. */
function twoDrafts() {
  const s = L.newSave();
  finishFixed(s, '321', TEAM_321, day(2026, 12, 16, 20));
  finishFixed(s, '231', TEAM_231, day(2026, 12, 17, 9));
  return [s, s.history[1], s.history[0]];
}

test('cup schema: stats.cups / cupWins and valid history[].cup / best.cup survive migrate', () => {
  // a save from before the cup: the counters start at 0, entries carry no cup key
  const old = clone(L.newSave());
  delete old.stats.cups;
  delete old.stats.cupWins;
  const om = L.migrate(old);
  assert.deepEqual([om.stats.cups, om.stats.cupWins], [0, 0]);

  // the shape sim.cupOfficial stores: cup on the history entry (and on best when it has the same at)
  const [s, older, newer] = twoDrafts();
  assert.ok(s.history.every((h) => !('cup' in h)) && !('cup' in s.best), 'finishDraft stores no cup');
  older.cup = { seed: 0, replaced: 'KH', place: 4 };
  newer.cup = { seed: 4294967295, replaced: 'PP', place: 1 };
  const bestIsNewer = s.best.at === newer.at;
  s.best.cup = { ...(bestIsNewer ? newer.cup : older.cup) };
  s.stats.cups = 2;
  s.stats.cupWins = 1;
  const m = L.migrate(clone(s));
  assert.deepEqual(m, s, 'kept as stored');
  assert.equal(JSON.stringify(m), JSON.stringify(s), 'byte-identical, key order included (cup last)');
  assert.deepEqual(L.importCode(L.exportCode(s)), s, 'through a backup code');
  assert.deepEqual(L.migrate(clone(m)), m, 'stable');

  // numeric strings are numbers; extra keys go
  const t = clone(s);
  t.history[0].cup = { seed: '77', replaced: 'SY', place: '3', junk: 1 };
  t.stats.cups = '5';
  t.stats.cupWins = 2.9;
  const tm = L.migrate(t);
  assert.deepEqual(tm.history[0].cup, { seed: 77, replaced: 'SY', place: 3 });
  assert.deepEqual([tm.stats.cups, tm.stats.cupWins], [5, 2]);

  // an invalid cup is dropped (the team record itself stays)
  const bad = [
    'x', 7, null, [], [1, 2], {},
    { seed: -1, replaced: 'KH', place: 1 }, { seed: 4294967296, replaced: 'KH', place: 1 }, { seed: 1.5, replaced: 'KH', place: 1 },
    { seed: 'abc', replaced: 'KH', place: 1 }, { seed: NaN, replaced: 'KH', place: 1 }, { replaced: 'KH', place: 1 },
    { seed: 1, replaced: 'DT', place: 1 }, { seed: 1, replaced: 'XX', place: 1 }, { seed: 1, replaced: '__proto__', place: 1 },
    { seed: 1, replaced: 'toString', place: 1 }, { seed: 1, replaced: 'kh', place: 1 }, { seed: 1, place: 1 },
    { seed: 1, replaced: 'KH', place: 0 }, { seed: 1, replaced: 'KH', place: 5 }, { seed: 1, replaced: 'KH', place: 2.5 }, { seed: 1, replaced: 'KH' },
  ];
  for (const c of bad) {
    const b = clone(s);
    b.history[0].cup = c;
    b.best.cup = c;
    const bm = L.migrate(b);
    assert.equal(bm.history.length, 2, JSON.stringify(c));
    assert.equal('cup' in bm.history[0], false, `history cup ${JSON.stringify(c)}`);
    assert.equal('cup' in bm.best, false, `best cup ${JSON.stringify(c)}`);
    assert.deepEqual(bm.history[1].cup, s.history[1].cup, 'the other entry keeps its cup');
  }
  // a cup whose getters throw is dropped, the entry stays
  const evil = clone(s);
  evil.history[0].cup = {};
  Object.defineProperty(evil.history[0].cup, 'seed', { get() { throw new Error('boom'); }, enumerable: true });
  const em = L.migrate(evil);
  assert.equal(em.history.length, 2);
  assert.equal('cup' in em.history[0], false);

  // a best team that fell out of the history keeps its cup; lastResult never carries one
  const gone = clone(s);
  gone.history = gone.history.filter((h) => h.at !== gone.best.at);
  gone.lastResult.cup = { seed: 1, replaced: 'KH', place: 1 };
  const gm = L.migrate(gone);
  assert.deepEqual(gm.best.cup, s.best.cup);
  assert.equal('cup' in gm.lastResult, false);

  // counters: negative / junk -> 0
  const junk = clone(s);
  junk.stats.cups = -4;
  junk.stats.cupWins = 'many';
  assert.deepEqual([L.migrate(junk).stats.cups, L.migrate(junk).stats.cupWins], [0, 0]);
});

test('cupWin achievement (토너먼트 우승 300; the 9경기\'s 드림팀으로 우승 until 2026-12-19): done at stats.cupWins >= 1, claim once, counted as claimable', () => {
  const s = L.newSave();
  const ach = (save) => L.achievementList(save).find((a) => a.id === 'cupWin');
  assert.deepEqual(ach(s), {
    id: 'cupWin', text: '토너먼트 우승', target: 1, prog: 0, reward: 300, rewardItems: { mom: 0, pick: 0 }, rewardTitle: '', rewardText: '+300 코인', done: false, claimed: false,
  });
  assert.deepEqual(L.claimAchievement(s, 'cupWin'), { ok: false, reward: 0, reason: '아직 달성하지 않았어요' });
  s.stats.cups = 3;
  assert.equal(ach(s).done, false, 'playing cups is not winning one');
  s.stats.cupWins = 2;
  assert.deepEqual([ach(s).done, ach(s).prog], [true, 1]);
  L.claimDaily(s, TODAY);
  assert.equal(L.claimableBreakdown(s, TODAY).achievements, 1);
  const before = L.claimableCount(s, TODAY);
  const coins = s.coins;
  const earned = s.stats.coinsEarned;
  assert.deepEqual(L.claimAchievement(s, 'cupWin'), { ok: true, reward: 300, rewardItems: { mom: 0, pick: 0 }, rewardTitle: '', rewardText: '+300 코인' });
  assert.equal(s.coins, coins + 300);
  assert.equal(s.stats.coinsEarned, earned + 300);
  assert.deepEqual(L.claimAchievement(s, 'cupWin'), { ok: false, reward: 0, reason: '이미 받았어요' });
  assert.equal(L.claimableCount(s, TODAY), before - 1);
  assert.deepEqual(L.migrate(clone(s)).ach.claimed, ['cupWin'], 'a known achievement id survives migrate');

  // a stored first place counts too (stats.cupWins is the main source); other places do not
  const [t, older] = twoDrafts();
  older.cup = { seed: 9, replaced: 'SY', place: 2 };
  assert.equal(ach(t).done, false);
  older.cup.place = 1;
  assert.equal(ach(t).done, true);
});

test('cup: an official run (sim.cupOfficial) survives a reload (migrate) and never pays twice', () => {
  const [s, , newer] = twoDrafts();
  L.clearResult(s); // leaving the result keeps the history entry
  assert.equal(s.history[0], newer);
  const coins = s.coins;
  const r = S.cupOfficial(s, newer.at, 'SY', seeded(31));
  assert.ok(r && !r.stored);
  const place = r.cup.dreamPlace;
  assert.equal(s.coins, coins + S.CUP_PRIZES[place]);
  assert.deepEqual(newer.cup, { seed: r.cup.seed, replaced: 'SY', place });
  assert.deepEqual([s.stats.cups, s.stats.cupWins], [1, place === 1 ? 1 : 0]);
  assert.equal(L.achievementList(s).find((a) => a.id === 'cupWin').done, place === 1);
  // reload: the stored cup comes back, opening it again replays it for 0 coins
  const back = L.migrate(clone(s));
  assert.deepEqual(back, s);
  const again = S.cupOfficial(back, newer.at, 'KH', seeded(32));
  assert.deepEqual(again, { cup: r.cup, coins: 0, stored: true });
  assert.equal(back.coins, s.coins);
  assert.deepEqual([back.stats.cups, back.stats.cupWins], [s.stats.cups, s.stats.cupWins]);
  // a practice run of the same team stores nothing and pays nothing
  const snap = clone(back);
  assert.ok(S.cupPractice(back, { mode: 'dream', at: newer.at }, seeded(33)).cup);
  assert.deepEqual(back, snap);
});

test('logic.js never imports sim.js (sim.js imports logic.js)', () => {
  const src = readFileSync(new URL('../game/logic.js', import.meta.url), 'utf8');
  assert.equal(/\bimport\b[^;]*['"][^'"]*sim\.js['"]/.test(src), false, 'static import of sim.js');
  assert.equal(/\bimport\s*\(\s*['"][^'"]*sim\.js/.test(src), false, 'dynamic import of sim.js');
  const simSrc = readFileSync(new URL('../game/sim.js', import.meta.url), 'utf8');
  assert.ok(/from\s+['"]\.\/logic\.js['"]/.test(simSrc), 'sim.js uses logic.js');
});

test('export / import round trip', () => {
  const s = playedSave(21);
  const code = L.exportCode(s);
  assert.match(code, /^LDT1\.[A-Za-z0-9_-]+$/);
  assert.deepEqual(L.importCode(code), s);
  assert.equal(JSON.stringify(L.importCode(code)), JSON.stringify(s), 'byte-identical, key order included');
  assert.equal(L.exportCode(L.importCode(code)), code);
  assert.deepEqual(L.importCode(`  ${code.slice(0, 40)}\n${code.slice(40, 90)}\r\n ${code.slice(90)}  `), s, 'whitespace tolerated');
  assert.deepEqual(L.importCode('ldt1.' + code.slice(5)), s);
  const b64 = (str) => Buffer.from(str, 'utf8').toString('base64url');
  assert.deepEqual(L.importCode('LDT1.' + b64(JSON.stringify({ coins: 77, note: '한글 메모' }))), { ...L.newSave(), coins: 77 });
  assert.equal(Buffer.from(code.slice(5), 'base64url').toString('utf8'), JSON.stringify(L.storedSave(s)), 'standard base64url of UTF-8 JSON');
  for (const bad of ['', 'abc', 'LDT1.', 'LDT1.@@@', 'LDT1.a', 'LDT2.' + code.slice(5), 'LDT1.' + b64('[1,2]'), 'LDT1.' + b64('"x"'), 'LDT1.' + b64('{bad json'), null, 42, {}]) {
    assert.equal(L.importCode(bad), null, String(bad).slice(0, 20));
  }
  assert.equal(L.importCode('LDT1.' + Buffer.from([0xff, 0xfe, 0x7b, 0x7d]).toString('base64url')), null, 'invalid UTF-8');
});

// ---------------------------------------------------------------------------
// store.js with a fake localStorage and a fake window.claude
// ---------------------------------------------------------------------------

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function makeLS() {
  const m = new Map();
  return {
    m,
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => { m.set(k, String(v)); },
    removeItem: (k) => { m.delete(k); },
  };
}

function setLS(value) {
  Object.defineProperty(globalThis, 'localStorage', { value, configurable: true, writable: true });
}

function makeCloud(opts = {}) {
  const cfg = { exists: false, data: null, fromCache: false, getDelay: 5, setDelay: 5, getFails: false, getHangs: false, setFails: false, useThrows: false, ...opts };
  const log = { gets: 0, sets: [], inFlight: 0, maxInFlight: 0, paths: [] };
  let stored = cfg.exists ? Object.freeze(clone(cfg.data)) : null;
  const doc = (path) => {
    log.paths.push(path);
    return {
      get() {
        log.gets++;
        if (cfg.getHangs) return new Promise(() => {});
        return sleep(cfg.getDelay).then(() => {
          if (cfg.getFails) throw new Error('get failed');
          return { exists: stored !== null, data: () => stored, metadata: { fromCache: cfg.fromCache } };
        });
      },
      set(data) {
        log.inFlight++;
        log.maxInFlight = Math.max(log.maxInFlight, log.inFlight);
        const copy = clone(data);
        return sleep(cfg.setDelay).then(() => {
          log.inFlight--;
          if (cfg.setFails) throw new Error('set failed');
          stored = Object.freeze(copy);
          log.sets.push(copy);
        });
      },
    };
  };
  const claude = {
    use(name) {
      if (cfg.useThrows) throw new Error('use not allowed');
      if (name === 'db') return Promise.resolve({ doc });
      if (name === 'user') return Promise.resolve({ id: () => Promise.resolve('u123') });
      return Promise.resolve(null);
    },
  };
  globalThis.window = { claude };
  return { cfg, log, get stored() { return stored; } };
}

function freshEnv() {
  const ls = makeLS();
  setLS(ls);
  globalThis.window = {};
  return ls;
}

test('store: load / save with localStorage', async () => {
  const ls = freshEnv();
  const store = createStore();
  const s = store.load();
  assert.deepEqual(s, beginSave());
  assert.equal(store.status(), 'local');
  s.coins = 999;
  const t0 = Date.now();
  assert.equal(store.save(s), true);
  assert.equal(s.rev, 1);
  assert.ok(s.savedAt >= t0 && s.savedAt <= Date.now());
  const stored = JSON.parse(ls.getItem('lab-dreamteam-save-v1'));
  assert.equal(stored.coins, 999);
  assert.equal(stored.rev, 1);
  store.save(s);
  assert.equal(s.rev, 2);
  // a second store reads it back through migrate
  const again = createStore().load();
  assert.deepEqual(again, s);
  // custom key
  const other = createStore({ key: 'other-key' });
  other.save(other.load());
  assert.ok(ls.getItem('other-key'));
  // revs never go backwards, even when a fresh save replaces the current one (reset / import)
  const reset = L.newSave();
  store.save(reset);
  assert.equal(reset.rev, 3);
  // unreadable data: fresh save, the old text is kept aside
  ls.setItem('broken', '{not json');
  const b = createStore({ key: 'broken' });
  assert.deepEqual(b.load(), beginSave());
  assert.equal(ls.getItem('broken:unreadable'), '{not json');
  ls.setItem('garbage', '[1,2,3]');
  assert.deepEqual(createStore({ key: 'garbage' }).load(), beginSave());
});

test('store: localStorage missing or throwing -> works in memory, status none', async () => {
  globalThis.window = {};
  setLS(undefined);
  let store = createStore();
  let s = store.load();
  assert.deepEqual(s, beginSave());
  assert.equal(store.status(), 'none');
  assert.equal(store.save(s), false);
  assert.equal(s.rev, 1);
  const throwing = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); }, removeItem() { throw new Error('denied'); } };
  setLS(throwing);
  store = createStore();
  s = store.load();
  assert.equal(store.status(), 'none');
  assert.doesNotThrow(() => store.save(s));
  Object.defineProperty(globalThis, 'localStorage', { get() { throw new Error('SecurityError'); }, configurable: true });
  store = createStore();
  assert.doesNotThrow(() => store.save(store.load()));
  assert.equal(store.status(), 'none');
  assert.equal(await store.connect(() => {}), 'none', 'no window.claude either');
});

test('store: no window.claude -> stays local', async () => {
  freshEnv();
  const store = createStore();
  store.load();
  let called = false;
  assert.equal(await store.connect(() => { called = true; }), 'local');
  assert.equal(called, false);
  globalThis.window = { claude: {} };
  const s2 = createStore();
  s2.load();
  assert.equal(await s2.connect(() => {}), 'local');
  delete globalThis.window;
  const s3 = createStore();
  s3.load();
  assert.equal(await s3.connect(() => {}), 'local');
});

test('store: remote newer (rev or savedAt) -> onRemote(migrate(remote)), no write', async () => {
  for (const which of ['rev', 'savedAt']) {
    const ls = freshEnv();
    const store = createStore({ debounceMs: 20 });
    const local = store.load();
    store.save(local); // rev 1, savedAt now
    const remote = playedSave(5);
    remote.rev = which === 'rev' ? 50 : 1;
    remote.savedAt = which === 'rev' ? 1 : Date.now() + 60000;
    remote.unknownKey = 'dropped by migrate';
    const cloud = makeCloud({ exists: true, data: remote });
    let got = null;
    const status = await store.connect((r) => { got = r; });
    assert.equal(status, 'cloud');
    assert.equal(cloud.log.paths[0], 'data/users/u123/save');
    assert.ok(got, which);
    const expected = L.migrate(clone(remote));
    assert.deepEqual(got, expected);
    assert.equal(got.unknownKey, undefined);
    assert.equal(JSON.parse(ls.getItem('lab-dreamteam-save-v1')).rev, remote.rev, 'adopted save cached locally');
    await sleep(200);
    assert.equal(cloud.log.sets.length, 0, 'nothing written back');
    // the app keeps playing on the adopted save: revs continue above the remote's
    got.coins += 1;
    store.save(got);
    assert.equal(got.rev, remote.rev + 1);
    await sleep(200);
    assert.equal(cloud.log.sets.length, 1);
    assert.equal(cloud.log.sets[0].coins, got.coins);
  }
});

test('store: remote older -> local kept and mirrored to the cloud', async () => {
  freshEnv();
  const store = createStore({ debounceMs: 20 });
  const local = store.load();
  for (let i = 0; i < 5; i++) store.save(local);
  const remote = L.newSave();
  remote.rev = 2;
  remote.savedAt = 1000;
  const cloud = makeCloud({ exists: true, data: remote });
  let called = false;
  assert.equal(await store.connect(() => { called = true; }), 'cloud');
  assert.equal(called, false);
  await sleep(200);
  assert.equal(cloud.log.sets.length, 1);
  assert.equal(cloud.log.sets[0].rev, 5);
});

test('store: doc missing on the server -> local written once right away', async () => {
  freshEnv();
  const store = createStore({ debounceMs: 1000 });
  const s = store.load();
  store.save(s);
  const cloud = makeCloud({ exists: false, fromCache: false });
  assert.equal(await store.connect(() => assert.fail('no remote')), 'cloud');
  assert.equal(cloud.log.sets.length, 1, 'written during connect, no debounce');
  assert.equal(cloud.log.sets[0].rev, 1);
  assert.equal(store.status(), 'cloud');
});

test('store: cache-only miss -> never writes', async () => {
  freshEnv();
  const store = createStore({ debounceMs: 10 });
  const s = store.load();
  const cloud = makeCloud({ exists: false, fromCache: true });
  assert.equal(await store.connect(() => {}), 'local');
  store.save(s);
  await store.flush();
  await sleep(40);
  assert.equal(cloud.log.sets.length, 0);
  assert.equal(store.status(), 'local');
});

test('store: errors and timeouts -> stay local, never write', async () => {
  const cases = [
    ['get rejects', { getFails: true }],
    ['get hangs (timeout)', { getHangs: true }],
    ['use throws', { useThrows: true }],
  ];
  for (const [name, opts] of cases) {
    freshEnv();
    const store = createStore({ debounceMs: 10, timeoutMs: 50 });
    const s = store.load();
    const cloud = makeCloud(opts);
    const t0 = Date.now();
    assert.equal(await store.connect(() => assert.fail(name)), 'local', name);
    assert.ok(Date.now() - t0 < 1000, name);
    store.save(s);
    await store.flush();
    await sleep(30);
    assert.equal(cloud.log.sets.length, 0, name);
  }
  // user.id() fails
  freshEnv();
  const store = createStore({ timeoutMs: 50 });
  store.load();
  globalThis.window = { claude: { use: (n) => (n === 'user' ? { id: () => Promise.reject(new Error('x')) } : { doc() { throw new Error('no'); } }) } };
  assert.equal(await store.connect(() => {}), 'local');
});

test('store: never writes before the first read answers', async () => {
  freshEnv();
  const store = createStore({ debounceMs: 5 });
  const s = store.load();
  const cloud = makeCloud({ exists: false, getDelay: 400 });
  const p = store.connect(() => {});
  store.save(s);
  await sleep(20);
  store.save(s);
  await store.flush();
  await sleep(20);
  assert.equal(cloud.log.sets.length, 0, 'read not answered yet');
  await p;
  assert.equal(cloud.log.sets.length, 1);
  assert.equal(cloud.log.sets[0].rev, 2, 'the latest local save');
  assert.equal(await store.connect(() => {}), 'cloud', 'connect runs once');
  assert.equal(cloud.log.gets, 1);
});

test('store: debounce 1200 ms by default, latest wins', async () => {
  freshEnv();
  const store = createStore();
  const s = store.load();
  const cloud = makeCloud({ exists: false });
  await store.connect(() => {});
  assert.equal(cloud.log.sets.length, 1);
  for (let i = 0; i < 5; i++) {
    s.coins = 1000 + i;
    store.save(s);
    await sleep(50);
  }
  await sleep(800);
  assert.equal(cloud.log.sets.length, 1, 'still debouncing');
  await sleep(700);
  assert.equal(cloud.log.sets.length, 2, 'one write for five saves');
  assert.equal(cloud.log.sets[1].coins, 1004);
  assert.equal(cloud.log.sets[1].rev, s.rev);
});

test('store: one write in flight, latest wins; flush writes now', async () => {
  freshEnv();
  const store = createStore({ debounceMs: 20 });
  const s = store.load();
  const cloud = makeCloud({ exists: false, setDelay: 400 });
  await store.connect(() => {});
  assert.equal(cloud.log.sets.length, 1);
  s.coins = 1; store.save(s);          // A: written after 20 ms, lands at ~420 ms
  await sleep(80);
  assert.equal(cloud.log.inFlight, 1);
  s.coins = 2; store.save(s);          // B
  await sleep(40);
  s.coins = 3; store.save(s);          // C: its debounce ends while A is still in flight
  await sleep(80);
  assert.equal(cloud.log.inFlight, 1, 'still only A in flight');
  assert.equal(cloud.log.sets.length, 1);
  await sleep(900);
  assert.equal(cloud.log.maxInFlight, 1);
  assert.deepEqual(cloud.log.sets.map((x) => x.coins), [L.START_COINS, 1, 3], 'B skipped, C written after A');
  assert.equal(cloud.log.sets[2].rev, s.rev);
  // flush: no waiting for the debounce
  const slow = createStore({ debounceMs: 5000 });
  freshEnv();
  const t = slow.load();
  const cloud2 = makeCloud({ exists: false, setDelay: 5 });
  await slow.connect(() => {});
  t.coins = 42;
  slow.save(t);
  await slow.flush();
  assert.equal(cloud2.log.sets.length, 2);
  assert.equal(cloud2.log.sets[1].coins, 42);
  await slow.flush();
  assert.equal(cloud2.log.sets.length, 2, 'nothing pending');
});

test('store: a failed write -> status local, retried with the next save', async () => {
  freshEnv();
  const store = createStore({ debounceMs: 10 });
  const s = store.load();
  const cloud = makeCloud({ exists: false });
  await store.connect(() => {});
  assert.equal(store.status(), 'cloud');
  cloud.cfg.setFails = true;
  s.coins = 5;
  store.save(s);
  await sleep(200);
  assert.equal(store.status(), 'local');
  cloud.cfg.setFails = false;
  await store.flush();
  assert.equal(store.status(), 'cloud');
  assert.equal(cloud.log.sets.at(-1).coins, 5, 'the failed data is written on the next flush');
  s.coins = 6;
  store.save(s);
  await sleep(200);
  assert.equal(cloud.log.sets.at(-1).coins, 6);
});

// ---------------------------------------------------------------------------
// 거래소 wiring (2026-12-18): logic.tradeBank / tradeLedger / save.trade and store.cloud / tradeLock /
// tradeCommit / otherTabSave, then trade-net.js running on them over tests/fake-db.js
// (tests/trade.test.js covers the protocol itself with a stand-in bank)
// ---------------------------------------------------------------------------

const tradeNet = () => import('../game/trade-net.js');

test('거래소 bank: has / take / give over the 도감 copies and coins; the 베스트 VII, draft and 강화 last-copy rules; NEW badge; all-or-nothing; give throws instead of paying part', () => {
  const B = L.tradeBank;
  assert.ok(Object.isFrozen(B));
  const [X, Y] = ['KH01-0', 'SY02-1'];
  assert.deepEqual([B.isCard(X), B.isCard('XX99-9'), B.isCard('__proto__'), B.isCard('constructor'), B.isCard(null)], [true, false, false, false, false]);
  const s = L.newSave();
  s.coins = 1000;
  const snap = clone(s);
  // refusals come with a reason and move nothing
  assert.deepEqual(B.has(s, { card: X, coins: 0 }), { ok: false, reason: '도감에 없는 카드예요' });
  assert.deepEqual(B.has(s, { card: null, coins: 1001 }), { ok: false, reason: '코인이 부족해요' });
  assert.deepEqual(B.has(s, { card: 'XX99-9', coins: 0 }), { ok: false, reason: '알 수 없는 카드예요' });
  for (const bad of [null, 5, 'x', [], { card: X, coins: -1 }, { card: X, coins: 1.5 }, { card: X, coins: '5' }, { card: X, coins: Infinity }, { card: 7, coins: 0 },
    { card: X, coins: 0, enh: 6 }, { card: X, coins: 0, enh: -1 }, { card: X, coins: 0, enh: 1.5 }, { card: X, coins: 0, enh: '2' }, { card: X, coins: 0, enh: NaN },
    { card: X, coins: 0, enh: true }, { card: null, coins: 5, enh: 1 }, { coins: 5, enh: 2 }]) {
    assert.equal(B.has(s, bad).ok, false, JSON.stringify(bad));
    assert.throws(() => B.take(s, bad), undefined, JSON.stringify(bad));
    assert.throws(() => B.give(s, bad), undefined, JSON.stringify(bad));
  }
  assert.deepEqual([B.has(s, { card: null, coins: 1000 }), B.has(s, { coins: 0 })], [{ ok: true }, { ok: true }]);
  assert.throws(() => B.take(s, { card: X, coins: 0 }), /도감에 없는 카드예요/);
  assert.throws(() => B.take(s, { card: null, coins: 1001 }), /코인이 부족해요/);
  assert.deepEqual(s, snap);
  // give: the coins and one more 도감 copy; a card new to the 도감 wears NEW (once)
  B.give(s, { card: X, coins: 500 });
  assert.deepEqual([s.coins, L.copiesOf(s, X), s.newIds], [1500, 1, [X]]);
  B.give(s, { card: X, coins: 0 });
  B.give(s, { card: null, coins: 25 });
  assert.deepEqual([s.coins, L.copiesOf(s, X), s.newIds], [1525, 2, [X]]);
  assert.equal(s.stats.coinsEarned, 0, 'trade coins move between players: not earned');
  // take: the coins and one copy; the last copy leaves the 도감 as migrate stores a save without it
  B.take(s, { card: X, coins: 1000 });
  assert.deepEqual([s.coins, L.copiesOf(s, X)], [525, 1]);
  B.take(s, { card: X, coins: 25 });
  assert.deepEqual([s.coins, L.copiesOf(s, X), L.isOwned(s, X), s.owned, s.copies, s.newIds], [500, 0, false, {}, {}, []]);
  byteSame(L.migrate(clone(s)), s, 'a save after trades migrates to itself, byte for byte');
  B.give(s, { card: 'KH01-1', coins: 0 });
  B.give(s, { card: X, coins: 0 });
  B.take(s, { card: X, coins: 0 });
  assert.deepEqual([s.owned, s.copies], [{ KH01: 1 << 1 }, { 'KH01-1': 1 }], 'the squad\'s other cards stay');
  byteSame(L.migrate(clone(s)), s);

  // the undo of a take in the same turn (trade-net when a commit fails) is exact, NEW badge included;
  // a later give of a card that left is a new arrival
  const u = L.newSave();
  L.addCopy(u, X);
  L.addCopy(u, Y);
  L.addCopy(u, 'KHB-0');
  const before = clone(u);
  B.take(u, { card: Y, coins: 0 });
  B.give(u, { card: Y, coins: 0 });
  assert.deepEqual(u, before, 'NEW badge back in its place');
  u.newIds = [X];
  const noBadge = clone(u);
  B.take(u, { card: Y, coins: 0 });
  B.give(u, { card: Y, coins: 0 });
  assert.deepEqual(u, noBadge, 'no badge it did not have');

  // the last copy stays: in the 베스트 VII (the documented rule), in the draft in progress, 강화-ed
  const p = L.newSave();
  finishFixed(p, '321', TEAM_321); // the first draft: the 베스트 VII, one copy of each card
  p.coins = 100000;
  const bx = TEAM_321[0];
  assert.deepEqual([L.copiesOf(p, bx), L.bestXIView(p).slots.includes(bx)], [1, true]);
  const lastBx = { ok: false, reason: '베스트 VII에 있는 카드의 마지막 한 장은 거래할 수 없어요' };
  assert.deepEqual(B.has(p, { card: bx, coins: 0 }), lastBx);
  assert.deepEqual(B.has(p, { card: bx, coins: 999999 }), { ok: false, reason: '코인이 부족해요' }, 'coins are checked first');
  assert.throws(() => B.take(p, { card: bx, coins: 0 }), /베스트 VII/);
  B.give(p, { card: bx, coins: 0 });
  assert.deepEqual(B.has(p, { card: bx, coins: 0 }), { ok: true }, 'a second copy may go');
  B.take(p, { card: bx, coins: 0 });
  assert.deepEqual(B.has(p, { card: bx, coins: 0 }), lastBx, 'then the last one stays again');
  const free = TEAM_KH01_321.find((id) => !TEAM_321.includes(id) && L.copiesOf(p, id) === 0);
  L.startDraft(p, '321', TODAY);
  placeCard(p, free, TEAM_KH01_321.indexOf(free));
  assert.equal(L.copiesOf(p, free), 1);
  assert.deepEqual(B.has(p, { card: free, coins: 0 }), { ok: false, reason: '드래프트 중인 팀에 있는 카드의 마지막 한 장은 거래할 수 없어요' },
    'a placed card is always in the 도감 (migrate would add it back)');
  L.abandonDraft(p);
  assert.deepEqual(B.has(p, { card: free, coins: 0 }), { ok: true }, 'the draft is over: free to trade');
  for (let i = 0; i < 20 && !L.enhanceInfo(p, free).can; i++) B.give(p, { card: free, coins: 0 });
  const enh = L.enhance(p, free, () => 0);
  assert.ok(enh.ok && enh.success, JSON.stringify(enh));
  while (L.copiesOf(p, free) > 1) B.take(p, { card: free, coins: 0 });
  assert.deepEqual(B.has(p, { card: free, coins: 0 }), { ok: false, reason: '강화한 카드의 마지막 한 장은 사본만 팔 수 없어요' },
    'a plain copy (사본만 팔기): its stars would stay behind without the card');
  B.give(p, { card: free, coins: 0 });
  B.take(p, { card: free, coins: 0 });
  assert.deepEqual([L.copiesOf(p, free), L.enhLevel(p, free)], [1, 1], 'spare copies trade; the stars stay with the card');
  byteSame(L.migrate(clone(p)), p);

  // give never pays part: an unknown card, a full copy count or coins past the most a save holds
  // throw before anything moves (trade-net keeps its journal entry pending and tries again)
  const g = L.newSave();
  L.addCopy(g, Y);
  g.copies[Y] = L.COPIES_MAX;
  const gs = clone(g);
  assert.throws(() => B.give(g, { card: Y, coins: 300 }), /999 copies/);
  assert.throws(() => B.give(g, { card: 'XX99-9', coins: 300 }), /알 수 없는 카드예요/);
  assert.deepEqual(g, gs);
  g.coins = 1e9 - 10;
  assert.throws(() => B.give(g, { card: X, coins: 11 }), /most a save holds/);
  assert.deepEqual([g.coins, L.copiesOf(g, X)], [1e9 - 10, 0]);
  B.give(g, { card: null, coins: 10 });
  assert.equal(g.coins, 1e9);
  // a write that still fails halfway (a frozen part of the save) puts everything back
  const f = L.newSave();
  f.newIds = Object.freeze([]);
  assert.throws(() => B.give(f, { card: X, coins: 50 }));
  assert.deepEqual([f.coins, f.owned, f.copies, f.newIds], [L.START_COINS, {}, {}, []]);

  // the ledger accessor (trade-net's `ledger` option)
  assert.equal(L.tradeLedger(s), s.trade);
  const bare = { coins: 5 };
  assert.deepEqual(L.tradeLedger(bare), { v: 1, entries: [] });
  assert.equal(L.tradeLedger(bare), bare.trade, 'a save without one gets one');
  for (const broken of [{ trade: 'x' }, { trade: { entries: 'x' } }, { trade: [] }, null, 7]) assert.equal(L.tradeLedger(broken), null, JSON.stringify(broken));
});

test('거래소 bank, 강화 stars ("이것도 거래에 보이게 즉(강화 등급도 보이게)", "별도 함께 넘어감"): 강화째 팔기 needs exactly ★L and leaves ★0, 사본만 팔기 keeps the stars, the buyer gets the higher level, a refund restores max(now, L); 베스트 VII / draft last copies with and without stars; exact undo; all-or-nothing', async () => {
  const T = await tradeNet();
  const B = L.tradeBank;
  const [A, C] = ['KH01-0', 'SY02-1'];
  const stars = (save, id) => L.enhLevel(save, id);
  assert.equal(L.ENH_MAX, T.ENH_CAP, 'an offer carries as many stars as a card can have');
  const junk = `강화 단계는 카드 한 장에 0~${L.ENH_MAX} 사이의 정수여야 해요`;
  assert.equal(junk, T.REASONS.badEnh, 'the protocol\'s own words');

  // a seller with 3 copies of A at ★2: one 강화 카드 (★2) and two 일반 사본
  const s = L.newSave();
  s.coins = 1000;
  for (let i = 0; i < 3; i++) L.addCopy(s, A);
  s.enh[A] = 2;
  const start = clone(s);
  assert.deepEqual([B.has(s, { card: A, coins: 0, enh: 2 }), B.has(s, { card: A, coins: 0 }), B.has(s, { card: A, coins: 0, enh: 0 }), B.has(s, { card: A, coins: 0, enh: null })],
    [{ ok: true }, { ok: true }, { ok: true }, { ok: true }]);
  // with stars: exactly the level the card has now (a stale screen is refused), said with the right particles
  const level = {
    1: '★1을 함께 팔려면 지금 강화 단계가 ★1이어야 해요', 3: '★3을 함께 팔려면 지금 강화 단계가 ★3이어야 해요',
    4: '★4를 함께 팔려면 지금 강화 단계가 ★4여야 해요', 5: '★5를 함께 팔려면 지금 강화 단계가 ★5여야 해요',
  };
  for (const [n, reason] of Object.entries(level)) assert.deepEqual(B.has(s, { card: A, coins: 0, enh: Number(n) }), { ok: false, reason });
  assert.throws(() => B.take(s, { card: A, coins: 0, enh: 3 }), /★3을 함께 팔려면/);
  assert.deepEqual(B.has(s, { card: A, coins: 1001, enh: 3 }), { ok: false, reason: '코인이 부족해요' }, 'coins are checked first');
  assert.deepEqual(B.has(s, { card: C, coins: 0, enh: 2 }), { ok: false, reason: '도감에 없는 카드예요' });
  // junk stars: refused with the protocol's reason; take and give throw
  for (const enh of [6, -1, 1.5, '2', NaN, true, {}]) {
    assert.deepEqual(B.has(s, { card: A, coins: 0, enh }), { ok: false, reason: junk }, String(enh));
    assert.throws(() => B.take(s, { card: A, coins: 0, enh }), /정수여야/);
    assert.throws(() => B.give(s, { card: A, coins: 0, enh }), /정수여야/);
  }
  assert.deepEqual(B.has(s, { card: null, coins: 5, enh: 1 }), { ok: false, reason: junk }, 'stars need a card');
  byteSame(s, start, 'refusals move nothing');

  // 강화째 팔기 (posting with stars): one copy leaves and the level goes to 0 - the stars are in escrow
  const undo = B.take(s, { card: A, coins: 0, enh: 2 });
  assert.equal(typeof undo, 'function', 'take returns its undo (trade-net runs it when the commit fails)');
  assert.deepEqual([L.copiesOf(s, A), stars(s, A), s.enh, s.newIds], [2, 0, {}, [A]]);
  byteSame(L.migrate(clone(s)), s, 'a save after a starred trade migrates to itself, byte for byte');
  undo();
  byteSame(s, start, 'the undo puts it back exactly (the stars, key order included)');
  assert.throws(() => undo(), /already undone/, 'once');
  byteSame(s, start);

  // 사본만 팔기 (a plain copy): one copy leaves, the stars stay
  B.take(s, { card: A, coins: 0 });
  B.take(s, { card: A, coins: 0 });
  assert.deepEqual([L.copiesOf(s, A), stars(s, A)], [1, 2]);
  // the last copy of a 강화-ed card: not as a plain copy (the stars would stay behind without it) ...
  const plainLast = { ok: false, reason: '강화한 카드의 마지막 한 장은 사본만 팔 수 없어요' };
  assert.deepEqual(B.has(s, { card: A, coins: 0 }), plainLast);
  assert.throws(() => B.take(s, { card: A, coins: 0 }), /사본만 팔 수 없어요/);
  // ... but with its stars: it leaves the 도감 - stars, NEW badge and all, as migrate stores a save without it
  B.take(s, { card: A, coins: 0, enh: 2 });
  assert.deepEqual([L.copiesOf(s, A), L.isOwned(s, A), stars(s, A), s.owned, s.copies, s.enh, s.newIds], [0, false, 0, {}, {}, {}, []]);
  byteSame(L.migrate(clone(s)), s);
  // the NEW badge rules as before: the inverse move in the same turn (a caller without the undo) puts card,
  // stars and badge back where they were; after the turn a refund is a new arrival
  B.give(s, { card: A, coins: 0, enh: 2 });
  assert.deepEqual([L.copiesOf(s, A), stars(s, A), s.newIds], [1, 2, [A]]);
  L.addCopy(s, C);
  B.take(s, { card: A, coins: 0, enh: 2 });
  assert.deepEqual(s.newIds, [C]);
  await null; // the turn is over
  B.give(s, { card: A, coins: 0, enh: 2 });
  assert.deepEqual([stars(s, A), s.newIds], [2, [C, A]], 'a later refund: NEW again, after the others');

  // the refund of a cancelled or expired listing: the copy back, and the level max(now, L)
  const r = L.newSave();
  r.coins = 5000;
  for (let i = 0; i < 3; i++) L.addCopy(r, A);
  r.enh[A] = 3;
  B.take(r, { card: A, coins: 0, enh: 3 }); // listed with ★3: 2 plain copies left at ★0
  assert.deepEqual([L.copiesOf(r, A), stars(r, A)], [2, 0]);
  const e1 = L.enhance(r, A, () => 0); // meanwhile the seller makes a ★1 out of the plain copies
  assert.ok(e1.ok && e1.success && e1.level === 1, JSON.stringify(e1));
  B.give(r, { card: A, coins: 0, enh: 3 }); // cancelled: the ★3 comes back, the higher one
  assert.deepEqual([L.copiesOf(r, A), stars(r, A)], [2, 3]);
  B.take(r, { card: A, coins: 0, enh: 3 });
  r.enh[A] = 4; // now the seller's own level is the higher one
  B.give(r, { card: A, coins: 0, enh: 3 });
  assert.deepEqual([L.copiesOf(r, A), stars(r, A)], [2, 4], 'a higher level of the seller stays');
  byteSame(L.migrate(clone(r)), r);

  // the buyer: one more copy, and the higher of the two levels ("받으면 ★3이 돼요" / "내 ★4가 더 높아서 그대로예요")
  for (const [own, got, want] of [[0, 3, 3], [1, 3, 3], [3, 3, 3], [4, 3, 4], [5, 1, 5], [2, 0, 2]]) {
    const b = L.newSave();
    L.addCopy(b, C);
    if (own) b.enh[C] = own;
    B.give(b, got ? { card: C, coins: 0, enh: got } : { card: C, coins: 0 });
    assert.deepEqual([L.copiesOf(b, C), stars(b, C)], [2, want], `★${own} + ★${got}`);
    byteSame(L.migrate(clone(b)), b);
  }
  // new to the 도감: NEW, exactly the stars that came, and the 베스트 VII OVR with them
  const n = L.newSave();
  B.give(n, { card: C, coins: 0, enh: 3 });
  assert.deepEqual([L.copiesOf(n, C), stars(n, C), n.newIds, n.enh], [1, 3, [C], { [C]: 3 }]);
  assert.equal(L.enhancedOvr(n, C), card(C).ovr + 3 * L.enhGain(C));
  // stale stars of a card that is not in the 도감 (a hand-made save) never come back with it
  for (const [got, want] of [[0, 0], [2, 2]]) {
    const h = L.newSave();
    h.enh[C] = 4;
    B.give(h, { card: C, coins: 0, enh: got });
    assert.deepEqual([stars(h, C), h.enh], [want, want ? { [C]: want } : {}]);
  }
  // the side a buyer pays (an older card ⇄ card offer asks for a card) follows the same rules
  const w = L.newSave();
  L.addCopy(w, C);
  w.enh[C] = 1;
  assert.deepEqual([B.has(w, { card: C, coins: 0 }), B.has(w, { card: C, coins: 0, enh: 1 })], [plainLast, { ok: true }]);

  // undo is exact for a give too - a give that merged stars has no inverse move (★1, a ★3 copy in, taken back: ★0)
  const g = L.newSave();
  g.coins = 100;
  L.addCopy(g, C);
  g.enh[C] = 1;
  L.addCopy(g, A);
  g.enh[A] = 5;
  const gStart = clone(g);
  const ug = B.give(g, { card: C, coins: 500, enh: 3 });
  assert.deepEqual([g.coins, L.copiesOf(g, C), stars(g, C)], [600, 2, 3]);
  ug();
  byteSame(g, gStart, 'back to ★1, the coins and the copies, key order included');
  B.give(g, { card: C, coins: 0, enh: 3 });
  B.take(g, { card: C, coins: 0, enh: 3 });
  assert.deepEqual([L.copiesOf(g, C), stars(g, C)], [1, 0], 'the inverse move is not exact: why take / give return an undo');
  // an undo never overwrites a later change (it throws and changes nothing); two moves undo last-first
  const t0 = clone(g);
  const u1 = B.take(g, { card: A, coins: 50, enh: 5 });
  const u2 = B.give(g, { card: C, coins: 10, enh: 2 });
  assert.throws(() => u1(), /changed after this move/);
  u2();
  u1();
  byteSame(g, t0);
  const u3 = B.give(g, { card: null, coins: 10 });
  g.coins += 1;
  const later = clone(g);
  assert.throws(() => u3(), /changed after this move/);
  byteSame(g, later);

  // the 베스트 VII and the draft in progress: their last copy never goes, stars or not; a spare copy may
  const p = L.newSave();
  finishFixed(p, '321', TEAM_321);
  p.coins = 100000;
  const bx = TEAM_321[0];
  p.enh[bx] = 2;
  const lastBx = { ok: false, reason: '베스트 VII에 있는 카드의 마지막 한 장은 거래할 수 없어요' };
  assert.deepEqual([B.has(p, { card: bx, coins: 0, enh: 2 }), B.has(p, { card: bx, coins: 0 })], [lastBx, lastBx]);
  assert.deepEqual(B.has(p, { card: bx, coins: 0, enh: 1 }), { ok: false, reason: level[1] }, 'a wrong level is said first');
  B.give(p, { card: bx, coins: 0 });
  assert.deepEqual([B.has(p, { card: bx, coins: 0, enh: 2 }), B.has(p, { card: bx, coins: 0 })], [{ ok: true }, { ok: true }]);
  B.take(p, { card: bx, coins: 0, enh: 2 }); // the stars go with the spare copy: the 베스트 VII keeps the card at ★0
  assert.deepEqual([L.copiesOf(p, bx), stars(p, bx), L.bestXIView(p).slots.includes(bx), L.enhancedOvr(p, bx)], [1, 0, true, card(bx).ovr]);
  assert.deepEqual(B.has(p, { card: bx, coins: 0 }), lastBx);
  const free = TEAM_KH01_321.find((id) => !TEAM_321.includes(id) && L.copiesOf(p, id) === 0);
  L.startDraft(p, '321', TODAY);
  placeCard(p, free, TEAM_KH01_321.indexOf(free));
  p.enh[free] = 1;
  const lastDraft = { ok: false, reason: '드래프트 중인 팀에 있는 카드의 마지막 한 장은 거래할 수 없어요' };
  assert.deepEqual([B.has(p, { card: free, coins: 0, enh: 1 }), B.has(p, { card: free, coins: 0 })], [lastDraft, lastDraft]);
  B.give(p, { card: free, coins: 0 });
  assert.deepEqual([B.has(p, { card: free, coins: 0, enh: 1 }), B.has(p, { card: free, coins: 0 })], [{ ok: true }, { ok: true }]);
  L.abandonDraft(p);
  B.take(p, { card: free, coins: 0 });
  assert.deepEqual([B.has(p, { card: free, coins: 0, enh: 1 }), B.has(p, { card: free, coins: 0 })], [{ ok: true }, plainLast],
    'the draft is over: the 강화 카드 may go with its stars, not as a plain copy');
  byteSame(L.migrate(clone(p)), p);

  // give still throws before anything moves - an unknown card, a full copy count, coins past the cap - stars or not
  const f = L.newSave();
  L.addCopy(f, C);
  f.copies[C] = L.COPIES_MAX;
  f.enh[C] = 1;
  const fs = clone(f);
  assert.throws(() => B.give(f, { card: C, coins: 0, enh: 3 }), /999 copies/);
  assert.throws(() => B.give(f, { card: 'XX99-9', coins: 0, enh: 3 }), /알 수 없는 카드예요/);
  byteSame(f, fs, 'the stars stay ★1 (the payout waits)');
  f.coins = 1e9;
  assert.throws(() => B.give(f, { card: A, coins: 1, enh: 2 }), /most a save holds/);
  assert.deepEqual([L.copiesOf(f, A), stars(f, A)], [0, 0]);
  // ... and a write that fails halfway (stars that cannot be written) puts everything back
  const z = L.newSave();
  z.enh = Object.freeze({});
  assert.throws(() => B.give(z, { card: C, coins: 50, enh: 2 }));
  assert.deepEqual([z.coins, z.owned, z.copies, z.newIds, z.enh], [L.START_COINS, {}, {}, [], {}]);
});

test('거래소 bank fuzz: 2,000 seeded random has / take / give / undo steps - stars, coins, a 베스트 VII card and a card of the draft in progress, levels changing outside the 거래소 - match a plain model of the rules; the save always migrates to itself', () => {
  const B = L.tradeBank;
  const rng = seeded(20261218);
  const R = (n) => Math.floor(rng() * n);
  const s = L.newSave();
  finishFixed(s, '321', TEAM_321);
  const bx = TEAM_321[0];
  const free = TEAM_KH01_321.find((id) => !TEAM_321.includes(id));
  L.startDraft(s, '321', TODAY);
  placeCard(s, free, TEAM_KH01_321.indexOf(free));
  const pool = [bx, free, 'SYB-0', 'PPB-1'];
  assert.ok(pool.every((id) => card(id) && (id === bx || !TEAM_321.includes(id))) && new Set(pool).size === pool.length);
  s.coins = 2000;
  // the model: copies and stars per card, coins; the rules as the user decided them
  const m = { coins: s.coins, n: {}, lv: {} };
  for (const c of pool) {
    m.n[c] = L.copiesOf(s, c);
    m.lv[c] = L.enhLevel(s, c);
  }
  const mayLeave = (it) => {
    if (it.coins > m.coins) return false;
    if (!it.card) return true;
    const n = m.n[it.card];
    const lv = m.lv[it.card];
    const e = it.enh || 0;
    if (n < 1 || (e > 0 && lv !== e)) return false; // 강화째: exactly the stars it has
    if (n > 1) return true;
    if (it.card === bx || it.card === free) return false; // the last copy in the 베스트 VII / the draft
    return !(lv > 0 && e === 0); // the 강화 카드's last copy only goes with its stars
  };
  const same = (label) => {
    assert.equal(s.coins, m.coins, label);
    for (const c of pool) assert.deepEqual([L.copiesOf(s, c), L.enhLevel(s, c)], [m.n[c], m.lv[c]], `${label}: ${c}`);
  };
  const seen = { takes: 0, starred: 0, lastStarred: 0, refused: 0, gives: 0, merged: 0, undos: 0 };
  for (let step = 0; step < 2000; step++) {
    const c = pool[R(pool.length)];
    const e = R(3) === 0 ? R(L.ENH_MAX + 1) : m.lv[c]; // mostly the level it has, sometimes any
    const it = { card: R(5) ? c : null, coins: R(4) ? 0 : R(600) };
    if (it.card && e > 0) it.enh = e;
    const label = `step ${step} ${JSON.stringify(it)}`;
    const op = R(10); // 6 in 10 a take (most are refused or undone), 3 a give, 1 a level change
    const text = JSON.stringify(s);
    const prev = clone(m);
    let undo = null;
    if (op < 6) {
      const ok = mayLeave(it);
      assert.equal(B.has(s, it).ok, ok, label);
      if (!ok) {
        seen.refused += 1;
        assert.throws(() => B.take(s, it), /refused/, label);
        assert.equal(JSON.stringify(s), text, `${label}: a refusal moves nothing`);
        continue;
      }
      if (it.card && it.enh && m.n[it.card] === 1) seen.lastStarred += 1;
      undo = B.take(s, it);
      seen.takes += 1;
      if (it.enh) seen.starred += 1;
      m.coins -= it.coins;
      if (it.card) {
        m.n[it.card] -= 1;
        if (it.enh || !m.n[it.card]) m.lv[it.card] = 0;
      }
    } else if (op < 9) {
      undo = B.give(s, it);
      seen.gives += 1;
      m.coins += it.coins;
      if (it.card) {
        if (m.n[it.card] && it.enh && m.lv[it.card] >= it.enh) seen.merged += 1;
        m.lv[it.card] = m.n[it.card] ? Math.max(m.lv[it.card], it.enh || 0) : it.enh || 0; // the higher level wins
        m.n[it.card] += 1;
      }
    } else if (it.card && m.n[it.card]) {
      const k = R(L.ENH_MAX + 1); // the player's own 강화 (or a reset): stars change outside the 거래소
      if (k) s.enh[it.card] = k;
      else delete s.enh[it.card];
      m.lv[it.card] = k;
    }
    same(label);
    if (undo && R(4) === 0) {
      undo();
      seen.undos += 1;
      Object.assign(m, prev);
      assert.equal(JSON.stringify(s), text, `${label}: the undo is exact`);
    }
    if (step % 50 === 0) byteSame(L.migrate(clone(s)), s, `${label}: migrates to itself`);
  }
  byteSame(L.migrate(clone(s)), s);
  assert.ok(seen.takes > 300 && seen.starred > 100 && seen.lastStarred > 5 && seen.refused > 100 && seen.merged > 20 && seen.undos > 100, JSON.stringify(seen));
});

test('거래소 screen helpers: tradeSellInfo splits a 도감 card into the 강화 카드 (★L, one copy) and the 일반 사본 with the bank\'s verdicts; tradeReceiveInfo says what a listing does to this save (the higher level, copies to the next ★, Korean particles) and agrees with tradeBank.give', () => {
  const B = L.tradeBank;
  const [A, C] = ['KH01-0', 'SY02-1'];
  const base = card(A).ovr;
  const gain = L.enhGain(A);
  const ovr = (n) => base + n * gain;
  // the sell picker ("강화한 카드는 다르게 분류해서 해결해"): 3 copies at ★2 = the 강화 카드 ★2 + 2 일반 사본
  const s = L.newSave();
  for (let i = 0; i < 3; i++) L.addCopy(s, A);
  s.enh[A] = 2;
  const snap = clone(s);
  assert.deepEqual(L.tradeSellInfo(s, A), {
    card: A, level: 2, copies: 3, base, gain, ovr: ovr(2),
    starred: { items: { card: A, coins: 0, enh: 2 }, ok: true, reason: '' },
    plain: { items: { card: A, coins: 0 }, ok: true, reason: '', count: 2 },
  });
  byteSame(s, snap, 'it only looks');
  B.take(s, L.tradeSellInfo(s, A).plain.items);
  B.take(s, L.tradeSellInfo(s, A).plain.items);
  const last = L.tradeSellInfo(s, A);
  assert.deepEqual([last.copies, last.level, last.starred.ok, last.plain],
    [1, 2, true, { items: { card: A, coins: 0 }, ok: false, reason: '강화한 카드의 마지막 한 장은 사본만 팔 수 없어요', count: 0 }]);
  B.take(s, last.starred.items);
  assert.deepEqual([L.copiesOf(s, A), L.enhLevel(s, A)], [0, 0], 'the items are exactly what the bank takes');
  const gone = L.tradeSellInfo(s, A);
  assert.deepEqual([gone.level, gone.copies, gone.starred, gone.plain.ok, gone.plain.reason, gone.plain.count], [0, 0, null, false, '도감에 없는 카드예요', 0]);
  // ★0: no 강화 카드, every copy is an 일반 사본; the 베스트 VII's last copy says the bank's reason both ways
  L.addCopy(s, C);
  const c0 = L.tradeSellInfo(s, C);
  assert.deepEqual([c0.starred, c0.plain.count, c0.plain.ok], [null, 1, true]);
  const p = L.newSave();
  finishFixed(p, '321', TEAM_321);
  p.enh[TEAM_321[0]] = 1;
  const bx = L.tradeSellInfo(p, TEAM_321[0]);
  assert.deepEqual([bx.starred.reason, bx.plain.reason], Array(2).fill('베스트 VII에 있는 카드의 마지막 한 장은 거래할 수 없어요'));
  assert.equal(L.tradeSellInfo(s, 'XX99-9'), null);
  for (const junk of [null, undefined, 7, 'x']) assert.doesNotThrow(() => L.tradeSellInfo(junk, A));
  assert.equal(L.tradeSellInfo(null, A).plain.ok, false);

  // a listing as a buyer with 2 copies of A at ★2 sees it
  const holding = (copies, lv, id = A) => {
    const x = L.newSave();
    for (let i = 0; i < copies; i++) L.addCopy(x, id);
    if (lv) x.enh[id] = lv;
    return x;
  };
  const ri = (save, enh) => L.tradeReceiveInfo(save, enh ? { card: A, coins: 0, enh } : { card: A, coins: 0 });
  const nextOf = (lv, copiesAfter) => (lv < L.ENH_MAX
    ? { level: lv + 1, copies: L.ENH_COPIES[lv], coins: L.ENH_COINS[lv], more: Math.max(0, L.ENH_COPIES[lv] + 1 - copiesAfter) } : null);
  const b = holding(2, 2);
  assert.deepEqual(ri(b, 3), {
    card: A, stars: 3, base, gain, listedOvr: ovr(3), level: 2, after: 3, ovr: ovr(2), afterOvr: ovr(3),
    copies: 2, afterCopies: 3, isNew: false, full: false, next: nextOf(3, 3), note: '받으면 ★3이 돼요',
  });
  assert.deepEqual([ri(b, 1).after, ri(b, 1).afterOvr, ri(b, 1).listedOvr, ri(b, 1).note], [2, ovr(2), ovr(1), '내 ★2가 더 높아서 그대로예요']);
  assert.deepEqual([ri(b, 2).after, ri(b, 2).afterCopies, ri(b, 2).note], [2, 3, '내 ★2와 같아서 그대로예요']);
  // a plain copy: copies to the next ★ (the user's example: one more copy short of ★3)
  const shy = holding(L.ENH_COPIES[2] - 1, 2);
  assert.deepEqual([ri(shy, 0).stars, ri(shy, 0).after, ri(shy, 0).next, ri(shy, 0).note],
    [0, 2, nextOf(2, L.ENH_COPIES[2]), '받으면 사본 +1 · 다음 ★3까지 사본 1장 더']);
  assert.equal(ri(holding(L.ENH_COPIES[2], 2), 0).note, '받으면 사본 +1 · ★3 강화할 사본이 충분해요');
  assert.deepEqual([ri(holding(1, L.ENH_MAX), 0).next, ri(holding(1, L.ENH_MAX), 0).note], [null, '받으면 사본 +1 · 최대 강화예요']);
  const fresh = ri(L.newSave(), 0);
  const more0 = L.ENH_COPIES[0];
  assert.deepEqual([fresh.isNew, fresh.copies, fresh.afterCopies, fresh.level, fresh.after, fresh.next, fresh.note],
    [true, 0, 1, 0, 0, nextOf(0, 1), more0 > 0 ? `처음 받는 카드예요 · 다음 ★1까지 사본 ${more0}장 더` : '처음 받는 카드예요 · ★1 강화할 사본이 충분해요']);
  assert.deepEqual([ri(L.newSave(), 4).isNew, ri(L.newSave(), 4).after, ri(L.newSave(), 4).note], [true, 4, '받으면 ★4가 돼요']);
  // Korean particles after ★n (n read 일 이 삼 사 오)
  for (let k = 1; k <= L.ENH_MAX; k++) {
    assert.equal(ri(holding(1, 0), k).note, `받으면 ★${k}${'이가이가가'[k - 1]} 돼요`);
    if (k > 1) assert.equal(ri(holding(1, k), 1).note, `내 ★${k}${'이가이가가'[k - 1]} 더 높아서 그대로예요`);
    assert.equal(ri(holding(1, k), k).note, `내 ★${k}${'과와과와와'[k - 1]} 같아서 그대로예요`);
  }
  // a full 도감 entry: nothing would come in
  const full = holding(1, 1);
  full.copies[A] = L.COPIES_MAX;
  assert.deepEqual([ri(full, 3).full, ri(full, 3).after, ri(full, 3).afterCopies, ri(full, 3).note],
    [true, 1, L.COPIES_MAX, `이 카드는 더 모을 수 없어요 (최대 ${L.COPIES_MAX}장)`]);
  assert.throws(() => B.give(full, { card: A, coins: 0, enh: 3 }), /999 copies/, 'the bank agrees: the payout would wait');
  // no card, or not items at all: null; a junk save is an empty one
  for (const x of [{ card: null, coins: 5 }, { card: 'XX99-9', coins: 0 }, { card: A, coins: 0, enh: 9 }, { card: A, coins: -1 }, null, 'x', []]) {
    assert.equal(L.tradeReceiveInfo(b, x), null, JSON.stringify(x));
  }
  for (const junk of [null, undefined, 7]) assert.equal(L.tradeReceiveInfo(junk, { card: A, coins: 0, enh: 2 }).note, '받으면 ★2가 돼요');
  // what it says is what tradeBank.give does
  for (const [copies, lv] of [[0, 0], [1, 0], [2, 2], [3, 4], [1, 5], [L.ENH_COPIES[1], 1]]) {
    for (let enh = 0; enh <= L.ENH_MAX; enh++) {
      const x = holding(copies, lv);
      const info = L.tradeReceiveInfo(x, { card: A, coins: 0, enh });
      B.give(x, { card: A, coins: 0, enh });
      assert.deepEqual([L.enhLevel(x, A), L.copiesOf(x, A), L.enhancedOvr(x, A)], [info.after, info.afterCopies, info.afterOvr], `${copies} at ★${lv}, ★${enh} comes`);
    }
  }
});

test('거래소 ledger in the save: newSave has an empty one; migrate keeps valid entries in trade-net\'s form, drops junk, gives older saves an empty one; idempotent, byte for byte', async () => {
  const T = await tradeNet();
  assert.deepEqual(L.newSave().trade, T.emptyLedger());
  const n1 = L.newSave();
  n1.trade.entries.push(1);
  assert.deepEqual(L.newSave().trade.entries, [], 'a fresh ledger every time');
  // a save from before the 거래소 (no trade key) and junk: an empty ledger, the key in newSave's place
  const before = playedSave(4);
  delete before.trade;
  const m0 = L.migrate(clone(before));
  assert.deepEqual(m0.trade, T.emptyLedger());
  assert.deepEqual(Object.keys(m0), Object.keys(L.newSave()));
  for (const junk of [null, 'x', 5, [], { entries: 'x' }, { v: 9, entries: [null, 1, {}, { id: 'o-aaaa-bbbbbbbbbb' }] }]) {
    assert.deepEqual(L.migrate({ ...clone(before), trade: junk }).trade, T.emptyLedger(), JSON.stringify(junk));
  }
  // a save with a ledger: valid entries kept in trade-net's form (one holding escrow always), junk dropped
  const e = (id, role, state, at, extra = {}) => ({ id, role, state, give: { card: 'KH01-0', coins: 0 }, want: { card: 'SY02-1', coins: 5000 },
    seller: 'alice', by: 'alice', token: 'a.tok.1.abcdefgh', post: role === 'sell' ? 'a.tok.1.abcdefgh' : '', at, upd: at, ...extra });
  const ledger = { v: 1, entries: [
    e('o-aaaa-bbbbbbbbbb', 'sell', 'open', 30),                          // holds escrow
    e('o-cccc-dddddddddd', 'buy', 'done', 10, { seller: 'bob' }),
    e('o-eeee-ffffffffff', 'buy', 'open', 20),                           // not a buy state: dropped
    e('o-gggg-hhhhhhhhhh', 'sell', 'posting', 40, { token: '' }),        // in flight without its token: dropped
    { ...e('o-iiii-jjjjjjjjjj', 'sell', 'refunded', 5), extra: 'x' },     // unknown keys dropped
  ] };
  const m = L.migrate({ ...clone(before), trade: clone(ledger) });
  assert.deepEqual(m.trade.entries.map((x) => `${x.role}:${x.id}:${x.state}`), ['sell:o-iiii-jjjjjjjjjj:refunded', 'buy:o-cccc-dddddddddd:done', 'sell:o-aaaa-bbbbbbbbbb:open']);
  assert.deepEqual(m.trade, T.normalizeLedger(ledger));
  byteSame(L.migrate(clone(m)), m, 'a save holding a ledger migrates to itself, byte for byte');
  byteSame(L.importCode(L.exportCode(m)), m, 'backup codes keep the ledger');
  assert.notEqual(L.migrate(m).trade, m.trade, 'migrate never shares the ledger object');
  assert.doesNotThrow(() => L.migrate({ trade: new Proxy({}, { get() { throw new Error('trap'); } }) }));
  // entries whose card went with its 강화 stars (enh) are kept as trade-net writes them, byte for byte, next to
  // plain ones; junk stars drop the entry (a seller's escrow still comes back from its document)
  const st = (id, role, state, at, give, want) => ({ id, role, state, give, want, seller: 'alice', by: 'alice', token: 'a.tok.1.abcdefgh', post: role === 'sell' ? 'a.tok.1.abcdefgh' : '', at, upd: at });
  const starred = { v: 1, entries: [
    st('o-aaaa-bbbbbbbbbb', 'sell', 'open', 10, { card: 'KH01-0', coins: 0, enh: 3 }, { card: null, coins: 3000 }),
    st('o-cccc-dddddddddd', 'buy', 'done', 20, { card: 'SY02-1', coins: 0, enh: 5 }, { card: null, coins: 99999 }),
    st('o-eeee-ffffffffff', 'sell', 'done', 30, { card: 'KH01-0', coins: 0 }, { card: null, coins: 1 }),
    st('o-gggg-hhhhhhhhhh', 'sell', 'refunded', 40, { card: 'KH01-0', coins: 0, enh: 9 }, { card: null, coins: 1 }), // junk stars: dropped
  ] };
  const ms = L.migrate({ ...clone(before), trade: clone(starred) });
  assert.deepEqual(ms.trade.entries.map((x) => x.give), [{ card: 'KH01-0', coins: 0, enh: 3 }, { card: 'SY02-1', coins: 0, enh: 5 }, { card: 'KH01-0', coins: 0 }]);
  assert.deepEqual(ms.trade, T.normalizeLedger(clone(starred)));
  byteSame(L.migrate(clone(ms)), ms, 'starred entries migrate to themselves, byte for byte');
  byteSame(L.importCode(L.exportCode(ms)), ms, 'and backup codes keep them');
});

test('거래소 end to end: trade-net on logic.tradeBank / tradeLedger and store.tradeCommit over tests/fake-db.js - alice posts A ⇄ B + 5,000 coins, bob accepts, alice settles: every card and coin exists once, both saves reload byte for byte', async () => {
  const T = await tradeNet();
  const { createFakeDb } = await import('./fake-db.js');
  freshEnv();
  const fake = createFakeDb();
  const wait = async (ms) => { fake.clock.advance(ms); await new Promise((r) => setImmediate(r)); };
  const [A, B] = ['KH01-0', 'SY02-1'];
  const players = [];
  const player = (uid, setup) => {
    const store = createStore({ key: `ldt-trade-${uid}` }); // each player is a browser of their own
    const p = { uid, store, save: store.load() };
    setup(p.save);
    store.save(p.save);
    p.net = T.createTradeNet({
      db: fake.forViewer(uid), uid, now: fake.clock.now, mono: fake.clock.now, timeoutMs: 40, tabId: uid, sleep: wait,
      bank: L.tradeBank, isCard: L.tradeBank.isCard, ledger: L.tradeLedger, commit: () => store.tradeCommit(p.save),
    });
    p.reload = () => createStore({ key: `ldt-trade-${uid}` }).load();
    assert.equal(store.tradeLock.acquire().ok, true);
    players.push(p);
    return p;
  };
  try {
    const alice = player('alice', (s) => { s.coins = 1000; L.addCopy(s, A); L.addCopy(s, A); });
    const bob = player('bob', (s) => { s.coins = 9000; L.addCopy(s, B); L.addCopy(s, B); });
    const count = () => {
      const inv = { coins: 0, cards: {} };
      const add = (id) => { inv.cards[id] = (inv.cards[id] || 0) + 1; };
      for (const p of players) {
        inv.coins += p.save.coins;
        for (const c of db.cards) for (let i = L.copiesOf(p.save, c.id); i > 0; i--) add(c.id);
      }
      for (const path of fake.paths('market/')) {
        const o = T.validOffer(path.split('/')[1], fake.peek(path));
        if (o && o.status === 'open') {
          inv.coins += o.give.coins;
          if (o.give.card) add(o.give.card);
        }
      }
      return inv;
    };
    const total = count();
    // post: A leaves alice's 도감 into the offer at once, committed before the offer went up
    const post = await alice.net.postOffer(alice.save, { card: A, coins: 0 }, { card: B, coins: 5000 });
    assert.equal(post.ok, true, post.reason);
    assert.equal(L.copiesOf(alice.save, A), 1);
    assert.deepEqual(alice.net.escrow(alice.save), [{ offerId: post.offer.id, role: 'sell', state: 'open', items: { card: A, coins: 0 }, mine: true }]);
    byteSame(alice.reload(), alice.save, 'committed, and reloads byte for byte');
    assert.deepEqual(count(), total);
    // accept: bob pays B + 5,000 and has A at once (new to his 도감: NEW)
    const acc = await bob.net.acceptOffer(bob.save, post.offer.id);
    assert.equal(acc.ok, true, acc.reason);
    assert.deepEqual([acc.got, acc.paid], [{ card: A, coins: 0 }, { card: B, coins: 5000 }]);
    assert.deepEqual([bob.save.coins, L.copiesOf(bob.save, B), L.copiesOf(bob.save, A), bob.save.newIds], [4000, 1, 1, [B, A]]);
    // settle: alice is paid, exactly once
    const set = await alice.net.settle(alice.save);
    assert.deepEqual(set.events.map((e) => [e.type, e.items]), [['sold', { card: B, coins: 5000 }]]);
    assert.deepEqual([alice.save.coins, L.copiesOf(alice.save, A), L.copiesOf(alice.save, B)], [6000, 1, 1]);
    assert.deepEqual((await alice.net.settle(alice.save)).events, []);
    assert.deepEqual(count(), total, 'every card and coin exists exactly once');
    for (const p of players) byteSame(p.reload(), p.save, `${p.uid}: the save after trading reloads byte for byte`);

    // the 베스트 VII's last copy: refused with the bank's reason, no document, nothing moves
    bob.save.bestXI = { formation: '321', slots: TEAM_KH01_321.slice(), at: 1 };
    assert.equal(TEAM_KH01_321[0], A);
    const snapBob = clone(bob.save);
    const docs = fake.paths('market/').length;
    const bx = await bob.net.postOffer(bob.save, { card: A, coins: 0 }, { card: null, coins: 10 });
    assert.deepEqual([bx.ok, bx.reason], [false, '베스트 VII에 있는 카드의 마지막 한 장은 거래할 수 없어요']);
    assert.deepEqual(bob.save, snapBob);
    assert.equal(fake.paths('market/').length, docs);

    // another tab of alice's browser took the trade lock: her step is undone in memory, no offer goes up
    const tab2 = createStore({ key: 'ldt-trade-alice' });
    tab2.load();
    assert.equal(tab2.tradeLock.acquire({ force: true }).ok, true);
    const snapAlice = clone(alice.save);
    const lost = await alice.net.postOffer(alice.save, { card: A, coins: 0 }, { card: B, coins: 0 });
    assert.deepEqual([lost.ok, lost.reason], [false, T.REASONS.saveFailed]);
    assert.deepEqual(alice.save, snapAlice, 'the undone step left the save exactly as it was (NEW badges included)');
    assert.equal(fake.paths('market/').length, docs);
    tab2.tradeLock.release();
    assert.deepEqual(alice.store.tradeLock.acquire(), { ok: true, newer: null }, 'the other tab wrote nothing');

    // a full copy count: the payment waits (pending) instead of being lost, and lands once there is room
    const second = await alice.net.postOffer(alice.save, { card: A, coins: 0 }, { card: B, coins: 0 });
    assert.equal(second.ok, true, second.reason);
    assert.equal((await bob.net.acceptOffer(bob.save, second.offer.id)).ok, true);
    alice.save.copies[B] = L.COPIES_MAX;
    const full = await alice.net.settle(alice.save);
    assert.deepEqual([full.events, full.pending, L.copiesOf(alice.save, B)], [[], 1, L.COPIES_MAX]);
    assert.equal(alice.save.trade.entries.find((x) => x.id === second.offer.id).state, 'settling');
    alice.save.copies[B] = L.COPIES_MAX - 1;
    const room = await alice.net.settle(alice.save);
    assert.deepEqual([room.events.map((x) => [x.type, x.items]), room.pending, L.copiesOf(alice.save, B)], [[['sold', { card: B, coins: 0 }]], 0, L.COPIES_MAX]);
    for (const p of players) byteSame(p.reload(), p.save, `${p.uid}: reloads byte for byte`);
  } finally {
    for (const p of players) p.store.tradeLock.release();
  }
});

test('거래소 end to end with 강화 stars: trade-net on logic.tradeBank over tests/fake-db.js - alice sells her ★2 card for 3,000 coins (강화째: her level goes to 0), bob buys and is ★2, alice is paid once; a failed commit puts the stars back byte for byte; a cancel restores the card and its stars', async () => {
  const T = await tradeNet();
  const { createFakeDb } = await import('./fake-db.js');
  freshEnv();
  const fake = createFakeDb();
  const wait = async (ms) => { fake.clock.advance(ms); await new Promise((r) => setImmediate(r)); };
  const A = 'KH01-0';
  const key = (uid) => `ldt-trade-star-${uid}`;
  const players = [];
  const player = (uid, setup) => {
    const store = createStore({ key: key(uid) }); // each player is a browser of their own
    const p = { uid, store, save: store.load() };
    setup(p.save);
    store.save(p.save);
    p.net = T.createTradeNet({
      db: fake.forViewer(uid), uid, now: fake.clock.now, mono: fake.clock.now, timeoutMs: 40, tabId: uid, sleep: wait,
      bank: L.tradeBank, isCard: L.tradeBank.isCard, ledger: L.tradeLedger, commit: () => store.tradeCommit(p.save),
    });
    p.reload = () => createStore({ key: key(uid) }).load();
    assert.equal(store.tradeLock.acquire().ok, true);
    players.push(p);
    return p;
  };
  try {
    const alice = player('alice', (s) => { s.coins = 1000; for (let i = 0; i < 3; i++) L.addCopy(s, A); s.enh[A] = 2; });
    const bob = player('bob', (s) => { s.coins = 9000; });
    // every coin, copy of A and star: the saves plus what open offers hold
    const count = () => {
      const inv = { coins: 0, copies: 0, stars: 0 };
      for (const p of players) {
        inv.coins += p.save.coins;
        inv.copies += L.copiesOf(p.save, A);
        inv.stars += L.enhLevel(p.save, A);
      }
      for (const path of fake.paths('market/')) {
        const o = T.validOffer(path.split('/')[1], fake.peek(path));
        if (o && o.status === 'open') {
          inv.coins += o.give.coins;
          if (o.give.card === A) inv.copies += 1;
          inv.stars += o.give.enh || 0;
        }
      }
      return inv;
    };
    const total = count();
    assert.deepEqual(total, { coins: 10000, copies: 3, stars: 2 });
    // the sell picker: the 강화 카드 ★2 and two 일반 사본
    const sell = L.tradeSellInfo(alice.save, A);
    assert.deepEqual([sell.starred.ok, sell.plain.ok, sell.plain.count], [true, true, 2]);
    // post 강화째 for an asking price: one copy leaves with its stars at once (★2 -> ★0), committed before the offer went up
    const post = await alice.net.postOffer(alice.save, sell.starred.items, { card: null, coins: 3000 });
    assert.equal(post.ok, true, post.reason);
    assert.deepEqual([post.offer.v, post.offer.give, post.offer.want], [2, { card: A, coins: 0, enh: 2 }, { card: null, coins: 3000 }]);
    assert.deepEqual([L.copiesOf(alice.save, A), L.enhLevel(alice.save, A)], [2, 0]);
    assert.deepEqual(alice.net.escrow(alice.save), [{ offerId: post.offer.id, role: 'sell', state: 'open', items: { card: A, coins: 0, enh: 2 }, mine: true }]);
    byteSame(alice.reload(), alice.save, 'committed, and reloads byte for byte');
    assert.deepEqual(count(), total);
    // what bob's screen says about it
    const view = L.tradeReceiveInfo(bob.save, post.offer.give);
    assert.deepEqual([view.stars, view.after, view.afterOvr, view.isNew, view.note], [2, 2, card(A).ovr + 2 * L.enhGain(A), true, '받으면 ★2가 돼요']);
    // accept: bob pays 3,000 and has A at ★2 at once (new to his 도감: NEW)
    const acc = await bob.net.acceptOffer(bob.save, post.offer.id);
    assert.equal(acc.ok, true, acc.reason);
    assert.deepEqual([acc.got, acc.paid], [{ card: A, coins: 0, enh: 2 }, { card: null, coins: 3000 }]);
    assert.deepEqual([bob.save.coins, L.copiesOf(bob.save, A), L.enhLevel(bob.save, A), L.enhancedOvr(bob.save, A), bob.save.newIds], [6000, 1, 2, view.afterOvr, [A]]);
    // settle: alice is paid exactly once; she keeps two copies at ★0 (the stars were sold)
    const set = await alice.net.settle(alice.save);
    assert.deepEqual(set.events.map((e) => [e.type, e.items]), [['sold', { card: null, coins: 3000 }]]);
    assert.deepEqual([alice.save.coins, L.copiesOf(alice.save, A), L.enhLevel(alice.save, A)], [4000, 2, 0]);
    assert.deepEqual((await alice.net.settle(alice.save)).events, []);
    assert.deepEqual(count(), total, 'every coin, card and star exists exactly once');
    for (const p of players) byteSame(p.reload(), p.save, `${p.uid}: the save after trading reloads byte for byte`);

    // another tab of bob's browser took the trade lock: the step's commit fails and the bank's undo puts his
    // save back exactly - the card, its stars, the NEW badge, key order - and no offer goes up
    const tab2 = createStore({ key: key('bob') });
    tab2.load();
    assert.equal(tab2.tradeLock.acquire({ force: true }).ok, true);
    const before = JSON.stringify(bob.save);
    const docs = fake.paths('market/').length;
    const lost = await bob.net.postOffer(bob.save, { card: A, coins: 0, enh: 2 }, { card: null, coins: 5000 });
    assert.deepEqual([lost.ok, lost.reason], [false, T.REASONS.saveFailed]);
    assert.equal(JSON.stringify(bob.save), before);
    assert.equal(fake.paths('market/').length, docs);
    tab2.tradeLock.release();
    assert.deepEqual(bob.store.tradeLock.acquire(), { ok: true, newer: null }, 'the other tab wrote nothing');

    // bob's only A: never as a plain copy, but with its stars it may go; withdrawn, it comes back at ★2
    const lastPlain = '강화한 카드의 마지막 한 장은 사본만 팔 수 없어요';
    assert.equal(L.tradeSellInfo(bob.save, A).plain.reason, lastPlain);
    const plain = await bob.net.postOffer(bob.save, { card: A, coins: 0 }, { card: null, coins: 5000 });
    assert.deepEqual([plain.ok, plain.reason], [false, lastPlain]);
    const relist = await bob.net.postOffer(bob.save, { card: A, coins: 0, enh: 2 }, { card: null, coins: 5000 });
    assert.equal(relist.ok, true, relist.reason);
    assert.deepEqual([L.copiesOf(bob.save, A), L.isOwned(bob.save, A), L.enhLevel(bob.save, A), bob.save.enh], [0, false, 0, {}]);
    assert.deepEqual(count(), total);
    const cancel = await bob.net.cancelOffer(bob.save, relist.offer.id);
    assert.equal(cancel.ok, true, cancel.reason);
    assert.deepEqual(cancel.refunded, { card: A, coins: 0, enh: 2 });
    assert.deepEqual([bob.save.coins, L.copiesOf(bob.save, A), L.enhLevel(bob.save, A), bob.save.newIds], [6000, 1, 2, [A]]);
    assert.deepEqual(count(), total);
    assert.deepEqual((await bob.net.settle(bob.save)).events, [], 'refunded once');
    for (const p of players) byteSame(p.reload(), p.save, `${p.uid}: reloads byte for byte`);
  } finally {
    for (const p of players) p.store.tradeLock.release();
  }
});

test('store: cloud() hands the 거래소 the save sync\'s own db / user handles, the viewer id and canWrite; waits for the first cloud read; null without a platform or an id; never rejects', async () => {
  freshEnv();
  let store = createStore({ timeoutMs: 50 });
  store.load();
  assert.equal(await store.cloud(), null, 'no platform');
  // connect() and cloud() share one use('db') / use('user'); canWrite = user.can('data.write'), asked every time
  const cases = [
    ['true', () => true, true], ['false', () => Promise.resolve(false), false], ['not told', () => Promise.resolve(null), null],
    ['junk', () => 'yes', null], ['throws', () => { throw new Error('x'); }, null], ['no can()', null, null],
  ];
  for (const [label, can, want] of cases) {
    freshEnv();
    const uses = [];
    const asked = [];
    const user = { id: () => Promise.resolve('u123') };
    if (can) user.can = (name) => { asked.push(name); return can(); };
    const dbh = { doc: () => ({ get: () => sleep(5).then(() => ({ exists: false, data: () => undefined, metadata: { fromCache: false } })), set: () => sleep(5) }) };
    globalThis.window = { claude: { use: (n) => { uses.push(n); return Promise.resolve(n === 'db' ? dbh : n === 'user' ? user : null); } } };
    store = createStore({ timeoutMs: 50, debounceMs: 5 });
    store.load();
    assert.equal(await store.connect(() => {}), 'cloud', label);
    const c = await store.cloud();
    assert.deepEqual(c && [c.db === dbh, c.user === user, c.uid, c.canWrite], [true, true, 'u123', want], label);
    await store.cloud();
    assert.deepEqual(uses, ['db', 'user'], `${label}: the save sync's handles, not new ones`);
    if (can) assert.deepEqual(asked, ['data.write', 'data.write'], label);
  }
  // it waits for connect()'s first read: a newer cloud save is adopted before any trade starts
  freshEnv();
  store = createStore({ debounceMs: 20 });
  store.save(store.load());
  const remote = playedSave(5);
  remote.rev = 50;
  makeCloud({ exists: true, data: remote, getDelay: 150 });
  let adopted = null;
  const p = store.connect((r) => { adopted = r; });
  const c = await store.cloud();
  assert.ok(c && adopted && adopted.rev === 50, 'resolved after the adoption');
  assert.deepEqual([c.uid, c.canWrite], ['u123', null]);
  await p;
  // no usable viewer id: null (connect accepts any id; trade-net needs a string)
  for (const id of ['', null, undefined, 42]) {
    freshEnv();
    globalThis.window = { claude: { use: (n) => Promise.resolve(n === 'db' ? { doc() { return {}; } } : { id: () => Promise.resolve(id) }) } };
    store = createStore({ timeoutMs: 50 });
    store.load();
    assert.equal(await store.cloud(), null, String(id));
  }
  // failures resolve null (never reject) and a failed lookup is tried again
  freshEnv();
  let fail = true;
  globalThis.window = { claude: { use: (n) => { if (fail) throw new Error('not yet'); return Promise.resolve(n === 'db' ? { doc() { return {}; } } : { id: () => Promise.resolve('u9') }); } } };
  store = createStore({ timeoutMs: 50 });
  store.load();
  assert.equal(await store.cloud(), null);
  fail = false;
  assert.equal((await store.cloud())?.uid, 'u9', 'tried again');
  freshEnv();
  globalThis.window = { claude: { use: () => new Promise(() => {}) } };
  store = createStore({ timeoutMs: 50 });
  store.load();
  const t0 = Date.now();
  assert.equal(await store.cloud(), null, 'use() never answers');
  assert.ok(Date.now() - t0 < 1000);
});

test('store: one tab trades at a time (tradeLock) - another tab is told, renewal, release, force, expiry, storage / pagehide events; tradeCommit only from the holder and never over another tab\'s newer save', async () => {
  const ls = freshEnv();
  const handlers = {};
  globalThis.window = {
    addEventListener: (t, f) => { (handlers[t] = handlers[t] || new Set()).add(f); },
    removeEventListener: (t, f) => { if (handlers[t]) handlers[t].delete(f); },
  };
  const fire = (t, ev = {}) => { for (const f of [...(handlers[t] || [])]) f(ev); };
  const KEY = 'lab-dreamteam-save-v1';
  const LOCK = `${KEY}:trade-lock`;
  const tabA = createStore({ lockTtlMs: 300, lockBeatMs: 40 });
  const tabB = createStore({ lockTtlMs: 300, lockBeatMs: 40 });
  const sA = tabA.load();
  tabA.save(sA);
  const sB = tabB.load(); // both tabs hold the same save now
  try {
    // A takes it; B is told why it cannot trade
    assert.deepEqual(tabA.tradeLock.acquire(), { ok: true, newer: null });
    assert.equal(tabA.tradeLock.held(), true);
    assert.deepEqual(tabB.tradeLock.acquire(), { ok: false, reason: '다른 탭에서 거래소가 열려 있어요' });
    assert.deepEqual([tabA.tradeLock.state(), tabB.tradeLock.state()], [{ held: true, busy: false }, { held: false, busy: true }]);
    assert.notEqual(tabA.tradeLock.tabId, tabB.tradeLock.tabId);
    await sleep(450);
    assert.equal(tabB.tradeLock.acquire().ok, false, 'the heartbeat keeps it past its ttl while A is open');
    // only the holder commits
    sA.coins = 777;
    tabA.tradeCommit(sA);
    assert.equal(JSON.parse(ls.getItem(KEY)).coins, 777);
    assert.equal(tabA.otherTabSave(), null);
    assert.throws(() => tabB.tradeCommit(sB), /trade lock/);
    // A gives it back; B takes it and learns about A's newer save; a stale commit is refused
    tabA.tradeLock.release();
    assert.deepEqual([ls.getItem(LOCK), tabA.tradeLock.held()], [null, false]);
    const b = tabB.tradeLock.acquire();
    assert.equal(b.ok, true);
    assert.equal(b.newer && b.newer.coins, 777, 'the save A wrote: adopt it before trading');
    assert.deepEqual(tabB.otherTabSave(), b.newer);
    const snapB = clone(sB);
    assert.throws(() => tabB.tradeCommit(sB), /another tab/, 'a stale save never overwrites a newer one');
    assert.deepEqual([sB, JSON.parse(ls.getItem(KEY)).coins], [snapB, 777]);
    tabB.save(b.newer); // the app adopts it (setSave saves it)
    assert.equal(tabB.otherTabSave(), null);
    b.newer.coins = 778;
    tabB.tradeCommit(b.newer);
    assert.throws(() => tabA.tradeCommit(sA), /trade lock/);
    // force: A takes it over; B's commits fail at once and B's screen hears it (storage event)
    const heard = [];
    const stop = tabB.tradeLock.watch((st) => heard.push(st));
    const a2 = tabA.tradeLock.acquire({ force: true });
    assert.equal(a2.ok, true);
    assert.equal(a2.newer && a2.newer.coins, 778);
    fire('storage', { key: LOCK });
    assert.deepEqual(heard.at(-1), { held: false, busy: true });
    assert.throws(() => tabB.tradeCommit(b.newer), /trade lock/);
    stop();
    // pagehide gives it back
    fire('pagehide');
    assert.deepEqual([tabA.tradeLock.held(), ls.getItem(LOCK)], [false, null]);
    // a tab that stopped renewing (closed, frozen) or a junk record does not block
    ls.setItem(LOCK, JSON.stringify({ tab: 'closed-tab', until: Date.now() - 1 }));
    assert.equal(tabB.tradeLock.acquire().ok, true);
    tabB.tradeLock.release();
    ls.setItem(LOCK, '{junk');
    assert.equal(tabB.tradeLock.acquire().ok, true);
    // a write that fails: tradeCommit throws (trade-net then undoes the step)
    const setItem = ls.setItem;
    ls.setItem = (k, v) => { if (k === KEY) throw new Error('QuotaExceededError'); return setItem(k, v); };
    assert.throws(() => tabB.tradeCommit(b.newer), /not written/);
    ls.setItem = setItem;
  } finally {
    tabA.tradeLock.release();
    tabB.tradeLock.release();
  }
  // no localStorage: no lock, no commit
  setLS(undefined);
  globalThis.window = {};
  const none = createStore();
  const s = none.load();
  assert.deepEqual(none.tradeLock.acquire(), { ok: false, reason: '이 브라우저에 저장할 수 없어서 거래할 수 없어요' });
  assert.throws(() => none.tradeCommit(s), /trade lock/);
  assert.equal(none.otherTabSave(), null);
});

// ---------------------------------------------------------------------------
// Runner + report
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// 자동 베스트 XI (the user's requests of 2026-12-20, DEC-0018)
// ---------------------------------------------------------------------------

test('자동 판매: the game buys a copy at once for half of the middle between its 하한선 and 상한선; the copy rules of a 판매 hold', () => {
  const P = L.TRADE_PRICE;
  assert.deepEqual([P.value, P.auto], [0.25, 0.5]);
  let prev = 0;
  for (const c of [...db.cards].sort((a, b) => a.ovr - b.ovr)) {
    const a = L.autoSellPrice(c.id, 0);
    const r = L.tradePriceRange(c.id, 0);
    assert.ok(Number.isInteger(a) && a >= P.autoStep && a % P.autoStep === 0, `${c.id}: ${a}`);
    assert.ok(a >= prev, 'a stronger card never sells for less');
    assert.ok(a <= r.min, `${c.id}: 자동 판매 ${a} is not above the 하한선 ${r.min}`);
    assert.ok(Math.abs(a - (r.min + r.max) / 4) <= P.autoStep / 2 || a === r.min || a === P.autoStep, `${c.id}: ${a} is half of the middle of ${r.min}..${r.max}`);
    for (let lv = 1; lv <= L.ENH_MAX; lv++) {
      const e = L.tradePriceRange(c.id, lv);
      const ea = L.autoSellPrice(c.id, lv);
      assert.ok(ea <= e.min && (Math.abs(ea - (e.min + e.max) / 4) <= P.autoStep / 2 || ea === e.min), `${c.id} ★${lv}: ${ea} of ${e.min}..${e.max}`);
    }
    assert.ok(L.autoSellPrice(c.id, L.ENH_MAX) >= L.autoSellPrice(c.id, 1) && L.autoSellPrice(c.id, 1) >= a, 'stars add value');
    prev = a;
  }
  assert.equal(L.autoSellPrice('no-such-card', 0), null);
  const c85 = db.cards.find((c) => c.ovr === 85);
  assert.deepEqual(L.tradePriceRange(c85.id, 0), { min: 300, max: 550, base: 375 });
  const A85 = L.autoSellPrice(c85.id, 0);
  assert.equal(A85, 215, 'OVR 85: the middle of 300 and 550 is 425, half of it 212.5, in steps of 5');

  // a 일반 사본: one copy leaves, the coins come, everything else stays
  const s = L.newSave();
  const id = c85.id;
  L.addCopy(s, id); L.addCopy(s, id);
  const before = clone(s);
  assert.deepEqual(L.autoSell(s, { card: id, coins: 0 }), { ok: true, card: id, enh: 0, coins: A85 });
  assert.deepEqual([L.copiesOf(s, id), s.coins], [1, before.coins + A85]);
  // the last copy may go too when nothing holds it
  assert.equal(L.autoSell(s, { card: id }).ok, true);
  assert.deepEqual([L.copiesOf(s, id), L.ownedIds(s).includes(id), s.coins], [0, false, before.coins + 2 * A85]);
  // nothing to sell, junk, coins in the items: refused, nothing changes
  const snap = clone(s);
  for (const bad of [{ card: id }, { card: 'no-such-card' }, { card: null }, { card: id, coins: 5 }, null, 7, { card: id, enh: 99 }]) {
    assert.equal(L.autoSell(s, bad).ok, false, JSON.stringify(bad));
    assert.deepEqual(s, snap);
  }
  assert.equal(L.autoSell(null, { card: id }).ok, false);
  // the rules of a 판매: what tradeBank.has refuses, 자동 판매 refuses, with the same reason
  const t = L.newSave();
  L.addCopy(t, id);
  t.bestXI = { formation: '433', slots: [id, null, null, null, null, null, null, null, null, null, null] };
  const has = L.tradeBank.has(t, { card: id, coins: 0 });
  if (!has.ok) {
    const tb = clone(t);
    assert.deepEqual(L.autoSell(t, { card: id }), { ok: false, reason: has.reason });
    assert.deepEqual(t, tb);
  }
  // a 강화 카드 goes with its stars, for more
  const e = L.newSave();
  L.addCopy(e, id); L.addCopy(e, id);
  e.enh = { ...(e.enh || {}), [id]: 2 };
  assert.equal(L.autoSell(e, { card: id, enh: 1 }).ok, false, 'not the stars it has');
  const r = L.autoSell(e, { card: id, enh: 2 });
  assert.deepEqual([r.ok, r.coins, L.enhLevel(e, id), L.copiesOf(e, id)], [true, L.autoSellPrice(id, 2), 0, 1]);
  assert.ok(r.coins > A85, 'the stars are paid for');
  byteSame(L.migrate(clone(e)), e, 'a save after a 자동 판매 is a valid save');
});

test('거래소 요구 금액: every card has a 하한선 and a 상한선, higher for a stronger card and for more stars', () => {
  const P = L.TRADE_PRICE;
  let prev = null;
  const byOvr = [...db.cards].sort((a, b) => a.ovr - b.ovr);
  for (const c of byOvr) {
    const r = L.tradePriceRange(c.id, 0);
    assert.ok(r && Number.isInteger(r.min) && Number.isInteger(r.max), c.id);
    assert.ok(r.min >= P.step && r.min <= r.max && r.max <= P.cap, `${c.id}: ${r.min}..${r.max}`);
    assert.equal(r.min % P.step, 0);
    if (prev) assert.ok(r.min >= prev.min && r.max >= prev.max, 'a stronger card is never cheaper');
    prev = r;
    let last = r;
    for (let lv = 1; lv <= L.ENH_MAX; lv++) {
      const e = L.tradePriceRange(c.id, lv);
      assert.ok(e.min >= last.min && e.max >= last.max && e.min <= e.max && e.max <= P.cap && e.min <= P.lowCap, `${c.id} ★${lv}`);
      last = e;
    }
  }
  const top = byOvr[byOvr.length - 1];
  assert.ok(L.tradePriceRange(top.id, 0).max > L.tradePriceRange(byOvr[0].id, 0).max);
  assert.equal(L.tradePriceRange('no-such-card', 0), null);
  assert.deepEqual(L.tradePriceRange(top.id, 99), L.tradePriceRange(top.id, L.ENH_MAX), 'stars past the most count as the most');
});

test('선물 (2026-12-20): the owner\'s gifts reach only the account with that friend code, once, in order: 편지환\'s best card with 5 stars, then the reset of the whole account', () => {
  const [g1, g3] = L.GIFTS.filter((x) => x.code === 'TSPS2Y');
  assert.ok(g1 && g3 && L.GIFTS.filter((x) => x.code === 'TSPS2Y').length === 2, 'the two gifts for TSPS2Y');
  {
    // 트로피 for J4Q622 (2026-12-21): 500,000 of that day on top of what the account has, once, and for nobody else. They are
    // worth what they were then: 350,000 + 500,000 was 850,000, in the 스타 리그; that is 52,368,421 on the lines of 2026-12-22,
    // and a 200th of it in the unit of 2026-12-23
    const gt = L.GIFTS.filter((x) => x.code === 'J4Q622');
    assert.deepEqual(gt.map((x) => [x.id, x.trophies, x.card, x.reset]), [['gift-20261221-1', 500000, undefined, undefined]]);
    assert.equal(L.GIFTS.length, 3);
    const acc = L.newSave();
    acc.league = { ...(acc.league || {}), tr: 77500, lv: 3, peak: 3 };
    const coins = acc.coins;
    assert.deepEqual(L.takeGifts(acc, 'J4Q622'), [{ id: 'gift-20261221-1', trophies: 184342 }]);
    assert.deepEqual([acc.league.tr, acc.coins, acc.gifts], [261842, coins, ['gift-20261221-1']]);
    assert.deepEqual(L.takeGifts(acc, 'J4Q622'), [], 'once');
    assert.equal(acc.league.tr, 261842);
    const other = L.newSave();
    assert.deepEqual(L.takeGifts(other, 'ABCDEF'), []);
    const bare = L.newSave(); delete bare.league;
    assert.deepEqual(L.takeGifts(bare, 'J4Q622').map((x) => x.trophies), [121000]);
    assert.equal(bare.league.tr, 121000, '500,000 of that day: eight tenths of the way through the 에이스 리그');
    assert.ok(L.migrate(JSON.parse(JSON.stringify(acc))), 'the save loads again');
  }
  const best = db.cards.filter((c) => c.name === '편지환').sort((a, b) => b.ovr - a.ovr)[0];
  assert.deepEqual([g1.card, g1.stars, g1.set, g1.reset], [best.id, L.ENH_MAX, undefined, undefined], '편지환\'s card with the highest OVR, 5 stars');
  assert.deepEqual([g3.reset, g3.card], [true, undefined], 'then the account starts again');
  // another account: nothing at all, however much it has
  const other = L.newSave();
  for (const c of db.cards.slice(0, 20)) L.addCopy(other, c.id);
  other.coins = 4321;
  const before = JSON.stringify(other);
  assert.deepEqual(L.takeGifts(other, 'ABCDEF'), []);
  assert.deepEqual(L.takeGifts(other, ''), []);
  assert.deepEqual(L.takeGifts(other, 'TSPS2Z'), []);
  assert.equal(JSON.stringify(other), before.replace('"gifts":[]', '"gifts":[]'), 'not a byte of another account changes');
  // the account as it is now: cards, coins, a league, a name and a friend; it took the first gift and played on
  const s = L.newSave();
  for (const c of db.cards) L.addCopy(s, c.id);
  assert.deepEqual(L.takeGifts(s, 'TSPS2Y', [g1]), [{ id: g1.id, card: best.id, stars: 5, added: false }]);
  assert.equal(L.enhLevel(s, best.id), 5);
  s.coins = 9999; s.inv.mom = 3; s.league.tr = 480; s.league.lv = 4; s.stats.drafts = 12; s.rev = 77; s.savedAt = 123456;
  s.bestXI = { formation: '321', slots: L.autoBestXISlots(s, '321'), at: 5, auto: true };
  s.settings.music = false; s.settings.tutorial = true;
  assert.equal(L.setProfileName(s, '지환').ok, true);
  assert.equal(L.addFriend(s, 'acct-f', '친구', 1000, 'acct-me').ok, true);
  const social = JSON.stringify(s.social), trade = JSON.stringify(s.trade);
  // ... and now the reset
  assert.deepEqual(L.takeGifts(s, 'TSPS2Y'), [{ id: g3.id, reset: true }]);
  const fresh = L.newSave();
  for (const k of ['coins', 'inv', 'owned', 'copies', 'enh', 'newIds', 'current', 'lastResult', 'best', 'bestXI', 'history', 'stats', 'daily', 'missions', 'scout', 'ach', 'codes', 'titles', 'metrics', 'league']) {
    assert.deepEqual(s[k], fresh[k], `${k} starts again`);
  }
  assert.equal(L.ownedIds(s).length, 0);
  assert.equal(L.isOwned(s, best.id), false);
  assert.equal(L.bestXIView(s), null);
  assert.equal(JSON.stringify(s.social), social, 'the name and the friends stay');
  assert.equal(JSON.stringify(s.trade), trade, 'the 거래소 journal stays');
  assert.deepEqual([s.settings.music, s.settings.tutorial], [false, true], 'the settings stay');
  assert.deepEqual([s.rev, s.savedAt], [77, 123456], 'the save counters go on');
  assert.deepEqual(s.gifts, [g1.id, g3.id], 'nothing before the reset is given again');
  assert.deepEqual(Object.keys(s), Object.keys(fresh), 'a save of the usual shape');
  assert.deepEqual(L.takeGifts(s, 'TSPS2Y'), [], 'once');
  assert.deepEqual(L.migrate(JSON.parse(JSON.stringify(s))).gifts, [g1.id, g3.id]);
  // a fresh start of that account on another device: both in order, and it ends as a new save too
  const dev = L.newSave();
  assert.deepEqual(L.takeGifts(dev, 'TSPS2Y').map((x) => x.id), [g1.id, g3.id]);
  assert.deepEqual([L.isOwned(dev, best.id), dev.coins, dev.gifts], [false, fresh.coins, [g1.id, g3.id]]);
  // an ordinary gift: the card joins the 도감 once, no second copy, stars never down; set leaves exactly its stars
  const has = L.newSave();
  assert.deepEqual(L.takeGifts(has, 'TSPS2Y', [g1]), [{ id: g1.id, card: best.id, stars: 5, added: true }]);
  assert.deepEqual([L.copiesOf(has, best.id), L.enhancedOvr(has, best.id)], [1, best.ovr + 5 * starGain(best.id)]);
  assert.deepEqual(L.takeGifts(has, 'TSPS2Y', [g1]), [], 'once');
  assert.equal(L.takeGifts(has, 'TSPS2Y', [{ id: 'x1', code: 'TSPS2Y', card: best.id, stars: 2 }])[0].stars, 5);
  assert.equal(L.takeGifts(has, 'TSPS2Y', [{ id: 'x3', code: 'TSPS2Y', card: best.id, stars: 3, set: true }])[0].stars, 3, 'set: exactly that many');
  assert.equal(L.takeGifts(has, 'TSPS2Y', [{ id: 'x4', code: 'TSPS2Y', card: best.id, stars: 0, set: true }])[0].stars, 0);
  assert.equal(L.copiesOf(has, best.id), 1, 'the card stays');
  assert.deepEqual(L.takeGifts(has, 'TSPS2Y', [{ id: 'x2', code: 'TSPS2Y', card: 'nope', stars: 2 }]), [], 'an unknown card is skipped');
  assert.deepEqual(L.newSave().gifts, []);
});

test('베스트 VII by hand (2026-12-20): a slot may be changed under the copies rule; the lineup then stays until 자동 편성, a formation change, or a card leaving the 도감', () => {
  const s = L.newSave();
  for (const c of db.cards) L.addCopy(s, c.id);
  s.bestXI = { formation: '321', slots: L.autoBestXISlots(s, '321'), at: 5, auto: true };
  const auto = s.bestXI.slots.slice();
  assert.equal(L.bestXIView(s).manual, undefined);
  assert.equal(L.bestXILineupOk(s, '321', auto), true);
  const f = D.FORMATIONS['321'];
  // the list of a slot: its position, not the card in it, and - with one copy each - no card that stands elsewhere
  for (let i = 0; i < 7; i++) {
    const list = L.bestXISwapList(s, i);
    assert.ok(list.length > 0, `slot ${i} has other cards`);
    for (const c of list) {
      assert.equal(db.byId[c.id].pos, f.slots[i].pos);
      assert.notEqual(c.id, auto[i]);
      assert.ok(!auto.includes(c.id), `${c.id}: its one copy stands in another slot`);
      const t = auto.slice(); t[i] = c.id;
      assert.equal(c.rating, L.autoXIStats(s, '321', t).rating);
      assert.equal(c.delta, c.rating - L.autoXIStats(s, '321', auto).rating);
      assert.ok(c.delta <= 0, 'the automatic lineup is the best: no single change beats it');
    }
    for (let k = 1; k < list.length; k++) assert.ok(list[k - 1].rating >= list[k].rating, 'best first');
  }
  assert.deepEqual(L.bestXISwapList(s, 9), []);
  // refusals change nothing
  const other = auto.find((id, i) => i !== 0 && db.byId[id].pos === f.slots[0].pos);
  if (other) assert.equal(L.swapBestXI(s, 0, other).ok, false, 'a card with one copy cannot stand twice');
  assert.equal(L.swapBestXI(s, 0, db.cards.find((c) => c.pos !== f.slots[0].pos).id).ok, false, 'the wrong position');
  assert.equal(L.swapBestXI(s, 0, 'nope').ok, false);
  assert.equal(L.swapBestXI(s, 7, auto[0]).ok, false);
  assert.deepEqual(s.bestXI.slots, auto);
  assert.equal(s.bestXI.manual, undefined);
  assert.deepEqual(L.swapBestXI(s, 0, auto[0]), { ok: true, before: L.bestXIView(s).stats.rating, after: L.bestXIView(s).stats.rating }, 'the same card: nothing happens');
  assert.equal(s.bestXI.manual, undefined);
  // a change by hand
  const pick = L.bestXISwapList(s, 0)[0];
  const r = L.swapBestXI(s, 0, pick.id);
  assert.equal(r.ok, true);
  assert.equal(r.after, pick.rating);
  assert.equal(s.bestXI.slots[0], pick.id);
  assert.deepEqual([s.bestXI.auto, s.bestXI.manual, s.bestXI.at, s.bestXI.formation], [true, true, 5, '321']);
  assert.equal(L.bestXIView(s).manual, true);
  assert.equal(L.bestXIView(s).stats.rating, pick.rating, 'the same stars rule as the automatic lineup');
  const mine = s.bestXI.slots.slice();
  // the game leaves it alone: sync, a new card, a 강화, a save round trip
  assert.equal(L.syncBestXI(s).changed, false);
  L.addCopy(s, db.cards[0].id);
  s.enh = { [auto[1]]: 1 };
  assert.equal(L.syncBestXI(s).changed, false);
  assert.deepEqual(s.bestXI.slots, mine);
  const back = L.migrate(JSON.parse(JSON.stringify(s)));
  assert.deepEqual([back.bestXI.slots, back.bestXI.manual, back.bestXI.auto], [mine, true, true]);
  // a second copy lets the same card stand twice
  const twin = mine.find((id, i) => i !== 0 && db.byId[id].pos === f.slots[0].pos);
  if (twin) {
    s.copies[twin] = 2;
    assert.ok(L.bestXISwapList(s, 0).some((c) => c.id === twin), 'two copies: offered for a second slot');
    s.copies[twin] = 1;
  }
  // 자동 편성 puts the automatic lineup back
  const res = L.resetBestXIAuto(s);
  assert.equal(res.ok, true);
  assert.deepEqual(s.bestXI.slots, L.autoBestXISlots(s, '321'));
  assert.equal(s.bestXI.manual, undefined);
  // a formation change ends a hand-set lineup too
  L.swapBestXI(s, 0, L.bestXISwapList(s, 0)[0].id);
  assert.equal(s.bestXI.manual, true);
  assert.equal(L.setAutoBestXIFormation(s, '231').ok, true);
  assert.deepEqual([s.bestXI.formation, s.bestXI.manual], ['231', undefined]);
  assert.deepEqual(s.bestXI.slots, L.autoBestXISlots(s, '231'));
  // a card of the hand-set lineup leaves the 도감: back to the automatic one
  const p2 = L.bestXISwapList(s, 0)[0];
  L.swapBestXI(s, 0, p2.id);
  assert.equal(s.bestXI.manual, true);
  delete s.copies[p2.id];
  {
    const c2 = db.byId[p2.id];
    s.owned[c2.squad] &= ~(1 << Number(p2.id.slice(p2.id.lastIndexOf('-') + 1)));
    assert.equal(L.isOwned(s, p2.id), false);
    assert.equal(L.syncBestXI(s).changed, true);
    assert.equal(s.bestXI.manual, undefined);
    assert.ok(!s.bestXI.slots.includes(p2.id));
    assert.deepEqual(s.bestXI.slots, L.autoBestXISlots(s, '231'));
  }
  // nothing before the first draft
  assert.equal(L.swapBestXI(L.newSave(), 0, db.cards[0].id).ok, false);
  assert.deepEqual(L.resetBestXIAuto(L.newSave()), { ok: false, before: 0, after: 0 });
});

test('자동 베스트 VII: the strongest lineup of the 도감, a card id once per copy with its stars on one slot, kept there by syncBestXI', () => {
  const s0 = L.newSave();
  assert.deepEqual(L.syncBestXI(s0), { changed: false, before: 0, after: 0 });
  assert.equal(L.autoBestXISlots(s0, '321'), null, 'an empty 도감 fills nothing');
  assert.equal(L.autoBestXISlots(s0, 'nope'), null);
  const count = (arr, id) => arr.filter((x) => x === id).length;

  // slotStars / autoXIStats: the first slot with a card id carries its stars, a repeat is a plain copy
  const st0 = L.newSave();
  for (const c of db.cards) L.addCopy(st0, c.id);
  st0.enh = { 'SY02-1': 2 };
  assert.deepEqual(L.slotStars(st0, TEAM_REPEAT_321), TEAM_REPEAT_321.map((id, i) => (id === 'SY02-1' && TEAM_REPEAT_321.indexOf(id) === i ? 2 : 0)));
  assert.deepEqual(L.slotStars(st0, [null, 'zz', 'SY02-1']), [0, 0, 2]);
  const plainAvg = L.teamStats('321', TEAM_REPEAT_321).avg;
  assert.ok(Math.abs(L.autoXIStats(st0, '321', TEAM_REPEAT_321).avg - (plainAvg + (2 * starGain('SY02-1')) / 7)) < 1e-9, 'the stars count once');
  assert.ok(Math.abs(L.bestXIStats(st0, '321', TEAM_REPEAT_321).avg - (plainAvg + (4 * starGain('SY02-1')) / 7)) < 1e-9, 'the older rule: in both slots');

  // a 도감 with one copy of every card: 7 different ids, each of its slot's position, a local best
  const all = L.newSave();
  for (const c of db.cards) L.addCopy(all, c.id);
  for (const fid of D.FORMATION_IDS) {
    const f = D.FORMATIONS[fid];
    const slots = L.autoBestXISlots(all, fid);
    assert.equal(slots.length, 7);
    assert.equal(new Set(slots).size, 7, `${fid}: one copy each, no card twice`);
    slots.forEach((id, i) => assert.equal(db.byId[id].pos, f.slots[i].pos));
    assert.deepEqual(L.autoBestXISlots(all, fid), slots, 'the same 도감 gives the same lineup');
    const used = new Set();
    const plain = f.slots.map((sl) => {
      const c = db.cards.filter((x) => x.pos === sl.pos && !used.has(x.id)).sort((a, b) => b.ovr - a.ovr)[0];
      used.add(c.id);
      return c.id;
    });
    const base = L.autoXIStats(all, fid, slots).rating;
    assert.ok(base >= L.autoXIStats(all, fid, plain).rating);
    for (let i = 0; i < 7; i++) {
      for (const c of db.cards) {
        if (c.pos !== f.slots[i].pos || slots.includes(c.id)) continue;
        const t = slots.slice();
        t[i] = c.id;
        assert.ok(L.autoXIStats(all, fid, t).rating <= base);
      }
    }
  }

  // the user's case: the ★1 card stood in two slots with one copy -> one slot; sync marks the lineup automatic
  const mfs = db.cards.filter((c) => c.pos === 'MF').sort((a, b) => b.ovr - a.ovr);
  const top = mfs[0];
  all.enh = { [top.id]: 1 };
  const f321 = D.FORMATIONS['321'];
  const auto = L.autoBestXISlots(all, '321');
  const dup = auto.slice();
  f321.slots.forEach((sl, i) => { if (sl.pos === 'MF') dup[i] = top.id; });
  all.bestXI = { formation: '321', slots: dup.slice(), at: 5 };
  assert.equal(L.bestXIView(all).auto, undefined);
  const r = L.syncBestXI(all);
  assert.equal(r.changed, true);
  assert.equal(r.before, L.bestXIStats(all, '321', dup).rating, 'before: the lineup as it was shown');
  assert.deepEqual(all.bestXI, { formation: '321', slots: auto, at: 5, auto: true }, 'formation and at stay; marked automatic');
  assert.equal(count(all.bestXI.slots, top.id), 1, 'one copy: one slot');
  assert.equal(L.bestXIView(all).auto, true);
  assert.deepEqual(L.bestXIView(all).stats, L.autoXIStats(all, '321', auto));
  assert.equal(r.after, L.bestXIView(all).stats.rating);
  assert.deepEqual(L.syncBestXI(all), { changed: false, before: r.after, after: r.after });

  // "일반 사본도 넣기": with a second copy the plain copy may stand beside the 강화한 card - at its base OVR, without stars
  all.copies[top.id] = 2;
  assert.equal(L.syncBestXI(all).changed, true);
  const two = all.bestXI.slots;
  assert.equal(count(two, top.id), 2, 'the best MF twice: the 강화한 card and its plain copy');
  const stars = L.slotStars(all, two);
  assert.deepEqual(two.map((id, i) => (id === top.id ? stars[i] : null)).filter((x) => x !== null), [1, 0]);
  const others = two.filter((id) => id !== top.id);
  const want = (sum(others.map((id) => card(id).ovr)) + 2 * top.ovr + starGain(top.id)) / 7;
  assert.ok(Math.abs(L.bestXIView(all).stats.avg - want) < 1e-9, 'the star bonus counts once');
  // never more slots than copies
  all.copies[top.id] = 7;
  L.syncBestXI(all);
  assert.equal(count(all.bestXI.slots, top.id), f321.slots.filter((sl) => sl.pos === 'MF').length);
  const dfs = db.cards.filter((c) => c.pos === 'DF').sort((a, b) => b.ovr - a.ovr);
  all.copies[dfs[0].id] = 2;
  L.syncBestXI(all);
  assert.equal(count(all.bestXI.slots, dfs[0].id), 2, 'two copies of the best DF: two of the three DF slots');
  assert.equal(count(all.bestXI.slots, dfs[1].id), 1);
  // the share text names the plain copy without stars
  const txt = L.shareBestXIText(all);
  assert.ok(txt.includes(`${top.name} ${top.ovr + starGain(top.id)} ★1`) && txt.includes(`${top.name} ${top.ovr}${top.mom ? ' (' : ''}`));
  assert.equal((txt.match(/★1/g) || []).length, 1, 'one starred slot');
  all.copies[top.id] = 1; all.copies[dfs[0].id] = 1;
  L.syncBestXI(all);

  // 강화 changes the lineup at once: stars on a weaker card lift it in
  const weak = mfs[mfs.length - 1];
  assert.ok(!all.bestXI.slots.includes(weak.id));
  all.enh[weak.id] = L.ENH_MAX;
  if (L.enhancedOvr(all, weak.id) > L.enhancedOvr(all, mfs[2].id)) {
    assert.equal(L.syncBestXI(all).changed, true);
    assert.ok(all.bestXI.slots.includes(weak.id));
  }

  // a first draft of repeated cards: every pick gave a copy, so the lineup stands as drafted
  const few = L.newSave();
  L.startDraft(few, '321', TODAY);
  const pick = { GK: db.cards.find((c) => c.pos === 'GK'), DF: db.cards.find((c) => c.pos === 'DF'), MF: db.cards.find((c) => c.pos === 'MF'), FW: db.cards.find((c) => c.pos === 'FW') };
  const drafted = f321.slots.map((sl) => pick[sl.pos].id);
  few.current.slots = drafted.slice();
  assert.ok(L.finishDraft(few, TODAY));
  few.copies[pick.DF.id] = 3; few.copies[pick.MF.id] = 2;   // as the picks of a real draft leave them
  assert.equal(L.syncBestXI(few).changed, true, 'marked automatic');
  assert.deepEqual(L.bestXIView(few).slots, drafted);
  // copies gone (sold, used for 강화): the card still fills its slots rather than leaving a hole
  few.copies[pick.DF.id] = 1;
  L.syncBestXI(few);
  assert.deepEqual(L.bestXIView(few).slots, drafted);
  // a second DF card comes in: it takes one of the slots
  const df2 = db.cards.find((c) => c.pos === 'DF' && c.id !== pick.DF.id);
  L.addCopy(few, df2.id);
  assert.equal(L.syncBestXI(few).changed, true);
  assert.equal(count(L.bestXIView(few).slots, df2.id), 1);

  // formation: the automatic lineup of the other formation, previewed and applied; refusals
  const now321 = L.bestXIView(all);
  const pv = L.autoBestXIPreview(all, '231');
  assert.equal(pv.ok, true);
  assert.deepEqual(pv.slots, L.autoBestXISlots(all, '231'));
  assert.deepEqual(pv.stats, L.autoXIStats(all, '231', pv.slots));
  assert.equal(L.autoBestXIPreview(all, '321').slots.join(), all.bestXI.slots.join(), 'the formation it has: as it is');
  assert.deepEqual(L.setAutoBestXIFormation(all, '231'), { ok: true, before: now321.stats.rating, after: pv.stats.rating, reason: '' });
  assert.deepEqual(all.bestXI, { formation: '231', slots: pv.slots, at: 5, auto: true });
  assert.equal(L.syncBestXI(all).changed, false);
  assert.deepEqual(L.autoBestXIPreview(all, 'zz'), { ok: false, formation: null, slots: null, stats: null, reason: '없는 포메이션이에요' });
  assert.equal(L.autoBestXIPreview(s0, '231').reason, '베스트 VII 없음 · 드래프트를 먼저 완성하세요');
  // the last goal (117 since 2026-12-20) can be reached under this rule: every card at ★5, copies to spare
  const full = L.newSave();
  for (const c of db.cards) { L.addCopy(full, c.id); full.copies[c.id] = 7; full.enh[c.id] = L.ENH_MAX; }
  const peak = Math.max(...D.FORMATION_IDS.map((fid) => L.autoXIStats(full, fid, L.autoBestXISlots(full, fid)).rating));
  const lastGoal = L.ACHIEVEMENT_DEFS.find((x) => x.id === 'bx119');
  assert.equal(lastGoal.target, 117); assert.equal(lastGoal.text, '베스트 VII 평점 117 달성');
  assert.ok(peak >= lastGoal.target, `the strongest automatic 베스트 VII rates ${peak}`);
  assert.equal(Math.max(...L.ACHIEVEMENT_DEFS.filter((x) => L.BEST_XI_GOAL_IDS.includes(x.id)).map((x) => x.target)), 117, 'no goal above the peak');
  // a synced save round-trips byte for byte, with its mark; a save without the mark gets none
  const stored = JSON.stringify(all);
  assert.equal(JSON.stringify(L.migrate(JSON.parse(stored))), stored);
  assert.equal(L.migrate(JSON.parse(stored)).bestXI.auto, true);
  const old = JSON.parse(stored);
  delete old.bestXI.auto;
  assert.deepEqual(Object.keys(L.migrate(old).bestXI), ['formation', 'slots', 'at']);
});

let failed = 0;
for (const [name, fn] of tests) {
  try {
    await fn();
    console.log(`ok   ${name}`);
  } catch (e) {
    failed += 1;
    console.error(`FAIL ${name}\n${e && e.stack ? e.stack : e}`);
  }
}

if (SIM.drafts) {
  const all = [...SIM.ratings.normal, ...SIM.ratings.charm, ...SIM.ratings.mom];
  console.log(`\nBot drafts: ${SIM.drafts} (200 careers x 15 drafts; formations ${D.FORMATION_IDS.map((f) => D.FORMATIONS[f].name).join(' / ')}; modes normal / charm / MOM ticket)`);
  const lo = Math.min(...all), hi = Math.max(...all);
  console.log('Team rating distribution (all modes):');
  for (let r = lo; r <= hi; r++) {
    const n = all.filter((x) => x === r).length;
    console.log(`  ${String(r).padStart(2)} ${String(n).padStart(5)} ${'#'.repeat(Math.round((n / all.length) * 200))}`);
  }
  for (const mode of ['normal', 'charm', 'mom']) {
    const a = SIM.ratings[mode];
    console.log(`  ${mode.padEnd(6)} n=${a.length}  median ${median(a)}  mean ${mean(a).toFixed(2)}  min ${Math.min(...a)}  max ${Math.max(...a)}`);
  }
  console.log(`  all    n=${all.length}  median ${median(all)}  mean ${mean(all).toFixed(2)}  (2 of 3 bot drafts use a charm or a MOM ticket)`);
  const medPlain = median(SIM.ratings.normal);
  console.log(`  plain drafts (no charm / ticket): median ${medPlain} vs SPEC 3.8 target 80-83`
    + ` (card pool mean ${POOL_MEAN.toFixed(2)}; the target was set for a pool mean of 78.0)`);
  if (medPlain < 80 || medPlain > 83) {
    console.log(`  NOTE: the plain-draft median ${medPlain} is outside SPEC 3.8's 80-83 with today's data.js tuning;`
      + ` the r82 mission / r86-r90 achievements get ${medPlain > 83 ? 'easier' : 'harder'} (a balance call for the user, not a code bug)`);
  }
  console.log(`  tuning: MOM_BONUS +${D.MOM_BONUS} · OVR_ADJUST ${Object.entries(D.OVR_ADJUST).map(([id, v]) => `${db.personById[id].name} ${v >= 0 ? '+' : ''}${v}`).join(', ') || 'none'}`);
  for (const fid of D.FORMATION_IDS) {
    const a = SIM.byFormation[fid] || [];
    if (a.length) console.log(`  ${D.FORMATIONS[fid].name.padEnd(6)} n=${a.length}  median ${median(a)}  mean ${mean(a).toFixed(2)}`);
  }
  const R = SIM.repeats;
  const p = (n, d) => `${((100 * n) / (d || 1)).toFixed(1)} %`;
  console.log(`Repeats (SPEC 3.6, same card several times allowed): packs offering a card already on the team ${p(R.offeredCard, R.rolls)}`
    + `, a player already on the team in another edition ${p(R.offeredPerson, R.rolls)} (of ${R.rolls} packs)`);
  console.log(`  finished teams with the same card twice ${p(R.teamsCard, SIM.drafts)}, with a player twice ${p(R.teamsPerson, SIM.drafts)}`
    + `, with a MOM card twice ${p(R.momTwice, SIM.drafts)}; a repeated card new to the 도감 (paid once) in ${R.freshRepeated} drafts`);
  console.log(`Mean coins per draft: ${mean(SIM.coins).toFixed(1)} (target 120-220); with the bonus penalty: ${mean(SIM.coinsWithPk).toFixed(1)}`);
  console.log(`  by draft number in a career: ${SIM.byIndex.map((x) => Math.round(x / 200)).join(' ')}`);
  {
    // spin costs (the user's rule of 2026-12-18, "스핀한번 하는데도 코인들게"): SPIN_COST a spin, rerolls free
    const SP = SIM.spin;
    const allSpent = [...SP.spent.normal, ...SP.spent.broke, ...SP.spent.low];
    const allNet = [...SP.net.normal, ...SP.net.broke, ...SP.net.low];
    const reward = (k) => mean(SP.net[k].map((x, i) => x + SP.spent[k][i]));
    console.log(`Spin costs: ${L.SPIN_COST} coins a spin (MOM-ticket spins too, ${SP.rerolls} rerolls free), a full draft ${7 * L.SPIN_COST}; no spin below ${L.SPIN_COST} coins (never free)`);
    console.log(`  players with coins (n=${SP.spent.normal.length}): reward ${reward('normal').toFixed(1)} - spin cost ${mean(SP.spent.normal).toFixed(1)}`
      + ` = net ${mean(SP.net.normal).toFixed(1)} per draft (the bonus penalty comes on top)`);
    console.log(`  broke before every draft (n=${SP.spent.broke.length}): spin cost ${mean(SP.spent.broke).toFixed(1)}, every draft finished with coins from outside, net ${mean(SP.net.broke).toFixed(1)}`
      + ` · 0-${7 * L.SPIN_COST - 1} coins before every draft (n=${SP.spent.low.length}): spin cost ${mean(SP.spent.low).toFixed(1)}, net ${mean(SP.net.low).toFixed(1)}`);
    console.log(`  all bot drafts: reward ${mean(SIM.coins).toFixed(1)} - spin cost ${mean(allSpent).toFixed(1)} = net ${mean(allNet).toFixed(1)};`
      + ` spins refused for lack of coins ${SP.refused} (each then paid with coins from outside), paid ${SP.paid}`);
  }
  console.log(`Penalties: ${SIM.pk.goals}/${SIM.pk.taken} goals (${((100 * SIM.pk.goals) / SIM.pk.taken).toFixed(1)} %), mean bonus ${(SIM.pk.bonus / SIM.pk.taken).toFixed(1)}`);
  // mission s2 "스타 등급 이상 카드 2장 영입" counts 스타 / 레전드 by the tier bands (it counted OVR >= 85 before)
  const sp = SIM.starPlus;
  const s2 = (a) => `${mean(a).toFixed(2)} per team, 2+ in ${p(a.filter((x) => x >= 2).length, a.length)}`;
  console.log(`Mission s2 (스타+ by tier, ${db.cards.filter((c) => isStarPlus(c)).length} of 84 cards): normal ${s2(sp.normal)} · charm ${s2(sp.charm)} · MOM ticket ${s2(sp.mom)}`);
  const allSp = [...sp.normal, ...sp.charm, ...sp.mom];
  console.log(`  drafts a day to finish it (2 cards in total, bot picks): about ${(2 / Math.max(1e-9, mean(sp.normal))).toFixed(1)} plain drafts (${(2 / Math.max(1e-9, mean(allSp))).toFixed(1)} with the bots' charms / tickets)`);
  // 도감 = the permanent collection: every pick is a copy
  console.log(`도감 after 15 bot drafts: ${mean(SIM.album.distinct).toFixed(1)} distinct cards of 84 (min ${Math.min(...SIM.album.distinct)}, max ${Math.max(...SIM.album.distinct)}), ${mean(SIM.album.copies).toFixed(0)} copies`);
}
if (Object.keys(PACK_MC).length) {
  const pct = (x) => `${(100 * x).toFixed(1)}%`;
  console.log('Card pack odds (packOdds, exact; Monte Carlo of 200,000 drawPack opens in brackets):');
  for (const [, name, price, g] of PACKS) {
    const o = L.packOdds(g);
    const row = (rows, mc) => rows.map((r, i) => (r.p > 0 ? `${r.name} ${pct(r.p)} [${pct(mc[i])}]` : null)).filter(Boolean).join(' · ');
    console.log(`  ${name} (${price}): guaranteed ${row(o.guaranteed, PACK_MC[g].G)}`);
    console.log(`  ${' '.repeat(name.length + String(price).length + 3)}others     ${row(o.others, PACK_MC[g].O)}`);
  }
}

{
  const pct = (x) => `${(100 * x).toFixed(1)}%`;
  console.log(`Odds per card (base / charm / MOM ticket), weighted draw TIER_WEIGHT ${D.TIERS.map((t) => `${t.name} ${D.TIER_WEIGHT[t.id]}`).join(' · ')}:`);
  for (const mode of ['base', 'charm', 'mom']) {
    const real = ODDS.real[mode];
    console.log(`  ${mode.padEnd(5)} ` + L.oddsTable(mode).map((r) => `${r.name} ${r.pct.toFixed(1)}%`).join(' · ')
      + (real ? `   (real spins: ${D.TIERS.map((t) => pct(real[t.id])).join(' · ')})` : ''));
  }
  if (Object.keys(ODDS.perCard).length) {
    console.log('  chance a card is in the pack when its squad comes up: ' + D.TIERS.map((t) => `${t.name} ${pct(ODDS.perCard[t.id])}`).join(' · ')
      + ` (old uniform draw: every card ${pct(4 / 7)})`);
  }
  const uniform = D.TIERS.map((t) => `${t.name} ${pct(db.cards.filter((c) => c.tier === t.id).length / db.cards.length)}`).join(' · ');
  console.log(`  old uniform draw (base): ${uniform}`);
  // SPEC 3.6 quotes the base spin "≈ 루키 62 % · 주전 27 % · 에이스 9.5 % · 스타 1.8 % · 레전드 0.3 %" (2026-12-18, "더 낮게")
  const SPEC_BASE = { rook: 62, reg: 27, ace: 9.5, star: 1.8, leg: 0.3 };
  const off = L.oddsTable('base').filter((r) => Math.abs(r.pct - SPEC_BASE[r.tier]) > 1.5);
  if (off.length) console.log(`  NOTE: base odds ${off.map((r) => `${r.name} ${r.pct}%`).join(', ')} differ from SPEC 3.6's quoted ≈ values by more than 1.5 points (tuning changed?)`);
  const mom = L.oddsTable('mom').slice().sort((a, b) => b.p - a.p).map((r) => r.name);
  const momCardTiers = db.momCardIds.map((id) => D.TIERS.find((t) => t.id === card(id).tier).name);
  console.log(`  MOM ticket order: ${mom.join(' > ')} (its MOM card is always shown; MOM cards are ${momCardTiers.join(', ')})`);
}

if (ENH_REPORT.shares) {
  // 선수 강화 (2026-12-18): what one star costs and how often it lands
  const pct = (x) => `${(100 * x).toFixed(1)}%`;
  console.log(`선수 강화: ${L.ENH_MAX} stars; step n -> n+1 costs ENH_COPIES[n] copies + ENH_COINS[n] coins (1 copy always stays), success ENH_RATE[n]:`);
  for (let n = 0; n < L.ENH_MAX; n++) {
    console.log(`  ★${n} -> ★${n + 1}: ${L.ENH_COPIES[n]} copies + ${L.ENH_COINS[n]} coins, ${pct(L.ENH_RATE[n])} (20,000 tries: ${pct(ENH_REPORT.shares[n])})`
      + `, expected per star ${(L.ENH_COPIES[n] / L.ENH_RATE[n]).toFixed(1)} copies + ${Math.round(L.ENH_COINS[n] / L.ENH_RATE[n])} coins`);
  }
  const copies = L.ENH_COPIES.reduce((a, c, n) => a + c / L.ENH_RATE[n], 0);
  const coins = L.ENH_COINS.reduce((a, c, n) => a + c / L.ENH_RATE[n], 0);
  console.log(`  ★0 -> ★${L.ENH_MAX} on average: ${copies.toFixed(1)} copies + ${Math.round(coins)} coins; OVR a star ${D.TIERS.map((t) => `${t.name} +${L.ENH_OVR_BY_TIER[t.id]}`).join(' · ')}`);
  if (ENH_REPORT.bestXI) console.log(`  베스트 VII (TEAM_REPEAT_321) ${ENH_REPORT.bestXI.base} -> ${ENH_REPORT.bestXI.top} with every card at ★${L.ENH_MAX} (no 99 cap in the 베스트 VII)`);
  if (ENH_REPORT.goals) console.log(`  goals by 강화 alone: a 베스트 VII of ${ENH_REPORT.goals.team} reaches ${ENH_REPORT.goals.top} (${ENH_REPORT.goals.ids.join(', ')} done)`);
}
if (DEC14.peak) {
  // 정점 재조정 (DEC-0014): the goal ladder and the formation change as measured above (its 사본 교환 was
  // removed on 2026-12-19: spare copies are sold in the 거래소)
  const P = DEC14.peak;
  console.log(`정점 재조정 (DEC-0014): 베스트 VII goals ${L.BEST_XI_GOAL_IDS.map((id) => GOAL_TARGET[id]).join(' · ')};`
    + ` the strongest 베스트 VII at ★${L.ENH_MAX} rates ${P.r} (${D.FORMATIONS[P.f].name}: ${P.ids.map((id) => card(id).name).join(' · ')})`);
  console.log(`  goal rewards together: ${GOAL_PAY.coins} coins (85-95) · MOM 티켓 ${GOAL_PAY.mom} · 카드 선택권 ${GOAL_PAY.pick} · 칭호 ${GOAL_PAY.titles.join(', ')}; MOM 티켓 ${priceOf('mom')} coins`);
}
if (DEC14.formation) {
  const F = DEC14.formation;
  console.log(`  formation change on ${F.saves} random 도감s: ${F.ok} previews matched the model (${F.ties} with a tie decided by the team rating), ${F.refused} refused`);
}
for (const p of PENDING_ENH) console.log(`PENDING ${p}`);

console.log(`\nlogic.test.js: ${tests.length - failed}/${tests.length} tests passed`);
if (failed) process.exitCode = 1;

// 화면 흔들림과 번쩍임 (2026-12-22): kept only while it is off
{
  const s = L.newSave ? L.newSave() : L.migrate({});
  assert.ok(!('shake' in s.settings));
  assert.equal(L.setSetting(s, 'shake', false), true); assert.equal(s.settings.shake, false);
  assert.equal(L.migrate(JSON.parse(JSON.stringify(s))).settings.shake, false, 'off stays off after a reload');
  assert.equal(L.setSetting(s, 'shake', true), true); assert.ok(!('shake' in s.settings));
  assert.equal(L.setSetting(s, 'shake', 'no'), false);
  assert.ok(!('shake' in L.migrate({ settings: { shake: 'false' } }).settings), 'only a real false is kept');
}

// 전술과 연습 난이도 (2026-12-23): the plan is kept only while it is not the usual one, so a save of before stays letter by letter as it was; the level
// from its first choice on (2026-12-27: 연습 begins on 쉬움 now, so 보통 is a choice like the others)
{
  const s = L.newSave(1);
  assert.ok(!('plan' in s.settings) && !('level' in s.settings), 'a new save says nothing of them');
  assert.deepEqual([L.settingPlan(s), L.settingLevel(s)], [121, 'easy'], 'an even plan against the easy computer');
  for (const x of [undefined, null, {}, { settings: null }]) assert.deepEqual([L.settingPlan(x), L.settingLevel(x)], [121, 'easy']);
  const old = JSON.stringify(L.migrate(JSON.parse(JSON.stringify(s))));
  assert.ok(L.setSetting(s, 'plan', 190) && L.setSetting(s, 'level', 'hard'));
  const back = L.migrate(JSON.parse(JSON.stringify(s)));
  assert.deepEqual([L.settingPlan(back), L.settingLevel(back)], [190, 'hard'], 'the same after a reload');
  for (const [k, v] of [['plan', -1], ['plan', 243], ['plan', 1.5], ['plan', '7'], ['plan', true], ['level', 'x'], ['level', 1], ['level', '__proto__']]) assert.equal(L.setSetting(s, k, v), false, `${k} ${v}`);
  assert.deepEqual([L.settingPlan(s), L.settingLevel(s)], [190, 'hard']);
  assert.ok(L.setSetting(s, 'plan', 121) && L.setSetting(s, 'level', 'normal'));
  assert.equal(L.migrate(JSON.parse(JSON.stringify(s))).settings.level, 'normal'); delete s.settings.level;
  assert.equal(JSON.stringify(L.migrate(JSON.parse(JSON.stringify(s)))), old, 'back to the usual ones: nothing is left of them');
  for (const bad of [{ plan: '190', level: 'boss' }, { plan: 999, level: {} }, { plan: null, level: null }]) { const m = L.migrate({ settings: bad }); assert.ok(!('plan' in m.settings) && !('level' in m.settings)); }
}
