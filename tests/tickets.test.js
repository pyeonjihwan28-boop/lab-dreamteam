// tickets.test.js - 쉬움 / 보통 / 어려움 티켓 (2026-12-27): what brings them, what costs one, once and only when the match begins; kept over reloads,
// older pages and clocks that are set; no way to stand still and none to run round for ever; the chances of the cards as they were.   node tests/tickets.test.js
import assert from 'node:assert/strict';
import * as L from '../game/logic.js';
import * as G from '../game/league.js';
import * as T from '../game/league-data.js';
import * as D from '../game/data.js';
import * as TK from '../game/tickets.js';
import { tomorrow } from '../game/advice.js';
import { answer } from '../game/lab.js';

const tests = [], test = (name, fn) => tests.push([name, fn]);
const clone = (x) => JSON.parse(JSON.stringify(x)), rng = (n) => D.mulberry32(n), DAY = 864e5;
const at = (d, h = 12) => new Date(2026, 11, 27 + d, h), hold = (s) => TK.KINDS.map((k) => s.tk[k]);
/** A save of somebody who plays on, with a 베스트 VII, on day `d`; `tk` = its tickets. */
function ready(tk = {}, lv = 5) {
  const s = L.newSave(at(0)), cards = D.buildDB().cards.slice().sort((a, b) => b.ovr - a.ovr).slice(0, 70);
  for (const c of cards) { L.addCopy(s, c.id); s.enh[c.id] = 3; }
  s.bestXI = { formation: '321', slots: L.autoBestXISlots(s, '321'), at: 1, auto: true };
  s.coins = 1e8; Object.assign(s.league, { lv, peak: lv, tr: T.LEAGUES[lv - 1].min + 100000 }); s.stats.drafts = 9;
  Object.assign(s.tk, { e: 40, n: 5, h: 5, d: 9 }, tk);
  return s;
}
const end = (s, r, now) => (r.shootout ? G.autoShootout(s, rng(1), now) : r);

test('a match of the 베스트 VII at a stadium or a special costs one ticket of its 난이도, once, a 승부차기 too; a refused one costs nothing', () => {
  const s = ready(), sp = G.currentSpecial(at(0)).def.id;
  for (const [id, v, want] of [['s1', 0, [39, 5, 5, 9]], ['s2', 1, [39, 4, 5, 9]], ['s5', 2, [39, 4, 4, 9]], [sp, 0, [38, 4, 4, 9]]]) {
    const r = G.playStadium(s, G.BESTXI_AT, id, rng(3), at(0), v);
    assert.equal(r.ok, true); assert.deepEqual(hold(s), want, `${id} ${v}, already as it begins`);
    end(s, r, at(0)); assert.deepEqual(hold(s), want, 'and nothing more at its end');
  }
  s.tk.h = 0;
  const was = clone(s), no = G.playStadium(s, G.BESTXI_AT, 's5', rng(4), at(0), 2);
  assert.deepEqual([no.ok, no.reason, no.ticket], [false, '어려움 티켓이 없어요', 'h']); assert.deepEqual(clone(s), was);
  s.coins = 0; const poor = G.playStadium(s, G.BESTXI_AT, 's5', rng(4), at(0), 0);
  assert.equal(poor.reason, '코인이 부족해요'); assert.equal(s.tk.e, 38, 'no coins: no match and no ticket gone');
});

test('by hand: paid at the kick-off, once, and neither 이어서 하기 nor another tab pays again', () => {
  const s = ready(), h = G.startHandMatch(s, G.BESTXI_AT, 's3', rng(5), at(0), 1);
  assert.equal(h.ok, true); assert.deepEqual(hold(s), [40, 4, 5, 9]);
  const kept = G.handKept(s); G.resumeHandMatch(s); assert.deepEqual(hold(s), [40, 4, 5, 9]);
  const t = clone(s); delete t.league.lm; const k2 = { ...kept }; assert.equal(G.handBack(t, k2), true); assert.deepEqual(hold(t), [40, 4, 5, 9]);
  G.finishHandMatch(s, { gf: 1, ga: 0, scorers: [], mom: null }, at(0)); assert.deepEqual(hold(s), [40, 4, 5, 9]);
});

