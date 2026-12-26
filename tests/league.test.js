// node tests/league.test.js - game/league.js + league-data.js: the 경기장 리그 (SPEC 3.19, DEC-0016).
// The user's coin / trophy amounts pinned, league movement, the one-출전-per-draft rule, locks, the free
// floor, specials by date, tournaments (offers, 갱신, rounds, prizes), migrate, and bot careers (printed).
process.env.TZ = 'Asia/Seoul';

import assert from 'node:assert/strict';
import './league-legacy.js'; // before the game's modules: this file's fixtures are pairings and amounts of the first tables
import './coin-legacy.js'; // before the game's modules: this file's amounts of coins are the first ones (COIN_SCALE 1)
import * as D from '../game/data.js';
import * as L from '../game/logic.js';
import * as G from '../game/league.js';
import * as T from '../game/league-data.js';
import * as S from '../game/sim.js';
import * as P from '../game/profile.js';

const db = D.buildDB();
const tests = [];
const test = (name, fn) => tests.push([name, fn]);
const day = (y, m, d, h = 10, min = 0) => new Date(y, m - 1, d, h, min);
const clone = (x) => JSON.parse(JSON.stringify(x));
const NOW = day(2026, 12, 19);

const TEAM_KH01 = ['KH01-0', 'KH01-1', 'KH01-4', 'KH01-3', 'KH01-5', 'KH01-6', 'KH01-2'];   // one squad: chem 100
const TEAM_KL = ['KLB-0', 'KLB-1', 'KLB-2', 'KLB-3', 'KLB-4', 'KLB-5', 'KLB-6'];

/** A finished draft of `ids` in formation 3-2-1 (cards must fit: positions are checked by finishDraft only for ids). */
function finish(save, ids, now) {
  const f = D.FORMATIONS['321'];
  // put each card on a slot of its position
  const slots = Array(7).fill(null);
  const left = ids.slice();
  f.slots.forEach((s, i) => {
    const k = left.findIndex((id) => db.byId[id].pos === s.pos);
    if (k >= 0) slots[i] = left.splice(k, 1)[0];
  });
  for (let i = 0; i < 7; i++) if (!slots[i]) slots[i] = left.shift();
  L.startDraft(save, '321', now);
  save.current.slots = slots;
  const res = L.finishDraft(save, now);
  assert.ok(res, 'finishDraft');
  L.clearResult(save);
  return res;
}
/** A lab's 기본 squad arranged for 3-2-1, whatever its positions (FW/MF may differ per lab). */
function squadIds(squadId) {
  return db.squadById[squadId].cardIds.slice();
}
let clock = NOW.getTime();
const tick = () => new Date(clock += 60000);
/** rng returning a fixed first value (the match seed), then a stream. */
const seeded = (n) => D.mulberry32(n);

// A knockout match that is level waits for the player's shootout (2026-12-20). The tests that are about
// something else play it to the end with random aims from the same rng.
const playCup = (save, rng, now) => { const r = G.playCupRound(save, rng, now); return r.ok && r.shootout ? G.autoShootout(save, rng, now) : r; };
const playSt = (save, at, id, rng, now) => { const r = G.playStadium(save, at, id, rng, now); return r.ok && r.shootout ? G.autoShootout(save, rng, now) : r; };

/** Finds a seed whose stadium match ends in `want` for this save/team/stadium (does not change `save`). */
function seedFor(save, at, id, want, now = NOW) {
  for (let s = 1; s < 4000; s++) {
    const copy = clone(save);
    const r = playSt(copy, at, id, seeded(s), now);
    if (r.ok && r.result === want) return s;
  }
  throw new Error(`no seed for ${want} at ${id}`);
}

// ---------------------------------------------------------------------------

test('the user\'s amounts (2026-12-19, "코인 량은 저거랑 똑같게") are pinned', () => {
  assert.deepEqual(T.STADIUMS.map((s) => [s.lv, s.fee, s.coins, s.trophies]), [
    [1, 25, 50, 50], [1, 250, 500, 500], [2, 1000, 2000, 2000], [2, 2000, 4000, 4000], [3, 4000, 8000, 8000],
    [3, 8000, 16000, 16000], [4, 16000, 32000, 32000], [4, 25000, 50000, 50000], [5, 32000, 64000, 64000],
  ]);
  assert.deepEqual(T.SPECIALS.map((s) => [s.lv, s.fee, s.coins, s.trophies]), [
    [4, 10000, 20000, 20000], [4, 10000, 20000, 20000], [5, 26000, 52000, 52000], [5, 30000, 0, 90000],
  ]);
  assert.deepEqual(T.CUPS.slice(0, 4).map((c) => [c.fee, ...c.miles]), [
    [100, 50, 75, 150], [2500, 1250, 1875, 3750], [10000, 5000, 7500, 15000], [100000, 50000, 75000, 150000],
  ]);
  assert.deepEqual(T.CUPS.slice(4).map((c) => c.miles), [[75000, 100000, 225000], [100000, 125000, 250000]]);
  assert.deepEqual(T.LEAGUES.map((l) => l.name), ['루키 리그', '주전 리그', '에이스 리그', '스타 리그', '레전드 리그']);
  for (const s of [...T.STADIUMS, ...T.SPECIALS]) if (s.coins) assert.equal(s.coins, 2 * s.fee, `${s.id}: the prize is twice the fee`);
  // every id unique, every stadium of a league that exists
  const ids = [...T.STADIUMS, ...T.SPECIALS, ...T.CUPS].map((x) => x.id);
  assert.equal(new Set(ids).size, ids.length);
});

test('트로피 from a gift reach their leagues at once (promoteNow, 2026-12-21)', () => {
  const s = L.newSave();
  assert.equal(G.promoteNow(s), 0, 'nothing to gain at 0');
  const mid = T.LEAGUES[2].min;   // the third league's line
  s.league.tr = mid;
  assert.equal(G.promoteNow(s), 2);
  const i = G.leagueInfo(s);
  assert.deepEqual([i.lv, i.trophies, i.peak, i.shield], [3, mid, 3, T.PROMO_SHIELD]);
  assert.equal(G.promoteNow(s), 0, 'once');
  // a league that the count no longer reaches is not taken away here
  s.league.tr = 0;
  assert.equal(G.promoteNow(s), 0);
  assert.equal(G.leagueInfo(s).lv, 3);
  assert.equal(G.promoteNow(null), 0);
});

test('newSave starts in the 루키 리그 with 0 트로피; leagueInfo', () => {
  const s = L.newSave();
  assert.deepEqual(s.league, T.newLeague());
  const info = G.leagueInfo(s);
  assert.equal(info.lv, 1);
  assert.equal(info.name, '루키 리그');
  assert.equal(info.trophies, 0);
  assert.deepEqual(info.next, { lv: 2, name: '주전 리그', min: 1000 });
  assert.equal(info.toNext, 1000);
  assert.equal(info.relegAt, null);
  assert.equal(info.progress, 0);
  s.league.lv = 5; s.league.tr = 300000;
  const top = G.leagueInfo(s);
  assert.equal(top.next, null);
  assert.equal(top.toNext, 0);
  assert.equal(top.progress, 1);
  assert.equal(top.relegAt, 200000);
  assert.equal(G.relegationLine(2), 800);
});

test('one 출전 per finished draft: only teams in the history play, once', () => {
  const s = L.newSave();
  assert.equal(G.openTeam(s), null);
  assert.deepEqual(playSt(s, 123, 's1', seeded(1), NOW), { ok: false, reason: '출전할 팀이 없어요. 드래프트를 먼저 마쳐 주세요' });
  const res = finish(s, TEAM_KH01, tick());
  const t = G.openTeam(s);
  assert.equal(t.at, res.at);
  assert.equal(t.used, false);
  assert.equal(G.openTeamCount(s), 1);
  const coins = s.coins;
  const r = playSt(s, res.at, 's1', seeded(7), NOW);
  assert.equal(r.ok, true);
  assert.equal(s.coins, coins + r.coins);
  assert.equal(G.openTeam(s), null);
  assert.deepEqual(playSt(s, res.at, 's1', seeded(8), NOW), { ok: false, reason: '이 팀은 이미 출전했어요' });
  assert.equal(G.startCup(s, res.at, 't1', seeded(8), NOW).reason, '이 팀은 이미 출전했어요');
  assert.deepEqual(s.league.used, [res.at]);
  assert.equal(s.league.stat.p, 1);
});

test('win = prize coins + trophies, draw = the fee back, loss = the fee and that many trophies', () => {
  const base = L.newSave();
  // TEAM_KL (경기력 82) meets 운동장 B (전력 82) level: since 2026-12-20 ("경기 별 기복이 거의 없게") a stronger team
  // such as TEAM_KH01 no longer draws or loses there, so the three results need an even pairing.
  const res = finish(base, TEAM_KL, tick());
  base.coins = 1000;
  base.league.tr = 400;
  for (const want of ['W', 'D', 'L']) {
    const s = clone(base);
    const r = playSt(s, res.at, 's2', seeded(seedFor(s, res.at, 's2', want)), NOW);
    assert.equal(r.result, want);
    assert.equal(r.fee, 250);
    if (want === 'W') {
      assert.equal(s.coins, 1250); assert.equal(r.coins, 250); assert.equal(s.league.tr, 900); assert.equal(r.trophies, 500);
      assert.ok(r.match.gf > r.match.ga);
      assert.equal(s.league.stat.w, 1); assert.equal(s.league.stat.won, 500); assert.equal(s.league.stat.paid, 250);
    } else if (want === 'D') {
      assert.equal(s.coins, 1000); assert.equal(r.coins, 0); assert.equal(s.league.tr, 400); assert.equal(r.trophies, 0);
      assert.equal(r.match.gf, r.match.ga);
      assert.equal(s.league.stat.d, 1); assert.equal(s.league.stat.paid, 0);
    } else {
      assert.equal(s.coins, 750); assert.equal(r.coins, -250); assert.equal(s.league.tr, 150); assert.equal(r.trophies, -250);
      assert.ok(r.match.gf < r.match.ga);
      assert.equal(s.league.stat.l, 1); assert.equal(s.league.stat.paid, 250);
    }
    assert.equal(s.league.log.length, 1);
    assert.deepEqual({ k: s.league.log[0].k, id: s.league.log[0].id, r: s.league.log[0].r, dc: s.league.log[0].dc, dt: s.league.log[0].dt },
      { k: 's', id: 's2', r: want, dc: r.coins, dt: r.trophies });
    assert.equal(r.after.trophies, s.league.tr);
  }
  // trophies never go below 0
  const s = clone(base);
  s.league.tr = 100;
  const r = playSt(s, res.at, 's2', seeded(seedFor(s, res.at, 's2', 'L')), NOW);
  assert.equal(r.trophies, -100);
  assert.equal(s.league.tr, 0);
});

test('the same seed gives the same match; the result is settled before it is returned', () => {
  const base = L.newSave();
  const res = finish(base, TEAM_KH01, tick());
  const a = clone(base), b = clone(base);
  const ra = playSt(a, res.at, 's1', seeded(42), NOW);
  const rb = playSt(b, res.at, 's1', seeded(42), NOW);
  assert.deepEqual(ra, rb);
  assert.deepEqual(a, b);
  // a reload (migrate of the stored save) keeps the settled result: the team cannot play again
  const back = L.migrate(clone(a));
  assert.deepEqual(back.league, a.league);
  assert.equal(playSt(back, res.at, 's1', seeded(43), NOW).reason, '이 팀은 이미 출전했어요');
});

test('locks: league, 베스트 VII rating, coins; the lowest stadium is free for a player who cannot pay', () => {
  const s = L.newSave();
  const res = finish(s, TEAM_KL, tick());
  s.coins = 10;
  const list = G.stadiumList(s);
  assert.equal(list[0].open, true); assert.equal(list[0].fee, 0); assert.equal(list[0].free, true); assert.equal(list[0].canPay, true);
  assert.equal(list[1].open, true); assert.equal(list[1].canPay, false);
  assert.equal(list[2].open, false); assert.equal(list[2].lockText, '주전 리그부터 열려요');
  assert.equal(playSt(s, res.at, 's2', seeded(1), NOW).reason, '코인이 부족해요');
  assert.equal(playSt(s, res.at, 's3', seeded(1), NOW).reason, '주전 리그부터 열려요');
  assert.equal(playSt(s, res.at, 'zz', seeded(1), NOW).reason, '없는 경기장이에요');
  // free entry at s1: a win still pays the prize, a loss costs no coins
  const w = clone(s);
  const rw = playSt(w, res.at, 's1', seeded(seedFor(w, res.at, 's1', 'W')), NOW);
  assert.equal(rw.fee, 0); assert.equal(w.coins, 60);
  const l = clone(s);
  const rl = playSt(l, res.at, 's1', seeded(seedFor(l, res.at, 's1', 'L')), NOW);
  assert.equal(rl.fee, 0); assert.equal(l.coins, 10);
  // the 베스트 VII requirement of s8
  s.league.lv = 4; s.league.tr = 70000; s.coins = 100000;
  const bx = L.bestXIView(s).stats.rating;
  assert.ok(bx < 90);
  assert.equal(G.stadiumList(s)[7].lockText, `베스트 VII 평점 90부터 열려요 (지금 ${bx})`);
  assert.equal(G.stadiumList(s)[6].open, true);
});

