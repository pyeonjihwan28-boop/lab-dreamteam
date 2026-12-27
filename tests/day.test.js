// 오늘의 드래프트: the screen (day.js) and the lobby's button, on a root without a browser. The rules are in day-rules.test.js. node tests/day.test.js
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const store = new Map();
globalThis.localStorage ||= { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => { store.set(k, String(v)); }, removeItem: (k) => { store.delete(k); } };
globalThis.document ||= { activeElement: null, hidden: false, addEventListener() {}, removeEventListener() {}, documentElement: { dataset: {} } };
const L = await import('../game/logic.js');
const R = await import('../game/day-rules.js');
const { buildDB } = await import('../game/data.js');
const { headline, placeText, peopleOf, shownRows, dayView } = await import('../game/day.js');
const S = await import('../game/day-story.js');
const { duel } = await import('../game/day-lines.js');

let n = 0, bad = 0;
async function test(name, fn) { try { await fn(); n += 1; console.log(`ok - ${name}`); } catch (e) { bad += 1; console.log(`FAIL - ${name}\n  ${e && e.stack}`); } }
const D0 = 20814, at = (d, h = 12, m = 0) => (D0 + d) * 864e5 - 9 * 36e5 + h * 36e5 + m * 6e4;
const wait = (ms = 0) => new Promise((r) => { setTimeout(r, ms); });
const db = buildDB();
const teamOf = (d, w = (c, z) => -Math.abs(c.ovr - z.fair)) => R.pickBy(R.dayBoard(d), w);
const strong = (d) => teamOf(d, (c) => c.ovr);

/** A root that keeps what is drawn and hands the pressed button to the screen. */
function fakeRoot() {
  const part = () => ({ innerHTML: '', textContent: '', hidden: false, disabled: false, focus() {}, setAttribute() {}, classList: { toggle() {}, add() {}, remove() {} } });
  const parts = {};
  return { innerHTML: '', dataset: {}, scrollTop: 0, isConnected: true, classList: { add() {}, toggle() {} }, contains: () => true, focus() {}, parts,
    querySelector(s) { return s.startsWith('#td-hand') ? null : (parts[s] ||= part()); }, querySelectorAll: () => [],
    press(dataset) { this.onclick({ isTrusted: false, detail: 0, target: { closest: () => ({ dataset, disabled: false }) } }); } };
}
function fakeApp({ ms = at(8, 13), save = L.newSave(), people = null } = {}) {
  const calls = [];
  const app = { save, db, ms, calls, fast: true, reducedMotion: true, toasts: [], dialogs: [], went: '', sfx() {}, now: () => new Date(app.ms), commit() { calls.push('commit'); }, toast(t) { app.toasts.push(t); }, dialog(o) { app.dialogs.push(o); }, go(v) { app.went = v; } };
  if (people) app.profiles = { myId: async () => 'u-me', publish: async (_, o) => { calls.push(`publish${o && o.force ? '!' : ''}`); return { ok: true }; },
    dailyEntries: async (from, o) => { calls.push(`entries ${from - D0}${o && o.fresh ? '!' : ''}`); const l = people(); return l ? { ok: true, rows: l } : { ok: false, reason: 'net' }; }, dailyCount: async (d) => { calls.push(`count ${d - D0}`); return (people() || []).filter((r) => r.got.some((g) => g.d === d)).length; } };
  return app;
}
const person = (uid, name, ds, w) => ({ uid, name, face: '', code: '', got: ds.map((d) => ({ d: D0 + d, s: R.dayStamp(), p: teamOf(D0 + d, w) })) });
/** Drafts what is open to the end by looking and taking. */
function draft(root, app, w) { const run = app.save.day.run, p = teamOf(run.d, w); for (let i = run.p.length; i < 7; i++) { root.press({ k: p[i] }); root.press({ k: p[i] }); } return p; }
const text = (root) => root.innerHTML.replace(/<svg.*?<\/svg>/gs, '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');

await test('the words of a day: the place in the upper half, the matches alone in the lower one, never how far down; the lost ones are told too', () => {
  const rows = (k, o = {}) => Array.from({ length: 8 }, (_, i) => ({ k: i + 1, name: `팀${i + 1}`, w: 0, e: 0, l: 0, gf: 0, ...(i + 1 === k ? { me: true, ...o } : {}) }));
  assert.equal(headline(rows(1, { w: 5, e: 1, l: 1 })), '5승 1무 1패 · 1위');
  assert.equal(headline(rows(4, { w: 3 })), '3승 · 4위');
  assert.equal(headline(rows(5, { e: 3 })), '3무');
  assert.equal(headline(rows(8, { gf: 6, l: 7 })), '7경기 6골');
  assert.equal(headline(rows(8)), '7경기 끝');
  assert.equal(headline(rows(3, { w: 4 }), true), '4승 · 했다면 3위');
  assert.equal(headline([]), '');
  assert.equal(placeText({ k: 3, of: 9 }), '3위 / 9팀'); assert.equal(placeText({ k: 9, of: 9 }), '9팀과 함께'); assert.equal(placeText({ k: 0, of: 0 }), '완료'); assert.equal(placeText(null), '완료');
});

