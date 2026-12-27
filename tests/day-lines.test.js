// 오늘의 드래프트 under the three lines (day-lines.js): the rules, the day they begin, and a page of before beside a new one. node tests/day-lines.test.js
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import * as L from '../game/logic.js';
import * as R from '../game/day-rules.js';
import * as D from '../game/day-lines.js';
import * as S from '../game/day-story.js';
import { buildDB, hashStr, mulberry32 } from '../game/data.js';
import { kstDay, readShared, sharedDay } from '../game/day-data.js';

let n = 0, bad = 0;
function test(name, fn) { try { fn(); n += 1; console.log(`ok - ${name}`); } catch (e) { bad += 1; console.log(`FAIL - ${name}\n  ${e && e.stack}`); } }
const F = R.LINES_FROM, OLD = '2-ccetg1', at = (d, h = 12, m = 0) => d * 864e5 - 9 * 36e5 + h * 36e5 + m * 6e4, sure = (v) => JSON.stringify(v);
const ANY = (rng) => (b) => { let p = ''; while (p.length < 7) { const ok = [0, 1, 2, 3].filter((k) => R.mayTake(b, p, k)); p += ok[Math.floor(rng() * ok.length)]; } return p; };
const CARDS = 3354635067, TABLES = ["10190nh","1cf5fa","1zd6ce","fpidid","1j2ritg","c3lnpm","1ghl59f","8qol6g"], LINES_20820 = ["1220","0112","0102","1210","0201","2102","0012"], LAB_20820 = ["1331133","1021103","0021312","0031303"];
const fair = (c, z) => -Math.abs(c.ovr - z.fair);
const play = (s, d, ms, until = 7) => { assert.ok(R.beginDay(s, d, ms), R.whyNot(s, d, ms)); let out = null; const b = R.dayBoard(d); while (s.day.run && s.day.run.p.length < until) { const p = s.day.run.p; out = R.takeCard(s, d, p, [3, 2, 1, 0].find((x) => R.mayTake(b, p, x)), ms); assert.equal(out.ok, true); } return out; };

test('the lines begin on a day after their publication; once published the day stays', () => {
  let live = null;
  try { live = execFileSync('git', ['show', 'origin/main:game/day-rules.js'], { cwd: new URL('.', import.meta.url), encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 1e8 }); } catch { return; }     // (no repository here: nothing to compare with)
  const m = /export const LINES_FROM = (\d+)/.exec(live);
  if (m) assert.equal(F, Number(m[1]), 'the published pages count from this day');
  else assert.ok(F > kstDay(Date.now()), `LINES_FROM ${F} is ${R.dayText(F)}, today is ${R.dayText(kstDay(Date.now()))}: move it to a day after the publication, then stamp and build`);
});

test('every day before is as the published page has it: the same stamp, the same tables', () => {
  // (made with the published version of 2026-12-27; when a man or a number in data.js changes, its own stamp changes with it and this says nothing any more)
  if (hashStr(sure(buildDB().cards.map((c) => `${c.id}${c.pos}${c.ovr}`))) !== CARDS) return;
  assert.equal(R.dayStamp(), OLD); assert.equal(R.stampOf(F - 1), OLD); assert.match(R.stampOf(F), /^3-[a-z0-9]{1,8}$/);
  const got = Array.from({ length: 8 }, (_, i) => { const d = 20808 + i, b = R.dayBoard(d); return hashStr(sure(R.dayTable(b, [{ uid: 'a', name: 'a', me: true, p: R.pickBy(b, fair) }]).map((x) => [x.uid, x.p, x.pts, x.gd, x.gf, x.k]))).toString(36); });
  assert.deepEqual(got, TABLES);
  for (const d of [F - 1, F - 7]) { assert.equal(R.dayTable(R.dayBoard(d), [])[0].v, null); assert.equal(R.hasLines(d), false); }
});