test('promotion at the next league\'s line, protection for 3 matches, relegation under 80 % of the line', () => {
  const s = L.newSave();
  s.coins = 1e6;
  const play = (id, want) => {
    // a win with the strong fixture team, a draw or a loss with the even one (a strong team no longer loses)
    const res = finish(s, want === 'W' ? TEAM_KH01 : TEAM_KL, tick());
    return playSt(s, res.at, id, seeded(seedFor(s, res.at, id, want)), NOW);
  };
  s.league.tr = 900;
  let r = play('s2', 'W');                       // 1,400 -> 주전 리그
  assert.equal(r.promoted, 1); assert.equal(s.league.lv, 2); assert.equal(s.league.shield, 3); assert.equal(s.league.peak, 2);
  assert.equal(r.before.lv, 1); assert.equal(r.after.lv, 2); assert.equal(s.league.stat.up, 1);
  s.league.tr = 900;                             // under the line (800 is the line: 900 is safe)
  r = play('s3', 'L');                           // 900 - 1,000 -> 0, protected
  assert.equal(r.relegated, false); assert.equal(r.shieldUsed, true); assert.equal(s.league.lv, 2); assert.equal(s.league.shield, 2);
  r = play('s1', 'D');
  assert.equal(s.league.shield, 1);
  r = play('s1', 'L');
  assert.equal(s.league.shield, 0); assert.equal(s.league.lv, 2);
  r = play('s1', 'L');                           // no protection left, under 800
  assert.equal(r.relegated, true); assert.equal(s.league.lv, 1); assert.equal(s.league.stat.down, 1); assert.equal(s.league.peak, 2);
  // a draw or a win under the line never relegates; a loss above the line neither
  s.league.lv = 3; s.league.tr = 9000; s.league.shield = 0;
  r = play('s1', 'L');
  assert.equal(r.relegated, false); assert.equal(s.league.lv, 3);
  s.league.tr = 7000;
  r = play('s1', 'D');
  assert.equal(r.relegated, false);
  r = play('s1', 'W');
  assert.equal(r.relegated, false); assert.equal(s.league.lv, 3);
  // several leagues at once
  s.league.lv = 1; s.league.tr = 0; s.league.shield = 0;
  s.league.tr = 59000; s.league.lv = 3;
  r = play('s6', 'W');
  assert.equal(s.league.lv, 4); assert.equal(r.promoted, 1);
});

test('lossAt: the question before a match says what a loss really takes, a free entry and a relegation too', () => {
  const s = L.newSave();
  const res = finish(s, TEAM_KL, tick());   // the even team: it loses now and then
  const lose = (id, at = res.at) => { const c = clone(s); return playSt(c, at, id, seeded(seedFor(c, at, id, 'L')), NOW); };
  let downs = 0;
  // [league, 트로피, protected matches, coins, stadium]: over the line, on it, under it, protected, free, no 트로피
  for (const [lv, tr, shield, coins, id] of [
    [2, 1049, 0, 5000, 's2'], [2, 1050, 0, 5000, 's2'], [2, 1799, 0, 5000, 's3'], [2, 1800, 0, 5000, 's3'], [2, 1049, 2, 5000, 's2'],
    [3, 7000, 0, 5000, 's1'], [3, 9000, 0, 5000, 's1'], [1, 300, 0, 10, 's1'], [1, 0, 0, 10, 's1'], [1, 10, 0, 5000, 's2'],
  ]) {
    Object.assign(s.league, { lv, peak: lv, tr, shield });
    s.coins = coins;
    for (const at of [res.at, G.BESTXI_AT]) {
      const said = G.lossAt(s, id, at === G.BESTXI_AT);
      const r = lose(id, at);
      const what = `league ${lv}, ${tr} 트로피, shield ${shield}, ${id}, ${at === G.BESTXI_AT ? '베스트 VII' : 'drafted'}`;
      assert.equal(said.trophies, -r.trophies || 0, what);
      assert.equal(!!said.down, r.relegated, what);
      if (said.down) { downs += 1; assert.equal(said.down.name, r.after.name, what); }
    }
  }
  assert.ok(downs >= 3, `${downs} relegations foretold`);
  // the case the header used to hide: 1,049 트로피 stand over the line of 800, and one loss still relegates
  Object.assign(s.league, { lv: 2, peak: 2, tr: 1049, shield: 0 });
  assert.equal(G.leagueInfo(s).relegAt, 800);
  assert.deepEqual([G.lossAt(s, 's2').trophies, G.lossAt(s, 's2').down.lv], [250, 1]);
  assert.deepEqual(G.lossAt(s, 'zz'), { trophies: 0, down: null });
});

test('specials rotate by the local date, two days each, with a countdown', () => {
  const ids = [];
  for (let d = 1; d <= 16; d++) ids.push(G.currentSpecial(day(2027, 1, d, 12)).def.id);
  for (let i = 0; i + 1 < ids.length; i++) {
    // each id appears on exactly two consecutive days somewhere
    assert.ok(T.SPECIALS.some((x) => x.id === ids[i]));
  }
  const runs = ids.join(',').replace(/(x\d)(,\1)+/g, (m) => `${m.split(',')[0]}*${m.split(',').length}`).split(',');
  for (const r of runs.slice(1, -1)) assert.match(r, /^x\d\*2$/);
  const order = runs.map((r) => r.slice(0, 2));
  for (let i = 0; i + 1 < order.length; i++) {
    const a = T.SPECIALS.findIndex((x) => x.id === order[i]);
    assert.equal(order[i + 1], T.SPECIALS[(a + 1) % 4].id);
  }
  const cur = G.currentSpecial(day(2027, 1, 5, 23, 30));
  assert.ok(cur.msLeft > 0 && cur.msLeft <= 2 * 86400000);
  assert.equal(new Date(cur.endsAt).getHours(), 0);
  assert.equal(G.countdownText(47 * 3600000 + 5 * 60000), '1일 23시간');
  assert.equal(G.countdownText(5 * 3600000 + 12 * 60000), '5시간 12분');
  assert.equal(G.countdownText(12 * 60000), '12분');
  // two units, largest first (the user's rule of 2026-12-20); a second unit of 0 is left out
  assert.equal(G.countdownText(30 * 3600000), '1일 6시간');
  assert.equal(G.countdownText(6 * 3600000 + 10 * 60000 + 59000), '6시간 10분');
  assert.equal(G.countdownText(9 * 60000 + 30000), '9분 30초');
  assert.equal(G.countdownText(9 * 60000 + 29001), '9분 30초', 'a started second counts');
  assert.equal(G.countdownText(20000), '20초');
  assert.equal(G.countdownText(2 * 86400000), '2일');
  assert.equal(G.countdownText(2 * 3600000), '2시간');
  assert.equal(G.countdownText(0), '0초');
  assert.equal(G.countdownText('x'), '0초');
  // only the special open now can be played
  const s = L.newSave();
  s.coins = 1e6; s.league.lv = 5; s.league.tr = 300000;
  const res = finish(s, TEAM_KH01, tick());
  const now = day(2027, 1, 5, 12);
  const open = G.specialNow(s, now);
  const other = T.SPECIALS.find((x) => x.id !== open.id && x.bx === 0);
  assert.equal(playSt(s, res.at, other.id, seeded(3), now).reason, '지금 열린 스페셜 경기장이 아니에요');
  assert.equal(typeof open.left, 'string');
});

test('special twists: 5 대 5 fields five a side, 무승부 없음 never draws, 케미 2배, 트로피만', () => {
  const mk = (id) => {
    const s = L.newSave();
    s.coins = 1e6; s.league.lv = 5; s.league.tr = 300000;
    s.bestXI = { formation: '321', slots: TEAM_KH01.slice(), at: 1 };
    for (const c of TEAM_KH01) { L.addCopy(s, c); s.enh[c] = 5; }
    const res = finish(s, TEAM_KH01, tick());
    // find a date on which this special is open
    let now = null;
    for (let d = 1; d <= 9; d++) if (G.currentSpecial(day(2027, 2, d)).def.id === id) { now = day(2027, 2, d); break; }
    return { s, res, now };
  };
  {
    const { s, res, now } = mk('x1');
    const r = playSt(s, res.at, 'x1', seeded(5), now);
    assert.equal(r.ok, true);
    assert.equal(r.team.players.length, 5); assert.equal(r.opp.players.length, 5);
    assert.equal(r.team.players.filter((p) => p.pos === 'GK').length, 1);
    assert.equal(r.kind, 'x');
  }
  {
    const { s, res, now } = mk('x2');
    for (let k = 1; k <= 60; k++) {
      const c = clone(s);
      const r = playSt(c, res.at, 'x2', seeded(k), now);
      assert.notEqual(r.result, 'D');
      if (r.match.gf === r.match.ga) assert.ok(Array.isArray(r.match.pk));
    }
  }
  {
    const { s, res } = mk('x3');
    const plain = G.teamPower(s, res.formation, res.ids);
    const twice = G.teamPower(s, res.formation, res.ids, 'chem2');
    assert.equal(twice.chemBonus, 2 * plain.chemBonus);
    assert.ok(plain.chemBonus > 0);
  }
  {
    const { s, res, now } = mk('x4');
    const c = clone(s);
    const r = playSt(c, res.at, 'x4', seeded(seedFor(c, res.at, 'x4', 'W', now)), now);
    assert.equal(r.coins, -30000); assert.equal(r.trophies, 90000);
  }
});

test('the team plays with its 강화 stars (경기력), an unstarred team with its draft OVRs', () => {
  const s = L.newSave();
  const res = finish(s, TEAM_KH01, tick());
  const plain = G.teamPower(s, res.formation, res.ids);
  assert.deepEqual(plain.stars, [0, 0, 0, 0, 0, 0, 0]);
  const ts = L.teamStats(res.formation, res.ids);
  const expected = Math.round(res.ids.reduce((a, id) => a + Math.min(124, db.byId[id].ovr + ts.chemBonus), 0) / 7);
  assert.equal(plain.power, expected);
  for (const id of res.ids) s.enh[id] = 3;
  const up = G.teamPower(s, res.formation, res.ids);
  assert.deepEqual(up.stars, [3, 3, 3, 3, 3, 3, 3]);
  assert.ok(up.power > plain.power);
  assert.equal(G.finishedTeams(s)[0].power, up.power);
});

test('tournament offers: three prizes per cup, deterministic, replaced by 갱신 (one free a day, then 10 % of the fee)', () => {
  for (const c of T.CUPS) {
    const a = G.cupOffers(c.id, 0), b = G.cupOffers(c.id, 0);
    assert.deepEqual(a, b);
    assert.deepEqual(a.map((o) => o.kind), ['card', 'pack', 'item']);
    assert.deepEqual(a.map((o) => o.mile), c.miles);
    // the row shows what its round adds, not the run's total so far
    assert.deepEqual(a.map((o) => o.gain), [c.miles[0], c.miles[1] - c.miles[0], c.miles[2] - c.miles[1]]);
    assert.equal(db.byId[a[0].cardId].tier, c.prizes[0].tier);
    for (const o of a) assert.ok(o.text.length > 0);
  }
  const seen = new Set();
  for (let n = 0; n < 30; n++) seen.add(G.cupOffers('t2', n)[0].cardId);
  assert.ok(seen.size > 2, 'the offered card changes');
  const s = L.newSave();
  s.coins = 1000;
  let list = G.cupList(s, NOW);
  assert.equal(list[0].open, true); assert.equal(list[0].refreshFree, true); assert.equal(list[0].refreshCost, 10);
  assert.equal(list[1].open, false); assert.equal(list[1].lockText, '주전 리그부터 열려요');
  let r = G.refreshCup(s, 't1', NOW);
  assert.deepEqual(r, { ok: true, cost: 0, offers: G.cupOffers('t1', 1) });
  assert.equal(s.coins, 1000); assert.equal(s.league.cups.t1, 1);
  r = G.refreshCup(s, 't1', NOW);
  assert.equal(r.cost, 10); assert.equal(s.coins, 990); assert.equal(s.league.cups.t1, 2);
  assert.equal(G.cupList(s, NOW)[0].refreshFree, false);
  assert.equal(G.cupList(s, day(2026, 12, 20))[0].refreshFree, true);
  assert.equal(G.refreshCup(s, 't2', NOW).reason, '주전 리그부터 열려요');
  assert.equal(G.refreshCup(s, 'zz', NOW).reason, '없는 토너먼트예요');
  s.coins = 5;
  assert.equal(G.refreshCup(s, 't1', NOW).reason, '코인이 부족해요');
});