await test('the upper half in its places, below it nobody is told to be last; a long table shows the first three and two on each side of me', () => {
  // names against the places, so that an order by name is seen to be one
  const rows = (len, me) => Array.from({ length: len }, (_, i) => ({ me: i === me, k: i + 1, uid: `u${i}`, name: `사람${String(len - i).padStart(2, '0')}` })), at = (x) => [x.up.map((r) => r.k - 1), x.low.map((r) => r.k - 1)];
  assert.deepEqual(at(shownRows(rows(9, 4))), [[0, 1, 2, 3, 4], [8, 7, 6, 5]]);
  assert.deepEqual(at(shownRows(rows(9, 6))), [[0, 1, 2, 3, 4], [6, 8, 7, 5]], 'below the middle I come first, the others by name');
  assert.deepEqual(at(shownRows(rows(34, 16))), [[0, 1, 2, 14, 15, 16], []]);
  assert.deepEqual(at(shownRows(rows(34, 33))), [[0, 1, 2, 3, 4], [33]]);
  const all = shownRows(rows(34, 5), true); assert.equal(all.up.length + all.low.length, 34);
});

await test('the people of a day: only whole teams of these rules, me once and from my own save', () => {
  const d = D0 + 8, s = R.dayStamp(), p = teamOf(d);
  const l = peopleOf([{ uid: 'a', name: '<b>가나</b>', got: [{ d, s, p }] }, { uid: 'b', name: '다', got: [{ d, s: '0-old', p }] }, { uid: 'c', name: '라', got: [{ d, s, p: '0000' }] }, { uid: 'u-me', name: '남', got: [{ d, s, p: strong(d) }] }, null, {}, { uid: 'e' }, { uid: 'f', name: '마', got: [{ d: d - 1, s, p }] }], d, { d, s, p }, 'u-me', '나야');
  assert.deepEqual(l.map((x) => x.uid), ['u-me', 'a']);
  assert.equal(l[0].p, p); assert.equal(l[0].me, true); assert.ok(!l[1].me);
});

await test('a first day: one count, seven rounds without a word to the store, then written, read anew and a table with the others', async () => {
  const root = fakeRoot(), app = fakeApp({ people: () => [person('a', '가온', [8], (c) => c.ovr), person('b', '나래', [8, 7])] }), before = JSON.parse(JSON.stringify(app.save));
  dayView.render(root, {}, app); await wait();
  assert.deepEqual(app.calls, ['commit', 'count 8']); assert.equal(app.save.day.met, 1);
  assert.match(text(root), /1\/4 드래프트/); assert.match(text(root), /카드 넷 중 하나씩 일곱 번/); assert.match(text(root), /세 줄 가운데 두 줄을 이기면/); assert.match(text(root), /오늘의 네 팀/); assert.ok(!/지난 7일/.test(text(root)), 'the first time there is one thing to do');
  assert.ok(!/가온|나래/.test(root.innerHTML)); assert.equal(root.parts['#td-count'].textContent, '오늘 2명이 했어요');
  root.press({ act: 'start', d: String(D0 + 8) }); app.calls.length = 0;
  const p = draft(root, app);
  assert.ok(!app.calls.some((c) => /entries|count/.test(c)), 'nothing is asked while drafting');
  await wait(20);
  assert.deepEqual(app.calls.filter((c) => c !== 'commit'), ['publish!', 'entries 7!']);
  assert.equal(app.save.day.got[0].p, p); assert.equal(app.save.day.got[0].late, 0); assert.equal(app.save.day.n, 1);
  assert.match(text(root), /가온/); assert.match(text(root), /나래/); assert.match(text(root), /7팀/);
  const after = JSON.parse(JSON.stringify(app.save)); delete before.day; delete after.day;
  assert.deepEqual(after, before, 'nothing but save.day changes: no coins, no cards, no numbers');
  root.press({ act: 'team', uid: 'a' }); assert.match(app.dialogs[0].body, /td-team-pitch/); assert.match(app.dialogs[0].body, /내 공격/); assert.match(app.dialogs[0].body, /같은 카드|다른 카드/);
  assert.match(text(root), /오늘의 경기/); assert.match(text(root), /내일의 조건/);
  dayView.leave();
});

await test('the evening before a day without 조건: said as something one may do, not as "tomorrow: none"', async () => {
  for (const [free, say] of [[true, /내일은 조건 없이 자유롭게 골라요/], [false, /내일의 조건 [^ ]/]]) {
    let d = 8; while ((R.twistOf(D0 + d + 1).id === 'free') !== free) d += 1;
    const root = fakeRoot(), app = fakeApp({ ms: at(d, 20) }); dayView.render(root, {}, app); root.press({ act: 'start', d: String(D0 + d) }); draft(root, app); await wait(20);
    assert.match(text(root), say); assert.ok(!/내일의 조건 없음/.test(text(root))); dayView.leave();
  }
});

await test('a name is only text', async () => {
  const root = fakeRoot(), app = fakeApp({ people: () => [person('a', '<img src=x>', [8])] });
  dayView.render(root, {}, app); root.press({ act: 'start', d: String(D0 + 8) }); draft(root, app); await wait(20);
  assert.ok(!root.innerHTML.includes('<img src=x>')); dayView.leave();
});