test('nothing else costs one: a drafted team, the rounds of a tournament, 온라인, a friendly; the 연구실 대회 one 쉬움 for all its matches', () => {
  const s = ready({ e: 0, n: 0, h: 0 });
  s.history.unshift({ formation: '321', ids: s.bestXI.slots.slice(), rating: 90, avg: 90, chem: 10, at: 777 });
  assert.equal(end(s, G.playStadium(s, 777, 's2', rng(1), at(0), 2), at(0)).ok, true, 'a drafted team plays on any level');
  assert.equal(G.startCup(s, G.BESTXI_AT, 't1', rng(1), at(0), 2).ok, true);
  while (G.cupRun(s)) end(s, G.playCupRound(s, rng(2), at(0)), at(0));
  assert.equal(s.tk.h, 0); s.tk.e = 0;   // (the winner of the smallest cup gets 쉬움)
  assert.equal(G.startLabCup(s, rng(1), at(0)).ticket, 'e');
});

test('every day some, once a day, at most three days together; what is not used stays', () => {
  TK.setTruth(null);
  const s = ready(); s.tk.day = TK.dayNo(at(0)); s.tk.o = 0;
  const one = TK.T.day, sum = (n) => [40 + n * one.e, 5 + n * one.n, 5 + n * one.h, 9 + n * one.d];
  const truth = (d) => { TK.setTruth(at(d).getTime()); return at(d); };
  assert.equal(TK.daily(s, truth(0)), null); assert.deepEqual(TK.daily(s, truth(1)), one); assert.equal(TK.daily(s, truth(1)), null);
  assert.deepEqual(hold(s), sum(1)); assert.deepEqual(TK.daily(s, truth(3)), { e: 100, n: 4, h: 2, d: 6 }); TK.daily(s, truth(40)); assert.deepEqual(hold(s), sum(6));
  TK.setTruth(null);
});

test('without a server that says the date (the one-file game) no text promises tickets every day, with one it does', () => {
  const s = ready(), said = () => [TK.sources('n'), TK.sources('h'), answer('티켓은 어디서 나와요?', s).text, tomorrow(s, at(0)).map((y) => y.id).join()];
  let [n, h, lab, next] = said(); assert.match(n, /^매일 2장, /); assert.match(h, /^매일 1장, /); assert.match(lab, /매일 쉬움 티켓 50장/); assert.match(next, /bestxi/);
  TK.setServed(false);
  try { [n, h, lab, next] = said(); for (const t of [n, h, lab]) { assert.doesNotMatch(t, /매일|미션|출석|주/); assert.match(t, /승리 팩/); assert.match(t, /드래프트/); } assert.doesNotMatch(next, /bestxi/); } finally { TK.setServed(true); }
  assert.ok(TK.T.find.some(([k]) => k === 'n') && TK.T.find.some(([k]) => k === 'h') && TK.T.pack[5].some(([k]) => k === 'h'), 'and a draft and a pack that was won do bring them');
});

test('a clock that is set gives nothing: forward it brings tomorrow\'s today and none tomorrow, back none, and the server\'s date ends it', () => {
  const honest = (days) => { const s = ready(); s.tk.day = TK.dayNo(at(0)); s.tk.o = 0; for (let d = 1; d <= days; d++) { TK.setTruth(at(d).getTime()); TK.daily(s, at(d)); } return hold(s); };
  const play = (steps) => { const s = ready(); s.tk.day = TK.dayNo(at(0)); s.tk.o = 0; for (const [real, dev] of steps) { TK.setTruth(real === null ? null : at(real).getTime()); TK.daily(s, at(dev)); } TK.setTruth(null); return hold(s); };
  const cheats = {
    'offline, a day forward again and again': [[null, 1], [null, 2], [null, 3], [null, 300], [0, 0], [null, 301], [0, 0], [1, 1], [2, 2]],
    'a year forward, on line': [[0, 365], [0, 366], [1, 400], [2, 2]],
    'a year forward, off line, then on': [[null, 365], [0, 0], [0, 365], [1, 1], [2, 2]],
    'to and fro': [[null, 5], [null, -5], [null, 6], [null, 0], [1, 9], [1, -9], [2, 2]],
    'back': [[null, -30], [0, -30], [1, 1], [2, 2]],
  };
  for (const [name, steps] of Object.entries(cheats)) assert.ok(play(steps).every((n, i) => n <= honest(2)[i]), `${name}: ${play(steps)} of ${honest(2)}`);
  // the coins of 출석 come by the clock as ever, its tickets only on the day that was given, once
  const s = ready(); s.tk.day = TK.dayNo(at(0)); s.tk.o = 0; TK.setTruth(at(0).getTime());
  s.daily = { last: null, streak: 1 }; const before = hold(s);
  for (let d = 0; d < 12; d++) { assert.equal(L.claimDaily(s, at(d + 1)).ok, true); }
  assert.ok(hold(s).every((n, i) => n - before[i] <= [0, 0, 0, 2][i]), 'a clock set forward twelve times gave no row of 출석 tickets');
  TK.setTruth(null);
});