test('a tournament run: fee once, up to three knockout rounds, a prize and trophies per win, no trophies lost', () => {
  const base = L.newSave();
  base.coins = 5000;
  const res = finish(base, TEAM_KH01, tick());
  assert.equal(playCup(base, seeded(1), NOW).reason, '진행 중인 토너먼트가 없어요');
  assert.equal(G.startCup(base, res.at, 't2', seeded(1), NOW).reason, '주전 리그부터 열려요');
  const coins0 = base.coins;
  const st = G.startCup(base, res.at, 't1', seeded(1), NOW);
  assert.equal(st.ok, true);
  assert.equal(base.coins, coins0 - 100);
  assert.equal(base.league.stat.cp, 1);
  assert.equal(G.cupRun(base).round, 1); assert.equal(G.cupRun(base).roundName, '8강');
  assert.equal(G.refreshCup(base, 't1', NOW).reason, '진행 중인 토너먼트는 갱신할 수 없어요');
  // a second team cannot start another cup while one runs
  const res2 = finish(base, TEAM_KL, tick());
  assert.equal(G.startCup(base, res2.at, 't1', seeded(2), NOW).reason, '진행 중인 토너먼트를 먼저 끝내 주세요');
  const coinsRun = base.coins;   // after the second draft's reward

  // walk every outcome tree with seeds: find a champion run and a first-round loss
  const winSeed = (save) => { for (let k = 1; k < 3000; k++) { const c = clone(save); if (playCup(c, seeded(k), NOW).won) return k; } throw new Error('no win'); };
  const loseSeed = (save) => { for (let k = 1; k < 3000; k++) { const c = clone(save); if (!playCup(c, seeded(k), NOW).won) return k; } throw new Error('no loss'); };

  const champ = clone(base);
  const offers = G.cupRun(champ).offers;
  const copies0 = L.copiesOf(champ, offers[0].cardId);
  const inv0 = clone(champ.inv);
  let tr = 0;
  for (let round = 1; round <= 3; round++) {
    const r = playCup(champ, seeded(winSeed(champ)), NOW);
    assert.equal(r.ok, true); assert.equal(r.won, true); assert.equal(r.round, round);
    assert.equal(r.roundName, ['8강', '4강', '결승'][round - 1]);
    assert.ok(r.match.gf > r.match.ga || Array.isArray(r.match.pk), 'a knockout win: more goals or penalties');
    tr += r.trophies;
    assert.equal(champ.league.tr, [50, 75, 150][round - 1]);
    assert.equal(r.trophies, offers[round - 1].gain, 'the round adds what its row showed');
    assert.equal(r.prize.kind, offers[round - 1].kind);
    assert.equal(r.done, round === 3); assert.equal(r.champion, round === 3);
  }
  assert.equal(tr, 150);
  assert.equal(L.copiesOf(champ, offers[0].cardId), copies0 + offers[0].n);
  assert.equal(champ.inv[offers[2].key], inv0[offers[2].key] + offers[2].n);
  assert.equal(champ.league.run, null);
  assert.equal(champ.league.stat.cw, 1);
  assert.equal(champ.league.cups.t1, 1, 'new prizes after a finished run');
  assert.equal(champ.coins, coinsRun, 'tournaments pay no coins');
  assert.equal(L.achievementList(champ).find((a) => a.id === 'cupWin').done, true);
  assert.deepEqual(champ.league.log.map((e) => [e.k, e.rd, e.r, e.dc]), [['c', 3, 'W', 0], ['c', 2, 'W', 0], ['c', 1, 'W', -100]]);

  // a first-round loss: the strong team no longer loses to the 새내기 컵 (2026-12-20, "경기 별 기복이 거의 없게"), so
  // the even second team enters once the first run is over
  const out = clone(champ);
  assert.equal(G.startCup(out, res2.at, 't1', seeded(3), NOW).ok, true, 'the other team can enter after the run');
  out.league.tr = 500;
  const r = playCup(out, seeded(loseSeed(out)), NOW);
  assert.equal(r.won, false); assert.equal(r.done, true); assert.equal(r.prize, null); assert.equal(r.trophies, 0);
  assert.equal(out.league.tr, 500, 'a tournament loss costs no trophies');
  assert.equal(out.league.run, null);
  assert.equal(out.league.stat.cw, 1, 'only the first run was won');
  assert.equal(G.startCup(out, res2.at, 't1', seeded(3), NOW).reason, '이 팀은 이미 출전했어요');
  assert.equal(G.startCup(out, G.BESTXI_AT, 't1', seeded(3), NOW).ok, true, 'and the 베스트 VII after that');
});

test('승리 팩 보관함: a win brings a pack of the stadium\'s league, it waits by grade, four slots, a full one takes no more', () => {
  // the user's rule (2026-12-19): higher grades wait longer; the numbers themselves are ours
  assert.equal(T.PACK_SLOTS, 4);
  assert.equal(T.PACK_WAIT_MIN.length, 5);
  for (let i = 1; i < T.PACK_WAIT_MIN.length; i++) assert.ok(T.PACK_WAIT_MIN[i] > T.PACK_WAIT_MIN[i - 1], 'a higher grade waits longer');
  const base = L.newSave();
  const res = finish(base, TEAM_KL, tick());   // an even pairing at s2: all three results happen
  base.coins = 1000;
  for (const want of ['W', 'D', 'L']) {
    const s = clone(base);
    const r = playSt(s, res.at, 's2', seeded(seedFor(s, res.at, 's2', want)), NOW);
    if (want === 'W') {
      assert.deepEqual(r.pack, { got: true, grade: 1, name: '루키 팩', wait: G.packWaitText(1) });
      assert.deepEqual(s.league.packs, [{ g: 1, at: NOW.getTime(), open: NOW.getTime() + T.PACK_WAIT_MIN[0] * 60000 }]);
    } else {
      assert.equal(r.pack, null, 'only a win brings a pack');
      assert.deepEqual(s.league.packs, []);
    }
  }
  // the grade is the stadium's league
  const s = L.newSave();
  const t0 = NOW.getTime();
  assert.equal(G.addWinPack(s, 3, NOW).name, '에이스 팩');
  assert.equal(G.addWinPack(s, 5, NOW).name, '레전드 팩');
  assert.equal(G.addWinPack(s, 1, NOW).got, true);
  assert.equal(G.addWinPack(s, 2, NOW).got, true);
  // full: nothing more, and nothing changes
  const before = clone(s.league.packs);
  assert.deepEqual(G.addWinPack(s, 4, NOW), { got: false, full: true, grade: 4, name: '스타 팩' });
  assert.deepEqual(s.league.packs, before);
  // slots: waiting, with the time left; the 루키 팩 is ready first
  let slots = G.packSlots(s, NOW);
  assert.equal(slots.length, 4);
  assert.ok(slots.every((x) => x && !x.ready));
  assert.equal(slots[0].left, G.countdownText(T.PACK_WAIT_MIN[2] * 60000));
  const copies = () => Object.values(s.copies).reduce((a, b) => a + b, 0);
  const c0 = copies();
  assert.equal(G.openWinPack(s, 2, seeded(1), NOW).ok, false, 'not before its wait is over');
  assert.match(G.openWinPack(s, 2, seeded(1), NOW).reason, /뒤에 열 수 있어요/);
  assert.equal(copies(), c0);
  const later = new Date(t0 + T.PACK_WAIT_MIN[0] * 60000);
  slots = G.packSlots(s, later);
  assert.deepEqual(slots.map((x) => x.ready), [false, false, true, false]);
  const packsBefore = s.stats.packs;
  const o = G.openWinPack(s, 2, seeded(1), later);
  assert.equal(o.ok, true);
  assert.equal(o.name, '루키 팩');
  assert.equal(o.pack.length, 3);
  assert.equal(copies(), c0 + 3, 'three cards into the 도감');
  assert.equal(s.stats.packs, packsBefore + 1);
  assert.equal(s.league.packs.length, 3, 'the slot is free again');
  assert.equal(G.packSlots(s, later)[3], null);
  assert.equal(G.addWinPack(s, 4, later).got, true, 'and takes a pack again');
  assert.equal(G.openWinPack(s, 9, seeded(1), later).ok, false);
  // the save round-trips; junk packs are dropped; a wait longer than the grade's own is cut back
  assert.deepEqual(L.migrate(clone(s)).league.packs, s.league.packs);
  const j = clone(s);
  j.league.packs = [{ g: 9, at: 5, open: 5 }, 'x', { g: 2, at: 1000, open: 1e15 }, { g: 1, at: -3, open: 0 }, null, { g: 1, at: 7, open: 7 }, { g: 1, at: 8, open: 8 }, { g: 1, at: 9, open: 9 }, { g: 1, at: 10, open: 10 }];
  assert.deepEqual(L.migrate(j).league.packs, [{ g: 2, at: 1000, open: 1000 + T.PACK_WAIT_MIN[1] * 60000 }, { g: 1, at: 7, open: 7 }, { g: 1, at: 8, open: 8 }, { g: 1, at: 9, open: 9 }]);
});

test('pack and card prizes go into the 도감 as copies', () => {
  const s = L.newSave();
  s.coins = 1e6; s.league.lv = 3; s.league.tr = 10000;
  const res = finish(s, TEAM_KH01, tick());
  for (const id of res.ids) s.enh[id] = 5;       // strong enough to win now and then
  G.startCup(s, res.at, 't3', seeded(1), NOW);
  const before = L.totalCopies(s);
  let got = 0;
  for (let k = 1; k < 400 && G.cupRun(s); k++) {
    const r = playCup(s, seeded(k), NOW);
    if (r.prize) {
      got += r.prize.cards.length;
      if (r.prize.kind === 'card') assert.equal(r.prize.cards.length, r.prize.n);
      if (r.prize.kind === 'pack') assert.equal(r.prize.cards.length, 3 * r.prize.n);
    }
  }
  assert.equal(L.totalCopies(s), before + got);
});

test('migrate: a league written by the game round-trips byte for byte; junk becomes a fresh league', () => {
  const s = L.newSave();
  s.coins = 1e6;
  for (let i = 0; i < 30; i++) {
    const res = finish(s, i % 2 ? TEAM_KH01 : TEAM_KL, tick());
    if (i === 9) { s.league.lv = 2; s.league.tr = 5000; }
    if (i % 5 === 4) {
      if (G.startCup(s, res.at, 't1', seeded(i), NOW).ok) playCup(s, seeded(i + 100), NOW);
    } else {
      playSt(s, res.at, i % 3 ? 's1' : 's2', seeded(i + 1), NOW);
    }
  }
  G.refreshCup(s, 't1', NOW);
  const stored = JSON.stringify(s);
  const back = L.migrate(JSON.parse(stored));
  assert.equal(JSON.stringify(back), stored);
  assert.equal(JSON.stringify(L.migrate(JSON.parse(JSON.stringify(back)))), stored);
  assert.ok(s.league.log.length <= T.LOG_MAX);
  assert.ok(s.league.used.length <= T.USED_MAX);
  // through a backup code
  assert.equal(JSON.stringify(L.importCode(L.exportCode(s))), stored);

  // old saves and junk
  const old = JSON.parse(stored);
  delete old.league;
  assert.deepEqual(L.migrate(old).league, T.newLeague());
  for (const junk of [null, 7, 'x', [], { lv: 99, tr: -5, peak: 'a', used: [1, 1, 'z', -3, 2], log: [{ k: 'q' }, null, { k: 's', id: 's1', r: 'W', gf: 2, ga: 1 }], run: { cup: 'zz' }, cups: { t1: 3, bad: 9 }, freeRefresh: 'yesterday', stat: { w: -4, p: '12' } }]) {
    const m = L.migrate({ ...JSON.parse(stored), league: junk });
    const g = m.league;
    assert.ok(g.lv >= 1 && g.lv <= 5 && g.peak >= g.lv && g.tr >= 0 && g.run === null);
    assert.deepEqual(Object.keys(g), Object.keys(T.newLeague()));
    assert.equal(JSON.stringify(L.migrate(JSON.parse(JSON.stringify(m)))), JSON.stringify(m), 'idempotent');
  }
  const m = L.migrate({ ...JSON.parse(stored), league: { lv: 99, used: [1, 1, 'z', -3, 2], log: [{ k: 'q' }, { k: 's', id: 's1', r: 'W', gf: 2, ga: 1 }], cups: { t1: 3, bad: 9 }, stat: { w: -4, p: '12' } } });
  assert.equal(m.league.lv, 5); assert.deepEqual(m.league.used, [1, 2]); assert.equal(m.league.log.length, 1);
  assert.deepEqual(m.league.cups, { t1: 3 }); assert.equal(m.league.stat.w, 0); assert.equal(m.league.stat.p, 12);
  // a run in progress survives a reload
  const s2 = L.newSave();
  s2.coins = 500;
  const res = finish(s2, TEAM_KH01, tick());
  G.startCup(s2, res.at, 't1', seeded(4), NOW);
  const b2 = L.migrate(JSON.parse(JSON.stringify(s2)));
  assert.deepEqual(b2.league.run, s2.league.run);
  assert.equal(G.cupRun(b2).round, 1);
});

test('achievements and missions of the league', () => {
  const s = L.newSave();
  s.coins = 1e6;
  const ach = (id) => L.achievementList(s).find((a) => a.id === id);
  assert.equal(ach('lgWin').done, false);
  const res = finish(s, TEAM_KH01, tick());
  playSt(s, res.at, 's1', seeded(seedFor(s, res.at, 's1', 'W')), NOW);
  assert.equal(ach('lgWin').done, true);
  assert.equal(ach('lgReg').done, false);
  s.league.peak = 3;
  assert.equal(ach('lgReg').done, true); assert.equal(ach('lgAce').done, true); assert.equal(ach('lgStar').done, false);
  assert.equal(L.claimAchievement(s, 'lgAce').reward, 1000);
  // an old 9경기 title still counts for cupWin
  const old = L.newSave();
  old.stats.cupWins = 1;
  assert.equal(L.achievementList(old).find((a) => a.id === 'cupWin').done, true);
  // missions: st1 / sw1 on a day that has them
  let d = null;
  for (let k = 1; k <= 60 && !d; k++) {
    const t = L.newSave();
    const ids = L.missionsToday(t, day(2027, 3, k)).map((m) => m.id);
    if (ids.includes('st1') && ids.includes('sw1')) d = day(2027, 3, k);
  }
  if (d) {
    const t = L.newSave();
    t.coins = 1000;
    const r = finish(t, TEAM_KH01, d);
    L.missionsToday(t, d);
    playSt(t, r.at, 's1', seeded(seedFor(t, r.at, 's1', 'W', d)), d);
    const ms = L.missionsToday(t, d);
    assert.equal(ms.find((m) => m.id === 'st1').done, true);
    assert.equal(ms.find((m) => m.id === 'sw1').done, true);
  }
});