await test('no store and a store that does not answer: the four lab teams, and a word that says so', async () => {
  for (const people of [null, () => null]) {
    const root = fakeRoot(), app = fakeApp({ people });
    dayView.render(root, {}, app); root.press({ act: 'start', d: String(D0 + 8) }); draft(root, app); await wait(20);
    assert.match(text(root), /지금은 연구실 팀과만 견줘요/); assert.match(text(root), /5팀/); assert.equal(app.save.day.got.length, 1); assert.equal(app.save.day.got[0].k, 0, 'a place among the lab alone is not kept');
    dayView.leave();
  }
});

await test('the next day: yesterday\'s final place is told once and kept; a day the list does not reach is left as it was', async () => {
  const all = () => [person('a', '가온', [8, 7, 6], (c) => c.ovr), person('b', '나래', [8, 7]), person('c', '다솜', [6])];
  const app = fakeApp({ people: all }); app.ms = at(6, 13);
  let root = fakeRoot(); dayView.render(root, {}, app); root.press({ act: 'start', d: String(D0 + 6) }); draft(root, app); await wait(20); dayView.leave();
  app.ms = at(8, 13); root = fakeRoot(); app.calls.length = 0; dayView.render(root, {}, app); await wait(20);
  assert.deepEqual(app.calls.filter((c) => /entries|count/.test(c)), ['entries 6']);
  assert.match(text(root), /1\/2 결과/); const g = { ...app.save.day.got[0] }; assert.equal(g.of, 7); assert.equal(app.save.day.seen, D0 + 6);
  // the list after today's draft begins with yesterday: '다솜' is not in it, the sixth keeps its seven teams
  app.profiles.dailyEntries = async (from) => ({ ok: true, rows: all().filter((r) => r.got[0].d >= from) });
  root.press({ act: 'start', d: String(D0 + 8) }); draft(root, app); await wait(20);
  assert.deepEqual(app.save.day.got.find((x) => x.d === D0 + 6), g);
  dayView.leave(); app.ms = at(9, 13); root = fakeRoot(); dayView.render(root, {}, app); await wait(20); assert.match(text(root), /어제 결과/); dayView.leave();
});

await test('a list from before (the store is slow) is shown, but no final place is noted by it', async () => {
  const app = fakeApp({ people: () => [person('a', '가온', [6, 7])] }), root = fakeRoot(); app.save.day.n = 1; app.save.day.got = [{ d: D0 + 7, p: teamOf(D0 + 7), s: R.dayStamp(), on: at(7), late: 0, k: 0, of: 0 }];
  const real = app.profiles.dailyEntries; app.profiles.dailyEntries = async (...x) => ({ ...await real(...x), stale: true });
  dayView.render(root, {}, app); await wait(20); assert.match(text(root), /어제 결과/); assert.match(text(root), /6팀/); assert.deepEqual([app.save.day.got[0].k, app.save.day.seen], [0, 0]); dayView.leave();
  app.profiles.dailyEntries = real; const again = fakeRoot(); dayView.render(again, {}, app); await wait(20); assert.deepEqual([app.save.day.got[0].of, app.save.day.seen], [6, D0 + 7]); dayView.leave();
});

await test('a missed day can be made up: only for me, nothing is sent, "했다면"', async () => {
  const app = fakeApp({ people: () => [person('a', '가온', [7, 8])] }), root = fakeRoot(); app.save.day.n = 1; app.save.day.got = [{ d: D0 + 5, p: teamOf(D0 + 5), s: R.dayStamp(), on: at(5), late: 0, k: 2, of: 6 }]; app.save.day.seen = D0 + 5;
  dayView.render(root, {}, app); await wait(); assert.match(text(root), /1\/3 해 보기/);
  root.press({ act: 'start', d: String(D0 + 7) }); app.calls.length = 0; draft(root, app); await wait(20);
  assert.ok(!app.calls.includes('publish!')); assert.equal(app.save.day.got[0].late, 1); assert.match(text(root), /나중에 한 것은 나만 봐요/);
  dayView.leave();
});

await test('0 o\'clock with the page asleep: the first press shows the new day, not a draft of the old one', async () => {
  const app = fakeApp({ ms: at(8, 23, 0) }), root = fakeRoot(); dayView.render(root, {}, app); app.ms = at(9, 8, 0);
  root.press({ act: 'start', d: String(D0 + 8) }); assert.equal(app.save.day.run, null); assert.match(text(root), /1\/5 드래프트/);
  root.press({ act: 'start', d: String(D0 + 9) }); assert.equal(app.save.day.run.d, D0 + 9); dayView.leave();
});

await test('a draft under way: drawn again where it stood, taken up again after leaving', () => {
  const app = fakeApp(), root = fakeRoot(); dayView.render(root, {}, app); root.press({ act: 'start', d: String(D0 + 8) });
  const p = teamOf(D0 + 8); for (const k of [p[0], p[0], p[1], p[1], p[2]]) root.press({ k });
  assert.equal(app.save.day.run.p, p.slice(0, 2), 'the first press only looks'); const place = dayView.place(); dayView.leave();
  const again = fakeRoot(); dayView.render(again, place, app); assert.match(text(again), /3 \/ 7/); dayView.leave();
  const later = fakeRoot(); dayView.render(later, {}, app); assert.match(text(later), /3 \/ 7/); dayView.leave();
});