test('the places that give a reward: 출석, 미션, the week, a won tournament, packs; each once', () => {
  const s = ready(); s.tk.day = TK.dayNo(at(0)); s.tk.o = 0; TK.setTruth(null);
  s.daily = { last: null, streak: 1 };
  assert.deepEqual(TK.waiting(s, TK.T.attend[2], 'a', at(0)), { n: 1 }); assert.deepEqual(L.claimDaily(s, at(0)).tickets, { n: 1 }); assert.equal(L.claimDaily(s, at(0)).ok, false);
  assert.equal(TK.waiting(s, TK.T.attend[2], 'a', at(0)), null);
  const ms = L.missionsToday(s, at(0)); s.missions.prog = Object.fromEntries(ms.map((m) => [m.id, m.target]));
  for (const m of ms) assert.deepEqual(L.claimMission(s, m.id, at(0)).tickets, { n: 1 });
  assert.equal(L.claimMission(s, ms[0].id, at(0)).ok, false);
  const w = L.weekSet(s, at(0)); w.end = 1; w.got = false;
  assert.deepEqual(L.claimWeek(s, at(0)).tickets, { h: 3 }); w.got = false; assert.equal(L.claimWeek(s, at(0)).tickets, undefined, 'once a week');
  let champion = null;
  for (let k = 0; !champion && k < 40; k++) { const c = ready({}, 5); G.startCup(c, G.BESTXI_AT, 't3', rng(k), at(0)); while (G.cupRun(c)) { const r = end(c, G.playCupRound(c, rng(k + 7), at(0)), at(0)); if (r.champion) champion = r; } }
  assert.equal(champion.tickets.n >= 2, true);
});

test('packs: the ticket is rolled after the cards, so their chances are what they were; as often as the table says; the shop sells no way to 보통 and 어려움', () => {
  const s = ready({ d: 0 }), old = ready(); s.coins = 1e9;
  for (let k = 0; k < 300; k++) { const a = rng(k), b = rng(k), g = 1 + (k % 5), want = L.drawPack(g, b).map((id) => { L.addPackCard(old, id, b); return id; }); assert.deepEqual(L.buy(s, `pack${g}`, a, at(0)).pack.map((p) => p.id), want); s.coins = 1e9; }
  assert.deepEqual([...new Set(TK.T.shop.map((r) => r[0]))], ['d']);
  for (const [g, table] of Object.entries(TK.T.pack)) {
    const c = ready({ e: 0, n: 0, h: 0, d: 0 }), r = rng(9), N = 40000, seen = {};
    for (let i = 0; i < N; i++) { const got = TK.roll(c, table, r); if (got) { const k = Object.keys(got)[0]; seen[k] = (seen[k] || 0) + 1; assert.equal(got[k], table.find((x) => x[0] === k)[1]); } }
    for (const [k, , p] of table) assert.ok(Math.abs((seen[k] || 0) / N - p) < 0.008, `pack ${g} ${k}`);
  }
});

test('a finished draft brings 쉬움 while there are few of them, and now and then something on top; never more than that', () => {
  for (const [e, plus] of [[0, 10], [29, 10], [30, 0], [500, 0]]) { const s = ready({ e }); assert.equal((TK.drafted(s, () => 0.999) || { e: 0 }).e, plus); assert.equal(s.tk.e, e + plus); }
  const s = ready({ e: 100, n: 0, h: 0 }), r = rng(3); for (let i = 0; i < 20000; i++) TK.drafted(s, r);
  assert.ok(Math.abs(s.tk.n / 20000 - 0.15) < 0.01 && Math.abs(s.tk.h / 20000 - 0.04) < 0.005 && s.tk.e === 100);
});

