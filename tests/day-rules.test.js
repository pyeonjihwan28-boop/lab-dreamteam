// 오늘의 드래프트: what is stored and shared (day-data.js) and the rules (day-rules.js). node tests/day-rules.test.js
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import * as L from '../game/logic.js';
import * as R from '../game/day-rules.js';
import { mulberry32 } from '../game/data.js';
import { DAY_KEEP, kstDay, newDay, normalizeDay, sharedDay, readShared } from '../game/day-data.js';

let n = 0, bad = 0;
function test(name, fn) { try { fn(); n += 1; console.log(`ok - ${name}`); } catch (e) { bad += 1; console.log(`FAIL - ${name}\n  ${e && e.stack}`); } }
const clone = (x) => JSON.parse(JSON.stringify(x));
const D0 = 20814; // 2026-12-27
const at = (d, h = 12, m = 0) => d * 864e5 - 9 * 36e5 + h * 36e5 + m * 6e4;
const row = (d, o = {}) => ({ d, p: '0123012', s: '1-abc', on: at(d), late: 0, k: 2, of: 7, ...o });

test('the day changes at 0 o\'clock in Korea, whatever zone the device is in', () => {
  assert.equal(kstDay(Date.parse('2026-12-27T00:00:00+09:00')), D0);
  assert.equal(kstDay(Date.parse('2026-12-26T23:59:59+09:00')), D0 - 1);
  assert.equal(kstDay(Date.parse('2026-12-26T10:30:00-05:00')), D0, 'a morning in New York is the next day in Seoul');
});

test('save.day: a broken value costs only itself, never a throw, and a second reading changes nothing', () => {
  for (const x of [undefined, null, 7, 'x', [], { got: 'x' }, { got: [null, 3, {}] }, { run: [] }]) assert.deepEqual(normalizeDay(x), newDay());
  const d = normalizeDay({ v: 1, run: { d: D0, p: '031', s: '1-abc', more: 1 }, got: [row(D0 - 2), row(D0 - 1, { k: 9 }), row(D0 - 1), row(D0 - 3, { p: '0123' }), row(D0 - 4, { s: 'A B' }), row(D0 - 5, { late: 1, k: 0, of: 0 })], n: 40, top: 3, seen: D0 - 2 });
  assert.deepEqual(d, { v: 1, run: { d: D0, p: '031', s: '1-abc' }, got: [row(D0 - 1, { k: 0, of: 0 }), row(D0 - 2), row(D0 - 5, { late: 1, k: 0, of: 0 })], n: 40, top: 3, seen: D0 - 2, met: 1 });
  assert.equal(JSON.stringify(normalizeDay(clone(d))), JSON.stringify(d));
  assert.equal(normalizeDay({ got: Array.from({ length: 30 }, (_, i) => row(D0 - i)) }).got.length, DAY_KEEP);
  assert.equal(normalizeDay({ run: { d: D0, p: '0312310', s: '1-abc' } }).run, null, 'seven picks are no draft under way');
  assert.deepEqual(normalizeDay({ get got() { throw new Error('no'); } }), newDay());
});

test('shared: only what was finished in time, at most eight days, nothing that is still to come; read back as written', () => {
  const save = { day: { v: 1, run: null, got: [row(D0 + 3), row(D0), row(D0 - 1, { late: 1 }), row(D0 - 2, { p: '3333333' }), row(D0 - 8)], n: 5, top: 0, seen: 0 } };
  assert.deepEqual(sharedDay(save, D0), { dn: D0, dd: [`${D0}.1-abc.0123012`, `${D0 - 2}.1-abc.3333333`] });
  assert.deepEqual(sharedDay({}, D0), { dn: 0, dd: [] });
  assert.deepEqual(sharedDay(null, D0), { dn: 0, dd: [] });
  assert.deepEqual(readShared(sharedDay(save, D0).dd, D0), [{ d: D0, s: '1-abc', p: '0123012' }, { d: D0 - 2, s: '1-abc', p: '3333333' }]);
  assert.deepEqual(readShared([`${D0}.1-abc.0123012`, `${D0}.1-abc.1111111`, `${D0 + 1}.1-abc.0123012`, `${D0}.<b>.0123012`, 5, null, `${D0 - 1}.1-abc.0123014`], D0), [{ d: D0, s: '1-abc', p: '0123012' }]);
  for (const x of [undefined, null, 'x', {}, 4]) assert.deepEqual(readShared(x, D0), []);
});