await test('the lobby\'s button over a month: its words, and the dot only for a result not yet seen', () => {
  const task = (d) => { const t = R.twistOf(D0 + d); return `오늘의 드래프트 / ${t.id === 'free' ? '새 카드' : t.text}`; }, save = L.newSave(), say = (d, h = 12) => { const x = R.lobbyDay(save, at(d, h)); return `${x.k} / ${x.v}${x.dot ? ' *' : ''}`; };
  const play = (d) => { R.beginDay(save, D0 + d, at(d)); const p = teamOf(D0 + d); for (let i = 0; i < 7; i++) { if (i === 3) assert.match(say(d), / \/ 3 \/ 7$/); R.takeCard(save, D0 + d, p.slice(0, i), Number(p[i]), at(d)); } };
  const seen = (d) => R.notePlace(save, D0 + d, 2, 6, true);
  assert.equal(say(1), '오늘의 드래프트 / 모두 같은 카드', 'before the first match no dot');
  save.stats.drafts = 1; assert.equal(say(1), '오늘의 드래프트 / 모두 같은 카드 *', 'once the first matches are played'); save.day.met = 1; assert.equal(say(1), '오늘의 드래프트 / 모두 같은 카드', 'looked at once: no more');
  play(1); assert.equal(say(1), '오늘의 드래프트 / 완료');
  assert.equal(say(2), '오늘의 드래프트 / 어제 결과 나왔어요 *'); seen(1); assert.equal(say(2), task(2)); play(2); assert.equal(say(2), '오늘의 드래프트 / 완료');
  assert.equal(say(3), '오늘의 드래프트 / 어제 결과 나왔어요 *'); assert.equal(say(4), '오늘의 드래프트 / 지난 결과 나왔어요 *'); seen(2);
  play(7); assert.equal(say(14), '오늘의 드래프트 / 지난 결과 나왔어요 *'); assert.equal(say(15), task(15), 'older than the seven days that are kept: no debt');
  assert.equal(say(30), task(30)); play(30); assert.equal(say(30, 23), '오늘의 드래프트 / 완료');
});