test('an old save begins with more than the day it had; a new one with enough; both once', () => {
  const s = ready(), raw = clone(s); delete raw.tk; raw.social.noticeSeen = [];
  assert.deepEqual(hold(L.migrate(raw)), [100, 7, 3, 23]); assert.ok(TK.T.old.e >= 50 && TK.isFirst(L.migrate(raw)));
  assert.deepEqual(hold(L.newSave(at(0))), [70, 4, 2, 8]); const n = clone(L.newSave(at(0))); delete n.tk; assert.deepEqual(hold(L.migrate(n)), [70, 4, 2, 8]);
});

test('an older page beside this one drops the key, not the tickets: they stand in the note too', () => {
  const s = L.migrate(clone(ready({ e: 1234, n: 17, h: 3, d: 6 }))); s.tk.o = 0; TK.give(s, { e: 1 });
  let back = clone(s);
  for (let k = 0; k < 3; k++) { delete back.tk; back = clone(L.migrate(back)); }     // (what the old build keeps of the ids: tests/league-balance.test.js)
  assert.deepEqual(back.tk, s.tk); assert.equal(back.social.noticeSeen.filter(TK.isNote).length, 1);
  assert.deepEqual(clone(L.migrate(clone(s))), clone(L.migrate(clone(L.migrate(clone(s))))));
  // seen 공지 come and go around it, and damaged values are no gift
  L.markNoticesSeen(s, Array.from({ length: 59 }, (_, i) => `n-${i}`)); assert.equal(s.social.noticeSeen.filter(TK.isNote).length, 1);
  for (const bad of [{ e: 'x', n: -5, h: 1e12, d: NaN, day: 20814 }, 7, null, []]) { const r = clone(ready()); r.tk = bad; const m = L.migrate(r); assert.ok(TK.KINDS.every((k) => Number.isInteger(m.tk[k]) && m.tk[k] >= 0 && m.tk[k] <= TK.MAX)); }
});

/** Drafts as a player does: picks what fits; `stop` = given up after so many picks. */
function draft(s, r, now, { formation = '321', stop = 9 } = {}) {
  L.startDraft(s, formation, now);
  for (let n = 0; s.current && n < stop; n++) {
    if (!L.spin(s, {}, r)) return null;
    let ok = false;
    while (!ok) { const id = s.current.roll.cards.find((c) => L.openSlotsFor(s, c).length); if (id) ok = L.pick(s, id, L.openSlotsFor(s, id)[0]).ok; else if (!L.reroll(s, r, now)) { s.inv.reroll += 1; } }
    if (s.current.slots.every(Boolean)) return L.finishDraft(s, now, r);
  }
  L.abandonDraft(s);
  return null;
}

test('one whole draft, its picks, rerolls and a reload in the middle: one 드래프트 티켓, paid at the first spin; before it leaving costs nothing', () => {
  let s = ready({ e: 100 }); const r = rng(2);
  for (let i = 0; i < 5; i++) { L.startDraft(s, '321', at(0)); assert.equal(s.tk.d, 9); L.abandonDraft(s); } assert.equal(s.tk.d, 9, 'opened by mistake: still there');
  L.startDraft(s, '321', at(0)); L.spin(s, {}, r); assert.equal(s.tk.d, 8); s = L.migrate(clone(s)); s.inv.reroll = 5; L.reroll(s, r); assert.equal(s.tk.d, 8);
  while (s.current.slots.some((x) => !x)) { if (!s.current.roll) L.spin(s, {}, r); const id = s.current.roll.cards.find((c) => L.openSlotsFor(s, c).length); if (id) L.pick(s, id, L.openSlotsFor(s, id)[0]); else L.reroll(s, r); }
  assert.ok(L.finishDraft(s, at(0), () => 0.99)); assert.equal(s.tk.d, 8);
  // its match, by hand of the engine, costs none of any kind
  const t = hold(s); end(s, G.playStadium(s, s.history[0].at, 's1', r, at(0)), at(0)); assert.deepEqual(hold(s), t);
  // given up after the first look: gone, so the first cards cannot be looked at for nothing
  L.clearResult(s); draft(s, r, at(0), { stop: 1 }); assert.equal(s.tk.d, 7);
  // none left: nothing begins, no card is seen
  s.tk.d = 0; L.startDraft(s, '321', at(0)); assert.equal(L.spin(s, {}, r), null); assert.equal(s.current.roll, null); assert.equal(TK.canDraft(s), false); L.abandonDraft(s);
});