test('share text and the records summary', () => {
  const s = L.newSave();
  s.coins = 1000;
  const res = finish(s, TEAM_KH01, tick());
  const r = playSt(s, res.at, 's2', seeded(seedFor(s, res.at, 's2', 'W')), NOW);
  const text = G.matchShareText(r);
  const lines = text.split('\n');
  assert.equal(lines.length, 4);
  assert.match(lines[0], /^\[연구실 드림팀\] 경기장 리그 · 기숙사 뒤 흙운동장 \d:\d 승$/);
  assert.match(lines[1], /^상대 .+/);
  assert.equal(lines[2], `코인 +250 · 트로피 +500 · 루키 리그 500`);
  assert.equal(lines[3], '/// LAB FOOTBALL CUP');
  assert.equal(G.matchShareText(null), '');
  assert.equal(G.matchShareText({ ok: false }), '');
  const sum = G.leagueSummary(s);
  assert.equal(sum.stat.w, 1); assert.equal(sum.winRate, 100);
  assert.equal(sum.log.length, 1);
  assert.equal(sum.log[0].name, '기숙사 뒤 흙운동장'); assert.equal(sum.log[0].word, '승'); assert.equal(sum.log[0].coins, 250);
  assert.deepEqual(G.leagueSummary(L.newSave()).log, []);
  assert.equal(G.leagueSummary(L.newSave()).winRate, null);
});

test('coins are booked exactly: a long random career never prints or loses a coin', () => {
  const rng = D.mulberry32(20261219);
  const s = L.newSave();
  s.coins = 3000;
  let now = day(2027, 1, 1).getTime();
  for (let i = 0; i < 300; i++) {
    const res = finish(s, squadIds(db.squads[Math.floor(rng() * db.squads.length)].id), new Date(now += 3600000));
    const before = s.coins;
    const g0 = clone(s.league);
    const open = G.stadiumList(s).filter((x) => x.open && x.canPay);
    const pickCup = rng() < 0.2 && !G.cupRun(s);
    if (pickCup) {
      const cups = G.cupList(s, new Date(now)).filter((c) => c.open && c.canPay);
      if (cups.length) {
        const c = cups[Math.floor(rng() * cups.length)];
        assert.equal(G.startCup(s, res.at, c.id, rng, new Date(now)).ok, true);
        assert.equal(s.coins, before - c.fee);
        while (G.cupRun(s)) {
          const coins = s.coins;
          playCup(s, rng, new Date(now));
          assert.equal(s.coins, coins);
        }
        continue;
      }
    }
    const st = open[Math.floor(rng() * open.length)];
    const r = playSt(s, res.at, st.id, rng, new Date(now));
    assert.equal(r.ok, true);
    assert.equal(s.coins, before + r.coins);
    assert.equal(s.league.tr, g0.tr + r.trophies);
    if (r.result === 'W') assert.equal(r.coins, st.coins - r.fee);
    if (r.result === 'D') assert.equal(r.coins, 0);
    if (r.result === 'L') assert.equal(r.coins, -r.fee);
    assert.ok(s.coins >= 0);
  }
  const st = s.league.stat;
  assert.equal(st.p, st.w + st.d + st.l);
});

// ---------------------------------------------------------------------------
// Bot careers (printed): how far players get, and what the league does to coins
// ---------------------------------------------------------------------------

function draftBot(save, rng, now) {
  L.startDraft(save, ['321', '312', '231', '222'][Math.floor(rng() * 4)], now);
  for (let i = 0; i < 7; i++) {
    L.spin(save, {}, rng);
    let best = null;
    for (const id of save.current.roll.cards) {
      const slots = L.openSlotsFor(save, id);
      if (slots.length && (!best || db.byId[id].ovr > db.byId[best.id].ovr)) best = { id, slot: slots[0] };
    }
    if (!best) { L.reroll(save, rng, now); i -= 1; if (!save.current.roll.cards.some((id) => L.openSlotsFor(save, id).length)) { save.current = null; return null; } continue; }
    L.pick(save, best.id, best.slot);
  }
  const res = L.finishDraft(save, now);
  L.clearResult(save);
  return res;
}

let PK_REPORT = null;
const CAREERS = { cautious: null, bold: null };
test('bot careers: 3 drafts a day for 30 days, nobody gets stuck', () => {
  for (const style of ['cautious', 'bold']) {
    const lv = [], coins = [], ups = [], downs = [];
    for (let seed = 1; seed <= 40; seed++) {
      const rng = D.mulberry32(seed * 7919);
      const s = L.newSave();
      let now = day(2027, 1, 1).getTime();
      for (let d = 0; d < 30; d++) {
        for (let k = 0; k < 3; k++) {
          now += 3600000;
          const res = draftBot(s, rng, new Date(now));
          if (!res) continue;
          const open = G.stadiumList(s).filter((x) => x.open && x.canPay);
          assert.ok(open.length > 0, 'the lowest stadium is always open');
          // cautious: the highest stadium whose fee is at most 10 % of the coins; bold: 50 %
          const share = style === 'cautious' ? 0.1 : 0.5;
          const ok = open.filter((x) => x.fee <= s.coins * share);
          const st = ok.length ? ok[ok.length - 1] : open[0];
          const r = playSt(s, res.at, st.id, rng, new Date(now));
          assert.equal(r.ok, true);
        }
        now = day(2027, 1, 2 + d).getTime();
      }
      lv.push(s.league.lv); coins.push(s.coins); ups.push(s.league.stat.up); downs.push(s.league.stat.down);
    }
    const med = (a) => a.slice().sort((x, y) => x - y)[Math.floor(a.length / 2)];
    CAREERS[style] = { lv: med(lv), lvMax: Math.max(...lv), coins: med(coins), coinsMin: Math.min(...coins), ups: med(ups), downs: med(downs) };
  }
});

test('the 베스트 XI plays any number of times for half the fee and half the rewards (the user\'s requests of 2026-12-20)', () => {
  const s0 = L.newSave();
  assert.equal(G.bestXITeam(s0), null, 'no 베스트 VII before the first draft');
  assert.deepEqual(G.entryTeams(s0), []);
  assert.equal(playSt(s0, G.BESTXI_AT, 's1', seeded(1), NOW).reason, '출전할 팀이 없어요. 드래프트를 먼저 마쳐 주세요');
  assert.equal(G.halfPrize(50), 25); assert.equal(G.halfPrize(75), 38); assert.equal(G.halfPrize(0), 0);

  const base = L.newSave();
  const res = finish(base, TEAM_KL, tick());   // an even pairing at s2: all three results happen
  const bx = G.bestXITeam(base);
  assert.equal(bx.at, G.BESTXI_AT); assert.equal(bx.bestxi, true); assert.equal(bx.used, false);
  assert.deepEqual(bx.ids, L.bestXIView(base).slots);
  assert.equal(bx.label, `베스트 VII · 평점 ${L.bestXIView(base).stats.rating}`);
  assert.deepEqual(G.entryTeams(base).map((t) => t.at), [res.at, G.BESTXI_AT], 'drafted teams first, then the 베스트 VII');
  base.coins = 1000;
  base.league.tr = 400;
  for (const want of ['W', 'D', 'L']) {
    const s = clone(base);
    const r = playSt(s, G.BESTXI_AT, 's2', seeded(seedFor(s, G.BESTXI_AT, 's2', want)), NOW);
    assert.equal(r.result, want); assert.equal(r.half, true); assert.equal(r.fee, 125, 'half the fee'); assert.equal(r.prize, 250);
    if (want === 'W') {
      // half a prize for a whole fee left nothing (the user's "남는게 없는 문제"): now the fee is half too
      assert.equal(r.coins, 125); assert.equal(s.coins, 1125); assert.equal(r.trophies, 250); assert.equal(s.league.tr, 650);
      assert.equal(s.league.stat.won, 250); assert.equal(s.league.stat.paid, 125);
      assert.equal(r.pack && r.pack.got, true, 'a win still brings its 승리 팩');
    } else if (want === 'D') {
      assert.equal(r.coins, 0); assert.equal(r.trophies, 0);
    } else {
      assert.equal(r.coins, -125); assert.equal(s.coins, 875); assert.equal(r.trophies, -125, 'a loss costs half too: the fee it paid, in coins and in 트로피');
    }
    // the 베스트 VII is not used up, and the drafted team is still waiting
    assert.deepEqual(s.league.used, []);
    assert.deepEqual(G.entryTeams(s).map((t) => t.at), [res.at, G.BESTXI_AT]);
    assert.equal(playSt(s, G.BESTXI_AT, 's1', seeded(3), NOW).ok, true, 'again');
  }
  // the lists show the 베스트 VII its own fee; with coins between the two fees only the 베스트 VII can enter
  const s2 = (sv, half) => G.stadiumList(sv, half).find((x) => x.id === 's2');
  assert.deepEqual([s2(base, false).fee, s2(base, false).baseFee, s2(base, true).fee, s2(base, true).baseFee], [250, 250, 125, 125]);
  const poor = clone(base);
  poor.coins = 200;
  assert.deepEqual([s2(poor, false).canPay, s2(poor, true).canPay], [false, true]);
  assert.equal(playSt(clone(poor), res.at, 's2', seeded(1), NOW).reason, '코인이 부족해요');
  assert.equal(playSt(clone(poor), G.BESTXI_AT, 's2', seeded(1), NOW).ok, true);
  assert.equal(G.specialNow(base, NOW, true).baseFee, G.halfPrize(G.specialNow(base, NOW).baseFee));
  assert.equal(G.feeOf({ fee: 25 }, true), 13);
  // a drafted team still gets the whole prize and is used up
  const s = clone(base);
  const full = playSt(s, res.at, 's2', seeded(seedFor(s, res.at, 's2', 'W')), NOW);
  assert.equal(full.half, false); assert.equal(full.coins, 250); assert.equal(full.trophies, 500);
  assert.deepEqual(G.entryTeams(s).map((t) => t.at), [G.BESTXI_AT]);
  // 트로피만 (x4): half the trophies
  assert.equal(G.halfPrize(T.SPECIALS.find((x) => x.id === 'x4').trophies), 45000);

  // tournaments: half the count of each prize (at least one) and half of each milestone
  for (const def of T.CUPS) {
    const whole = G.cupOffers(def.id, 3);
    const half = G.cupOffers(def.id, 3, true);
    whole.forEach((o, i) => {
      assert.equal(half[i].kind, o.kind);
      if (o.kind === 'card') assert.equal(half[i].cardId, o.cardId, 'the same card');
      if (o.kind === 'item') assert.equal(half[i].key, o.key);
      assert.equal(half[i].n, Math.max(1, Math.floor(o.n / 2)));
      assert.equal(half[i].mile, Math.ceil(o.mile / 2));
      assert.ok(half[i].text.includes(String(half[i].n)));
    });
  }
  const c = clone(base);
  c.coins = 5000;
  const st = G.startCup(c, G.BESTXI_AT, 't1', seeded(1), NOW);
  assert.equal(st.ok, true); assert.equal(st.run.bx, true);
  assert.equal(c.coins, 4950, 'half the tournament fee');
  assert.deepEqual([G.cupList(base, NOW, false).find((x) => x.id === 't1').fee, G.cupList(base, NOW, true).find((x) => x.id === 't1').fee], [100, 50]);
  assert.deepEqual(c.league.used, [], 'the 베스트 VII is not used up by a tournament either');
  assert.deepEqual(Object.keys(c.league.run), ['cup', 'at', 'n', 'formation', 'ids', 'won', 'seed', 'bx']);
  assert.deepEqual(G.cupRun(c).offers, G.cupOffers('t1', 0, true));
  assert.deepEqual(G.cupList(c, NOW, false).find((x) => x.id === 't1').offers, G.cupOffers('t1', 0, true), 'the running cup shows its own offers');
  assert.deepEqual(G.cupList(base, NOW, true).find((x) => x.id === 't1').offers, G.cupOffers('t1', 0, true));
  // the run survives a reload byte for byte, with its mark
  const stored = JSON.stringify(c);
  assert.equal(JSON.stringify(L.migrate(JSON.parse(stored))), stored);
  assert.equal(L.migrate(JSON.parse(stored)).league.run.bx, true);
  // win all three rounds: 25, +13, +37 = 75 = half of 150
  let champion = null;
  for (let seed = 1; seed < 3000 && !champion; seed++) {
    const t = clone(c);
    const tr0 = t.league.tr;
    const got = [];
    let r = null;
    for (let k = 0; k < 3; k++) {
      r = playCup(t, seeded(seed * 7 + k), NOW);
      if (!r.won) break;
      assert.equal(r.half, true);
      got.push(r.trophies);
      assert.equal(r.prize.n, G.cupOffers('t1', 0, true)[k].n);
    }
    if (r.champion) champion = { got, gained: t.league.tr - tr0 };
  }
  assert.ok(champion, 'a champion run');
  assert.deepEqual(champion.got, [25, 13, 37]);
  assert.deepEqual(G.cupOffers('t1', 0, true).map((o) => o.gain), [25, 13, 37], 'as the rows show them');
  assert.equal(champion.gained, 75);
});