/** What stands around the picture of the matches, as words: the board, the reasons, the small results. */
const around = (root) => ['#tv-board', '#tv-why', '#tv-all'].map((k) => (root.parts[k] ? root.parts[k].innerHTML.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim() : ''));
await test('after the seventh card the matches are shown (the picture needs a canvas: not here): every result once, up to three matches told with a reason, the match of the day last; then the whole table', async () => {
  const root = fakeRoot(), app = fakeApp({ people: () => Array.from({ length: 9 }, (_, i) => person(`p${i}`, `감독${i}`, [8], (c, z) => -Math.abs(c.ovr - z.fair) + ((i * 7 + c.ovr * 3) % 9))) }); app.fast = false; app.reducedMotion = false;
  dayView.render(root, {}, app); root.press({ act: 'start', d: String(D0 + 8) }); const p = draft(root, app);
  const t0 = performance.now(), many = [], board = [], why = new Set();
  assert.match(text(root), /내 팀, 경기 나가요/); assert.match(text(root), /바로 보기/); assert.ok(!/로비로/.test(text(root)));
  while (/td-skip/.test(root.innerHTML) && performance.now() - t0 < 15000) { await wait(30); const [x, y, l] = around(root); if (x && board[board.length - 1] !== x) board.push(x); if (y) why.add(y); many.push((l.match(/\d:\d/g) || []).length); }
  const took = performance.now() - t0; assert.ok(took > 4000 && took < 13500, `${Math.round(took)} ms`);
  assert.ok(many.every((n, i) => !i || n >= many[i - 1]), 'results only come'); assert.equal(Math.max(...many), 13);
  assert.ok(board.some((x) => /오늘의 경기 · \d+분/.test(x)), board.join(' | ')); assert.ok([...why].some((x) => /(뚫|밀렸|막|골)/.test(x)));
  // the last word of the show is the match as the table has it
  const b = R.dayBoard(D0 + 8), end = /^나 (\d) : (\d) (\S+) (?:오늘의 경기 · )?(이겼어요|비겼어요|졌어요)$/.exec(board[board.length - 1]); assert.ok(end, board[board.length - 1]);
  const rows = R.dayTable(b, [{ uid: 'u-me', name: '나', me: true, p }, ...app.profiles ? (await app.profiles.dailyEntries(0)).rows.map((r) => ({ uid: r.uid, name: r.name, p: r.got[0].p })) : []]), foe = rows.find((r) => r.name === end[3]);
  assert.deepEqual(R.meet(b, p, foe.p), [Number(end[1]), Number(end[2])]);
  assert.match(text(root), /14팀/); assert.match(text(root), /로비로/); dayView.leave();
});
await test('a match again out of a team\'s window: that one alone, then the table as it was', async () => {
  const root = fakeRoot(), app = fakeApp({ people: () => [person('a', '가온', [8], (c) => c.ovr)] }); dayView.render(root, {}, app); root.press({ act: 'start', d: String(D0 + 8) }); draft(root, app); await wait(20);
  root.press({ act: 'team', uid: 'a' }); assert.ok(!app.dialogs[0].actions.some((x) => x.value === 'scene'), 'not where motion is reduced');
  app.fast = false; app.reducedMotion = false; const save = JSON.stringify(app.save); app.dialog = (o) => { app.dialogs.push(o); return Promise.resolve('scene'); };
  root.scrollTop = 240; root.press({ act: 'team', uid: 'a' }); await wait(5); assert.equal(root.scrollTop, 0, 'the score is on the screen'); assert.ok(app.dialogs[1].actions.some((x) => x.value === 'scene')); assert.match(text(root), /표로/);
  const t0 = performance.now(); while (/td-skip/.test(root.innerHTML) && performance.now() - t0 < 9000) await wait(30);
  assert.ok(performance.now() - t0 < 6000); assert.match(text(root), /로비로/); assert.equal(root.scrollTop, 240); assert.equal(JSON.stringify(app.save), save, 'looking changes nothing'); dayView.leave();
});
await test('which matches are shown and what is said of them: at most three, one loss at most, the day\'s match last; a line is named only where it was really won or lost', () => {
  const kinds = {}; let days = 0;
  for (let q = 1; q < 60; q++) for (const N of [0, 1, 3, 8]) {
    const d = R.LINES_FROM + q, b = R.dayBoard(d), rows = R.dayTable(b, Array.from({ length: N + 1 }, (_, i) => ({ uid: `p${i}`, name: `감독${i}`, me: !i, p: teamOf(d, (c, z) => -Math.abs(c.ovr - z.fair) + ((i * 7 + q + c.ovr * (3 + (i % 4)) + z.mates) % 11)) }))), me = rows.find((r) => r.me);
    const best = S.matchOfDay(b, me, rows, S.linesOf(b, me, rows)), list = S.matchesToShow(b, me, rows, best), res = (r) => { const [g, h] = R.meet(b, me.p, r.p); return Math.sign(g - h); };
    assert.ok(list.length <= 3 && new Set(list).size === list.length); if (best) assert.equal(list[list.length - 1], best); assert.ok(list.filter((r) => res(r) < 0).length <= 1); for (const r of list) assert.ok(r === best || !r.lab); days += 1;
    const told = []; for (const r of list.slice().reverse()) {
      const x = S.momentOf(b, me, r, told), m = R.meeting(b, me.p, r.p), l = duel(me.v, r.v); kinds[`${x.kind} ${x.side}`] = (kinds[`${x.kind} ${x.side}`] || 0) + 1;
      if (x.kind === 'goal') { const g = m.goals[x.before.length]; assert.deepEqual([g.id, g.minute, g.mine], [x.shooter.id, x.minute, x.side === 'home']); } else assert.deepEqual(x.before, m.goals, 'a chance changes no score');
      assert.ok(x.minute >= 1 && x.minute <= 30 && x.shooter.name);
      if (x.kind === 'goal') { const own = x.side === 'home' ? m.goals[x.before.length].line : 2 - m.goals[x.before.length].line; if ((own === 1 || own === (x.side === 'home' ? 0 : 2)) && l[own] === (x.side === 'home' ? 1 : -1)) assert.equal(x.line, own, 'the word goes by the scorer\'s own line when that line did it'); }
      if (/공격이 뚫었|수비가 막았|중앙을 뚫었/.test(x.word)) assert.equal(l[x.line], 1, x.word); else if (/뚫렸|밀렸|상대 수비에/.test(x.word)) assert.equal(l[x.line], -1, x.word); else assert.equal(x.line, -1, x.word);
      assert.equal({ 공: 0, 중: 1, 수: 2 }[x.word[0]] ?? x.line, x.line, x.word);
    }
  }
  assert.ok(kinds['goal home'] && kinds['goal away'] && kinds['save away'], JSON.stringify(kinds));
});
await test('the results: 바로 보기 ends them, leaving stops them, a silent store costs no wait', async () => {
  const root = fakeRoot(), app = fakeApp({ people: () => [person('a', '가온', [8])] }); app.fast = false; app.reducedMotion = false;
  dayView.render(root, {}, app); root.press({ act: 'start', d: String(D0 + 8) }); draft(root, app); await wait(60);
  root.press({ act: 'skip' }); assert.match(text(root), /로비로/); assert.match(text(root), /6팀/); assert.ok(!/td-skip/.test(root.innerHTML)); dayView.leave();
  const r2 = fakeRoot(), a2 = fakeApp({ people: () => [] }); a2.fast = false; a2.reducedMotion = false; a2.profiles.dailyEntries = () => new Promise(() => {});
  dayView.render(r2, {}, a2); r2.press({ act: 'start', d: String(D0 + 8) }); draft(r2, a2); await wait(60); r2.press({ act: 'skip' });
  assert.match(text(r2), /5팀/); assert.match(text(r2), /다른 팀을 불러와요/); assert.ok(!/td-blank/.test(r2.innerHTML)); dayView.leave(); const last = r2.innerHTML; await wait(1700); assert.equal(r2.innerHTML, last, 'nothing is drawn after leaving');
});