test('the same lines for everybody: each of the three on offer in every round, one twice; the days differ', () => {
  const seen = new Set();
  for (let d = F; d < F + 200; d++) {
    const b = R.dayBoard(d), l = D.linesOfDay(b); seen.add(sure(l)); assert.equal(l.length, 7);
    for (const r of l) { assert.equal(r.length, 4); assert.equal(new Set(r).size, 3); }
    assert.deepEqual([0, 1, 2].map((x) => l.flat().filter((y) => y === x).length).sort((x, y) => x - y), [9, 9, 10]);
  }
  assert.equal(seen.size, 200);
  assert.deepEqual(D.linesOfDay(R.dayBoard(20820)).map((r) => r.join('')), LINES_20820, 'a known day stays as it was dealt');
  assert.deepEqual(R.labTeams(R.dayBoard(20820)).map((t) => t.p), LAB_20820);
});

test('the numbers on the screen are the numbers of the match, and what a card gives is what the bar grows by', () => {
  const rng = mulberry32(5);
  for (let d = F; d < F + 30; d++) {
    const b = R.dayBoard(d), p = ANY(rng)(b), v = R.linesAt(b, p), t = R.dayTable(b, [{ uid: 'a', name: 'a', p }]).find((r) => r.uid === 'a'); assert.deepEqual(t.v, v);
    const up = R.statsAt(b, p).chemBonus, own = [0, 0, 0]; Array.from(p, Number).forEach((k, i) => { own[D.lineOf(b, i, k)] += b.rounds[i].cards[k].ovr - 70 + up; }); assert.deepEqual(v, own);
    assert.deepEqual(R.linesAt(b, ''), [0, 0, 0]);
  }
});

test('whoever takes two of the three lines wins, nearly always; a match is the same from both sides', () => {
  let win = 0, even = 0, lost = 0, goals = 0, all = 0;
  for (let d = F; d < F + 60; d++) {
    const b = R.dayBoard(d), rng = mulberry32(d), l = [...R.labTeams(b).map((t) => t.p), ...Array.from({ length: 6 }, () => ANY(rng)(b))];
    for (let i = 0; i < l.length; i++) for (let j = 0; j < i; j++) {
      if (l[i] === l[j]) continue;
      const m = R.meeting(b, l[i], l[j]), o = R.meeting(b, l[j], l[i]), [g, h] = m.score, [w, z] = D.taken(R.linesAt(b, l[i]), R.linesAt(b, l[j])); assert.deepEqual(o.score, [h, g]); all += 1; goals += g + h;
      assert.equal(m.goals.filter((x) => x.mine).length, g); assert.equal(m.goals.length, g + h); assert.ok(g <= 5 && h <= 5);
      for (const x of m.goals) { const c = R.squadOf(b, x.mine ? l[i] : l[j]).players.find((y) => y.id === x.id); assert.ok(c && c.pos !== 'GK' && c.name === x.name && [0, 1, 2].includes(x.line)); }
      if (Math.abs(w - z) < 1 || Math.max(w, z) < 2) continue; const r = Math.sign(g - h) * Math.sign(w - z); if (r > 0) win += 1; else if (r) lost += 1; else even += 1;
    }
  }
  const sum = win + even + lost; assert.ok(win / sum > .78 && lost / sum < .04, `${win} ${even} ${lost}`); assert.ok(goals / all > 3 && goals / all < 5.2, `${goals / all} goals a match`);
});

test('a battle: teams that beat each other in a circle, and no plan that is right whoever comes', () => {
  let circle = 0, other = 0, days = 0; const first = {};
  for (let d = F; d < F + 40; d++) {
    const b = R.dayBoard(d); days += 1;
    const plans = [[0, 1], [1, 2], [0, 2]].map((aim) => R.pickLines(b, { aim, bold: 4 })), v = plans.map((p) => R.linesAt(b, p)), beats = (x, y) => { const [w, z] = D.taken(v[x], v[y]); return Math.sign(w - z); };
    if (beats(0, 1) && beats(0, 1) === beats(1, 2) && beats(1, 2) === beats(2, 0)) circle += 1;
    // the best of the plans against three crowds that are each strong in one line
    const best = [0, 1, 2].map((x) => { const foes = [4, 9, 14].map((bold) => R.linesAt(b, R.pickLines(b, { aim: [x], bold }))), pts = plans.map((_, i) => foes.reduce((s, u) => { const [w, z] = D.taken(v[i], u); return s + Math.sign(w - z) * 10 + w - z; }, 0)); return pts.indexOf(Math.max(...pts)); });
    if (new Set(best).size > 1) other += 1;
    const ways = { big: (c) => c.ovr, fair, chem: (c, z) => z.chem - .5 * Math.abs(c.ovr - z.fair), lab: (c, z) => 10 * z.mates - Math.abs(c.ovr - z.fair) }, rows = R.dayTable(b, [...Object.entries(ways).map(([k, w]) => ({ uid: k, name: k, p: R.pickBy(b, w) })), ...plans.map((p, i) => ({ uid: `plan${i}`, name: 'x', p }))]).filter((r) => !r.lab);
    first[rows[0].uid] = (first[rows[0].uid] || 0) + 1;
  }
  assert.ok(other / days > .5, `the best plan hangs on who comes on ${other} of ${days} days`); assert.ok(circle > 0, `${circle} circles`);
  assert.ok(Math.max(...Object.values(first)) / days < .5 && Object.keys(first).length >= 5, sure(first));
});

