// node tests/goals.test.js - 이번 주 도전, the 감독 수첩 and the matches by hand (goal-data.js, goal-rules.js, their hooks in
// logic.js and league.js; 2026-12-23): a week off costs nothing, every goal can be reached by the one who gets it, nothing is counted
// twice or lost, and an older build in between loses nothing.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { FORMATIONS, FORMATION_IDS, LABS, buildDB } from '../game/data.js';
import * as L from '../game/logic.js';
import * as G from '../game/league.js';
import * as D from '../game/goal-data.js';
import * as R from '../game/goal-rules.js';
import { STADIUMS, SPECIALS, CUPS, LEAGUES } from '../game/league-data.js';

const tests = [];
const test = (name, fn) => tests.push([name, fn]);
const clone = (x) => JSON.parse(JSON.stringify(x));
const DB = buildDB();
const rngOf = (seed) => () => { seed = (seed + 0x6d2b79f5) >>> 0; let t = seed; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const day = (y, m, d, h = 12) => new Date(y, m - 1, d, h);
const WED = day(2026, 12, 23), MON = day(2026, 12, 28);
const KH = 'KH01-1', XI = { 321: ['KL04-1', 'SY02-0', 'KH01-1', 'SY02-1', 'SY03-1', 'SYB-1', 'KH01-2'] };

/** A seven for a formation: the best card of each slot's lab, one card of a player. */
function seven(formation, labs) {
  const ids = [], used = new Set();
  FORMATIONS[formation].slots.forEach((slot, i) => {
    const c = DB.cards.filter((x) => x.pos === slot.pos && x.lab === labs[i] && !used.has(x.person)).sort((a, b) => b.ovr - a.ovr)[0];
    ids.push(c.id); used.add(c.person);
  });
  return ids;
}
/** A player who has played for a while: every card, a 베스트 VII with some stars, a league. */
function player(lv = 3, over = {}) {
  const s = L.newSave();
  for (const c of DB.cards) L.addCopy(s, c.id);
  s.bestXI = { formation: '321', slots: XI[321].slice(), at: 1, auto: true };
  for (const id of s.bestXI.slots) s.enh[id] = 4;
  s.coins = 5e6;
  Object.assign(s.league, { lv, peak: lv, tr: LEAGUES[lv - 1].min + 5 });
  Object.assign(s.league.stat, { w: 40, p: 60, cw: 1 });
  s.stats.drafts = 40;
  return Object.assign(s, over);
}
const finish = (w) => { for (const id of w.ids) { const g = D.weekGoal(w, id); w.prog[id] = g.set ? (1 << g.n) - 1 : g.n; } };
/** Ends the set by an event, as the game does: all but the last step is there already. */
function endSet(s, now) {
  const w = L.weekSet(s, now);
  finish(w);
  w.end = D.weekNo(now);
  return w;
}

test('출석: a day off, a month off, half a year off: the row waits, its amounts stay', () => {
  const s = L.newSave();
  let now = day(2026, 12, 23), got = [];
  for (const wait of [1, 1, 3, 40, 200, 1, 7, 1]) { const r = L.claimDaily(s, now); assert.equal(r.ok, true); got.push(r.reward); now = new Date(now.getTime() + wait * 864e5); }
  assert.deepEqual(got.slice(0, 7), L.DAILY_REWARDS ? L.DAILY_REWARDS.slice(0, 7) : got.slice(0, 7));
  assert.deepEqual([s.daily.streak, L.dailyStatus(s, now).day], [8, 2]);
});

test('이번 주 도전: every goal has its id for good, a kind, words that fit, and somebody it fits', () => {
  assert.equal(new Set(D.WEEK_DEFS.map((d) => d.id)).size, D.WEEK_DEFS.length);
  for (const d of D.WEEK_DEFS) {
    assert.match(d.id, /^[a-z0-9]{3}$/, d.id);
    for (const size of [0, 1, 2]) { const g = D.weekGoal({ size, prog: {} }, d.id); assert.ok(D.WEEK_KINDS.some((k) => k.id === d.kind) && g.n > 0 && g.n <= 100 && [...g.text].length <= 18, g.text); assert.ok(!/[.!?]|요$|다$|undefined/.test(g.text) && (g.n === 1 || g.text.includes(String(g.n))), g.text); }
    assert.ok(R.placeOf(player(), d.go).label, d.go);
  }
  // three different kinds, whoever it is and whichever week; for each goal there is somebody who gets it
  const seen = new Set(), with_ = (s, f) => { f(s); return s; };
  const people = [L.newSave(), player(1), player(2), player(3), player(4), player(5), with_(player(5), (s) => { s.league.stat.w = 900; s.goals.hand.w = { easy: 1 }; s.goals.hand.last = 'ek'; s.settings.formation = s.bestXI.formation = '231'; }),
    with_(player(4), (s) => { s.goals.hand.w = { normal: 3, hard: 1 }; s.goals.hand.last = 'nk'; s.settings.formation = s.bestXI.formation = '222'; for (const l of LABS) s.goals.lab[l.code] = 9; delete s.goals.lab.PP; }),
    with_(player(3), (s) => { for (const c of DB.cards.slice(0, 5)) s.copies[c.id] = 9; }), ...['231', '222'].map((f) => with_(player(3), (s) => { for (const o of FORMATION_IDS) if (o !== f) s.goals.fm[o] = 5; })),
    ...[82, 84, 86, 88].map((rating) => with_(player(3), (s) => { s.history = [{ rating }, { rating }]; })), ...LABS.map((l) => with_(player(3), (s) => { for (const o of LABS) s.goals.lab[o.code] = o === l ? 0 : 5; for (const f of FORMATION_IDS) s.goals.fm[f] = f === '312' ? 0 : 5; }))];
  for (const p of people) for (let k = 0; k < 120; k++) {
    const s = clone(p), w = L.weekSet(s, new Date(WED.getTime() + k * 7 * 864e5));
    assert.deepEqual(w.ids.map((id) => D.WEEK_DEFS.find((d) => d.id === id).kind), ['match', 'team', 'other']);
    assert.ok(!(w.ids[1] === 'lab' && /^l/.test(w.ids[2])), 'not the same lab goal twice');
    w.ids.forEach((id) => seen.add(id));
  }
  assert.deepEqual(D.WEEK_DEFS.map((d) => d.id).filter((id) => !seen.has(id)), []);
});

test('이번 주 도전: a newcomer is asked for nothing out of reach', () => {
  const now = WED, first = new Set();
  for (let k = 0; k < 300; k++) L.weekSet(L.newSave(), new Date(now.getTime() + k * 7 * 864e5)).ids.forEach((id) => first.add(id));
  assert.deepEqual([...first].sort(), ['f31', 'hd1', 'lab', 'mix', 'r80', 'win'], 'no special ground, no cup, no star, no lab without its cards');
  assert.ok(!first.has('f32'), 'nor the formation everybody starts with');
  // what is asked for fits what they have
  const poor = L.newSave(); poor.league.lv = 5; poor.league.tr = LEAGUES[4].min;
  for (let k = 0; k < 200; k++) {
    const s = clone(poor); s.goals = D.newGoals();
    for (const id of L.weekSet(s, new Date(now.getTime() + k * 7 * 864e5)).ids) assert.ok(!['enh', 'cup', 'hh1', 'hw2', 'lkh', 'lsy', 'lkl', 'lpp', 'r82', 'r84', 'r86', 'r88'].includes(id), id);
  }
  // a rating is asked for when two of the last teams had it
  const s = player(3); s.history = [90, 86, 85, 84, 84, 82].map((rating) => ({ rating }));
  const asked = new Set();
  for (let k = 0; k < 200; k++) { s.goals = D.newGoals(); L.weekSet(s, new Date(now.getTime() + k * 7 * 864e5)).ids.filter((x) => /^r8/.test(x)).forEach((x) => asked.add(x)); }
  assert.deepEqual([...asked], ['r86']);
});

test('이번 주 도전: a new set on the Monday after the old one is done and its ticket taken; an open one waits as long as it takes', () => {
  const s = player();
  const first = clone(L.weekSet(s, WED));
  assert.deepEqual([D.weekNo(day(2026, 1, 5)), D.weekNo(day(2026, 1, 4)), D.weekNo(WED), D.weekNo(day(2026, 12, 27, 23)), D.weekNo(day(2026, 12, 28, 0))], [0, -1, 50, 50, 51]);
  const begun = clone(s); begun.goals.week.prog = Object.fromEntries(first.ids.map((id) => [id, 1]));
  assert.deepEqual([L.weekSet(begun, day(2027, 6, 1)).ids, Object.keys(begun.goals.week.prog)], [first.ids, first.ids], 'half a year away');
  assert.deepEqual([R.weekStatus(s, WED).state, R.weekStatus(s, WED).say], ['open', '0/3 달성 · 기한 없음']);
  assert.deepEqual(L.claimWeek(s, WED), { ok: false, reward: 0, reason: '아직 달성하지 않았어요' });
  endSet(s, WED);
  assert.deepEqual([R.weekStatus(s, WED).state, L.claimableBreakdown(s, WED).week], ['ready', 1]);
  assert.deepEqual(L.weekSet(s, day(2027, 3, 1)).ids, first.ids, 'the ticket does not run out');
  const coins = s.coins, mom = s.inv.mom, total = L.claimableCount(s, WED);
  assert.deepEqual(L.claimWeek(s, WED), { ok: true, reward: 0, rewardItems: { pick: 0, mom: 1 }, rewardTitle: '', rewardText: 'MOM 티켓 1장', n: 1 });
  assert.deepEqual([s.inv.mom - mom, s.coins, L.claimableCount(s, WED)], [1, coins, total - 1]);
  assert.deepEqual(L.claimWeek(s, WED).reason, '이미 받았어요');
  assert.deepEqual([R.weekStatus(s, WED).state, R.weekStatus(s, WED).say], ['taken', '새 도전 · 다음 주 월요일']);
  assert.deepEqual(L.weekSet(s, day(2026, 12, 27, 23)).ids, first.ids, 'Sunday evening');
  const next = L.weekSet(s, MON);
  assert.deepEqual([next.ids.some((id) => first.ids.includes(id)), next.prog, next.end, next.n], [false, {}, null, 1]);
  assert.equal(L.claimWeek(s, MON).ok, false);
});

test('이번 주 도전: finished weeks ago and claimed today, the next one comes on the next Monday at the latest', () => {
  const s = player();
  endSet(s, WED);
  assert.equal(L.claimWeek(s, day(2027, 2, 3)).ok, true);
  assert.equal(L.weekSet(s, day(2027, 2, 3)).n, 1);
  assert.equal(R.weekStatus(s, day(2027, 2, 3)).state, 'open', 'the Monday has long passed: the new one is there at once');
});

test('이번 주 도전: a clock that jumps makes nobody wait and pays nothing twice', () => {
  const s = player();
  endSet(s, day(2030, 1, 1));               // finished while the clock was years ahead
  L.claimWeek(s, day(2030, 1, 1));
  assert.equal(L.weekSet(s, WED).end, D.weekNo(WED), 'the mark comes back with the clock');
  assert.equal(R.weekStatus(s, MON).state, 'open', 'and the next Monday is this one');
  const mom = s.inv.mom;
  for (const d of [WED, day(2025, 1, 1), day(2031, 5, 5), WED, MON]) { L.claimWeek(s, d); L.weekSet(s, d); }
  assert.equal(s.inv.mom, mom, 'a clock alone finishes no set');
  for (const bad of [new Date(NaN), undefined, null, 0, 'x']) assert.doesNotThrow(() => R.weekStatus(player(), bad));
});

test('이번 주 도전: two tabs draw the same three; the next set shares none with the last', () => {
  for (let k = 0; k < 150; k++) {
    const now = new Date(WED.getTime() + k * 7 * 864e5), s = player(1 + (k % 5)), t = clone(s);
    assert.deepEqual(L.weekSet(s, now), L.weekSet(t, now));
    const ids = endSet(s, now).ids.slice();
    L.claimWeek(s, now);
    const next = L.weekSet(s, new Date(now.getTime() + 7 * 864e5));
    assert.ok(!next.ids.some((id) => ids.includes(id)), `${ids} -> ${next.ids}`);
  }
});

test('이번 주 도전: every goal is reached by what its words say, step by step, and by nothing else', () => {
  const win = (more = {}) => ({ k: 'match', won: true, kind: 's', id: 's1', gf: 3, lab: '', labs: 3, formation: '321', drafted: true, champion: false, first: false, ...more });
  const does = {
    win: win(), gol: win({ won: false, gf: 5 }), cpw: win({ kind: 'c', id: 't1' }), cup: win({ kind: 'c', id: 't1', champion: true }),
    lab: { k: 'draft', lab: 'KH', rating: 80, chem: 10 }, chm: { k: 'draft', lab: '', rating: 80, chem: 50 }, mix: win({ labs: 4 }), drf: win(), enh: { k: 'star' },
    spc: win({ kind: 'x', id: 'x1' }), gnd: win({ first: true }), hd1: { k: 'hand', rank: 0, win: false }, hw2: { k: 'hand', rank: 1, win: true }, hh1: { k: 'hand', rank: 2, win: true },
    ...Object.fromEntries([80, 82, 84, 86, 88].map((r) => [`r${r}`, { k: 'draft', lab: '', rating: r, chem: 0 }])),
    ...Object.fromEntries(D.WEEK_DEFS.filter((d) => d.formation).map((d) => [d.id, win({ formation: d.formation })])), ...Object.fromEntries(D.WEEK_DEFS.filter((d) => d.lab).map((d) => [d.id, win({ lab: d.lab })])),
  };
  const lost = win({ won: false, gf: 0 }), nothing = [lost, { k: 'draft', lab: '', rating: 79, chem: 49 }];
  for (const d of D.WEEK_DEFS) for (const size of [0, 1, 2]) {
    const w = { on: 0, ids: [d.id], size, prog: {}, end: null, got: false, n: 0 }, had = () => D.weekGoal(w, d.id).had, { n, text } = D.weekGoal(w, d.id), hit = [{ id: d.id, text }];
    for (const ev of nothing) assert.deepEqual(D.countWeek(w, ev, WED), [], d.id);
    if (d.set) {
      for (const id of ['s1', 's1', 's2', 'x3', 's1', 's4'].slice(0, n === 5 ? 6 : 5)) assert.deepEqual(D.countWeek(w, win({ id }), WED), [], 'the same place counts once');
      assert.deepEqual([had(), D.countWeek(w, win({ id: 't1', kind: 'c' }), WED), D.countWeek(w, win({ id: 's9' }), WED)], [n - 1, [], hit], 'a cup is no ground');
    } else {
      const each = d.id === 'gol' ? 5 : 1;
      for (let k = each; k < n; k += each) { assert.deepEqual(D.countWeek(w, does[d.id], WED), [], d.id); assert.equal(had(), k, d.id); }
      assert.deepEqual(D.countWeek(w, does[d.id], WED), hit, d.id);
    }
    assert.deepEqual([had(), w.end], [n, 50], d.id);
    assert.deepEqual(D.countWeek(w, does[d.id] || win(), WED), [], 'over is over');
  }
});

test('이번 주 도전: as large as the player is busy, so it lasts longer than one evening of the third month', () => {
  const size = (w) => { const s = player(); s.league.stat.w = w; return L.weekSet(s, WED).size; };
  assert.deepEqual([0, 19, 20, 149, 150, 5000].map(size), [0, 0, 1, 1, 2, 2]);
  for (const d of D.WEEK_DEFS) { const n = [0, 1, 2].map((z) => D.weekGoal({ size: z, prog: {} }, d.id).n); assert.ok(n[0] <= n[1] && n[1] <= n[2], d.id); }
  // a set keeps the size it was drawn in, also over a save
  const s = player(); s.league.stat.w = 149;
  const w = L.weekSet(s, WED); s.league.stat.w = 150; w.prog = Object.fromEntries(w.ids.map((id) => [id, 1]));
  assert.equal(L.weekSet(s, MON).size, 1);
  assert.equal(L.migrate(clone(s)).goals.week.size, 1);
});

test('이번 주 도전: on a Monday a goal nobody has touched is exchanged, one that was begun waits', () => {
  for (let k = 0; k < 200; k++) {
    const now = new Date(WED.getTime() + k * 7 * 864e5), mon = new Date(now.getTime() + 5 * 864e5), s = player(1 + (k % 5)), was = L.weekSet(s, now).ids.slice(), i = k % 3;
    s.goals.week.prog = { [was[i]]: 1 };
    const t = clone(s), sun = clone(s);
    const next = L.weekSet(s, mon);
    assert.equal(next.ids[i], was[i]);
    assert.deepEqual([next.prog, next.end, next.n, next.on], [{ [was[i]]: 1 }, null, 0, D.weekNo(mon)]);
    next.ids.forEach((id, j) => { if (j !== i) assert.ok(!was.includes(id), `${was} -> ${next.ids}`); });
    assert.ok(!(next.ids[1] === 'lab' && /^l/.test(next.ids[2])));
    assert.deepEqual(L.weekSet(t, mon), next, 'the same in a second tab');
    assert.deepEqual(L.weekSet(s, new Date(mon.getTime() + 6 * 864e5)).ids, next.ids, 'once a week');
    assert.deepEqual(L.weekSet(sun, new Date(mon.getTime() - 864e5)).ids, was, 'not before the Monday');
  }
  // a clock that was ahead for a moment does not hold the exchange back
  const s = player(); L.weekSet(s, day(2030, 1, 1));
  assert.equal(L.weekSet(s, WED).on, D.weekNo(WED));
  const ids = s.goals.week.ids.slice();
  assert.ok(!L.weekSet(s, MON).ids.some((id) => ids.includes(id)));
  // a newcomer who has not won yet: the same goal once more rather than one out of reach
  for (let k = 0; k < 60; k++) { const n = L.newSave(); for (let w = 0; w < 4; w++) assert.equal(L.weekSet(n, new Date(WED.getTime() + (k * 4 + w) * 7 * 864e5)).ids[0], 'win'); }
});

test('이번 주 도전: a goal this build does not know (a newer build came first) costs the set, never the count of finished ones', () => {
  const s = player(); L.weekSet(s, WED);
  Object.assign(s.goals.week, { ids: ['zzy', 'mix', 'hd1'], prog: { mix: 1 }, n: 21 });
  const m = L.migrate(clone(s));
  assert.equal(JSON.stringify(L.migrate(clone(m))), JSON.stringify(m), 'stable');
  assert.deepEqual([m.goals.week.n, m.social.noticeSeen.filter((x) => D.isGoalNote(x) && x.startsWith('gw')).length], [21, 1]);
  assert.deepEqual([R.monthGoals(m, WED).groups.flatMap((g) => g.rows).find((r) => r.id === 'week').n, R.weekStatus(m, WED).goals.length, m.goals.week.n], [21, 3, 21]);
  const old = L.migrate(clone(s)); delete old.goals;
  assert.equal(L.migrate(old).goals.week.n, 21, 'also through an older build');
});

test('a real match counts for the lab, the formation, the ground and the week; a defeat for nothing but the goals scored', () => {
  const s = player(5);
  s.bestXI = { formation: '222', slots: seven('222', ['SY', 'KL', 'KH', 'KH', 'KH', 'KH', 'SY']), at: 1, auto: true };
  for (const id of s.bestXI.slots) s.enh[id] = 5;
  const w = L.weekSet(s, WED); w.ids = ['gol', 'mix', 'f22']; w.size = 0; s.league.stat.w = 5; w.prog = {};
  let r = G.playStadium(s, G.BESTXI_AT, 's1', rngOf(1), WED);
  assert.deepEqual([r.result, s.goals.lab, s.goals.fm, s.goals.gr], ['W', { KH: 1 }, { 222: 1 }, { s1: 8 }]);
  assert.deepEqual([s.goals.week.prog.gol, s.goals.week.prog.f22, s.goals.week.prog.mix], [r.match.gf, 1, undefined]);
  assert.deepEqual(r.goals, [{ kind: 'stamp', id: 's1', text: '2-2-2로 첫 승' }]);
  r = G.playStadium(s, G.BESTXI_AT, 's1', rngOf(2), WED);
  assert.deepEqual([r.goals, s.goals.fm], [[], { 222: 2 }], 'a second win there is no news');
  s.goals.fm[222] = 9;
  r = G.playStadium(s, G.BESTXI_AT, 's2', rngOf(3), WED);
  assert.deepEqual(r.goals.map((g) => g.text).filter((x) => x !== '15골 넣기'), ['2-2-2 10승', '2-2-2로 3승', '2-2-2로 첫 승'], 'the best first');
  // beaten: nothing counted but what was scored
  const weak = player(5), was = clone(weak.goals);
  for (const id of weak.bestXI.slots) weak.enh[id] = 0;
  weak.history = [{ at: 5, formation: '321', ids: XI[321], rating: 80, power: 80 }];
  const x = G.playStadium(weak, 5, 's8', rngOf(4), WED);
  assert.ok(x.ok, x.reason);
  assert.equal(x.result, 'L');
  assert.deepEqual([weak.goals.lab, weak.goals.fm, weak.goals.gr, x.goals], [was.lab, was.fm, was.gr, []]);
});

test('a cup won with four of a lab leaves its stamp, a cup won with a mixed team none; both count as a cup won', () => {
  for (const [labs, want] of [[['KL', 'KH', 'KH', 'KH', 'KH', 'SY', 'SY'], { t1: 1 }], [['KL', 'KH', 'PP', 'KH', 'SY', 'PP', 'SY'], {}]]) {
    const s = player(5);
    s.bestXI = { formation: '321', slots: seven('321', labs), at: 1, auto: true };
    for (const id of s.bestXI.slots) s.enh[id] = 5;
    const c = G.startCup(s, G.BESTXI_AT, 't1', rngOf(9), WED);
    assert.equal(c.ok, true, c.reason);
    let r = null, seed = 20;
    do { r = G.playCupRound(s, rngOf(seed++), WED); if (r.shootout) r = G.autoShootout(s, rngOf(seed++), WED); assert.ok(r.ok, r.reason); } while (!r.done);
    assert.equal(r.champion, true);
    assert.deepEqual(s.goals.cup, want);
    assert.equal(s.goals.fm[321], 3);
    assert.equal(r.goals.some((g) => g.kind === 'stamp'), !!want.t1);
    assert.equal(R.monthGoals(s, WED).groups.find((g) => g.id === 'cup').rows.find((x) => x.id === 'cups').n, 2, 'one of before, one now');
  }
});

test('the rows of the 감독 수첩: the steps go up, the next one is always there, the words are ready', () => {
  for (const s of [L.newSave(), player(1), player(5)]) {
    const m = R.monthGoals(s, WED);
    assert.deepEqual(m.groups.map((g) => g.id), ['lab', 'fm', 'ground', 'cup', 'hand', 'career']);
    for (const g of m.groups) for (const r of g.rows) {
      assert.ok(r.steps.every((x, i) => i === 0 || x > r.steps[i - 1]), r.id);
      assert.equal(r.group, g.id);
      assert.ok(r.pct >= 0 && r.pct <= 100 && Number.isInteger(r.pct), `${r.id} ${r.pct}`);
      assert.ok(r.name && r.how && r.count && r.stepText && r.leftText && r.action.label, r.id);
      assert.ok(![r.name, r.how, r.count, r.stepText, r.leftText].some((t) => /undefined|NaN|null/.test(t)), JSON.stringify(r));
      if (!r.done) assert.ok(r.left > 0 && r.to > r.n, r.id);
    }
    assert.ok(m.near.length >= 1 && m.near.length <= 3);
    assert.equal(new Set(m.near.map((r) => r.group)).size, m.near.length, 'different ways to play');
  }
  // at least five different ways to play have a goal of months for somebody in the 레전드 리그 with every card
  const late = player(5);
  late.goals.lab = { KH: 120 }; late.goals.fm = { 321: 300 };
  const open = R.monthGoals(late, WED).groups.filter((g) => g.rows.some((r) => !r.done));
  assert.ok(open.length >= 5, open.map((g) => g.id).join());
  assert.equal(R.monthGoals(late, WED).groups.find((g) => g.id === 'career').rows.some((r) => r.id === 'season'), true);
  assert.equal(R.monthGoals(player(4), WED).groups.find((g) => g.id === 'career').rows.some((r) => r.id === 'season'), false);
  const row = R.monthGoals(late, WED).groups[0].rows[0];
  assert.deepEqual([row.id, row.count, row.stepText, row.leftText, row.pct, row.title, row.tier], ['lab-KH', '120/200승', '2단계', '80승 남음', 60, '강현 연구실 감독', 'reg']);
});

test('a finished 감독 수첩 stays finished, and so does every row on its own', () => {
  const s = player(5);
  for (const l of LABS) s.goals.lab[l.code] = 5000;
  for (const f of FORMATION_IDS) s.goals.fm[f] = 5000;
  for (const d of [...STADIUMS, ...SPECIALS]) s.goals.gr[d.id] = 15;
  for (const d of CUPS) s.goals.cup[d.id] = 15;
  s.goals.hand = { w: { hard: 100 }, last: '', done: 4095 };
  L.weekSet(s, WED).n = 52;
  s.league.stat.w = 9999; s.league.stat.cw = 200;
  const m = R.monthGoals(s, WED), rows = m.groups.flatMap((g) => g.rows).filter((r) => D.COUNT_ROWS.some((x) => x.id === r.id));
  assert.equal(rows.length, D.COUNT_ROWS.length);
  assert.ok(rows.every((r) => r.done && r.pct === 100 && r.step === r.of && r.leftText === '모두 달성'));
  assert.deepEqual(L.TITLE_DEFS.filter((t) => t.goal).every((t) => L.titlesOf(s).includes(t.name)), true);
  assert.deepEqual([R.stampRow(s, 's9').next, R.stampRow(s, 't6').n, R.practiceTask(s)], ['', 4, null]);
  assert.deepEqual(L.migrate(clone(s)).goals, s.goals);
});

test('칭호 of the 감독 수첩: there with the count that earns them, chosen like every other', () => {
  for (const t of L.TITLE_DEFS.filter((x) => x.goal)) {
    const s = L.newSave(), g = s.goals;
    const set = (n) => {
      if (t.goal === 'week') g.week = { ...L.weekSet(s, WED), n };
      else if (t.goal === 'hard') g.hand.w.hard = n;
      else if (t.goal === 'task') g.hand.done = (1 << n) - 1;
      else if (t.goal === 'lab') for (const l of LABS) g.lab[l.code] = n;
      else if (t.goal === 'fm') for (const f of FORMATION_IDS) g.fm[f] = n;
      else if (t.goal.startsWith('lab-')) g.lab[t.goal.slice(4)] = n;
      else { const ids = (t.goal === 'cup' ? CUPS : [...STADIUMS, ...SPECIALS]).map((d) => d.id); const o = g[t.goal === 'cup' ? 'cup' : 'gr']; let left = n; for (const id of ids) { const k = Math.min(4, left); if (k) o[id] = (1 << k) - 1; else delete o[id]; left -= k; } }
    };
    set(t.n - 1);
    assert.equal(L.titlesOf(s).includes(t.name), false, t.name);
    set(t.n);
    assert.ok(L.titlesOf(s).includes(t.name), t.name);
    assert.equal(L.setTitle(s, t.name).ok, true);
    assert.equal(L.titleOf(s), t.name);
    assert.match(L.titleList(s).find((x) => x.name === t.name).how, /^감독 수첩 · .+ [\d,]+(승|번|개)$/);
  }
});

test('the badge others see: the furthest step, a short code, and nothing but a badge comes out of a strange one', () => {
  assert.deepEqual([R.badgeOf(L.newSave()), R.badgeCode(L.newSave())], [null, '']);
  const s = player(5); s.league.stat.w = 0; s.league.stat.cw = 0; s.enh = {};
  assert.equal(R.badgeOf(s), null);
  s.goals.lab.PP = 210; s.goals.fm[321] = 60;
  assert.deepEqual(R.badgeOf(s), { id: 'lab-PP', group: 'lab', name: '박박 연구실', step: 3, of: 5, tier: 'ace', text: '박박 연구실 3단계', how: '200승' });
  assert.equal(R.badgeCode(s), 'lab-PP.3');
  for (const r of ['lab-KH', 'fm-222', 'ground', 'cup', 'hard', 'task', 'week', 'cups', 'wins']) for (let k = 1; k <= 5; k++) { const b = R.readBadge(`${r}.${k}`); assert.deepEqual([b.id, b.step], [r, k]); assert.ok(`${r}.${k}`.length <= 12); }
  for (const bad of ['', 'x.1', 'lab-KH.6', 'lab-KH.0', 'lab-KH', 'constructor.1', '__proto__.1', 'lab-KH.1<b>', 'stars.1', 5, null, undefined, {}, ['lab-KH.1'], 'week.99']) assert.equal(R.readBadge(bad), null, String(bad));
});

/** What live-net gives at the end of a match by hand. */
const end = (level, gf, ga, more = {}) => ({ started: true, reason: 'full', me: 0, score: [gf, ga], level, stats: { men: Array.from({ length: 14 }, (_, i) => ({ goals: i === 0 ? gf : i === 7 ? ga : 0, assists: i === 1 ? 1 : 0, passes: 4, done: i < 7 ? 3 : 4, steals: 1, saves: 0 })) }, ...more });

test('연습: a match that was played to its end counts, one that was left does not', () => {
  const s = player();
  for (const reason of ['quit', 'left', 'lost', '']) assert.deepEqual([R.noteHand(s, end('easy', 5, 0, { reason }), WED).counted, s.goals.hand], [false, { w: {}, last: '', done: 0 }]);
  const r = R.noteHand(s, end('easy', 2, 1), WED);
  assert.deepEqual([r.counted, s.goals.hand.w, s.goals.hand.last, r.news.map((n) => n.text)], [true, { easy: 1 }, 'ek', ['연습 과제 2개', '연습 과제 · 연습 경기 승리', '연습 과제 · 도움 받은 골로 승리']]);
  assert.deepEqual(r.task, { id: 'mid', text: '보통 승리', no: 3, of: 12, done: 2 });
  assert.ok(r.facts.length >= 1 && r.facts[0].good && r.tip === null, 'with what went well');
  // the same result handed in again (a screen that is drawn twice) books nothing
  const same = end('hard', 1, 0), t = player();
  assert.deepEqual([R.noteHand(t, same, WED).counted, R.noteHand(t, same, WED).counted, R.noteHand(t, { ...same }, WED).counted, t.goals.hand.w], [true, false, false, { hard: 1 }]);
  R.noteHand(s, end('easy', 0, 0), WED); R.noteHand(s, end('hard', 0, 12), WED);
  assert.deepEqual(D.lastByHand(s.goals), [{ level: 'hard', by: -9 }, { level: 'easy', by: 0 }, { level: 'easy', by: 1 }]);
  assert.deepEqual(R.practiceRecord(s).map((x) => [x.name, x.wins, x.text]), [['쉬움', 1, '최근 1승 1무'], ['보통', 0, ''], ['어려움', 0, '최근 1패']]);
  // against a person (온라인 대전): no level, so no 과제 and no level's record; the coins of that match are the league's business
  const was = clone(s.goals.hand), coins = s.coins;
  assert.deepEqual([R.noteHand(s, end('', 3, 0, { me: 1, score: [0, 3] }), WED).counted, s.goals.hand, s.coins], [true, was, coins]);
  for (const bad of [null, undefined, {}, { reason: 'full' }, { reason: 'full', score: 'x' }, { reason: 'full', score: [1, 0], level: 'hard', stats: { men: 'x' } }]) assert.doesNotThrow(() => R.noteHand(player(), bad, WED));
  assert.doesNotThrow(() => R.noteHand(null, end('easy', 1, 0), WED));
});

test('연습: the record of a level holds its last five, in a small field, whatever is played', () => {
  const s = player(), r = rngOf(5);
  for (let k = 0; k < 400; k++) R.noteHand(s, end(['easy', 'normal', 'hard'][Math.floor(r() * 3)], Math.floor(r() * 5), Math.floor(r() * 5)), WED);
  assert.ok(s.goals.hand.last.length <= 30, s.goals.hand.last);
  for (const x of R.practiceRecord(s)) assert.equal(x.last.length, 5);
  assert.deepEqual(L.migrate(clone(s)).goals, s.goals);
});

test('연습: the level that fits, with a short reason', () => {
  const at = (level, ...by) => { const s = player(); s.settings.level = level; for (const b of by) R.noteHand(s, end(level, Math.max(0, b), Math.max(0, -b)), WED); const a = R.practiceAdvice(s); assert.ok([...a.why].length <= 14, a.why); return [a.level, a.change, a.why]; };
  assert.deepEqual(at('normal'), ['easy', 'down', '첫 직접 조작 경기']);
  assert.deepEqual(at('easy', 1, 2, 1), ['normal', 'up', '쉬움 3연승']);
  assert.deepEqual(at('easy', 3, 4), ['normal', 'up', '쉬움 2연승']);
  assert.deepEqual(at('normal', 1, 1, 1), ['hard', 'up', '보통 3연승']);
  assert.deepEqual(at('hard', 5, 5, 5), ['hard', '', '어려움 3연승'], 'there is no fourth');
  assert.deepEqual(at('hard', -1, -1, -2), ['normal', 'down', '어려움 3연패']);
  assert.deepEqual(at('normal', -3, -4), ['easy', 'down', '보통 2연패']);
  assert.deepEqual(at('easy', -5, -5, -5), ['easy', '', ''], 'nor one below');
  assert.deepEqual(at('normal', 1, -1), ['normal', '', '비슷한 승부']);
  assert.deepEqual(at('normal', -1), ['normal', '', '']);
  // a level that was just changed gets its own chance
  const s = player(); s.settings.level = 'normal';
  for (let k = 0; k < 3; k++) R.noteHand(s, end('normal', 0, 1), WED);
  assert.equal(R.practiceAdvice(s).level, 'easy');
  s.settings.level = 'easy';
  assert.deepEqual([R.practiceAdvice(s).level, R.practiceAdvice(s).change], ['easy', '']);
  R.noteHand(s, end('easy', 1, 0), WED);
  assert.equal(R.practiceAdvice(s).change, '');
});

test('연습 과제: each is ticked by what it says, in any order, once', () => {
  const base = { rank: 2, win: true, by: 1, ga: 1, row: 1, top: 1, assists: 0, passes: 0, done: 0, saves: 0, steals: 0 };
  const hit = (over) => D.HAND_TASKS.filter((t) => t.hit({ ...base, ...over })).map((t) => t.id);
  assert.deepEqual(hit({ rank: 0 }), ['win']);
  assert.deepEqual(hit({ rank: 0, assists: 1 }), ['win', 'pair']);
  assert.deepEqual(hit({ rank: 1, ga: 0, top: 2 }), ['win', 'mid', 'midnil', 'midtwo']);
  assert.deepEqual(hit({ ga: 0, by: 3, top: 3, row: 3, assists: 1, passes: 10, done: 8 }), D.HAND_TASKS.map((t) => t.id));
  assert.deepEqual(hit({ win: false, by: 0, ga: 0, top: 3, row: 3 }), []);
  assert.deepEqual([hit({ passes: 10, done: 7 }).includes('hardpass'), hit({ passes: 9, done: 9 }).includes('hardpass')], [false, false]);
  const s = player(); s.settings.level = 'hard';
  for (let k = 0; k < 3; k++) R.noteHand(s, end('hard', 1, 0), WED);
  assert.equal(R.practiceTasks(s).find((t) => t.id === 'hardrow').done, true);
  const t = player(); for (const x of [1, 1, -1, 1]) R.noteHand(t, end('hard', Math.max(0, x), Math.max(0, -x)), WED);
  assert.equal(R.practiceTasks(t).find((x) => x.id === 'hardrow').done, false, 'a defeat ends the row');
  assert.equal(R.noteHand(s, end('hard', 1, 0), WED).news.some((n) => n.kind === 'task'), false, 'ticked once');
});

test('the save: byte-identical round trips, strict about damage, small', () => {
  const s = player(5), r = rngOf(3);
  for (let k = 0; k < 60; k++) { G.playStadium(s, G.BESTXI_AT, STADIUMS[k % 9].id, r, new Date(WED.getTime() + k * 3e6)); delete s.league.bxd; R.noteHand(s, end('normal', k % 3, k % 2), WED); }
  const m = L.migrate(clone(s));
  assert.equal(JSON.stringify(m.goals), JSON.stringify(s.goals));
  assert.equal(JSON.stringify(L.migrate(clone(m))), JSON.stringify(m));
  assert.ok(JSON.stringify(s.goals).length < 700, `${JSON.stringify(s.goals).length} characters`);
  const evil = [null, 5, 'x', [], { lab: 5 }, { lab: { KH: -3, XX: 5, SY: '7' } }, { fm: { 321: 1e99, 999: 1 } }, { gr: { s1: 99, zz: 1 } }, { hand: { w: 5, last: 'zz', done: -1 } }, { hand: { last: 'ek'.repeat(50) } },
    { week: { ids: ['win'] } }, { week: { ids: ['win', 'gol', 'cup'] } }, { week: { ids: ['win', 'lab', 'constructor'] } }, { week: { on: 1e9, ids: ['win', 'lab', 'hd1'], prog: { win: 1e9, zz: 1 }, end: 'x', got: 'yes', n: -5 } },
    ...[true, 'x', {}, { ids: ['win', null, 'hd1'], prog: {} }, { ids: ['win', 'lab', 'hd1'], prog: null }].map((week) => ({ ...D.newGoals(), week }))];
  for (const goals of evil) {
    const x = L.migrate({ ...clone(L.newSave()), goals });
    assert.deepEqual(x.goals, D.normalizeGoals(x.goals), JSON.stringify(goals));
    assert.doesNotThrow(() => { R.weekStatus(x, WED); R.monthGoals(x, WED); R.practiceAdvice(x); R.practiceRecord(x); });
    // and the readers on the damage itself, before any migrate
    const raw = { ...clone(L.newSave()), goals };
    assert.doesNotThrow(() => { R.monthGoals(raw, WED); R.badgeOf(raw); R.stampRow(raw, 's1'); R.practiceTasks(raw); R.practiceAdvice(raw); L.titlesOf(raw); R.weekStatus(raw, WED); L.claimWeek(raw, WED); });
  }
  const over = L.migrate({ ...clone(L.newSave()), goals: { week: { on: 3, ids: ['win', 'lab', 'hd1'], prog: { win: 99 }, end: 7, got: true, n: 2 } } }).goals.week;
  assert.deepEqual(over, { on: 3, ids: ['win', 'lab', 'hd1'], size: 0, prog: { win: 5 }, end: null, got: false, n: 2 }, 'finished is what the counts say');
  for (const bad of [null, undefined, 5, 'x', [], {}]) assert.doesNotThrow(() => { R.weekStatus(bad, WED); R.monthGoals(bad, WED); R.badgeOf(bad); R.stampRow(bad, 's1'); R.practiceAdvice(bad); R.practiceRecord(bad); R.practiceTask(bad); L.claimWeek(bad, WED); R.placeOf(bad, 'practice'); });
});

test('an older build in between drops save.goals: its notes bring it back', () => {
  const s = player(5);
  s.goals = D.normalizeGoals({ lab: { KH: 46655, PP: 3 }, fm: { 231: 812 }, gr: { s1: 15, x4: 9 }, cup: { t6: 5 }, hand: { w: { easy: 9, hard: 12000 }, last: 'hk', done: 1029 }, week: null });
  const w = L.weekSet(s, WED); w.n = 7; w.prog = { [w.ids[0]]: 1 };
  L.claimDaily(s, WED); s.daily.streak = 27;
  s.social.noticeSeen = Array.from({ length: 58 }, (_, i) => `n-${i}`);
  L.claimDaily(s, new Date(WED.getTime() + 864e5)); // writes the notes
  const notes = s.social.noticeSeen.filter((x) => D.isGoalNote(x));
  assert.equal(notes.length, 3);
  assert.ok(s.social.noticeSeen.length <= 60 && s.social.noticeSeen.every((x) => /^[a-z0-9][a-z0-9-]{0,39}$/.test(x)), 'as every build since 2026-12-20 keeps them');
  const old = clone(s); delete old.goals; old.daily.streak = 1;   // what an older build stores after a visit a day late
  const back = L.migrate(old);
  assert.deepEqual({ ...back.goals, hand: { ...back.goals.hand, last: 'hk' } }, s.goals, 'all but the last results by hand');
  assert.equal(back.daily.streak, 28);
  // the notes hold no more than there is room for: a count above it comes back as the highest one that fits
  const big = player(5); big.goals.lab.KH = 1e6; L.claimDaily(big, WED);
  const b = clone(big); delete b.goals;
  assert.equal(L.migrate(b).goals.lab.KH, 46655);
  // a save.goals that lost a part of itself gets it back too, and what is higher there stays
  const both = clone(s); both.goals.lab = { KH: 'x', PP: 9 }; both.goals.gr = null; both.goals.hand.done = 2; both.goals.week = null;
  const m = L.migrate(both).goals;
  assert.deepEqual([m.lab, m.gr, m.hand.done, m.week], [{ KH: 46655, PP: 9 }, s.goals.gr, 1029 | 2, s.goals.week]);
  for (const id of ['ga', 'gb0', `ga${'z'.repeat(36)}`, `gb${'z'.repeat(23)}`, `gw${'z'.repeat(29)}`, `gw${'0'.repeat(29)}`]) { const x = clone(s); delete x.goals; x.social.noticeSeen = [id]; assert.doesNotThrow(() => R.monthGoals(L.migrate(x), WED), id); }
});

test('an old save proves what it has done: a stamp for every ground its last matches were won at, the wins at once', () => {
  const s = player(4); delete s.goals;
  s.league.log = [{ t: 1, k: 's', id: 's3', opp: 'KH01', r: 'W', gf: 2, ga: 1, pk: null, dc: 0, dt: 0 }, { t: 2, k: 's', id: 's5', opp: 'KH01', r: 'L', gf: 0, ga: 1, pk: null, dc: 0, dt: 0 }, { t: 3, k: 'c', id: 't1', opp: 'KH01', r: 'W', gf: 1, ga: 0, pk: null, dc: 0, dt: 0, rd: 1 }];
  s.settings.formation = '231';
  const m = L.migrate(clone(s));
  assert.deepEqual([m.goals.gr, m.goals.cup, m.goals.lab, m.goals.fm], [{ s3: 4 }, {}, {}, {}]);
  const rows = Object.fromEntries(R.monthGoals(m, WED).groups.flatMap((g) => g.rows).map((r) => [r.id, r.n]));
  assert.deepEqual([rows.wins, rows.cups, rows.ground], [40, 1, 1]);
  assert.deepEqual(L.migrate(clone(m)).goals, m.goals, 'proved once');
});

test('온라인 대전: a match the other one leaves counts for the goals only when it was already won', () => {
  const rival = { uid: 'u1', name: '상대', players: [] };
  const play = (gf, ga, forfeit) => { const s = player(4); G.startLiveDuel(s, G.BESTXI_AT, WED); const r = G.finishLiveDuel(s, rival, { gf, ga, scorers: [] }, forfeit, WED); return [r.result, r.trophies > 0, s.league.stat.w - 40, s.goals.fm[321] | 0, Array.isArray(r.goals)]; };
  assert.deepEqual(play(2, 1, ''), ['W', true, 1, 1, true]);
  assert.deepEqual(play(2, 1, 'win'), ['W', true, 1, 1, true]);
  assert.deepEqual([play(0, 0, 'win'), play(1, 2, 'win')], [['W', true, 1, 0, true], ['W', true, 1, 0, true]], 'the league pays as ever');
  assert.deepEqual(play(3, 0, 'loss'), ['L', false, 0, 0, true]);
});

test('a goal never costs a match: a broken save.goals is repaired in the middle of it, the match is the same', () => {
  const s = player(5), t = clone(s);
  t.goals = { lab: 5, week: 'x' };
  const a = G.playStadium(s, G.BESTXI_AT, 's8', rngOf(8), WED), b = G.playStadium(t, G.BESTXI_AT, 's8', rngOf(8), WED);
  assert.deepEqual([a.match, a.coins, a.trophies, s.coins, s.league.tr], [b.match, b.coins, b.trophies, t.coins, t.league.tr]);
  assert.deepEqual(s.goals, t.goals);
  assert.ok(!('goals' in s.league.log[0]), 'the log keeps its shape');
});

test('follow: every action of a goal leads somewhere the game has', () => {
  const calls = [], app = { go: (v, p) => calls.push(['go', v, p]), openModal: (m, ...a) => calls.push(['modal', m, ...a]) };
  const s = player(5);
  for (const p of ['draft', 'stadium', 'special', 'cup', 'online', 'practice', 'card', 'album', 'bestxi', 'daily', 'goals', 'lobby']) R.follow(app, R.placeOf(s, p, { card: KH, at: 5, id: 's1', formation: '222' }));
  assert.deepEqual(calls.map((c) => c[1]), ['formation', 'stadium', 'stadium', 'stadium', 'stadium', 'live', 'card', 'album', 'bestxi', 'daily', 'missions', 'lobby']);
  assert.deepEqual(calls[6], ['modal', 'card', KH]);
  assert.equal(R.placeOf(L.newSave(), 'practice').modal, 'formation', 'no team yet: the draft');
  s.lastResult = { x: 1 };
  assert.equal(R.placeOf(s, 'draft').view, 'draft', 'a finished draft is looked at first');
  assert.equal(R.follow(null, null), null);
});

// ---- the screens: 미션 (goals.js) and 하루에 온 계정 (records.js), on a root without a browser
globalThis.localStorage ||= { getItem: () => null, setItem() {}, removeItem() {} };
globalThis.document ||= { activeElement: null, body: null, hidden: false, addEventListener() {}, removeEventListener() {}, documentElement: { dataset: {} } };
const { missionsView } = await import('../game/goals.js');
const { cameHTML, recordsView } = await import('../game/records.js');
function screen(save, now, view = missionsView, more = {}) {
  const root = { innerHTML: '', dataset: {}, scrollTop: 0, isConnected: true, classList: { contains: (c) => c === 'view', add() {}, remove() {} }, contains: () => true, hasAttribute: () => true, focus() {},
    text: () => root.innerHTML.replace(/<svg.*?<\/svg>/gs, '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' '),
    press(act, box) { root.onclick({ target: { closest: (q) => (q === '[data-act]' ? { dataset: { act }, disabled: false, closest: () => box || null } : null) } }); } };
  const app = { save, db: DB, at: now, toasts: [], commits: 0, now: () => app.at, commit() { app.commits += 1; }, toast(t) { app.toasts.push(t); }, sfx() {}, go() {}, ...more };
  view.render(root, {}, app);
  root.week = () => /<section class="mt-sec mt-week.*?<\/section>/s.exec(root.innerHTML)[0];
  return { root, app };
}

test('미션 screen: the finished 이번 주 도전 is there with its prize, is taken once, the mark in the lobby goes out, the next Monday brings another', () => {
  const s = player(), had = s.inv.mom, { root, app } = screen(s, WED);
  assert.match(root.week(), /이번 주 도전/); assert.match(root.week(), /0 \/ 3 달성/); assert.match(root.week(), /기한 없음/); assert.match(root.week(), /data-act="claim-week" disabled/); assert.match(root.week(), /MOM 티켓/); assert.ok(!/칭호/.test(root.week()), 'the ticket is all it gives');
  for (const g of R.weekStatus(s, WED).goals) assert.ok(root.week().includes(g.text), g.text);
  root.press('claim-week'); assert.equal(s.inv.mom, had, 'nothing before it is done'); assert.equal(app.commits, 0);
  endSet(s, WED); missionsView.render(root, {}, app);
  const before = L.claimableCount(s, WED);
  assert.match(root.week(), /is-ready/); assert.match(root.week(), /data-act="claim-week" aria-label="이번 주 도전 보상 MOM 티켓 1장 받기"/); assert.match(root.text(), /받을 보상/);
  root.press('claim-week');
  assert.deepEqual([s.inv.mom, app.commits, L.claimableBreakdown(s, WED).week, L.claimableCount(s, WED)], [had + 1, 1, 0, before - 1]);
  assert.match(app.toasts[1], /이번 주 도전 보상 MOM 티켓 1장/); assert.equal(app.toasts.length, 2, 'no 칭호 is announced that nobody got'); assert.match(root.week(), /새 도전 · 다음 주 월요일/); assert.match(root.week(), /claim-week" disabled/);
  root.press('claim-week'); assert.equal(s.inv.mom, had + 1, 'once'); assert.equal(app.commits, 1);
  app.at = MON; missionsView.render(root, {}, app); assert.match(root.week(), /0 \/ 3 달성/);
  assert.ok(!/남은 시간|\d+일 남음|놓/.test(root.week()), 'no days are counted down');
});

test('모두 받기 takes the week too; a set finished weeks ago in an old save still pays, once', () => {
  const s = player(); endSet(s, WED);
  const old = L.migrate(clone(s)), late = day(2027, 1, 20), had = old.inv.mom, { root, app } = screen(old, late);
  assert.match(root.week(), /is-ready/); assert.match(root.innerHTML, /claim-all/);
  const others = L.achievementList(old).filter((a) => a.done && !a.claimed).reduce((n, a) => n + ((a.rewardItems && a.rewardItems.mom) || 0), 0);
  root.press('claim-all');
  assert.equal(old.inv.mom, had + 1 + others); assert.equal(L.claimableBreakdown(old, late).week, 0); assert.equal(L.claimableBreakdown(old, late).achievements, 0); assert.equal(app.commits, 1);
  assert.match(root.week(), /0 \/ 3 달성/, 'its Monday has long passed: the new one is there');
  root.press('claim-all'); assert.equal(old.inv.mom, had + 1 + others);
});

test('미션 screen opens with every old save; 출석 says how many times, not in a row', () => {
  for (const f of ['new', 'mid', 'late', 'pk']) {
    const raw = JSON.parse(readFileSync(new URL(`./saves/${f}.json`, import.meta.url), 'utf8')), s = L.migrate(raw), { root } = screen(s, WED);
    assert.equal((root.week().match(/<li /g) || []).length, 3, f); assert.ok(!/undefined|NaN/.test(root.text()), f);
  }
  const s = player(); for (const d of [20, 21, 23]) L.claimDaily(s, day(2026, 12, d));
  assert.match(screen(s, WED).root.text(), /오늘 출석 완료 3번째 출석/);
});

test('하루에 온 계정: nothing is asked before the press; the numbers, and what is said without a store', async () => {
  let asked = 0, ans = { ok: true, all: 41, days: Array.from({ length: 14 }, (_, i) => ({ d: 20820 - i, n: [7, 21, 20, 12][i] ?? 3 })) };
  const { root, app } = screen(player(), WED, recordsView, { profiles: { visitDays: async (n) => { asked += 1; assert.equal(n, 14); return ans; } } });
  assert.match(root.text(), /하루에 온 계정 세어 보기/); assert.equal(asked, 0);
  const box = { dataset: {}, innerHTML: '', isConnected: true }, press = async () => { root.press('came', box); root.press('came', box); await new Promise((r) => { setTimeout(r, 0); }); };
  await press(); assert.equal(asked, 1, 'a second press waits for the first');
  const t = (h) => h.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
  assert.match(t(box.innerHTML), /20명 이상 이어진 날 2 일 지금까지 연 계정 41 오늘 7 1\/1 21 12\/31 20 12\/30 12/); assert.equal((box.innerHTML.match(/is-goal/g) || []).length, 2);
  ans = { ok: false, reason: 'none' }; await press(); assert.match(t(box.innerHTML), /연결된 곳에서만 셀 수 있어요 다시 세기/);
  app.profiles.visitDays = async () => { throw new Error('x'); }; await press(); assert.match(t(box.innerHTML), /지금은 셀 수 없어요/);
  app.profiles = null; await press(); assert.match(t(box.innerHTML), /연결된 곳에서만/); assert.match(cameHTML('wait'), /disabled/);
});

let pass = 0;
for (const [name, fn] of tests) {
  try { await fn(); pass += 1; } catch (err) { console.error(`FAIL ${name}\n`, err); }
}
console.log(`goals.test.js: ${pass}/${tests.length} tests passed`);
process.exit(pass === tests.length ? 0 : 1);