test('old saves open as before: nothing but the new field is new, and it is empty', () => {
  const dir = new URL('./saves/', import.meta.url);
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.json'))) {
    const raw = JSON.parse(readFileSync(new URL(f, dir), 'utf8')), s = L.migrate(raw);
    if (!s) continue;
    if (!raw.day) assert.deepEqual(s.day, newDay(), f);
    const { day, ...rest } = s, { day: none, ...plain } = L.migrate({ ...raw, day: 'x' });
    assert.deepEqual(rest, plain, f);
    s.day = { v: 1, run: { d: D0, p: '03', s: '1-abc' }, got: [row(D0 - 1)], n: 3, top: 1, seen: D0 - 1, met: 1 };
    assert.equal(JSON.stringify(L.migrate(clone(s))), JSON.stringify(s), `${f} goes round unchanged`);
  }
});

/* ------------------------------------------------------------------ the rules */

const ANY = (rng) => (b) => { let p = ''; while (p.length < 7) { const ok = [0, 1, 2, 3].filter((k) => R.mayTake(b, p, k)); assert.ok(ok.length, `stuck on ${b.d} after ${p}`); p += ok[Math.floor(rng() * ok.length)]; } return p; };
const sum = (b, p) => Array.from(p, Number).reduce((s, k, i) => s + b.rounds[i].cards[k].ovr, 0);

test('400 days: another board each day, seven places full, four labs a round, nobody ever gets stuck and nobody passes the limit', () => {
  const rng = mulberry32(7), seen = new Set(), forms = new Set();
  for (let d = D0; d < D0 + 400; d++) {
    const b = R.dayBoard(d);
    seen.add(JSON.stringify(b.rounds.map((r) => [r.slot, r.cards.map((c) => c.id)]))); forms.add(b.form);
    assert.deepEqual(b.rounds.map((r) => r.slot).sort(), [0, 1, 2, 3, 4, 5, 6]);
    for (const r of b.rounds) { assert.equal(new Set(r.cards.map((c) => c.lab)).size, 4); assert.ok(r.cards.every((c) => c.pos === r.pos)); }
    const low = (x) => -x.ovr, high = (x) => x.ovr;
    for (const p of [R.pickBy(b, high), R.pickBy(b, low), ANY(rng)(b), ANY(rng)(b), ...R.labTeams(b).map((t) => t.p)]) { assert.equal(p.length, 7); assert.ok(sum(b, p) <= b.limit); assert.ok(R.isTeam(b, p)); assert.ok(R.placed(b, p).every(Boolean)); }
  }
  assert.equal(seen.size, 400); assert.equal(forms.size, 4);
});

test('the same board on every device: known days stay as they were dealt', () => {
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 7].map((i) => { const b = R.dayBoard(D0 + i); return `${R.dayText(b.d)} ${b.name} ${b.limit}`; }),
    ['12/27 3-1-2 598', '12/28 2-2-2 604', '12/29 3-2-1 609', '12/30 2-3-1 614', '12/31 3-1-2 611', '1/1 2-2-2 610', '1/2 3-2-1 603', '1/3 2-3-1 610']);
  assert.match(R.dayStamp(), /^2-[a-z0-9]{1,8}$/);
});

test('there is a real choice: over 60 days no lab team comes first on more than 60 of 100, and the highest numbers alone are no sure way', () => {
  const first = {};
  for (let d = D0; d < D0 + 60; d++) for (const r of R.dayTable(R.dayBoard(d), [])) if (r.k === 1) first[r.lab] = (first[r.lab] || 0) + 1;
  assert.equal(Object.keys(first).length, 4, JSON.stringify(first));
  for (const [lab, x] of Object.entries(first)) assert.ok(x <= 36, `${lab} first on ${x} of 60 days`);
});