test('승부차기: a level knockout waits for the player\'s kicks; five each then sudden death; every kick is stored; nothing else starts meanwhile', () => {
  const base = L.newSave();
  base.coins = 100000;
  const res = finish(base, TEAM_KL, tick());   // level with the first round's opponents: a strong team never ends level
  assert.equal(G.shootout(base), null);
  assert.equal(G.pendingMatch(base), null);
  assert.equal(G.shootoutKick(base, 1, seeded(1), NOW).reason, '진행 중인 승부차기가 없어요');
  assert.equal(G.autoShootout(base, seeded(1), NOW), null);
  assert.equal(G.startCup(base, res.at, 't1', seeded(1), NOW).ok, true);

  // a seed whose first round is level after normal time
  let seed = 0;
  for (let k = 1; k < 5000 && !seed; k++) { const c = clone(base); if (G.playCupRound(c, seeded(k), NOW).shootout) seed = k; }
  assert.ok(seed, 'a level first round');
  const s = clone(base);
  const before = JSON.stringify({ tr: s.league.tr, stat: s.league.stat, log: s.league.log, coins: s.coins, copies: s.copies });
  const pend = G.playCupRound(s, seeded(seed), NOW);
  assert.equal(pend.ok, true); assert.equal(pend.shootout, true);
  assert.equal(pend.round, 1); assert.equal(pend.roundName, '8강');
  assert.equal(pend.match.gf, pend.match.ga); assert.equal(pend.match.pk, null); assert.equal(pend.match.winner, null);
  assert.equal(pend.match.scorers.length, pend.match.gf + pend.match.ga);
  assert.equal(JSON.stringify({ tr: s.league.tr, stat: s.league.stat, log: s.league.log, coins: s.coins, copies: s.copies }), before, 'nothing is booked yet');
  assert.deepEqual(Object.keys(s.league.pk), ['k', 'id', 'at', 'formation', 'ids', 'seed', 'opp', 'gf', 'ga', 'fee', 'my', 'op']);
  assert.deepEqual(G.pendingMatch(s), pend, 'the same match after a reload');
  const st0 = G.shootout(s);
  assert.deepEqual({ kind: st0.kind, id: st0.def.id, roundName: st0.roundName, my: st0.my, op: st0.op, score: st0.score, no: st0.no, sudden: st0.sudden },
    { kind: 'c', id: 't1', roundName: '8강', my: [], op: [], score: [0, 0], no: 1, sudden: false });
  // nothing else starts while it waits
  for (const r of [G.playCupRound(s, seeded(2), NOW), G.playStadium(s, G.BESTXI_AT, 's1', seeded(2), NOW), G.startCup(s, G.BESTXI_AT, 't1', seeded(2), NOW)]) {
    assert.deepEqual(r, { ok: false, reason: '승부차기를 먼저 끝내 주세요' });
  }
  for (const bad of [3, -1, 'x', null, 1.5]) assert.equal(G.shootoutKick(s, bad, seeded(1), NOW).reason, '방향을 골라 주세요');
  // it survives a reload byte for byte
  const stored = JSON.stringify(s);
  assert.equal(JSON.stringify(L.migrate(JSON.parse(stored))), stored);

  const s1 = clone(s);   // before any kick, for the many shootouts below
  // one kick: mine, then theirs; both stored
  const k1 = G.shootoutKick(s, 0, seeded(11), NOW);
  assert.equal(k1.ok, true); assert.equal(k1.aim, 0); assert.ok([0, 1, 2].includes(k1.dive));
  assert.equal(k1.goal, !k1.miss && k1.dive !== 0);
  assert.ok(k1.opp && [0, 1, 2].includes(k1.opp.aim) && k1.opp.goal === (!k1.opp.miss && k1.opp.dive !== k1.opp.aim));
  assert.deepEqual(s.league.pk.my, [k1.goal ? 1 : 0]); assert.deepEqual(s.league.pk.op, [k1.opp.goal ? 1 : 0]);
  assert.deepEqual(k1.score, [k1.goal ? 1 : 0, k1.opp.goal ? 1 : 0]);
  assert.equal(k1.done, false); assert.equal(k1.state.no, 2); assert.equal(k1.final, null);
  assert.equal(JSON.stringify(L.migrate(JSON.parse(JSON.stringify(s)))), JSON.stringify(s));

  // (2026-12-26, "키퍼도 방향 설정해서 막을수 잇게") with hold my kick alone is played; the opponent's waits for the way of my keeper, and he holds what comes his way
  { const h = clone(s1); assert.equal(G.shootout(h).turn, 'kick'); assert.equal(G.shootoutDive(h, 1, seeded(2), NOW).ok, false);
    const a = G.shootoutKick(h, 2, seeded(5), NOW, { hold: true }); assert.equal(a.ok, true); assert.equal(a.opp, null); assert.equal(a.state.turn, 'keep');
    assert.equal(h.league.pk.my.length, 1); assert.equal(h.league.pk.op.length, 0); assert.equal(G.shootoutKick(h, 1, seeded(2), NOW).ok, false);
    assert.equal(JSON.stringify(L.migrate(JSON.parse(JSON.stringify(h)))), JSON.stringify(h)); assert.ok(G.shootoutOdds(h).win >= 1);
    for (const bad of [3, -1, 'x', null]) assert.equal(G.shootoutDive(h, bad, seeded(1), NOW).ok, false);
    const d = G.shootoutDive(h, 0, seeded(7), NOW); assert.equal(d.ok, true); assert.equal(d.dive, 0); assert.equal(d.goal, !d.miss && d.aim !== 0);
    assert.deepEqual(h.league.pk.op, [d.goal ? 1 : 0]); assert.equal(d.state.turn, 'kick'); assert.equal(d.state.no, 2);
    let held = 0, n = 0; for (let i = 1; i <= 300; i++) { const t = clone(s1); G.shootoutKick(t, 1, seeded(i), NOW, { hold: true }); if (!G.shootout(t)) continue; const r = G.shootoutDive(t, i % 3, seeded(i * 7), NOW); n += 1; if (!r.goal && !r.miss) { held += 1; assert.equal(r.aim, i % 3); } }
    assert.ok(held > n * 0.2 && held < n * 0.5, `held ${held} of ${n}`);
    const e = clone(s1); G.shootoutKick(e, 0, seeded(3), NOW, { hold: true }); const fin = G.autoShootout(e, seeded(9), NOW); assert.ok(fin && fin.ok); assert.equal(e.league.pk, null); }
  // every way it can go, over many seeds: decided as early as it can be, never a level end, booked like any round
  let wins = 0, losses = 0, sudden = 0, early = 0, goalsMine = 0, goalsOpp = 0, kicksMine = 0, kicksOpp = 0;
  for (let n = 1; n <= 400; n++) {
    const t = clone(s1);
    const rng = seeded(n * 13);
    let last = null;
    for (let i = 0; i < 80; i++) {
      const pkBefore = clone(t.league.pk);
      last = G.shootoutKick(t, i % 3, rng, NOW);
      assert.equal(last.ok, true);
      kicksMine += 1; goalsMine += last.goal ? 1 : 0;
      if (last.opp) { kicksOpp += 1; goalsOpp += last.opp.goal ? 1 : 0; }
      if (last.done) {
        const my = pkBefore.my.concat(last.goal ? 1 : 0), op = pkBefore.op.concat(last.opp ? [last.opp.goal ? 1 : 0] : []);
        const m = my.reduce((a, b) => a + b, 0), o = op.reduce((a, b) => a + b, 0);
        assert.notEqual(m, o, 'never level at the end');
        assert.deepEqual(last.final.match.pk, [m, o]);
        assert.equal(last.final.won, m > o);
        assert.equal(last.final.match.winner, m > o ? 'DT' : 'OP');
        if (my.length > 5) sudden += 1; else if (my.length < 5 || op.length < 5) early += 1;
        if (my.length <= 5) {
          // not decided a kick earlier
          const pm = pkBefore.my.reduce((a, b) => a + b, 0), po = pkBefore.op.reduce((a, b) => a + b, 0);
          assert.ok(!(pm > po + (5 - pkBefore.op.length)) && !(po > pm + (5 - pkBefore.my.length)));
        } else {
          assert.equal(my.length, op.length, 'sudden death ends after a pair');
        }
        break;
      }
    }
    assert.ok(last.done, 'it ends');
    assert.equal(t.league.pk, null); assert.equal(G.shootout(t), null);
    const f = last.final;
    assert.equal(f.round, 1); assert.equal(f.match.gf, pend.match.gf); assert.deepEqual(f.match.scorers, pend.match.scorers);
    assert.equal(t.league.stat.p, 1); assert.deepEqual(t.league.log[0].pk, f.match.pk);
    if (f.won) { wins += 1; assert.equal(f.trophies, 50); assert.ok(f.prize); assert.equal(G.cupRun(t).round, 2); }
    else { losses += 1; assert.equal(f.trophies, 0); assert.equal(f.prize, null); assert.equal(G.cupRun(t), null); assert.equal(f.done, true); }
  }
  assert.ok(wins > 120 && losses > 120, `both ways: ${wins} won, ${losses} lost`);
  assert.ok(sudden > 20 && early > 100, `${sudden} went to sudden death, ${early} ended before the tenth kick`);
  const rm = goalsMine / kicksMine, ro = goalsOpp / kicksOpp;
  assert.ok(rm > 0.55 && rm < 0.72 && ro > 0.55 && ro < 0.72, `kicks scored: mine ${rm.toFixed(2)}, theirs ${ro.toFixed(2)}`);
  PK_REPORT = { wins, losses, sudden, early, rm, ro };

  // no aim is better than another (always 가운데 won 64 % of the shootouts before 2026-12-22): every place of the two
  // draws that decide my kick - the keeper's side, then wide or not - on a grid the odds (whole percents, even) sit on
  {
    const t = clone(s1);
    const theirs = seeded(5);
    const rate = [0, 1, 2].map((aim) => {
      let goals = 0;
      for (let i = 0; i < 50; i++) for (let j = 0; j < 50; j++) {
        t.league.pk.my = []; t.league.pk.op = [];
        const draws = [(i + 0.5) / 50, (j + 0.5) / 50];
        goals += G.shootoutKick(t, aim, () => (draws.length ? draws.shift() : theirs()), NOW).goal ? 1 : 0;
      }
      return goals / 2500;
    });
    assert.ok(Math.max(...rate) - Math.min(...rate) < 0.01, `goals by aim: ${rate.map((x) => `${(x * 100).toFixed(1)} %`).join(' / ')}`);
    assert.ok(rate.every((x) => Math.abs(x - 0.64) < 0.01), 'about 64 % each');
  }

  // the same kicks with the same rng: the same end, the same prize cards
  const a = clone(s1), b = clone(s1);
  const fa = G.autoShootout(a, seeded(77), NOW), fb = G.autoShootout(b, seeded(77), NOW);
  assert.deepEqual(fa, fb);
  assert.equal(JSON.stringify(a), JSON.stringify(b));

  // the 무승부 없음 special: the fee is paid and the team used at kick-off; a win pays the prize, a loss costs the trophies
  const sp = L.newSave();
  sp.coins = 100000; sp.league.lv = 4; sp.league.peak = 4; sp.league.tr = 400000;
  const r2 = finish(sp, TEAM_KH01, tick());
  let when = null;
  for (let d = 0; d < 12 && !when; d++) { const day0 = day(2026, 12, 19 + d); if (G.currentSpecial(day0).def.id === 'x2') when = day0; }
  assert.ok(when, 'a day with the 무승부 없음 special');
  let sd = 0;
  for (let k = 1; k < 8000 && !sd; k++) { const c = clone(sp); if (G.playStadium(c, r2.at, 'x2', seeded(k), when).shootout) sd = k; }
  assert.ok(sd, 'a level match at x2');
  for (const want of ['W', 'L']) {
    const t = clone(sp);
    const coins0 = t.coins, tr0 = t.league.tr;
    const p2 = G.playStadium(t, r2.at, 'x2', seeded(sd), when);
    assert.equal(p2.shootout, true); assert.equal(p2.kind, 'x'); assert.equal(p2.twist, 'nodraw');
    assert.equal(t.coins, coins0 - 10000, 'the fee is paid at kick-off');
    assert.deepEqual(t.league.used, [r2.at], 'and the team is used');
    assert.equal(t.league.stat.p, 0);
    let f = null;
    for (let n = 1; n < 400 && !f; n++) { const c = clone(t); const x = G.autoShootout(c, seeded(n), when); if (x.result === want) { f = G.autoShootout(t, seeded(n), when); } }
    assert.equal(f.result, want); assert.equal(f.fee, 10000);
    if (want === 'W') { assert.equal(f.coins, 10000); assert.equal(t.coins, coins0 + 10000); assert.equal(t.league.tr, tr0 + 20000); assert.equal(t.league.stat.won, 20000); }
    else { assert.equal(f.coins, -10000); assert.equal(t.coins, coins0 - 10000); assert.equal(t.league.tr, tr0 - 10000); }
    assert.equal(t.league.stat.paid, 10000); assert.equal(t.league.stat.p, 1);
    assert.ok(f.match.pk && f.match.pk[0] !== f.match.pk[1]);
    assert.equal(t.league.log[0].dc, f.coins);
  }

  // junk in a stored shootout: dropped or repaired, never thrown
  const j = JSON.parse(stored);
  for (const pk of [7, { k: 'q' }, { ...j.league.pk, id: 't2' }, { ...j.league.pk, gf: 1, ga: 2 }, { ...j.league.pk, ids: ['x'] }, { ...j.league.pk, opp: '<b>' }]) {
    assert.equal(L.migrate({ ...j, league: { ...j.league, pk } }).league.pk, null);
  }
  assert.equal(L.migrate({ ...j, league: { ...j.league, run: null } }).league.pk, null, 'a tournament shootout without its run');
  const half = L.migrate({ ...j, league: { ...j.league, pk: { ...j.league.pk, my: [1, 0, 1], op: [1, 'x'] } } }).league.pk;
  assert.deepEqual([half.my, half.op], [[1, 0, 1], [1, 0]], 'kicks are kept in pairs, or mine one more: the opponent\'s waits for my keeper (2026-12-26)');
  const more = L.migrate({ ...j, league: { ...j.league, pk: { ...j.league.pk, my: [1, 0, 1, 1], op: [1, 0, 1, 1, 0] } } }).league.pk;
  assert.deepEqual([more.my, more.op], [[1, 0, 1, 1], [1, 0, 1, 1]], 'never more of theirs than of mine');
  const long = L.migrate({ ...j, league: { ...j.league, pk: { ...j.league.pk, my: [1, 0, 1, 1], op: [1] } } }).league.pk;
  assert.deepEqual([long.my, long.op], [[1, 0], [1]], 'and of mine one more at most');
});

