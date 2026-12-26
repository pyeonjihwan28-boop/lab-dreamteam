// node tests/season.test.js - the 레전드 시즌 (league.js, league-data.js SEASON; 2026-12-22): Korean months whatever clock
// zone the device has, one soft reset above the 레전드 line, ranks and 칭호 kept, nothing lost by staying away or by a
// clock that is wrong for a moment.
process.env.TZ = process.env.SEASON_TZ || 'America/New_York';

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import * as L from '../game/logic.js';
import * as G from '../game/league.js';
import * as T from '../game/league-data.js';
import * as P from '../game/profile.js';

const tests = [];
const test = (name, fn) => tests.push([name, fn]);
const clone = (x) => JSON.parse(JSON.stringify(x));
const LINE = T.LEAGUES[4].min;
/** The number of a month. */
const no = (y, m) => y * 12 + m - 1;
/** A moment by the Korean clock. */
const kst = (y, m, d, h = 12, min = 0) => new Date(Date.UTC(y, m - 1, d, h - 9, min));
const rng = (seed) => () => { seed = (seed + 0x6d2b79f5) >>> 0; let t = seed; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

/** A player in the 레전드 리그 with a 베스트 VII and `over` 트로피 above the line. */
function legend(over = 0) {
  const s = L.newSave();
  s.bestXI = { formation: '321', slots: ['KL04-1', 'SY02-0', 'KH01-1', 'SY02-1', 'SY03-1', 'SYB-1', 'KH01-2'], at: 1, auto: true };
  for (const id of s.bestXI.slots) { L.addCopy(s, id); s.enh[id] = 4; }
  s.coins = 5e8;
  Object.assign(s.league, { lv: 5, peak: 5, tr: LINE + over });
  return s;
}
const play = (s, now, r = rng(1), id = 's9') => { let x = G.playStadium(s, G.BESTXI_AT, id, r, now); if (x.shootout) x = G.autoShootout(s, r, now); assert.equal(x.ok, true, x.reason); return x; };
/** `n` matches at that moment (the day's limit is not what is tested here); at the small stadium the 트로피 hardly move. */
function month(s, now, n = T.SEASON.least, id = 's9', r = rng(now.getTime() % 1e6)) {
  let x = null;
  for (let k = 0; k < n; k++) { delete s.league.bxd; x = play(s, now, r, id); }
  return x;
}
const over = (s) => s.league.tr - LINE;
const half = (tr) => LINE + Math.floor((tr - LINE) / 2);

test('a season is a Korean month, wherever the device is; January 2027 is the first', () => {
  assert.equal(G.seasonNo(kst(2027, 1, 31, 23, 59)), no(2027, 1));
  assert.equal(G.seasonNo(kst(2027, 2, 1, 0, 0)), no(2027, 2));
  assert.equal(G.seasonNo(kst(2027, 12, 31, 23, 59)), no(2027, 12));
  assert.equal(G.seasonNo(kst(2028, 1, 1, 0, 0)), no(2028, 1));
  assert.equal(G.seasonNo(kst(2026, 12, 23)), no(2027, 1), 'what is played before January counts for January');
  assert.deepEqual([G.seasonName(no(2027, 1)), G.seasonName(no(2027, 12), true)], ['1월 시즌', '2027년 12월']);
  const i = G.seasonInfo(legend(), kst(2027, 2, 27, 23));
  assert.deepEqual([i.name, i.end, i.msLeft], ['2월 시즌', '2월 28일', 25 * 3600000]);
  assert.equal(G.seasonInfo(legend(), kst(2028, 2, 10)).end, '2월 29일');
  if (!process.env.SEASON_TZ) for (const tz of ['Asia/Seoul', 'Pacific/Kiritimati', 'UTC']) execFileSync(process.execPath, [fileURLToPath(import.meta.url)], { env: { ...process.env, SEASON_TZ: tz } });
});

test('only a player in the 레전드 리그 has one; the rank follows the most 트로피 above the line, from the 15th match of the month on', () => {
  const s = L.newSave();
  assert.equal(G.seasonInfo(s, kst(2027, 1, 5)), null);
  assert.equal(s.league.sn, undefined, 'nothing is written for the other leagues');
  assert.deepEqual(T.SEASON.ranks.map((r) => [r.name, r.min]), [['브론즈', 0], ['실버', 250000], ['골드', 600000], ['다이아', 1100000], ['챔피언', 1750000]]);
  assert.deepEqual([0, 249999, 250000, 600000, 1100000, 1750000, 45000000].map((n) => G.seasonRank(n).name), ['브론즈', '브론즈', '실버', '골드', '다이아', '챔피언', '챔피언']);
  assert.equal(T.SEASON.least, 15, 'fifteen matches: one day of 베스트 VII matches until 2026-12-26, when the owner raised that day to fifty and said nothing of the season');
  const p = legend(249500), at = kst(2027, 1, 5);
  let i = G.seasonInfo(p, at);
  assert.deepEqual([i.rank.name, i.next.name, i.toNext, i.played, i.more], ['브론즈', '실버', 500, false, 15]);
  for (let k = 0; k < 14; k++) assert.equal(month(p, at, 1, 's1', rng(k)).season, null, 'nothing is told while the month does not count yet');
  assert.deepEqual([G.seasonInfo(p, at).more, L.titlesOf(p).length, G.seasonDue(p)], [1, 0, 0]);
  const r = rng(3);
  let up = month(p, at, 1, 's9', r);
  assert.equal(up.season !== null, true, 'the 15th match tells where the player stands');
  for (let k = 0; k < 15 && up.season?.name !== '실버'; k++) up = month(p, at, 1, 's9', r);
  assert.deepEqual([up.season.name, up.result], ['실버', 'W'], 'and the match that reached 실버 says so');
  // a defeat never takes the rank back
  p.league.tr = LINE + 5;
  i = G.seasonInfo(p, kst(2027, 1, 6));
  assert.deepEqual([i.rank.name, i.played, i.more], ['실버', true, 0]);
  assert.ok(p.league.sn.top >= 250000);
});

test('the soft reset: half of what stands above the line stays, once; under the line nothing moves; nothing else is touched', () => {
  const s = legend(900000);
  month(s, kst(2027, 1, 31, 23, 50));
  const jan = s.league.tr, top = s.league.sn.top;
  const before = clone(s);
  assert.equal(G.syncSeason(s, kst(2027, 1, 31, 23, 59)), null, 'not before midnight');
  assert.deepEqual(s, before);
  const c = G.syncSeason(s, kst(2027, 2, 1, 0, 0));
  assert.deepEqual([c.name, c.rank.name, c.top, c.cut], ['1월 시즌', '골드', top, jan - half(jan)]);
  assert.equal(G.seasonEndText(c), '1월 시즌 끝 · 골드 · 넘은 트로피는 절반으로');
  assert.equal(s.league.tr, half(jan));
  assert.deepEqual([s.league.lv, s.league.peak], [5, 5]);
  for (const k of ['coins', 'copies', 'enh', 'owned', 'titles', 'ach', 'inv', 'history']) assert.deepEqual(s[k], before[k], k);
  assert.equal(G.syncSeason(s, kst(2027, 2, 1, 0, 1)), null, 'once');
  assert.deepEqual(s.league.sn, { s: no(2027, 2), n: 0, top: 0, best: 3, log: [{ s: no(2027, 1), r: 3, top }], u: { s: no(2027, 1), n: 15, top, cut: c.cut } });
  assert.deepEqual(G.seasonLog(s), [{ no: no(2027, 1), name: '2027년 1월', rank: '골드', top }]);
  assert.equal(G.seasonInfo(s, kst(2027, 2, 3)).record, top, 'the best season of one\'s own');
  // under the line (the 80 % buffer) or a league lower: the number stays, and nothing is said of a half
  for (const [tr, lv] of [[LINE - 25000, 5], [LINE, 5], [LINE - 300000, 4]]) {
    const u = legend(0); month(u, kst(2027, 1, 20), 15, 's1'); u.league.tr = tr; u.league.lv = lv;
    const e = G.syncSeason(u, kst(2027, 2, 3));
    assert.deepEqual([u.league.tr, u.league.lv, G.seasonEndText(e)], [tr, lv, '1월 시즌 끝 · 브론즈']);
  }
});

test('the first match of a new month is booked after the reset, so none of its 트로피 are halved, and its result tells of the end', () => {
  const s = legend(500000);
  const r = rng(11);
  month(s, kst(2027, 1, 30));
  const jan = s.league.tr;
  const x = play(s, kst(2027, 2, 2), r);
  assert.equal(x.before.trophies, half(jan));
  assert.equal(s.league.tr, x.before.trophies + x.trophies);
  assert.deepEqual([s.league.sn.n, s.league.sn.s], [1, no(2027, 2)]);
  assert.deepEqual([x.seasonEnd.name, x.seasonEnd.rank.name], ['1월 시즌', '실버']);
  assert.equal(play(s, kst(2027, 2, 2), r).seasonEnd, null, 'told once');
  // a tournament round and a waiting shootout close it too
  const u = legend(500000);
  month(u, kst(2027, 1, 30));
  assert.equal(G.startCup(u, G.BESTXI_AT, 't4', r, kst(2027, 1, 31, 23, 50)).ok, true);
  const had = u.league.tr;
  let y = G.playCupRound(u, r, kst(2027, 2, 1, 0, 5));
  if (y.shootout) y = G.autoShootout(u, r, kst(2027, 2, 1, 0, 5));
  assert.equal(u.league.tr, half(had) + y.trophies);
  assert.equal(y.seasonEnd.name, '1월 시즌');
});

test('staying away, or only looking in: a month with fewer than 15 matches counts for nothing and costs nothing; coming back after months costs one reset', () => {
  const s = legend(1000000);
  month(s, kst(2027, 1, 10));
  const jan = s.league.tr;
  const c = G.syncSeason(s, kst(2027, 6, 15));
  assert.equal(c.name, '1월 시즌');
  assert.equal(s.league.tr, half(jan), 'five months later: halved once');
  assert.deepEqual([s.league.sn.log.length, s.league.sn.s], [1, no(2027, 6)]);
  // a month in which nothing was played ends without a trace, and so does one with 14 matches
  const tr = s.league.tr;
  assert.equal(G.syncSeason(s, kst(2027, 7, 2)), null);
  assert.deepEqual([s.league.tr, s.league.sn.log.length, s.league.sn.s], [tr, 1, no(2027, 7)]);
  month(s, kst(2027, 7, 3), 14);
  const july = s.league.tr;
  assert.equal(G.syncSeason(s, kst(2027, 8, 1)), null);
  assert.deepEqual([s.league.tr, s.league.sn.log.length, s.league.sn.n, s.league.sn.top], [july, 1, 0, 0]);
  // somebody who was in the 레전드 리그 before the seasons came and only looks on: nothing at all
  const q = legend(250000);
  assert.equal(G.syncSeason(q, kst(2027, 8, 1)), null);
  assert.deepEqual([q.league.tr, q.league.sn], [LINE + 250000, undefined]);
});

test('a clock that is wrong for a moment costs nothing', () => {
  // an empty battery: the PC starts in 2020 until the network sets it, every morning of May
  const s = legend(1500000);
  month(s, kst(2027, 5, 3));
  for (let d = 4; d <= 9; d++) {
    const was = clone(s.league);
    assert.equal(G.syncSeason(s, kst(2020, 1, 1, 9)), null);
    assert.equal(G.syncSeason(s, kst(2027, 5, d, 9)), null);
    assert.deepEqual(s.league, was, 'as if nothing had been');
    // even a match played before the clock is right counts for May
    delete s.league.bxd;
    play(s, d % 2 ? kst(2020, 1, 1, 10) : kst(2027, 5, d, 10), rng(d));
    assert.equal(s.league.sn.s, no(2027, 5));
  }
  let tr = s.league.tr;
  let c = G.syncSeason(s, kst(2027, 6, 1));
  assert.deepEqual([c.name, s.league.tr, s.league.sn.log.length], ['5월 시즌', half(tr), 1], 'May ends once, with its own rank');

  // months ahead for a moment, or for an evening: the close it made is taken back
  for (const [ahead, n] of [[kst(2027, 9, 1), 0], [kst(2027, 6, 2), 5], [kst(2031, 5, 5), 40]]) {
    const u = legend(1500000);
    month(u, kst(2027, 5, 3));
    const may = clone(u.league);
    assert.equal(G.syncSeason(u, ahead).name, '5월 시즌');
    assert.equal(u.league.tr, half(may.tr));
    if (n) month(u, ahead, n);
    const won = u.league.tr - half(may.tr);
    G.syncSeason(u, kst(2027, 5, 4));
    assert.deepEqual([u.league.tr, u.league.sn.s, u.league.sn.n, u.league.sn.log.length], [may.tr + won, no(2027, 5), 15 + n, 0], `${n} matches while it was ahead`);
    assert.ok(u.league.sn.top >= may.sn.top);
    tr = u.league.tr;
    c = G.syncSeason(u, kst(2027, 6, 1));
    assert.deepEqual([c.name, u.league.tr], ['5월 시즌', half(tr)], 'and May is halved once, at its real end');
  }

  // a month back for a moment, in a month that counts already: nothing moves
  const b = legend(1500000);
  month(b, kst(2027, 5, 3));
  G.syncSeason(b, kst(2027, 6, 1));
  month(b, kst(2027, 6, 2), 20);
  const june = clone(b.league);
  for (let k = 0; k < 5; k++) { G.syncSeason(b, kst(2027, 5, 31)); G.syncSeason(b, kst(2027, 6, 3)); }
  assert.deepEqual(b.league, june);
  // and to and fro over a month's end wins nothing: never more than before, never a second half
  const w = legend(1500000);
  month(w, kst(2027, 5, 30));
  const full = w.league.tr;
  for (let k = 0; k < 6; k++) { G.syncSeason(w, kst(2027, 6, 1)); assert.equal(w.league.tr, half(full)); G.syncSeason(w, kst(2027, 5, 31)); assert.equal(w.league.tr, full); }
  // a clock far ahead for so long that a season began there (nothing left to take back) is put right without a loss
  const f = legend(500000);
  month(f, kst(2031, 5, 5));
  tr = f.league.tr;
  assert.equal(G.syncSeason(f, kst(2027, 2, 3)), null);
  assert.deepEqual([f.league.tr, f.league.sn.s, f.league.sn.n], [tr, no(2027, 2), 0]);
});

test('칭호: from 골드 on a rank leaves its 칭호 for good; a season never takes one away', () => {
  const s = legend(650000);
  assert.deepEqual(L.titlesOf(s), []);
  month(s, kst(2027, 1, 10));
  assert.deepEqual(L.titlesOf(s), ['골드 시즌 감독']);
  assert.equal(L.titleOf(s), '골드 시즌 감독');
  assert.deepEqual(L.titleList(s).filter((x) => /시즌/.test(x.name)).map((x) => [x.name, x.how, x.have]), [
    ['골드 시즌 감독', '레전드 시즌 · 골드 달성', true], ['다이아 시즌 감독', '레전드 시즌 · 다이아 달성', false], ['챔피언 시즌 감독', '레전드 시즌 · 챔피언 달성', false]]);
  G.syncSeason(s, kst(2027, 2, 1));
  s.league.tr = LINE; s.league.lv = 4;
  assert.deepEqual(L.titlesOf(L.migrate(clone(s))), ['골드 시즌 감독'], 'kept through the reset, a relegation and a reload');
  assert.equal(L.setTitle(s, '챔피언 시즌 감독').ok, false);
});

test('the season in the save: kept byte for byte, junk dropped, the log capped; the rank survives an older build', () => {
  const s = legend(650000);
  month(s, kst(2027, 1, 10));
  G.syncSeason(s, kst(2027, 2, 1));
  month(s, kst(2027, 2, 2), 3);
  const m = L.migrate(clone(s));
  assert.equal(JSON.stringify(m.league), JSON.stringify(s.league));
  // an older build drops the season (and the mark of the lines); the save's note brings the rank back, so its 칭호 stays
  const old = clone(s); delete old.league.sn; delete old.league.ln;
  assert.deepEqual([L.titlesOf(L.migrate(old)), L.migrate(old).league.sn], [['골드 시즌 감독'], { s: T.SEASON.first, n: 0, top: 0, best: 3, log: [] }]);
  const at = (sn) => { const x = { ...clone(s), league: { ...clone(s.league), sn } }; x.social.noticeSeen = []; return L.migrate(x).league.sn; };
  for (const junk of [null, 5, 'x', [], {}, { s: -1 }, { s: 12 }, { s: 'NaN' }]) assert.equal(at(junk), undefined, JSON.stringify(junk));
  assert.deepEqual(at({ s: 24330, n: -4, top: 'q', best: 99, log: [null, { s: 24329, r: 9, top: 5 }, { s: 3, r: 1 }, { s: 24328, r: 0 }], u: { s: 24331, cut: 9 } }), { s: 24330, n: 0, top: 0, best: 5, log: [{ s: 24329, r: 5, top: 5 }] });
  assert.deepEqual(at({ s: 24330, n: 1, top: 1, best: 1, log: [], u: { s: 24329, n: 'x', top: 7, cut: -5 } }).u, { s: 24329, n: 0, top: 7, cut: 0 });
  assert.equal(at({ s: 24400, n: 1, top: 1, best: 1, log: Array.from({ length: 60 }, (_, i) => ({ s: 24399 - i, r: 1, top: 1 })) }).log.length, T.SEASON_LOG_MAX);
  // more than two years of seasons: the newest are kept
  const y = legend(0);
  for (let k = 0; k < 30; k++) month(y, new Date(Date.UTC(2027, k, 15)), 15, 's1');
  assert.equal(y.league.sn.log.length, T.SEASON_LOG_MAX);
  assert.equal(y.league.sn.log[0].s, no(2027, 1) + 28);
  for (const bad of [null, undefined, {}, { league: 5 }, { league: { sn: 5 } }]) { assert.equal(G.syncSeason(bad, kst(2027, 3, 1)), null); assert.equal(G.seasonInfo(bad, kst(2027, 3, 1)), null); assert.deepEqual(G.seasonLog(bad), []); assert.equal(G.seasonDue(bad), 0); }
});

test('순위표: somebody who has not opened the game since the season ended is shown as the game will show them', () => {
  const s = legend(1000000);
  month(s, kst(2027, 1, 20));
  const doc = clone(P.buildProfile(s, 'acct-a', kst(2027, 1, 20).getTime()));
  const seen = (now) => P.readProfile(doc, 'acct-a', undefined, now.getTime()).trophies;
  assert.equal(seen(kst(2027, 1, 31, 23)), s.league.tr);
  assert.equal(seen(kst(2027, 2, 1)), half(s.league.tr));
  assert.equal(seen(kst(2027, 7, 1)), half(s.league.tr), 'once, however long they are away');
  G.syncSeason(s, kst(2027, 7, 1));
  assert.equal(s.league.tr, seen(kst(2027, 7, 1)));
  assert.equal(P.buildProfile(s, 'acct-a').s, 0, 'nothing is due until the next month counts');
  const idle = legend(1000000);
  month(idle, kst(2027, 1, 20), 14);
  assert.equal(P.buildProfile(idle, 'acct-b').s, 0, 'nor for a month with 14 matches');
  assert.equal(over(idle) > 950000, true);
});

let pass = 0;
for (const [name, fn] of tests) {
  try { await fn(); pass += 1; } catch (err) { console.error(`FAIL ${name}\n`, err); }
}
console.log(`season.test.js: ${pass}/${tests.length} tests passed`);
process.exit(pass === tests.length ? 0 : 1);