test('the table: the order in which people were read changes nothing; equal sevens share a place; 1, 3 and 30 people', () => {
  for (const N of [1, 3, 30]) {
    const b = R.dayBoard(D0 + N), rng = mulberry32(N), pick = ANY(rng);
    const people = Array.from({ length: N }, (_, i) => ({ uid: `u${String(i).padStart(2, '0')}`, name: `이름${i}`, p: pick(b) }));
    if (N > 1) people[1].p = people[0].p;
    const t = R.dayTable(b, people), u = R.dayTable(b, people.slice().reverse());
    assert.deepEqual(u, t); assert.equal(t.length, N + 4);
    for (const r of t) assert.equal(r.w + r.e + r.l, N + 3);
    assert.equal(t.reduce((s, r) => s + r.gd, 0), 0);
    if (N > 1) assert.equal(t.find((r) => r.uid === 'u00').k, t.find((r) => r.uid === 'u01').k);
    for (let i = 1; i < t.length; i++) assert.ok(t[i].pts <= t[i - 1].pts && t[i].k >= t[i - 1].k);
  }
  const b = R.dayBoard(D0), [x, y] = [R.labTeams(b)[0].p, R.labTeams(b)[1].p], [g, h] = R.meet(b, x, y);
  assert.deepEqual(R.meet(b, y, x), [h, g]); assert.deepEqual(R.meet(b, x, x), [0, 0]);
});

test('the table takes nobody twice, no broken team, and none over the limit', () => {
  const b = R.dayBoard(D0), best = b.rounds.map((r) => r.cards.reduce((m, c, k) => (c.ovr > r.cards[m].ovr ? k : m), 0)).join('');
  assert.ok(sum(b, best) > b.limit);
  const ok = R.labTeams(b)[1].p;
  assert.equal(R.dayTable(b, [{ uid: 'a', name: 'a', p: ok }, { uid: 'a', name: 'a', p: ok }, { uid: 'b', name: 'b', p: best }, { uid: 'c', name: 'c', p: '012' }, null, { uid: 'e' }]).length, 5);
});

/* ------------------------------------------------------------------ my day */

const play = (s, d, ms, until = 7) => {
  assert.ok(R.beginDay(s, d, ms), R.whyNot(s, d, ms));
  let out = null; const b = R.dayBoard(d);
  while (s.day.run && s.day.run.p.length < until) { const p = s.day.run.p, k = [3, 2, 1, 0].find((x) => R.mayTake(b, p, x)); out = R.takeCard(s, d, p, k, ms); assert.equal(out.ok, true); }
  return out;
};

test('a day once: it goes on after a reload, ends with the seventh card, and cannot be done again', () => {
  let s = L.newSave();
  assert.equal(R.dayStatus(s, at(D0)).state, 'new');
  play(s, D0, at(D0), 3);
  s = L.migrate(clone(s));
  assert.deepEqual([R.dayStatus(s, at(D0)).state, R.dayStatus(s, at(D0)).at], ['run', 3]);
  const r = play(s, D0, at(D0, 13));
  assert.equal(r.done.late, 0); assert.equal(s.day.run, null); assert.equal(s.day.n, 1);
  assert.equal(R.dayStatus(s, at(D0, 14)).state, 'done');
  assert.equal(R.beginDay(s, D0, at(D0, 14)), null); assert.equal(R.whyNot(s, D0, at(D0, 14)), '이미 했어요');
  assert.equal(R.dayStatus(s, at(D0 + 1)).state, 'new');
});

test('midnight: 0:00 and 0:09 are in time, 0:11 is late and stays mine alone', () => {
  for (const [m, late] of [[0, 0], [9, 0], [11, 1]]) {
    const s = L.newSave(); play(s, D0, at(D0, 23, 55), 4);
    const r = play(s, D0, at(D0 + 1, 0, m));
    assert.equal(r.done.late, late, `0:${m}`);
    assert.equal(sharedDay(s, D0 + 1).dd.length, late ? 0 : 1);
  }
});

test('two windows: a card taken on an old picture of the draft does nothing', () => {
  const s = L.newSave(); play(s, D0, at(D0), 2);
  const old = s.day.run.p; R.takeCard(s, D0, old, [3, 2, 1, 0].find((k) => R.mayTake(R.dayBoard(D0), old, k)), at(D0));
  const now = s.day.run.p;
  assert.deepEqual(R.takeCard(s, D0, old, 0, at(D0)), { ok: false, done: null, why: 'moved' });
  assert.equal(s.day.run.p, now);
});

