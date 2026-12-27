// 연구실 대회 (league.js lc*, startLabCup, playLabCup; 2026-12-26, the owner: "예선 끝나면 3,4위전 하고 거기서 이긴팀 2,3위전 또 거기서 이긴뒤 1,2위전해서 우승팀 결정"):
// three group matches against three labs, then the play-offs up the table; the 베스트 VII's run costs an entry, pays per match and counts in its fifty a day.
// node tests/labcup.test.js
import assert from 'node:assert/strict';
import { buildDB } from '../game/data.js';
import * as L from '../game/logic.js';
import * as G from '../game/league.js';

let n = 0, bad = 0;
function test(name, fn) { try { fn(); n += 1; console.log(`ok - ${name}`); } catch (e) { bad += 1; console.log(`FAIL - ${name}\n  ${e && e.stack}`); } }
const DB = buildDB();
const clone = (x) => JSON.parse(JSON.stringify(x));
const rngOf = (seed) => () => { seed = (seed + 0x6d2b79f5) >>> 0; let t = seed; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const NOW = new Date(2027, 0, 5, 12);
function player(lv = 5) {
  const s = L.newSave();
  for (const c of DB.cards) for (let i = 0; i < 3; i++) L.addCopy(s, c.id);
  s.bestXI = { formation: '321', slots: L.autoBestXISlots(s, '321'), at: 1, auto: true };
  for (const id of s.bestXI.slots) s.enh[id] = lv;
  s.coins = 4e6;
  return s;
}

test('the offer: the entry is twice the unit, the prizes are shares of it; without the coins or a team nothing begins', () => {
  const s = player(), o = G.labCupOffer(s, NOW);
  assert.equal(o.fee, o.unit * G.LABCUP.fee); assert.deepEqual(o.prizes.po, G.LABCUP.po.map((k) => k * o.unit)); assert.equal(o.canPay, true); assert.equal(G.labCup(s), null);
  const poor = player(); poor.coins = o.fee - 1;
  assert.equal(G.startLabCup(poor, rngOf(1), NOW).ok, false); assert.equal(G.playLabCup(s, rngOf(1), NOW).ok, false, 'no run, no match');
  assert.equal(G.startLabCup(L.newSave(), rngOf(1), NOW).ok, false);
});

test('a run: three group matches against three other labs, then play-offs until the player is out or champion; every match is one of the day\'s fifty and pays at once', () => {
  let champs = 0;
  const places = [0, 0, 0, 0, 0];
  for (let seed = 1; seed <= 40; seed++) {
    const s = player(), rng = rngOf(seed), o = G.labCupOffer(s, NOW), coins = s.coins;
    assert.equal(G.startLabCup(s, rng, NOW).ok, true); assert.equal(s.coins, coins - o.fee);
    assert.equal(G.startLabCup(s, rng, NOW).ok, false, 'one run at a time');
    let v = G.labCup(s), played = 0, won = 0;
    assert.equal(v.table.length, 4); assert.equal(v.next.stage, 'group'); assert.equal(new Set(v.days.map((d) => d.mine.opp)).size, 3);
    assert.deepEqual(L.migrate(clone(s)).league.lc, s.league.lc, 'kept over a reload');
    while (!v.done) {
      const before = s.coins, name = v.next.name, r = G.playLabCup(s, rng, NOW);
      assert.equal(r.ok, true); played += 1; won += r.prize;
      assert.equal(r.labcup.name, name); assert.equal(s.coins, before + r.prize); assert.equal(r.kind, 'l'); assert.ok(r.match && r.opp.players.length === 7);
      if (r.labcup.stage === 'po') assert.notEqual(r.result, 'D', 'a play-off has a winner');
      if (r.result === 'L') assert.equal(r.prize, 0);
      v = G.labCup(s);
      assert.equal(v.done, r.labcup.done);
    }
    assert.ok(played >= 3 && played <= 6, `${played} matches`); assert.equal(v.won, won);
    assert.ok(v.place >= 1 && v.place <= 4); places[v.place] += 1; if (v.place === 1) champs += 1;
    // the place fits the table: who was first after the group plays only the final
    assert.equal(v.table.reduce((a, t) => a + t.p, 0), 12);
    assert.equal(G.playLabCup(s, rng, NOW).ok, false, 'over');
    assert.equal(G.startLabCup(s, rng, NOW).ok, true, 'a finished run makes room for a new one');
  }
  assert.ok(champs >= 4 && champs <= 30, `${champs} of 40 runs won: ${places}`);
});

test('a run costs one 쉬움 티켓 as it begins, its matches none; without one it does not begin (2026-12-27: before, every match was one of the fifty a day)', () => {
  const s = player(), rng = rngOf(7);
  s.tk = { ...s.tk, e: 1, n: 5, h: 5, d: 9 };
  assert.equal(G.labCupOffer(s, NOW).ticket, true);
  assert.equal(G.startLabCup(s, rng, NOW).ok, true);
  assert.deepEqual([s.tk.e, s.tk.n, s.tk.h], [0, 5, 5]);
  while (!G.labCup(s).done) assert.equal(G.playLabCup(s, rng, NOW).ok, true);
  const coins = s.coins, no = G.startLabCup(s, rng, NOW);
  assert.deepEqual([no.ok, no.reason, no.ticket, s.coins, G.labCupOffer(s, NOW).ticket], [false, '쉬움 티켓이 없어요', 'e', coins, false]);
});

console.log(`\nlabcup.test: ${n - bad}/${n} passed`);
if (bad) process.exit(1);