test('a newcomer\'s first three drafts need none, and nobody without a 베스트 VII ever does', () => {
  const s = L.newSave(at(0)), r = rng(8); s.tk.d = 0;
  for (let i = 0; i < 3; i++) { assert.equal(TK.freeDraft(s), 'first'); assert.ok(draft(s, r, at(0))); assert.equal(s.tk.d, 0); L.clearResult(s); }
  assert.equal(TK.freeDraft(s), ''); assert.equal(TK.canDraft(s), false);
  s.bestXI = null; assert.equal(TK.freeDraft(s), 'first');
});

test('드래프트 대회: the first draft costs one, the next ones none, one for each 예선 that was played; no way to free first cards', () => {
  const s = ready({ d: 3, e: 0 }), r = rng(4); let n = 0;
  assert.ok(draft(s, r, at(0))); assert.equal(s.tk.d, 2); assert.equal(G.startDraftCup(s, r).ok, true);
  while (!G.draftCup(s).done) {
    if (G.draftCup(s).needDraft) { n += 1; assert.equal(TK.freeDraft(s), 'cup'); const e = s.tk.e, d = s.tk.d; L.clearResult(s); assert.ok(draft(s, r, new Date(at(0).getTime() + n * 6e4))); assert.deepEqual([s.tk.e, s.tk.d], [e, d], 'costs none, brings none'); assert.equal(TK.freeDraft(s), ''); s.league.dc = L.migrate(clone(s)).league.dc; assert.equal(TK.freeDraft(s), ''); }
    assert.equal(G.playDraftCup(s, r).ok, true);
  }
  assert.equal(n, 2);
  const g = ready({ d: 3 }); draft(g, r, at(0)); G.startDraftCup(g, r); G.playDraftCup(g, r); L.clearResult(g); const d = g.tk.d;
  draft(g, r, at(0), { stop: 1 }); assert.equal(g.tk.d, d); assert.equal(TK.freeDraft(g), '', 'given up: the next one costs a ticket');
});

test('a tournament gives its tickets once a day that was given: no further run, no clock set forward or back brings them again, and its +3 stays with the server\'s day', () => {
  const cup = (s, id, now, k) => { G.startCup(s, G.BESTXI_AT, id, rng(k), now); let r = null; while (G.cupRun(s)) r = end(s, G.playCupRound(s, rng(k + 7), now), now); return r; };
  for (const online of [true, false]) {
    const s = ready({ d: 50, e: 50 }); s.tk.day = TK.dayNo(at(0)); s.tk.o = 0; let won = 0;
    for (let k = 0; k < 30; k++) { TK.setTruth(online ? at(0).getTime() : null); if (!online) TK.daily(s, at(k)); s.league.packs = []; const h = s.tk.n; const r = cup(s, 't3', at(online ? (k % 2 ? k : -k) : k), k); if (r && r.champion) { won += 1; assert.ok(s.tk.n - h <= 2 + 3); } }
    const days = online ? 0 : 1, packs = 30;   // (off line the clock gives tomorrow's once; the packs of the prizes roll their own)
    assert.ok(won > (online ? 0 : 5), `${won} won`); assert.equal(s.tk.day - TK.dayNo(at(0)), days);
    assert.ok(s.tk.c === 1 << 2, 'marked'); assert.equal(TK.waiting(s, TK.T.cup.t3, 't3', at(0)), null); assert.deepEqual(TK.waiting(s, TK.T.cup.t4, 't4', at(0)), { h: 1 });
    if (online) assert.equal(G.cupDay(s, 't3', at(9)).runs, packs, 'the clock of the device starts no new day of the cup');
  }
  TK.setTruth(null);
  const s = ready(); s.tk.day = TK.dayNo(at(0)); s.tk.o = 0; assert.deepEqual(TK.claimed(s, TK.T.cup.t5, 't5', at(0)), { h: 2 }); assert.equal(TK.claimed(s, TK.T.cup.t5, 't5', at(0)), null);
  const back = clone(s); delete back.tk; assert.equal(TK.claimed(L.migrate(back), TK.T.cup.t5, 't5', at(0)), null, 'an older page does not forget it');
  TK.setTruth(at(1).getTime()); assert.deepEqual(TK.claimed(s, TK.T.cup.t5, 't5', at(1)), { h: 2 }, 'tomorrow again'); TK.setTruth(null);
});