test('a card over the limit cannot be taken, and a run made up by hand begins anew', () => {
  const b = R.dayBoard(D0), s = L.newSave(); R.beginDay(s, D0, at(D0));
  let p = '', hit = false;
  while (p.length < 7) { const no = [0, 1, 2, 3].find((k) => !R.mayTake(b, p, k)); if (no !== undefined) { assert.equal(R.takeCard(s, D0, p, no, at(D0)).why, 'limit'); hit = true; break; } R.takeCard(s, D0, p, [0, 1, 2, 3].sort((x, y) => b.rounds[p.length].cards[y].ovr - b.rounds[p.length].cards[x].ovr)[0], at(D0)); p = s.day.run.p; }
  assert.ok(hit);
  const best = b.rounds.map((r) => r.cards.reduce((m, c, k) => (c.ovr > r.cards[m].ovr ? k : m), 0)).join('').slice(0, 6);
  s.day.run = { d: D0, p: best, s: R.dayStamp() };
  assert.equal(R.beginDay(s, D0, at(D0)).p, '');
});

test('nothing else in the save moves: coins, cards, drafts, missions, achievements', () => {
  for (const f of ['new', 'mid', 'late', 'pk']) {
    const s = L.migrate(JSON.parse(readFileSync(new URL(`./saves/${f}.json`, import.meta.url), 'utf8')));
    if (!s) continue;
    const { day: a, ...before } = clone(s);
    play(s, D0, at(D0)); R.notePlace(s, D0, 1, 5, false); R.notePlace(s, D0, 1, 5, true); play(s, D0 - 3, at(D0));
    const { day: b, ...after } = clone(s);
    assert.deepEqual(after, before, f);
    assert.equal(L.claimableCount(s, new Date(at(D0))), L.claimableCount({ ...s, day: a }, new Date(at(D0))));
  }
});

test('days missed: the last seven can be played later, alone; an older one is gone without a word of it', () => {
  const s = L.newSave(); play(s, D0, at(D0));
  const now = at(D0 + 9);
  assert.equal(R.whyNot(s, D0 + 2, now), ''); assert.notEqual(R.whyNot(s, D0 + 1, now), ''); assert.notEqual(R.whyNot(s, D0 + 10, now), '');
  assert.equal(play(s, D0 + 2, now).done.late, 1);
  assert.deepEqual(R.pastDays(s, now).map((x) => [x.d - D0, !!x.row]), [[8, false], [7, false], [6, false], [5, false], [4, false], [3, false], [2, true]]);
  assert.equal(R.dayStatus(s, now).last, null, 'a late one has no final table to wait for');
  // today's draft under way is not thrown away for an older one
  play(s, D0 + 9, now, 2);
  assert.equal(R.whyNot(s, D0 + 5, now), '오늘 것부터 끝내요'); assert.equal(R.beginDay(s, D0 + 5, now), null);
});

test('the final table is news once: after 0:10, up to seven days later, and only the first place counts', () => {
  const s = L.newSave(); play(s, D0, at(D0)); R.notePlace(s, D0, 2, 6, false);
  assert.equal(R.dayStatus(s, at(D0, 23)).last, null);
  assert.equal(R.dayStatus(s, at(D0 + 1, 0, 9)).last, null);
  assert.equal(R.dayStatus(s, at(D0 + 1, 0, 11)).last.d, D0);
  assert.equal(R.dayStatus(s, at(D0 + 7)).last.d, D0); assert.equal(R.dayStatus(s, at(D0 + 8)).last, null);
  assert.equal(R.notePlace(s, D0, 1, 9, true), true); assert.deepEqual([s.day.top, s.day.seen, s.day.got[0].k, s.day.got[0].of], [1, D0, 1, 9]);
  assert.equal(R.notePlace(s, D0, 1, 9, true), false, 'looking again counts nothing'); assert.equal(s.day.top, 1);
  assert.equal(R.dayStatus(s, at(D0 + 1)).last, null);
});

test('new rules in the middle of the day: once more for today, not for days before; a run under old rules begins anew', () => {
  const s = L.newSave(); play(s, D0, at(D0)); play(s, D0 - 1, at(D0));
  for (const g of s.day.got) g.s = '1-old';
  assert.equal(R.dayStatus(s, at(D0)).state, 'again'); assert.equal(R.whyNot(s, D0, at(D0)), ''); assert.notEqual(R.whyNot(s, D0 - 1, at(D0)), '');
  s.day.run = { d: D0, p: '012', s: '1-old' };
  assert.equal(R.beginDay(s, D0, at(D0)).p, '');
  play(s, D0, at(D0)); assert.equal(s.day.n, 2, 'the same day is not counted twice'); assert.equal(s.day.got.length, 2);
});