await test('the second half of a double press on the last 넣기 does not throw the evening away; a press later does', async () => {
  const root = fakeRoot(), app = fakeApp({ people: () => [person('a', '가온', [8])] }); app.fast = false; app.reducedMotion = false; const finger = (dataset) => root.onclick({ isTrusted: true, detail: 1, target: { closest: () => ({ dataset, disabled: false }) } });
  dayView.render(root, {}, app); root.press({ act: 'start', d: String(D0 + 8) }); draft(root, app); finger({ act: 'skip' }); await wait(160); finger({ act: 'skip' }); assert.match(root.innerHTML, /td-skip/, 'the matches are still on');
  await wait(420); finger({ act: 'skip' }); assert.ok(!/td-skip/.test(root.innerHTML)); assert.match(text(root), /로비로/); dayView.leave();
});
await test('under the lines: a draft begun by the rules of before starts again and says so; the rules can be read while picking', async () => {
  const d = R.LINES_FROM, root = fakeRoot(), app = fakeApp({ ms: at(d - D0) }); app.save.day = { v: 1, run: { d, p: '012', s: R.dayStamp() }, got: [], n: 3, top: 0, seen: 0, met: 1 };
  dayView.render(root, {}, app); await wait(); root.press({ act: 'start', d: String(d) }); assert.deepEqual(app.toasts, ['새 규칙이라 처음부터 골라요']); assert.equal(app.save.day.run.p, '');
  assert.match(text(root), /두 줄 앞선 팀 규칙 0/); root.press({ act: 'rules' }); assert.match(app.dialogs[0].body, /두 줄을 이기면 거의 이겨요/); root.press({ k: '0' }); root.press({ k: '0' }); assert.equal(app.save.day.run.p.length, 1);
  dayView.leave(); app.toasts.length = 0; dayView.render(root, {}, app); assert.equal(app.save.day.run.p.length, 1); assert.deepEqual(app.toasts, [], 'its own draft goes on without a word'); dayView.leave();
});
await test('the evening ends with a lost match only when no match with a goal against people went better, and then with the closest', () => {
  let lost = 0;
  for (let q = 0; q < 60; q++) for (const N of [1, 3, 8]) {
    const d = R.LINES_FROM + q, b = R.dayBoard(d), rows = R.dayTable(b, Array.from({ length: N + 1 }, (_, i) => ({ uid: `p${i}`, name: `감독${i}`, me: !i, p: teamOf(d, (c, z) => -Math.abs(c.ovr - z.fair) + ((i * 7 + q + c.ovr * (3 + (i % 4)) + z.mates) % 11)) }))), me = rows.find((r) => r.me);
    const m = S.matchOfDay(b, me, rows, S.linesOf(b, me, rows)), by = (r) => { const [g, h] = R.meet(b, me.p, r.p); return g - h; }; if (!m || by(m) >= 0) continue; lost += 1;
    const l = rows.filter((r) => !r.me && r.p !== me.p && !!r.lab === !!m.lab && R.meet(b, me.p, r.p).some(Boolean)); assert.equal(by(m), Math.max(...l.map(by)));
  }
  assert.ok(lost > 5, String(lost));
});
await test('who came after my last look is told once, with our match, and can be seen; nothing of it is shared; the lobby says how many', async () => {
  let all = [person('a', '가온', [8], (c) => c.ovr)]; const app = fakeApp({ people: () => all }); let root = fakeRoot();
  dayView.render(root, {}, app); root.press({ act: 'start', d: String(D0 + 8) }); draft(root, app); await wait(20);
  assert.ok(!/그 뒤/.test(text(root)), 'what I see first is no news'); assert.equal(app.save.day.got[0].m.length, 1); assert.equal(R.countSeen(app.save, app.ms), null, 'my own is not in the list yet: no count to compare with');
  all = [...all, { uid: 'u-me', name: '나', face: '', code: '', got: app.save.day.got.map((g) => ({ d: g.d, s: g.s, p: g.p })) }]; dayView.leave();
  root = fakeRoot(); dayView.render(root, {}, app); await wait(20); assert.ok(!/그 뒤/.test(text(root))); assert.deepEqual(R.countSeen(app.save, app.ms), { d: D0 + 8, c: 2 }); dayView.leave();
  assert.equal(R.lobbyDay(app.save, app.ms).v, '완료'); assert.equal(R.lobbyDay(app.save, app.ms, 2).v, '그 뒤 2명이 더 했어요');
  // in the evening two more
  all = [...all, person('b', '나래', [8]), person('c', '다솜', [8], (c, z) => 10 * z.mates - Math.abs(c.ovr - z.fair))]; root = fakeRoot(); app.fast = false; app.reducedMotion = false; dayView.render(root, {}, app); await wait(20);
  assert.match(text(root), /그 뒤 2명이 더 했어요 나 \d : \d (나래|다솜)/); assert.match(text(root), /새 경기 보기/); assert.equal(app.save.day.got[0].m.length, 3);
  root.press({ act: 'new' }); assert.match(text(root), /표로/); root.press({ act: 'skip' }); assert.match(text(root), /그 뒤 2명이 더 했어요/); dayView.leave(); app.fast = true; app.reducedMotion = true;
  // the next day one more has come (the last hour), told beside the result of yesterday; then never again
  all = [...all, person('d', '라온', [8], (c, z) => c.ovr * (c.pos === 'FW' ? 2 : 1) + 3 * z.mates)]; app.ms = at(9, 13); root = fakeRoot(); dayView.render(root, {}, app); await wait(20); assert.match(text(root), /어제 결과/); assert.match(text(root), /그 뒤 1명이 더 했어요 나 \d : \d 라온/); dayView.leave();
  root = fakeRoot(); dayView.render(root, {}, app); await wait(20); assert.ok(!/그 뒤/.test(text(root))); dayView.leave();
  const { sharedDay, normalizeDay } = await import('../game/day-data.js'); assert.ok(sharedDay(app.save, D0 + 9).dd.every((x) => /^\d{5}\.[a-z0-9-]+\.[0-3]{7}$/.test(x)));
  assert.equal(JSON.stringify(L.migrate(JSON.parse(JSON.stringify(app.save))).day), JSON.stringify(app.save.day), 'kept over a reload');
  const row = { ...app.save.day.got[0] }; assert.deepEqual(normalizeDay({ got: [{ ...row, m: ['<b>', 5, 'zz', 'zz'], c: -3 }] }).got[0].m, ['zz']);
});
await test('a save without the marks (a page of before had it): how many came, no names, no button', async () => {
  const app = fakeApp({ people: () => [person('a', '가온', [8]), person('b', '나래', [8]), person('c', '다솜', [8])] }), root = fakeRoot(); app.save.day = { v: 1, run: null, got: [{ d: D0 + 8, p: teamOf(D0 + 8, (c) => c.ovr), s: R.stampOf(D0 + 8), on: at(8), late: 0, k: 1, of: 6 }], n: 1, top: 0, seen: 0, met: 1 };
  app.fast = false; app.reducedMotion = false; dayView.render(root, {}, app); await wait(20); assert.match(text(root), /그 뒤 2명이 더 했어요/); assert.ok(!/새 경기 보기/.test(text(root))); dayView.leave();
});
await test('the match of the day is one against a person, whenever a goal fell in one', () => {
  const lab = { 1: 0, 2: 0, 3: 0, 9: 0 }; let blank = 0;
  for (let q = 1; q <= 60; q++) for (const N of [1, 2, 3, 9]) {
    const d = R.LINES_FROM + q, b = R.dayBoard(d), rows = R.dayTable(b, Array.from({ length: N + 1 }, (_, i) => ({ uid: `p${i}`, name: `감독${i}`, me: !i, p: teamOf(d, (c, z) => -Math.abs(c.ovr - z.fair) + ((i * 7 + q + c.ovr * (3 + (i % 4)) + z.mates) % 11)) }))), me = rows.find((r) => r.me);
    const m = S.matchOfDay(b, me, rows, S.linesOf(b, me, rows)); if (!m.lab) continue; lab[N] += 1;
    { blank += 1; for (const r of rows) if (!r.me && !r.lab) assert.deepEqual(R.meet(b, me.p, r.p), [0, 0]); }
  }
  assert.ok(lab[1] <= 9 && lab[2] <= 4 && lab[3] <= 3 && !lab[9], JSON.stringify([lab, blank]));
});