test('a newcomer may begin six drafts for nothing and give them up, then each costs one; whoever has no team and no ticket can always draft', () => {
  const s = L.newSave(at(0)), r = rng(5); let free = 0;
  for (let i = 0; i < 40 && s.tk.d > 0; i++) { const d = s.tk.d; draft(s, r, at(0), { stop: 1 }); if (s.tk.d === d) free += 1; }
  assert.equal(free, TK.T.tries); assert.equal(s.tk.d, 0); assert.equal(TK.freeDraft(s), 'first', 'no team, no ticket: never shut out');
  const back = clone(s); delete back.tk; assert.equal(L.migrate(back).tk.b, TK.T.tries, 'an older page does not forget it');
  const t = ready({ d: 3 }); t.stats.drafts = 2; t.tk.b = TK.T.tries; assert.equal(TK.freeDraft(t), '');
  t.tk.b = 0; for (let i = 0; i < 5; i++) { L.startDraft(t, '321', at(0)); L.abandonDraft(t); } assert.equal(t.tk.b, 0, 'left before the first spin: not counted');
});

test('드래프트 대회 given up and begun again with the team of a free draft: no further free ones, also after a reload', () => {
  let s = ready({ d: 6, e: 0 }); const r = rng(6); let n = 0;
  draft(s, r, at(0)); assert.equal(s.tk.d, 5);
  for (let i = 0; i < 12; i++) {
    assert.equal(G.startDraftCup(s, r).ok, true); G.playDraftCup(s, r); const d = s.tk.d; L.clearResult(s);
    assert.ok(draft(s, r, new Date(at(0).getTime() + (i + 1) * 6e4))); if (s.tk.d === d) n += 1; if (i % 2) s = L.migrate(clone(s)); G.quitDraftCup(s); s.tk.d = 6;
  }
  assert.ok(n <= 6, `${n} of 12 free: only behind a paid one`);
});

test('an old save is told of the tickets once: when it is opened again they are its own', () => {
  const raw = clone(ready()); delete raw.tk; raw.social.noticeSeen = [];
  const s = L.migrate(raw); assert.equal(TK.isFirst(s), true); const again = L.migrate(clone(s)); assert.deepEqual(hold(again), hold(s)); assert.equal(TK.isFirst(again), false);
});