test('the task of the day: each of the seven once in seven days, never twice running, always possible, and kept by everybody', () => {
  let was = '';
  for (let w = Math.floor(D0 / 7); w < Math.floor(D0 / 7) + 60; w++) {
    const ids = Array.from({ length: 7 }, (_, i) => R.twistOf(7 * w + i).id);
    assert.equal(new Set(ids).size, 7); assert.notEqual(ids[0], was); was = ids[6];
  }
  const rng = mulberry32(3), kept = { free: () => true, three: (l) => l.every((c) => l.filter((x) => x.lab === c.lab).length <= 3), once: (l) => new Set(l.map((c) => c.name)).size === 7, all: (l) => new Set(l.map((c) => c.lab)).size === 4,
    mates: (l) => l.some((c) => l.filter((x) => x.lab === c.lab).length >= 4), stars: (l) => l.filter((c) => c.ovr >= 90).length < 2, low: (l) => l.filter((c) => c.ovr < 80).length > 1 };
  let stopped = 0;
  for (let d = D0; d < D0 + 700; d++) {
    const b = R.dayBoard(d), cards = (p) => Array.from(p, Number).map((k, i) => b.rounds[i].cards[k]);
    for (const p of [ANY(rng)(b), ANY(rng)(b)]) { assert.ok(kept[b.twist.id](cards(p)), `${d} ${b.twist.id} ${p}`); assert.ok(R.isTeam(b, p)); }
    if (d < D0 + 28 && b.twist.id !== 'free') for (let x = 0; x < 16384; x += 37) { const p = x.toString(4).padStart(7, '0'); if (!kept[b.twist.id](cards(p))) { assert.equal(R.isTeam(b, p), false); stopped += 1; } }
  }
  assert.ok(stopped > 1000);
});

test('a card that the task blocks says so, one over the limit says that', () => {
  const d = Array.from({ length: 7 }, (_, i) => D0 + i).find((x) => R.dayBoard(x).twist.id === 'three'), b = R.dayBoard(d), why = new Set();
  for (let x = 0; x < 4096; x++) for (const n of [4, 5, 6]) { const p = x.toString(4).padStart(6, '0').slice(0, n); let ok = true; for (let i = 0; i < n && ok; i++) ok = R.mayTake(b, p.slice(0, i), Number(p[i])); if (!ok) continue; for (let k = 0; k < 4; k++) why.add(R.whyCard(b, p, k)); }
  assert.deepEqual([...why].sort(), ['', 'limit', 'twist']);
  const s = L.newSave(); R.beginDay(s, d, at(d)); let p = '';
  while (p.length < 7) { const no = [0, 1, 2, 3].find((k) => R.whyCard(b, p, k) === 'twist'); if (no !== undefined) { assert.equal(R.takeCard(s, d, p, no, at(d)).ok, false); assert.equal(s.day.run.p, p); return; }
    const lab = p ? b.rounds[0].cards[Number(p[0])].lab : '', k = [0, 1, 2, 3].filter((x) => R.mayTake(b, p, x)).sort((x, y) => Number(b.rounds[p.length].cards[y].lab === lab) - Number(b.rounds[p.length].cards[x].lab === lab))[0]; R.takeCard(s, d, p, k, at(d)); p = s.day.run ? s.day.run.p : '1234567'; }
  assert.fail('the task never blocked a card');
});

test('a clock that ran ahead and is right again: the result of the day before comes on every one of the days after', () => {
  const s = L.newSave(); play(s, D0, at(D0)); play(s, D0 + 30, at(D0 + 30)); R.notePlace(s, D0 + 30, 1, 5, true, at(D0 + 31)); assert.equal(s.day.seen, D0 + 30);
  let came = 0;
  for (let d = D0 + 1; d < D0 + 29; d++) { const st = R.dayStatus(s, at(d)); if (st.last && st.last.d === d - 1) { came += 1; assert.equal(R.notePlace(s, d - 1, 1, 5, true, at(d)), true); assert.equal(R.dayStatus(s, at(d)).last, null, 'told once'); } play(s, d, at(d)); }
  assert.equal(came, 28); assert.equal(s.day.top, 29);
});