// ---------------------------------------------------------------------------
// 친선 경기 · 온라인 토너먼트 (the user's "여기에 온라인 토너먼트 하고 친선 경기도 추가해", 2026-12-20)
// ---------------------------------------------------------------------------

/** The profile another account would publish after drafting `ids` (as profile.js reads it back). */
function profileOf(ids, uid, name = '') {
  const s = L.newSave();
  finish(s, ids, tick());
  const p = P.readProfile(P.buildProfile(s, uid, NOW.getTime()), uid, db);
  assert.ok(p && p.xi, `a profile with a 베스트 VII for ${uid}`);
  return { ...p, name };
}
const squadCards = (id) => db.squadById[id].cardIds.slice();
const playOn = (save, rng, now) => { const r = G.playOnlineRound(save, rng, now); return r.ok && r.shootout ? G.autoShootout(save, rng, now) : r; };

test('친선 경기: a team against a friend\'s 베스트 VII as their profile shows it; nothing in the save changes', () => {
  const me = L.newSave();
  const res = finish(me, TEAM_KL, tick());
  const strong = profileOf(TEAM_KH01, 'friend-1', '강한 친구');
  const twin = profileOf(TEAM_KL, 'friend-2');

  // the profile's team is the owner's team
  const fr = L.newSave();
  finish(fr, TEAM_KH01, tick());
  const x = G.xiTeam(strong.xi);
  assert.equal(x.team.players.length, 7);
  assert.equal(x.power, G.bestXITeam(fr).power);
  assert.deepEqual(x.team.players.map((p) => p.ovr), G.teamPower(fr, strong.xi.formation, strong.xi.ids).team.players.map((p) => p.ovr));
  // stars count per slot, capped at the game's maximum
  const id0 = strong.xi.ids[0];
  const up = G.xiTeam({ ...strong.xi, stars: [3, 0, 0, 0, 0, 0, 0] }).team.players[0].ovr - x.team.players[0].ovr;
  assert.equal(up, 3 * L.enhGain(id0));
  assert.equal(G.xiTeam({ ...strong.xi, stars: [99, 0, 0, 0, 0, 0, 0] }).team.players[0].ovr - x.team.players[0].ovr, L.ENH_MAX * L.enhGain(id0));
  for (const bad of [null, 7, {}, { ...strong.xi, formation: 'zz' }, { ...strong.xi, ids: strong.xi.ids.slice(0, 6) }, { ...strong.xi, ids: [...strong.xi.ids.slice(0, 6), '<x>'] }]) {
    assert.equal(G.xiTeam(bad), null);
  }

  const before = JSON.stringify(me);
  const r = G.playFriendly(me, res.at, { uid: 'friend-1', name: strong.name, xi: strong.xi }, seeded(5));
  assert.equal(r.ok, true); assert.equal(r.kind, 'f'); assert.equal(r.friendly, true);
  assert.deepEqual(r.def, { id: 'friendly', name: '친선 경기' });
  assert.deepEqual([r.fee, r.coins, r.trophies, r.prize, r.pack, r.promoted, r.relegated], [0, 0, 0, 0, null, 0, false]);
  assert.deepEqual(r.before, r.after);
  assert.deepEqual({ player: r.opp.player, uid: r.opp.uid, squad: r.opp.squad, lab: r.opp.lab, short: r.opp.short, label: r.opp.label, power: r.opp.power },
    { player: true, uid: 'friend-1', squad: '', lab: '', short: '강한 친구', label: '베스트 VII', power: x.power });
  assert.equal(r.opp.players.length, 7); assert.equal(r.team.players.length, 7); assert.equal(r.team.at, res.at);
  assert.equal(r.result, r.match.gf > r.match.ga ? 'W' : r.match.gf < r.match.ga ? 'L' : 'D');
  assert.equal(r.match.pk, null, 'a friendly has no shootout');
  assert.equal(JSON.stringify(me), before, 'nothing changed: no fee, no coins, no 트로피, no log, the team is not used');
  assert.deepEqual(G.playFriendly(me, res.at, { uid: 'friend-1', name: strong.name, xi: strong.xi }, seeded(5)), r, 'the same seed, the same match');
  assert.deepEqual(G.entryTeams(me).map((t) => t.at), [res.at, G.BESTXI_AT], 'both teams can still play');

  // a clearly stronger friend wins every time; twins draw often and both win sometimes
  const tally = (friend, at) => {
    const c = { W: 0, D: 0, L: 0 };
    for (let k = 1; k <= 200; k++) c[G.playFriendly(me, at, friend, seeded(k)).result] += 1;
    return c;
  };
  const vsStrong = tally(strong, res.at);
  assert.deepEqual([vsStrong.W, vsStrong.D], [0, 0], `경기력 ${r.team.power} against ${x.power}: ${JSON.stringify(vsStrong)}`);
  const vsTwin = tally(twin, G.BESTXI_AT);
  assert.ok(vsTwin.D > 60 && vsTwin.W > 10 && vsTwin.L > 10, `twins: ${JSON.stringify(vsTwin)}`);
  assert.equal(JSON.stringify(me), before);

  // a name that is not one, and no name at all
  assert.equal(G.playFriendly(me, res.at, { uid: 'friend-2', name: '', xi: twin.xi }, seeded(1)).opp.short, '플레이어');
  // refusals
  assert.equal(G.playFriendly(me, 12345, strong, seeded(1)).reason, '출전할 팀이 없어요. 드래프트를 먼저 마쳐 주세요');
  assert.equal(G.playFriendly(L.newSave(), G.BESTXI_AT, strong, seeded(1)).reason, '출전할 팀이 없어요. 드래프트를 먼저 마쳐 주세요');
  assert.equal(G.playFriendly(me, res.at, { uid: 'friend-3', name: 'x', xi: null }, seeded(1)).reason, '상대의 베스트 VII가 아직 없어요');
  assert.equal(G.playFriendly(me, res.at, null, seeded(1)).reason, '상대의 베스트 VII가 아직 없어요');
  const used = clone(me);
  assert.equal(playSt(used, res.at, 's1', seeded(2), NOW).ok, true);
  assert.equal(G.playFriendly(used, res.at, strong, seeded(1)).reason, '이 팀은 이미 출전했어요');
  assert.equal(G.playFriendly(used, G.BESTXI_AT, strong, seeded(1)).ok, true);

  // the share text names the friendly and no coins
  const text = G.matchShareText(r).split('\n');
  assert.match(text[0], /^\[연구실 드림팀\] 친선 경기 \d+:\d+ (승|무|패)$/);
  assert.match(text[1], /^상대 강한 친구 베스트 VII/);
  assert.ok(!text[2].includes('코인') && !text[2].includes('트로피 +') && text[2].includes(r.after.name));
});

test('온라인 대전: a rival near my 경기력, coins and 트로피 for a win, 트로피 for a loss, half for the 베스트 VII; 추천 오버롤', () => {
  // 추천 오버롤 and 예상 승률 come from the measured win rates (2026-12-21, "경기장 별 추천 오버롤을 더 잘맞게")
  assert.equal(G.REC_WIN, 70);
  assert.equal(G.recOvr(79), 83); assert.equal(G.recOvr('82'), 86);
  assert.deepEqual(T.STADIUMS.map((d) => G.recOvr(d)), [83, 86, 88, 89, 90, 92, 93, 94, 96], 'a plain stadium: the opponent + 4');
  assert.deepEqual(T.SPECIALS.map((d) => [d.twist, G.recOvr(d) - d.opp]), [['five', 5], ['nodraw', 3], ['chem2', 4], ['glory', 4]], 'each twist by its own curve');
  assert.deepEqual(T.CUPS.map((c) => G.cupRec(c)), [86, 88, 90, 92, 94, 95], 'a tournament: all three rounds');
  for (const c of T.CUPS) {
    const best = Math.max(...Array.from({ length: 40 }, (_, i) => G.cupOdds(c, 80 + i)));
    assert.ok(G.cupOdds(c, G.cupRec(c)) >= Math.min(G.CUP_REC_WIN, best), `${c.id}: half the time, or as often as any team can`);
    assert.ok(G.cupOdds(c, G.cupRec(c) - 1) < G.cupOdds(c, G.cupRec(c)) || G.cupOdds(c, G.cupRec(c) - 1) < G.CUP_REC_WIN);
  }
  for (const d of [...T.STADIUMS, ...T.SPECIALS]) {
    const at = G.winOdds(d, G.recOvr(d)), under = G.winOdds(d, G.recOvr(d) - 1);
    const best = Math.max(...Array.from({ length: 50 }, (_, i) => G.winOdds(d, 75 + i).win));
    assert.ok(at.win >= Math.min(G.REC_WIN, best) && under.win < at.win, `${d.id}: the lowest 경기력 that wins seven in ten, or as often as any team can there`);
  }
  // the three shares shown on a card always add up to 100 (one margin in seven gave 99 or 101 before 2026-12-22)
  for (const twist of ['', 'nodraw', 'five', 'chem2', 'glory']) {
    for (let m = -15; m <= 17; m++) {
      const o = G.winOdds({ opp: 80, twist }, 80 + m);
      assert.equal(o.win + o.draw + o.loss, 100, `${twist || 'plain'} at ${m}: ${JSON.stringify(o)}`);
      assert.ok(o.win >= 0 && o.draw >= 0 && o.loss >= 0, `${twist || 'plain'} at ${m}: ${JSON.stringify(o)}`);
      if (twist === 'nodraw') assert.equal(o.draw, 0, `무승부 없음 at ${m}`);
    }
  }
  assert.deepEqual(G.winOdds({ opp: 80, twist: '' }, 60), { win: 0, draw: 0, loss: 100 });
  // 따라오는 상대 and 상대의 그날 전력 are rules of the tables the game plays with (tests/league-balance.test.js): on these
  // first ones every opponent is the listed one, however strong the team
  assert.deepEqual([T.RIVAL_FROM, T.OPP_FORM, T.CUP_DAY_STEP], [Infinity, 0, 0]);
  for (const d of [...T.STADIUMS, ...T.SPECIALS]) assert.equal(G.oppFor(d, 124), d.opp);
  for (const c of T.CUPS) assert.deepEqual(G.cupOppFor(c, 124), c.opp);
  assert.equal(G.oppFor({ opp: 80 }, 120), 80);
  // 강화한 상대 (2026-12-21): the lift of a league opponent reads as stars, by the card's gain, up to the league's cap
  {
    const anyId = Object.keys(D.buildDB().byId)[0];
    const g = L.enhGain(anyId);
    assert.deepEqual(G.RIVAL_STARS, { 1: 0, 2: 1, 3: 2, 4: 3, 5: 4 });
    assert.equal(G.rivalStars(12, anyId, 1), 0, 'the 루키 리그 has no 강화한 opponents');
    assert.equal(G.rivalStars(-3, anyId, 5), 0, 'a squad that was not lifted has no stars');
    assert.equal(G.rivalStars(1, anyId, 5), 1);
    assert.equal(G.rivalStars(40, anyId, 3), 2);
    assert.equal(G.rivalStars(40, anyId, 5), 4);
    assert.equal(G.rivalStars(40, anyId, 4, true), 5, 'an opponent raised to keep up can carry five');
    assert.equal(G.rivalStars(g * 2, anyId, 5), 2);
  }
  assert.deepEqual(G.winOdds({ opp: 80, twist: '' }, 110), { win: 100, draw: 0, loss: 0 });
  assert.equal(G.winOdds({ opp: 80, twist: 'nodraw' }, 80).draw, 0, '무승부 없음 has no draws');
  // the stored curves are what the engine does: a few points measured again (teams as a draft makes them)
  {
    let sd = 99;
    const rnd = () => { sd = (Math.imul(sd, 1664525) + 1013904223) >>> 0; return sd / 4294967296; };
    const byPos = {};
    for (const c of db.cards) (byPos[c.pos] ||= []).push(c.id);
    const team = () => { const fid = ['231', '321', '312', '222'][Math.floor(rnd() * 4)]; return { fid, ids: D.FORMATIONS[fid].slots.map((sl) => byPos[sl.pos][Math.floor(rnd() * byPos[sl.pos].length)]) }; };
    const N = 1500;
    for (const [twist, ko, margin] of [['', false, 4], ['', false, 0], ['five', false, 5], ['chem2', false, 4], ['', true, 3]]) {
      let w = 0, l = 0;
      for (let i = 0; i < N; i++) {
        const t = team();
        const shown = G.trialMatch({ opp: 80 }, t.fid, t.ids, 1).shown;
        const r = G.trialMatch({ opp: shown - margin, twist }, t.fid, t.ids, Math.floor(rnd() * 4294967296), null, ko).result;
        if (r === 'W') w += 1; else if (r === 'L') l += 1;
      }
      const want = G.winOdds({ opp: 0, twist: ko ? 'nodraw' : twist }, margin);
      assert.ok(Math.abs((100 * w) / N - want.win) <= 5, `${twist || (ko ? 'ko' : 'plain')} at +${margin}: measured ${((100 * w) / N).toFixed(1)}% wins, stored ${want.win}%`);
      assert.ok(Math.abs((100 * l) / N - want.loss) <= 5, `${twist || (ko ? 'ko' : 'plain')} at +${margin}: measured ${((100 * l) / N).toFixed(1)}% losses, stored ${want.loss}%`);
    }
  }

  assert.deepEqual(T.DUEL, { id: 'duel', name: '온라인 대전', coins: 100, trophies: 15, lose: 10 });
  assert.deepEqual(G.duelOffer(false), { coins: 100, trophies: 15, lose: 10 });
  assert.deepEqual(G.duelOffer(true), { coins: 50, trophies: 8, lose: 5 });

  const strong = profileOf(TEAM_KH01, 'rival-1', '강한 상대');
  const twin = profileOf(TEAM_KL, 'rival-2', '비슷한 상대');
  const noXi = { ...profileOf(TEAM_KL, 'rival-3'), xi: null };
  // the rival: an account with a 베스트 VII, the nearest ones first; none without one
  assert.equal(G.duelRival([], 85, seeded(1)), null);
  assert.equal(G.duelRival([noXi, null, 7], 85, seeded(1)), null);
  const pw = G.xiTeam(twin.xi).power;
  for (let i = 0; i < 20; i++) {
    const r = G.duelRival([strong, twin, noXi, twin], pw, seeded(i));
    assert.ok(r.uid === 'rival-1' || r.uid === 'rival-2');
    assert.equal(r.power, G.xiTeam(r.xi).power);
  }
  assert.deepEqual(G.duelRival([twin], pw, seeded(3)).name, '비슷한 상대');

  // a loss: the weaker drafted team against the strong 베스트 VII
  const me = L.newSave();
  const res = finish(me, TEAM_KL, tick());
  me.league.tr = 4;
  const lose = G.playDuel(me, res.at, strong, seeded(5), NOW);
  assert.equal(lose.ok, true); assert.equal(lose.kind, 'd'); assert.equal(lose.duel, true); assert.equal(lose.def.id, 'duel');
  assert.equal(lose.result, 'L', 'the clearly weaker team loses');
  assert.deepEqual([lose.coins, lose.trophies, lose.relegated, lose.fee], [0, -4, false, 0], 'a loss takes at most the 트로피 there are');
  assert.equal(me.league.tr, 0);
  assert.deepEqual(me.league.used, [res.at], 'a drafted team is used up');
  assert.equal(me.league.log[0].k, 'd'); assert.equal(me.league.log[0].r, 'L'); assert.equal(me.league.log[0].dt, -4);
  assert.deepEqual({ player: lose.opp.player, uid: lose.opp.uid, short: lose.opp.short, label: lose.opp.label }, { player: true, uid: 'rival-1', short: '강한 상대', label: '베스트 VII' });
  assert.deepEqual(G.playDuel(me, res.at, strong, seeded(5), NOW), { ok: false, reason: '이 팀은 이미 출전했어요' });
  assert.equal(G.playDuel(me, res.at + 1, strong, seeded(5), NOW).ok, false);

  // a win with a drafted team: full coins and 트로피
  const top = L.newSave();
  const r2 = finish(top, TEAM_KH01, tick());
  const c0 = top.coins;
  const weak = { ...twin, xi: { ...twin.xi } };
  const win = G.playDuel(top, r2.at, weak, seeded(7), NOW);
  assert.equal(win.result, 'W');
  assert.deepEqual([win.coins, win.trophies, win.half], [100, 15, false]);
  assert.equal(top.coins, c0 + 100); assert.equal(top.league.tr, 15);
  assert.equal(top.league.stat.w, 1); assert.equal(top.league.stat.won, 100);
  // the 베스트 VII: any number of times, half
  const bx = G.bestXITeam(top);
  assert.ok(bx);
  const w2 = G.playDuel(top, G.BESTXI_AT, weak, seeded(8), NOW);
  assert.equal(w2.result, 'W'); assert.deepEqual([w2.coins, w2.trophies, w2.half], [50, 8, true]);
  assert.equal(G.playDuel(top, G.BESTXI_AT, weak, seeded(9), NOW).ok, true, 'and again');
  assert.equal(G.playDuel(top, G.BESTXI_AT, { uid: 'x', name: 'x', xi: null }, seeded(9), NOW).reason, '상대의 베스트 VII가 아직 없어요');
  // the log row survives migrate, and the records read it
  const back = L.migrate(clone(top));
  assert.deepEqual(back.league.log, top.league.log);
  const sum = G.leagueSummary(top);
  assert.equal(sum.log[0].name, '온라인 대전'); assert.equal(sum.log[0].opp, '다른 플레이어');
  assert.match(G.matchShareText(w2), /온라인 대전 \d+:\d+ 승/);
  // a waiting shootout comes first
  const pkSave = L.newSave();
  const r3 = finish(pkSave, TEAM_KL, tick());
  const ft = G.finishedTeams(pkSave)[0];
  pkSave.league.pk = { k: 's', id: 's1', at: r3.at, formation: ft.formation, ids: ft.ids.slice(), seed: 1, opp: 'KHB', gf: 1, ga: 1, fee: 0, my: [], op: [] };
  assert.ok(G.shootout(pkSave), 'the fixture is a waiting shootout');
  assert.equal(G.playDuel(pkSave, r3.at, strong, seeded(1), NOW).reason, '승부차기를 먼저 끝내 주세요');
});