test('the four lab teams: legal, each with a word that is true, hardly ever twice the same seven', () => {
  let same = 0; const words = new Set();
  for (let d = F; d < F + 200; d++) {
    const b = R.dayBoard(d), l = R.labTeams(b); assert.equal(l.length, 4); for (const t of l) assert.ok(R.isTeam(b, t.p));
    if (new Set(l.map((t) => t.p)).size < 4) same += 1;
    for (const t of l) { const v = R.linesAt(b, t.p), w = D.planWord(v); words.add(w); const m = /^(\S+?)(이|가|만) (약해요|강해요)$/.exec(w); if (m) { const i = D.LINES.indexOf(m[1]); assert.equal(v[i], m[3] === '강해요' ? Math.max(...v) : Math.min(...v), `${w} ${v}`); } else assert.equal(w, '고르게'); }
  }
  assert.ok(same <= 6, `${same} of 200`); assert.equal(words.size, 7, [...words].join(' | '));
});

test('the reason beside a score is true: every match of sixty days', () => {
  const seen = new Set(), said = new Set(), NAME = { 공격: 0, 중앙: 1, 수비: 2 };
  for (let d = F; d < F + 60; d++) {
    const b = R.dayBoard(d), rng = mulberry32(d + 9), rows = R.dayTable(b, Array.from({ length: 7 }, (_, i) => ({ uid: `p${i}`, name: `p${i}`, me: !i, p: ANY(rng)(b) }))), me = rows.find((r) => r.me);
    for (const r of rows) {
      if (r.me) continue; const s = R.meet(b, me.p, r.p), w = S.whyOf(me, r, s), res = Math.sign(s[0] - s[1]), l = D.duel(me.v, r.v); seen.add(w);
      if (/나와 똑같은/.test(w)) { assert.equal(me.p, r.p); continue; }
      if (/지만 이겼어요$|골에서 이겼어요$/.test(w)) assert.equal(res, 1, w); if (/졌어요$/.test(w)) assert.equal(res, -1, w); if (/비겼어요$|똑같았어요$/.test(w)) assert.equal(res, 0, w);
      if (!/지만|똑같|세 줄/.test(w)) { assert.notEqual(res, 0); assert.match(w, /^내(가)? /, `whose? ${w}`); for (const x of w.replace(/^내(가)? /, '').split(/고 /)) { const k = Object.keys(NAME).find((y) => x.startsWith(y)); assert.ok(k, w); assert.equal(l[NAME[k]], res, `${w} ${l}`); assert.match(x, res > 0 ? /뚫었|이겼|버텼/ : /막혔|밀렸|뚫렸/); } }
    }
    // in the table: no sentence more than every other time, the numbers are those of the line that is named, and it went as the match did
    const table = S.whysOf(b, me, rows); assert.equal(table.size, rows.length - 1);
    for (const r of rows) {
      const m = !r.me && /^(\d+) 대 (\d+), 내(?:가)? (공격|중앙|수비)/.exec(table.get(r.uid)); if (!m) continue;
      const i = NAME[m[3]], s = R.meet(b, me.p, r.p); said.add(m[3]); assert.deepEqual([+m[1], +m[2]], [me.v[i], r.v[D.FACES[i]]]); assert.equal(D.duel(me.v, r.v)[i], Math.sign(s[0] - s[1]), table.get(r.uid)); assert.match(table.get(r.uid), s[0] > s[1] ? /뚫었|이겼|버텼/ : /막혔|밀렸|뚫렸/);
    }
    const t = S.weakest(b, rows); if (t) assert.match(t, /^가장 자주 밀린 줄은 (공격이에요|중앙이에요|수비예요)$/);
  }
  assert.ok(seen.size >= 12, [...seen].join(' | ')); assert.equal(said.size, 3);
});