test('the seven days before begin with my first one', () => {
  const s = L.newSave(); assert.equal(R.pastDays(s, at(D0)).length, 0);
  play(s, D0, at(D0)); assert.equal(R.pastDays(s, at(D0)).length, 0); assert.deepEqual(R.pastDays(s, at(D0 + 2)).map((x) => x.d - D0), [1, 0]);
  play(s, D0 + 1, at(D0 + 2)); assert.deepEqual(R.pastDays(s, at(D0 + 2)).map((x) => x.d - D0), [1, 0]);
  assert.equal(R.pastDays(s, at(D0 + 20)).length, 7);
});

test('before the three lines (day-lines.test.js): attack and defence are what the match engine uses, and explain a place better than 평점 does', () => {
  let more = 0, best = 0, n = 0;
  for (let d = D0 - 40; d < D0; d++) {
    const b = R.dayBoard(d), rng = mulberry32(d), rows = R.dayTable(b, Array.from({ length: 9 }, (_, i) => ({ uid: `u${i}`, name: `u${i}`, p: ANY(rng)(b) })));
    for (const r of rows) { const w = R.powerOf(b, r.p); assert.ok(Math.abs(w.atk - r.str.atk) < 1e-9 && Math.abs(w.def - r.str.def) < 1e-9); }
    for (let i = 0; i < rows.length; i++) for (let j = i + 1; j < rows.length; j++) { if (rows[i].k === rows[j].k) continue; n += 1; if (rows[i].str.atk + rows[i].str.def > rows[j].str.atk + rows[j].str.def) more += 1; if (rows[i].stats.rating > rows[j].stats.rating) best += 1; }
  }
  assert.ok(more / n > .7 && more > best, `${more} and ${best} of ${n}`);
  const b = R.dayBoard(D0), first = b.rounds[0].pos; const w = R.powerOf(b, '0'); assert.equal(w.atk === null, first === 'GK'); assert.equal(w.def === null, first === 'FW'); assert.deepEqual(R.powerOf(b, ''), { atk: null, def: null });
});

test('the matches of this screen: many scores, no slaughter, the goals add up, both sides see the same', () => {
  const seen = {}; let n = 0;
  for (let d = D0; d < D0 + 60; d++) {
    const b = R.dayBoard(d), rng = mulberry32(d), l = Array.from({ length: 8 }, () => ANY(rng)(b));
    for (const p of l) for (const q of l) { if (p >= q) continue; const m = R.meeting(b, p, q), men = [p, q].map((x) => new Map(R.squadOf(b, x).players.map((c) => [c.id, c]))), [g, h] = m.score;
      n += 1; const k = [Math.max(g, h), Math.min(g, h)].join(); seen[k] = (seen[k] || 0) + 1; assert.ok(g <= 5 && h <= 5);
      assert.equal(m.goals.filter((x) => x.mine).length, g); assert.equal(m.goals.length, g + h); assert.equal(new Set(m.goals.map((x) => x.minute)).size, g + h, 'never two goals in a minute');
      for (const x of m.goals) { const c = men[x.mine ? 0 : 1].get(x.id); assert.ok(c && c.name === x.name && c.pos !== 'GK' && x.minute >= 1 && x.minute <= 30); } }
  }
  const top = Object.values(seen).sort((x, y) => y - x); assert.ok(top.slice(0, 4).reduce((x, y) => x + y, 0) / n < .55, `${JSON.stringify(seen)}`); assert.ok(Object.keys(seen).length >= 14);
});

test('a clock that ran ahead or back: no throw, nothing shared too early, and today always finds its place', () => {
  const s = L.newSave();
  for (let i = 0; i < 9; i++) play(s, D0 + 100 + i, at(D0 + 100 + i));
  assert.equal(R.dayStatus(s, at(D0)).state, 'new'); assert.deepEqual(sharedDay(s, D0), { dn: 0, dd: [] });
  play(s, D0, at(D0)); assert.equal(R.dayStatus(s, at(D0)).state, 'done'); assert.equal(sharedDay(s, D0).dn, D0);
  assert.equal(JSON.stringify(L.migrate(clone(s)).day), JSON.stringify(s.day));
});

console.log(`\nday-rules.test: ${n}/${n + bad} passed`);
if (bad) process.exit(1);