test('온라인 토너먼트: seven seats from other accounts\' profiles, lab squads fill the rest; fee, half for the 베스트 VII, refusals', () => {
  assert.deepEqual([T.ONLINE.id, T.ONLINE.name, T.ONLINE.fee, T.ONLINE.coins, T.ONLINE.trophies, T.ONLINE_SEATS], ['online', '온라인 토너먼트', 100, [100, 200, 400], [10, 20, 40], 7]);
  assert.equal(L.newSave().league.on, null);

  // no accounts: seven lab squads around my 경기력
  const bots = G.onlineSeats([], 85, seeded(1));
  assert.equal(bots.length, 7);
  for (const b of bots) {
    assert.deepEqual(Object.keys(b), ['b', 'sh']);
    assert.ok(db.squadById[b.b] && Math.abs(b.sh) <= 60);
    const mean = db.squadById[b.b].cardIds.reduce((n, id) => n + Math.max(40, db.byId[id].ovr + b.sh), 0) / 7;
    assert.ok(Math.abs(mean - 85) <= 4.5, `a lab squad near 85: ${mean}`);
  }
  // three accounts (and junk): they sit, four lab squads fill the rest
  const pool12 = db.squads.map((sq, i) => profileOf(sq.cardIds, `acc-${i}`, i % 3 === 0 ? '' : `선수${i}`));
  const some = G.onlineSeats([null, 7, { uid: 'no-xi' }, { uid: '<bad id>', xi: pool12[0].xi }, pool12[0], pool12[0], pool12[1], pool12[2]], 85, seeded(2));
  assert.equal(some.length, 7);
  assert.deepEqual(some.filter((x) => x.u).map((x) => x.u).sort(), ['acc-0', 'acc-1', 'acc-2']);
  assert.equal(some.filter((x) => x.b).length, 4);
  const seat0 = some.find((x) => x.u === 'acc-0');
  assert.deepEqual(Object.keys(seat0), ['u', 'n', 'f', 'ids', 'st']);
  assert.equal(seat0.n, `플레이어 ${pool12[0].code}`, 'an account without a name sits under its code');
  assert.equal(some.find((x) => x.u === 'acc-1').n, '선수1');
  assert.deepEqual([seat0.f, seat0.ids, seat0.st], [pool12[0].xi.formation, pool12[0].xi.ids, [0, 0, 0, 0, 0, 0, 0]]);
  // many accounts: seven different ones, all among the fourteen nearest in 경기력
  const pool24 = [...pool12, ...db.squads.map((sq, i) => profileOf(sq.cardIds, `twin-${i}`, `쌍둥이${i}`))];
  const power = (p) => G.xiTeam(p.xi).power;
  for (const mine of [80, 85, 92]) {
    for (let k = 1; k <= 20; k++) {
      const seats = G.onlineSeats(pool24, mine, seeded(k));
      assert.equal(seats.length, 7);
      assert.ok(seats.every((x) => x.u), 'accounts only');
      assert.equal(new Set(seats.map((x) => x.u)).size, 7);
      const dist = pool24.map((p) => Math.abs(power(p) - mine)).sort((a, b) => a - b);
      for (const x of seats) assert.ok(Math.abs(power(pool24.find((p) => p.uid === x.u)) - mine) <= dist[13], 'one of the fourteen nearest');
    }
  }
  assert.notDeepEqual(G.onlineSeats(pool24, 85, seeded(1)), G.onlineSeats(pool24, 85, seeded(2)), 'another draw, another bracket');
  assert.deepEqual(G.onlineSeats(pool24, 85, seeded(1)), G.onlineSeats(pool24, 85, seeded(1)));

  // entering
  const base = L.newSave();
  assert.equal(G.onlineRun(base), null);
  assert.equal(G.playOnlineRound(base, seeded(1), NOW).reason, '진행 중인 온라인 토너먼트가 없어요');
  assert.equal(G.startOnline(base, G.BESTXI_AT, pool12, seeded(1), NOW).reason, '출전할 팀이 없어요. 드래프트를 먼저 마쳐 주세요');
  const res = finish(base, TEAM_KL, tick());
  base.coins = 60;
  assert.deepEqual([G.onlineOffer(base).fee, G.onlineOffer(base).canPay, G.onlineOffer(base, true).fee, G.onlineOffer(base, true).canPay], [100, false, 50, true]);
  assert.deepEqual(G.onlineOffer(base).prizes, [{ coins: 100, trophies: 10 }, { coins: 200, trophies: 20 }, { coins: 400, trophies: 40 }]);
  assert.deepEqual(G.onlineOffer(base, true).prizes, [{ coins: 50, trophies: 5 }, { coins: 100, trophies: 10 }, { coins: 200, trophies: 20 }]);
  const poor = JSON.stringify(base);
  assert.equal(G.startOnline(base, res.at, pool12, seeded(1), NOW).reason, '코인이 부족해요');
  assert.equal(JSON.stringify(base), poor, 'a refusal changes nothing');
  base.coins = 1000;

  const s = clone(base);
  const st = G.startOnline(s, res.at, pool12, seeded(3), NOW);
  assert.equal(st.ok, true); assert.equal(st.players, 7);
  assert.equal(s.coins, 900); assert.equal(s.league.stat.paid, 100);
  assert.deepEqual(s.league.used, [res.at], 'a drafted team is used by entering');
  assert.deepEqual(Object.keys(s.league.on), ['at', 'formation', 'ids', 'won', 'seed', 'fee', 'opps']);
  assert.deepEqual([s.league.on.at, s.league.on.won, s.league.on.fee, s.league.on.opps.length], [res.at, 0, 100, 7]);
  const run = G.onlineRun(s);
  assert.deepEqual(run, st.run);
  assert.deepEqual([run.def.id, run.round, run.roundName, run.won, run.bx, run.fee, run.seats.length], ['online', 1, '8강', 0, false, 100, 7]);
  assert.deepEqual(run.prizes, G.onlineOffer(base).prizes);
  assert.ok(run.seats.every((x) => x.player && x.uid && x.name && x.power > 60));
  assert.equal(G.ONLINE_ME, -1);
  const b = run.bracket;
  assert.deepEqual(b.quarters, [[-1, 0], [1, 2], [3, 4], [5, 6]]);
  assert.equal(b.quarterWinners[0], -1);
  b.quarters.slice(1).forEach((pair, i) => assert.ok(pair.includes(b.quarterWinners[i + 1])));
  assert.deepEqual(b.semis, [[-1, b.quarterWinners[1]], [b.quarterWinners[2], b.quarterWinners[3]]]);
  assert.ok(b.semis[1].includes(b.semiWinners[1]));
  assert.deepEqual(b.final, [-1, b.semiWinners[1]]);
  assert.deepEqual(run.path, [0, b.quarterWinners[1], b.semiWinners[1]]);
  assert.deepEqual(run.next, run.seats[0]);
  // the stronger side of each other tie goes through (a level tie goes to its own shootout)
  b.quarters.slice(1).forEach((pair, i) => {
    const [p0, p1] = pair.map((x) => run.seats[x].power);
    if (Math.abs(p0 - p1) >= 4) assert.equal(run.seats[b.quarterWinners[i + 1]].power, Math.max(p0, p1));
  });
  // the bracket is the run's: the same after a reload, whatever the pool is now
  assert.deepEqual(G.onlineRun(L.migrate(clone(s))), run);
  assert.equal(JSON.stringify(L.migrate(clone(s)).league), JSON.stringify(s.league), 'migrate keeps the run as it is');
  assert.equal(G.startOnline(s, G.BESTXI_AT, pool12, seeded(4), NOW).reason, '진행 중인 온라인 토너먼트를 먼저 끝내 주세요');
  // a tournament may run beside it, and the used team cannot enter anything else
  assert.equal(G.startCup(s, res.at, 't1', seeded(4), NOW).reason, '이 팀은 이미 출전했어요');
  assert.equal(G.startCup(s, G.BESTXI_AT, 't1', seeded(4), NOW).ok, true);

  // the 베스트 VII: half the fee, half of every prize, not used up
  const h = clone(base);
  const hs = G.startOnline(h, G.BESTXI_AT, pool12.slice(0, 2), seeded(5), NOW);
  assert.equal(hs.ok, true); assert.equal(hs.players, 2);
  assert.equal(h.coins, 950); assert.deepEqual(h.league.used, []); assert.equal(h.league.on.bx, true); assert.equal(h.league.on.at, 0);
  assert.deepEqual([hs.run.bx, hs.run.fee], [true, 50]);
  assert.deepEqual(hs.run.prizes, G.onlineOffer(base, true).prizes);
  assert.equal(hs.run.seats.filter((x) => x.player).length, 2);
  assert.ok(hs.run.seats.filter((x) => !x.player).every((x) => x.uid === '' && x.lab && /\S \S/.test(x.name)), 'lab squads say which lab and edition');
  assert.deepEqual(G.onlineRun(L.migrate(clone(h))), hs.run);

  // stored junk: a broken run is dropped whole, a run this game cannot rebuild is no run
  const j = clone(s);
  j.league.run = null;
  const on = j.league.on;
  for (const bad of [7, [], { ...on, opps: on.opps.slice(0, 6) }, { ...on, opps: [...on.opps.slice(0, 6), { u: 'x', n: 'x', f: 'zz', ids: on.opps[0].ids, st: [] }] },
    { ...on, opps: [...on.opps.slice(0, 6), { b: '<x>', sh: 0 }] }, { ...on, opps: [...on.opps.slice(0, 6), { u: 'bad id!', n: '', f: on.opps[0].f, ids: on.opps[0].ids, st: [] }] },
    { ...on, won: 3 }, { ...on, ids: ['x'] }, { ...on, formation: 'zz' }]) {
    assert.equal(L.migrate({ ...j, league: { ...j.league, on: bad } }).league.on, null, JSON.stringify(bad).slice(0, 60));
  }
  const fixed = L.migrate({ ...j, league: { ...j.league, on: { ...on, won: '1', fee: -5, junk: 1, opps: [{ b: 'KHB', sh: 999 }, ...on.opps.slice(1).map((x) => ({ ...x, st: [9, 'x', -1, 20, 0, 0, 0], n: ' 이\u0000름 ' }))] } } }).league.on;
  assert.deepEqual([fixed.won, fixed.fee, fixed.junk, fixed.opps[0], fixed.opps[1].st, fixed.opps[1].n], [1, 0, undefined, { b: 'KHB', sh: 60 }, [9, 0, 0, 10, 0, 0, 0], '이름']);
  assert.ok(G.onlineRun({ ...j, league: { ...j.league, on: fixed } }), 'stars past the game\'s maximum are capped when the team is built');
  const ghost = clone(j);
  ghost.league.on.opps[3] = { b: 'ZZ99', sh: 0 };
  const g2 = L.migrate(ghost);
  assert.deepEqual(g2.league.on.opps[3], { b: 'ZZ99', sh: 0 });
  assert.equal(G.onlineRun(g2), null, 'an unknown squad: no run');
  g2.coins = 500;
  assert.equal(G.startOnline(g2, G.BESTXI_AT, pool12, seeded(6), NOW).ok, true, 'and a new one may start');
});