test('a page of before beside a new one: it sees the days before as they are, its people stand in the new table once, and nothing of either breaks the other', () => {
  const d = F + 1, b = R.dayBoard(d), save = L.newSave(); play(save, d, at(d)); play(save, F - 1, at(d));
  const mine = sharedDay(save, d); assert.equal(mine.dd.length, 1, 'the late one stays mine'); assert.match(mine.dd[0], /^\d{5}\.3-[a-z0-9]+\.[0-3]{7}$/);
  // what the published page does with a list: a row counts when x.s is its own stamp
  const before = (x) => x.s === OLD, raw = [`${d}.${OLD}.${R.pickBy(b, fair)}`, `${F - 1}.${OLD}.${R.pickBy(R.dayBoard(F - 1), fair)}`], old = readShared(raw, d);
  assert.equal(old.length, 2); for (const x of old) assert.ok(R.reads(x.d, x.s) && R.isTeam(R.dayBoard(x.d), x.p), 'the new page shows its people on both sides of the day');
  assert.deepEqual(readShared(mine.dd, d).filter(before), [], 'the old page leaves a new row out and does not stumble');
  assert.equal(R.reads(F - 1, R.stampOf(F)), false, 'the new stamp means nothing on a day before'); assert.equal(R.reads(d, '1-abc'), false);
});

test('a save that comes from a page of before: the day it did there counts, may be done once more on that day, and is told the day after', () => {
  const d = F, s = L.newSave(), p = R.pickBy(R.dayBoard(d), fair); s.day = { v: 1, run: null, got: [{ d, p, s: OLD, on: at(d), late: 0, k: 2, of: 5 }, { d: d - 1, p: R.pickBy(R.dayBoard(d - 1), fair), s: OLD, on: at(d - 1), late: 0, k: 1, of: 5 }], n: 2, top: 0, seen: d - 2, met: 1 };
  assert.equal(JSON.stringify(L.migrate(JSON.parse(JSON.stringify(s))).day), JSON.stringify(s.day), 'opened without loss');
  assert.equal(R.dayStatus(s, at(d)).state, 'again'); assert.equal(R.whyNot(s, d, at(d)), ''); assert.equal(R.dayStatus(s, at(d)).last.d, d - 1);
  assert.equal(R.dayStatus(s, at(d + 1)).last.d, d); assert.equal(R.whyNot(s, d, at(d + 1)), '이미 했어요');
  play(s, d, at(d)); assert.equal(s.day.n, 2); assert.equal(s.day.got.length, 2); assert.equal(s.day.got[0].s, R.stampOf(d)); assert.equal(R.dayStatus(s, at(d)).state, 'done');
});

test('over midnight into the first day of the lines: yesterday\'s draft goes on under its own rules, today\'s under the new ones', () => {
  const s = L.newSave(); play(s, F - 1, at(F - 1, 23, 55), 4); assert.equal(s.day.run.s, R.stampOf(F - 1));
  const r = play(s, F - 1, at(F, 0, 6)); assert.equal(r.done.late, 0); assert.equal(r.done.s, R.stampOf(F - 1));
  play(s, F, at(F, 0, 7)); assert.deepEqual(s.day.got.map((g) => g.s), [R.stampOf(F), R.stampOf(F - 1)]); assert.equal(R.dayStatus(s, at(F, 0, 11)).last.d, F - 1);
  assert.equal(sharedDay(s, F).dd.length, 2);
});

console.log(`\nday-lines.test: ${n}/${n + bad} passed`);
if (bad) process.exit(1);