test('오늘의 드래프트 takes no ticket and brings none', async () => {
  const { readFileSync } = await import('node:fs');
  for (const f of ['day.js', 'day-rules.js', 'day-data.js']) assert.ok(!/tickets\.js|startDraft\(|L\.spin\(/.test(readFileSync(new URL(`../game/${f}`, import.meta.url), 'utf8')), f);
});

test('nobody is ever stopped, and nothing runs round for ever: 3,000 steps of weak, average and strong ones, of one who loses all, one without coins, one who gives every draft up', () => {
  for (const [name, o] of Object.entries({ weak: { stars: 0 }, strong: { stars: 5 }, loses: { lose: true }, poor: { poor: true }, 'poor, loses, gives up': { lose: true, poor: true, quit: true }, 'only matches': { taste: 'm' }, 'only drafts': { taste: 'd' }, 'hard ones': { v: 2, taste: 'm' } })) {
    const s = L.newSave(at(0)), r = rng(11); Object.assign(s.tk, { e: 1, n: 0, h: 0, d: 0 });
    for (let i = 0; i < 3; i++) { draft(s, r, new Date(at(0).getTime() + i)); L.clearResult(s); }
    if (o.stars) for (const id of Object.keys(s.copies)) s.enh[id] = o.stars;
    Object.assign(s.tk, { e: 1, n: 0, h: 0, d: 0 });
    let m = 0, d = 0, top = 0;
    for (let k = 0; k < 3000; k++) {
      if (o.poor) s.coins = 0;
      s.league.packs = [];
      const v = [o.v || 0, 1, 0, 2].find((x) => TK.canPlay(s, x)), canM = v !== undefined, canD = TK.canDraft(s);
      assert.ok(canM || canD, `${name}: stopped at step ${k}, ${hold(s)}`);
      if (canM && (o.taste !== 'd' || !canD) && (o.taste === 'm' || !canD || k % 3)) {
        L.syncBestXI(s); const e = G.playStadium(s, G.BESTXI_AT, 's1', r, at(0), v); assert.equal(e.ok, true, `${name}: ${e.reason}`); end(s, e, at(0)); m += 1; if (o.lose) s.league.tr = 0;
      } else { draft(s, r, new Date(at(0).getTime() + 1000 * (k + 9)), { stop: o.quit ? 1 : 9 }); L.clearResult(s); d += 1; }
      top = Math.max(top, s.tk.e, s.tk.d);
    }
    assert.ok(m > 300 && d > 20 && top <= TK.T.low.e + TK.T.draft.e, `${name}: ${m} matches, ${d} drafts, most ${top}`);
  }
});

test('prizes: one row in the table; 쉬움 as ever, 보통 and 어려움 more for a win; fee, draw and loss the same; also in a tournament, and what the card says is what is paid', () => {
  assert.deepEqual(TK.T.prize, [1, 1.5, 3]);
  const seen = new Set();
  for (const id of ['s1', 's5', 's9', G.currentSpecial(at(0)).def.id]) for (const v of [0, 1, 2]) for (let k = 0; k < 12; k++) {
    const s = ready({ e: 9, n: 9, h: 9 }), base = [...T.STADIUMS, ...T.SPECIALS].find((d) => d.id === id), said = G.atLevel(base, v), c = s.coins, tr = s.league.tr;
    const r = end(s, G.playStadium(s, G.BESTXI_AT, id, rng(k * 7 + v), at(0), v), at(0)), won = r.result === 'W';
    seen.add(`${v}${r.result}`);
    assert.equal(said.fee, base.fee); assert.equal(said.coins, Math.round(base.coins * TK.T.prize[v]));
    assert.equal(s.coins - c, won ? said.coins - r.fee : r.result === 'L' ? -r.fee : 0, `${id} ${v} ${r.result}`);
    assert.equal(s.league.tr - tr, won ? said.trophies : r.result === 'L' ? -base.lose : 0, `${id} ${v} ${r.result}`);
  }
  assert.ok(['0W', '1W', '2W', '0L', '1L', '2L'].every((x) => seen.has(x)), [...seen].join());
  const c = ready(); G.startCup(c, G.BESTXI_AT, 't1', rng(1), at(0), 2);
  const card = G.atLevel(G.cupList(c, at(0), true).find((x) => x.id === 't1'), 2), run = G.cupRun(c);
  assert.deepEqual(card.offers, run.offers); assert.deepEqual(run.offers.map((o) => o.mile), T.CUPS[0].miles.map((m) => m * 3)); const was = c.league.tr, r = end(c, G.playCupRound(c, rng(2), at(0)), at(0));
  assert.equal(r.won, true); assert.equal(c.league.tr - was, run.offers[0].gain);
  // an older page that drops the level of a waiting match: a 쉬움 opponent and a 쉬움 prize, never one without the other
  const h = ready(); G.startHandMatch(h, G.BESTXI_AT, 's3', rng(5), at(0), 2); delete h.league.lm.v; const m = h.coins, f = end(h, G.finishHandMatch(h, { gf: 2, ga: 0, scorers: [], mom: null }, at(0)), at(0)); assert.equal(f.prize, T.STADIUMS[2].coins); assert.ok(h.coins >= m);
});

test('no coins, no 쉬움: a draft is open, and it brings matches; the number a day has gone from every text', async () => {
  const { readFileSync, readdirSync } = await import('node:fs');
  const dir = new URL('../game/', import.meta.url);
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.js'))) assert.ok(!/하루 50|bestXIDay|BESTXI_DAY_M/.test(readFileSync(new URL(f, dir), 'utf8').replace(/이제 하루 50경기 제한이 없어요/, '')), f);
});

let bad = 0;
for (const [name, fn] of tests) { try { await fn(); console.log('ok -', name); } catch (err) { bad += 1; console.error('FAIL', name, '\n', err); } }
console.log(`tickets.test.js: ${tests.length - bad}/${tests.length} tests passed`);
process.exit(bad ? 1 : 0);