test('온라인 토너먼트 rounds: coins and 트로피 per win, champion, a loss costs no 트로피, a level round is the player\'s 승부차기', () => {
  const weak = ['KLB', 'KL01'].flatMap((id, i) => [0, 1, 2, 3].map((k) => profileOf(squadCards(id), `weak-${i}-${k}`, `약한팀${i}${k}`)));
  const strongPool = ['KH01', 'SY02'].flatMap((id, i) => [0, 1, 2, 3].map((k) => profileOf(squadCards(id), `strong-${i}-${k}`, `강한팀${i}${k}`)));

  // the strong team wins it all
  const champ = L.newSave();
  champ.coins = 1000;
  const res = finish(champ, TEAM_KH01, tick());
  const coins0 = champ.coins;
  assert.equal(G.startOnline(champ, res.at, weak, seeded(11), NOW).ok, true);
  const path = G.onlineRun(champ).path;
  const seats = G.onlineRun(champ).seats;
  let tr = 0;
  for (let round = 1; round <= 3; round++) {
    const before = G.onlineRun(champ);
    assert.deepEqual([before.round, before.next], [round, seats[path[round - 1]]]);
    const r = playOn(champ, seeded(20 + round), NOW);
    assert.equal(r.ok, true); assert.equal(r.online, true); assert.equal(r.won, true);
    assert.deepEqual([r.def.id, r.round, r.roundName, r.prize, r.half], ['online', round, ['8강', '4강', '결승'][round - 1], null, false]);
    assert.deepEqual([r.coins, r.trophies], [[100, 200, 400][round - 1], [10, 20, 40][round - 1]]);
    assert.deepEqual([r.opp.player, r.opp.uid, r.opp.short, r.opp.label, r.opp.power], [true, seats[path[round - 1]].uid, seats[path[round - 1]].name, '베스트 VII', seats[path[round - 1]].power]);
    assert.ok(r.match.gf > r.match.ga || Array.isArray(r.match.pk));
    assert.equal(r.done, round === 3); assert.equal(r.champion, round === 3);
    tr += r.trophies;
    assert.equal(champ.league.tr, tr); assert.equal(r.after.trophies, tr);
    if (round < 3) assert.equal(G.onlineRun(champ).round, round + 1);
  }
  assert.equal(champ.league.on, null); assert.equal(G.onlineRun(champ), null);
  assert.equal(champ.coins, coins0 - 100 + 700); assert.equal(tr, 70);
  assert.deepEqual([champ.league.stat.p, champ.league.stat.w, champ.league.stat.l, champ.league.stat.won, champ.league.stat.paid, champ.league.stat.cw], [3, 3, 0, 700, 100, 0]);
  assert.deepEqual(champ.league.log.map((e) => [e.k, e.id, e.rd, e.r, e.dc, e.dt, e.opp]), [['o', 'online', 3, 'W', 400, 40, ''], ['o', 'online', 2, 'W', 200, 20, ''], ['o', 'online', 1, 'W', 0, 10, '']]);
  assert.equal(JSON.stringify(L.migrate(clone(champ)).league.log), JSON.stringify(champ.league.log), 'migrate keeps the log rows');
  const sum = G.leagueSummary(champ);
  assert.deepEqual(sum.log.map((e) => [e.kind, e.name, e.round, e.opp, e.word, e.coins, e.trophies]), [
    ['o', '온라인 토너먼트', '결승', '다른 플레이어', '승', 400, 40], ['o', '온라인 토너먼트', '4강', '다른 플레이어', '승', 200, 20], ['o', '온라인 토너먼트', '8강', '다른 플레이어', '승', 0, 10]]);
  assert.equal(G.startOnline(champ, res.at, weak, seeded(12), NOW).reason, '이 팀은 이미 출전했어요');
  assert.equal(G.startOnline(champ, G.BESTXI_AT, weak, seeded(12), NOW).ok, true, 'the 베스트 VII may enter again and again');

  // the 베스트 VII's win: half
  const hr = playOn(champ, seeded(31), NOW);
  assert.deepEqual([hr.won, hr.half, hr.coins, hr.trophies], [true, true, 50, 5]);
  const text = G.matchShareText(hr).split('\n');
  assert.match(text[0], /^\[연구실 드림팀\] 온라인 토너먼트 · 8강 \d+:\d+( \(PK \d+:\d+\))? 승$/);
  assert.ok(text[1].startsWith(`상대 ${hr.opp.short} 베스트 VII`));
  assert.ok(text[2].startsWith('코인 +50 · 트로피 +5 · '));

  // the weak team goes out at once: nothing but the fee is lost
  const out = L.newSave();
  out.coins = 1000; out.league.tr = 500;
  const r2 = finish(out, TEAM_KL, tick());
  assert.equal(G.startOnline(out, r2.at, strongPool, seeded(13), NOW).ok, true);
  const coins1 = out.coins;
  const lost = playOn(out, seeded(14), NOW);
  assert.deepEqual([lost.won, lost.done, lost.champion, lost.coins, lost.trophies, lost.round], [false, true, false, 0, 0, 1]);
  assert.equal(out.coins, coins1); assert.equal(out.league.tr, 500, 'no 트로피 lost'); assert.equal(out.league.on, null);
  assert.deepEqual([out.league.log[0].k, out.league.log[0].r, out.league.log[0].dc, out.league.log[0].dt], ['o', 'L', -100, 0]);
  assert.deepEqual([out.league.stat.l, out.league.stat.w], [1, 0]);

  // lab squads in the seats: the log names the squad
  const lab = L.newSave();
  lab.coins = 1000;
  const r3 = finish(lab, TEAM_KH01, tick());
  assert.equal(G.startOnline(lab, r3.at, [], seeded(15), NOW).players, 0);
  const lr = playOn(lab, seeded(16), NOW);
  assert.equal(lr.opp.player, undefined); assert.ok(db.squadById[lr.opp.squad]); assert.equal(lab.league.log[0].opp, lr.opp.squad);
  assert.equal(G.leagueSummary(lab).log[0].opp, `${D.LAB[lr.opp.lab].short} ${lr.opp.label}`);

  // twins: a level round waits for the player's kicks, and nothing else starts meanwhile
  const twins = [0, 1, 2, 3, 4, 5, 6, 7].map((k) => profileOf(TEAM_KL, `twin-${k}`, `쌍둥이${k}`));
  const base = L.newSave();
  base.coins = 1000;
  const r4 = finish(base, TEAM_KL, tick());
  assert.equal(G.startOnline(base, r4.at, twins, seeded(17), NOW).ok, true);
  let seed = 0;
  for (let k = 1; k < 400 && !seed; k++) { const c = clone(base); if (G.playOnlineRound(c, seeded(k), NOW).shootout) seed = k; }
  assert.ok(seed, 'a level first round');
  let wins = 0, losses = 0;
  for (let n = 1; n <= 60; n++) {
    const s = clone(base);
    const snap = JSON.stringify({ coins: s.coins, tr: s.league.tr, stat: s.league.stat, log: s.league.log, on: s.league.on });
    const pend = G.playOnlineRound(s, seeded(seed), NOW);
    assert.deepEqual([pend.ok, pend.shootout, pend.online, pend.round, pend.roundName, pend.def.id], [true, true, true, 1, '8강', 'online']);
    assert.equal(pend.match.gf, pend.match.ga); assert.equal(pend.opp.player, true);
    assert.deepEqual([s.league.pk.k, s.league.pk.id, s.league.pk.opp, s.league.pk.fee], ['o', 'online', 'ON', 0]);
    assert.equal(JSON.stringify({ coins: s.coins, tr: s.league.tr, stat: s.league.stat, log: s.league.log, on: s.league.on }), snap, 'nothing is booked before the last kick');
    const so = G.shootout(s);
    assert.deepEqual([so.kind, so.roundName, so.no, so.def.id], ['o', '8강', 1, 'online']);
    assert.deepEqual(G.pendingMatch(s), pend);
    assert.equal(G.playOnlineRound(s, seeded(1), NOW).reason, '승부차기를 먼저 끝내 주세요');
    assert.equal(G.startCup(s, G.BESTXI_AT, 't1', seeded(1), NOW).reason, '승부차기를 먼저 끝내 주세요');
    assert.equal(playSt(s, G.BESTXI_AT, 's1', seeded(1), NOW).reason, '승부차기를 먼저 끝내 주세요');
    if (n === 1) {
      // a reload in the middle keeps the run and its shootout
      assert.equal(G.shootoutKick(s, 1, seeded(3), NOW).ok, true);
      const back = L.migrate(clone(s));
      assert.equal(JSON.stringify(back.league), JSON.stringify(s.league));
      assert.deepEqual(G.pendingMatch(back).match.scorers, pend.match.scorers);
      // without its run the shootout is dropped
      assert.equal(L.migrate({ ...clone(s), league: { ...clone(s.league), on: null } }).league.pk, null);
      assert.equal(L.migrate({ ...clone(s), league: { ...clone(s.league), pk: { ...s.league.pk, id: 't1' } } }).league.pk, null);
    }
    const f = G.autoShootout(s, seeded(100 + n), NOW);
    assert.equal(f.ok, true); assert.equal(f.online, true); assert.equal(f.round, 1);
    assert.ok(f.match.pk && f.match.pk[0] !== f.match.pk[1]);
    assert.equal(s.league.pk, null); assert.deepEqual(s.league.log[0].pk, f.match.pk);
    if (f.won) { wins += 1; assert.deepEqual([f.coins, f.trophies, G.onlineRun(s).round], [100, 10, 2]); }
    else { losses += 1; assert.deepEqual([f.coins, f.trophies, f.done], [0, 0, true]); assert.equal(s.league.on, null); }
  }
  assert.ok(wins > 10 && losses > 10, `the shootout goes both ways: ${wins} won, ${losses} lost`);
});

// ---------------------------------------------------------------------------

let failed = 0;
for (const [name, fn] of tests) {
  try {
    fn();
    console.log(`ok   ${name}`);
  } catch (err) {
    failed += 1;
    console.log(`FAIL ${name}`);
    console.log(err && err.stack ? err.stack.split('\n').slice(0, 12).join('\n') : err);
  }
}
for (const [style, c] of Object.entries(CAREERS)) {
  if (c) console.log(`Career (${style}, no 강화, 90 drafts in 30 days, 40 players): league median ${c.lv} (max ${c.lvMax}), coins median ${c.coins} (min ${c.coinsMin}), promotions ${c.ups}, relegations ${c.downs}`);
}
if (PK_REPORT) console.log(`승부차기 (400 shootouts from one level match): ${PK_REPORT.wins} won, ${PK_REPORT.losses} lost, ${PK_REPORT.sudden} to sudden death, ${PK_REPORT.early} over before the tenth kick; kicks scored: mine ${(PK_REPORT.rm * 100).toFixed(0)} %, theirs ${(PK_REPORT.ro * 100).toFixed(0)} %`);
console.log(`\nleague.test.js: ${tests.length - failed}/${tests.length} tests passed`);
if (failed) process.exitCode = 1;