await test('what a match tells is what was played; the lines of a day differ', () => {
  let lines = 0, other = 0, scores = 0;
  for (let q = 0; q < 40; q++) {
    const d = D0 + q, b = R.dayBoard(d), rows = R.dayTable(b, Array.from({ length: 9 }, (_, i) => ({ uid: `p${i}`, name: `감독${i}`, me: !i, p: teamOf(d, (c, z) => -Math.abs(c.ovr - z.fair) + ((i * 7 + c.ovr * (3 + (i % 4)) + z.mates) % 11)) }))), me = rows.find((r) => r.me), l = S.linesOf(b, me, rows);
    assert.equal(l.size, rows.length - 1); lines += l.size; other += new Set([...l.values()].map((x) => x.text)).size; scores += new Set(rows.filter((r) => !r.me).map((r) => R.meet(b, me.p, r.p).join())).size;
    for (const r of rows.filter((x) => !x.me)) {
      const m = R.meeting(b, me.p, r.p), back = R.meeting(b, r.p, me.p), [g, h] = m.score;
      assert.deepEqual(back.score, [h, g]); assert.deepEqual(back.goals.map((x) => [x.minute, x.name, !x.mine]), m.goals.map((x) => [x.minute, x.name, x.mine]));
      assert.equal(m.goals.filter((x) => x.mine).length, g); assert.equal(m.goals.filter((x) => !x.mine).length, h);
      const t = l.get(r.uid).text, win = /^(\d+)분 (상대 )?(\S+) 결승골$/.exec(t);
      if (win) { assert.ok(win[2] ? h > g : g > h); assert.ok(m.goals.some((x) => x.minute === Number(win[1]) && x.name === win[3] && x.mine === !win[2])); }
      if (/역전승$/.test(t)) assert.ok(g > h); if (/무승부$|동점골$/.test(t)) assert.equal(g, h);
      const u = S.duels(me, r, m.score); assert.deepEqual(u.atk, [Math.round(me.str.atk), Math.round(r.str.def)]);
    }
  }
  assert.ok(other / lines > .85, `${other} of ${lines}`); assert.ok(scores / lines > .5, `${scores} different scores in ${lines} matches: not the same four every day (2026-12-26: 3.7 of 12)`);
  const b = R.dayBoard(D0), p = teamOf(D0), r = R.dayTable(b, [{ uid: 'a', name: 'a', me: true, p }, { uid: 'b', name: 'b', p }]); assert.equal(S.linesOf(b, r.find((x) => x.me), r).get('b').text, '나와 똑같은 일곱 장');
});

await test('the word beside a score is true: won, drawn, lost, stronger, weaker, level', () => {
  const t = (atk, def) => ({ str: { atk, def } }), say = (me, r, s) => S.duels(t(...me), t(...r), s).word, W = [2, 0], E = [1, 1], X = [0, 2];
  const both = [[88, 86], [82, 84]], none = [[82, 84], [88, 86]], same = [[85, 85], [85, 85]], split = [[90, 80], [84, 85]];
  assert.deepEqual([W, E, X].map((s) => say(...both, s)), ['공격과 수비 모두 앞섰어요', '더 강했지만 비겼어요', '더 강했지만 운이 없었어요']);
  assert.deepEqual([W, E, X].map((s) => say(...none, s)), ['상대가 더 강했지만 이겼어요', '상대가 더 강했지만 비겼어요', '공격과 수비 모두 상대가 셌어요']);
  assert.deepEqual([W, E, X].map((s) => say(...same, s)), ['힘은 똑같았지만 이겼어요', '힘은 똑같았어요', '힘은 똑같았지만 운이 없었어요']);
  assert.deepEqual([W, E, X].map((s) => say(...split, s)), ['공격은 앞서고 수비는 상대가 셌어요', '더 강했지만 비겼어요', '더 강했지만 운이 없었어요']);
  // every match of forty days: no praise beside a defeat, no blame beside a win, and "더 강했" only where it was so
  const seen = new Set();
  for (let q = 0; q < 40; q++) {
    const d = D0 + q, b = R.dayBoard(d), rows = R.dayTable(b, Array.from({ length: 9 }, (_, i) => ({ uid: `p${i}`, name: `감독${i}`, me: !i, p: teamOf(d, (c, z) => -Math.abs(c.ovr - z.fair) + ((i * 7 + c.ovr * (3 + (i % 4)) + z.mates) % 11)) }))), me = rows.find((r) => r.me);
    for (const r of rows.filter((x) => !x.me)) {
      const [g, h] = R.meet(b, me.p, r.p), w = S.duels(me, r, [g, h]).word, more = me.str.atk + me.str.def - r.str.atk - r.str.def; seen.add(w);
      if (/^더 강했/.test(w)) assert.ok(more > 0 && g <= h, w); if (/^상대가 더 강했/.test(w)) assert.ok(more < 0 && g >= h, w);
      if (/^(공격과 수비 모두 |공격이 |수비가 )앞섰어요$/.test(w)) assert.ok(g > h && more > 0, w); if (/^(공격과 수비 모두 )?상대(가| 수비가| 공격이) 셌어요$/.test(w)) assert.ok(g < h && more < 0, w);
      if (/운이 없었/.test(w)) assert.ok(g < h, w); if (/이겼/.test(w)) assert.ok(g > h, w); if (/비겼/.test(w)) assert.equal(g, h);
    }
  }
  assert.ok(seen.has('더 강했지만 운이 없었어요') && seen.size > 6, [...seen].join(' | '));
});

await test('the colours of the other team in the picture of the goal: a lab its badge\'s, a person those of the lab most of the seven come from, never my green', () => {
  const worn = new Set();
  for (let q = 0; q < 30; q++) {
    const d = D0 + q, b = R.dayBoard(d); for (const x of R.labTeams(b)) assert.equal(R.kitLab(b, x), x.lab);
    for (let i = 0; i < 6; i++) {
      const p = teamOf(d, (c, z) => -Math.abs(c.ovr - z.fair) + ((i * 7 + c.ovr * (3 + (i % 4)) + z.mates) % 11)), k = R.kitLab(b, { lab: '', p }), n = {}; for (const id of R.placed(b, p)) n[db.byId[id].lab] = (n[db.byId[id].lab] || 0) + 1;
      assert.ok(['SY', 'KL', 'PP'].includes(k)); assert.ok(['SY', 'KL', 'PP'].every((l) => (n[l] || 0) <= (n[k] || 0))); worn.add(k);
    }
  }
  assert.equal(worn.size, 3, 'not everybody in the same');
});

await test('no word that presses: no streak, no countdown, no loss, no last place, no reward', () => {
  const src = readFileSync(new URL('../game/day.js', import.meta.url), 'utf8') + readFileSync(new URL('../game/day-rules.js', import.meta.url), 'utf8') + readFileSync(new URL('../game/day-story.js', import.meta.url), 'utf8');
  const words = [...src.matchAll(/['"`>]([^'"`<>\n]*[가-힣][^'"`<>\n]*)/g)].map((m) => m[1]).join('\n');
  for (const w of ['연속', '꼴찌', '놓치', '놓쳤', '서둘', '남은 시간', '마감', '실패', '코인', '보상']) assert.ok(!words.includes(w), w);
});

console.log(`${n} passed, ${bad} failed`); process.exit(bad ? 1 : 0);
