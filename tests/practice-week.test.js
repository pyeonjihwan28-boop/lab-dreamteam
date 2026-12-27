// The week's goal "직접 조작 연습 1경기" through the 연습 screen itself (live.js): the match is opened as the game opens it, runs to its end and says what it counted.
// node tests/practice-week.test.js
import assert from 'node:assert/strict';
import { hurry, makePage, saveOf, until } from './tools/page.mjs';
const page = makePage(); hurry();
const L = await import('../game/logic.js');
const G = await import('../game/league.js');
const R = await import('../game/goal-rules.js');
const { buildDB } = await import('../game/data.js');
const { liveView, resetLive } = await import('../game/live.js');

let n = 0, bad = 0;
async function test(name, fn) { try { await fn(); n += 1; console.log(`ok - ${name}`); } catch (e) { bad += 1; console.log(`FAIL - ${name}\n  ${e && e.stack}`); } }
const NOW = new Date(2026, 11, 28, 12), db = buildDB();
/** A player whose set of the week asks for a match by hand. */
function player(progress = 0) {
  const save = L.migrate(saveOf('mid'));
  L.weekSet(save, NOW);
  Object.assign(save.goals, { hand: { w: {}, last: '', done: 0 }, week: { on: save.goals.week.on, ids: ['win', 'lab', 'hd1'], size: 1, prog: progress ? { hd1: progress } : {}, end: null, got: false, n: 0 } });
  return save;
}
function game(save) {
  const app = { save, db, fast: true, viewId: 'live', now: () => NOW, sfx() {}, toast() {}, dialog: async () => null, commits: 0, went: [], store: { save() {} }, commit() { app.commits += 1; }, go(id, p) { app.went.push([id, p]); } };
  return app;
}
const goal = (save) => R.weekStatus(save, NOW).goals.find((g) => g.id === 'hd1');
const money = (s) => JSON.stringify([s.coins, s.inv, s.league, s.stats, s.owned, s.copies, s.enh]);
const open = (app) => { page.root.innerHTML = ''; page.$('#lv-end').hidden = true; liveView.render(page.root, { practice: true, at: G.BESTXI_AT }, app); };

await test('played to its end it counts: 0/1 -> 1/1, it is stored, and the screen says so', async () => {
  const save = player(), app = game(save), was = money(save);
  assert.equal(goal(save).count, '0/1');
  open(app); await until(() => !page.$('#lv-end').hidden, 25000, 'the end of the match');
  assert.equal(goal(save).count, '1/1'); assert.ok(app.commits >= 1, 'stored');
  const said = page.$('#lv-end-text').textContent; assert.match(said, /연습 종료 · \d+ : \d+ (승리|패배|무승부) · 이번 주 도전 1 \/ 1/); assert.ok(!/기록 없음/.test(said));
  assert.equal(money(save), was, 'no coin, ticket, trophy or card for it');
  liveView.leave(); assert.equal(goal(save).count, '1/1');
});
await test('left before its end it counts nothing', async () => {
  const save = player(), app = game(save), was = JSON.stringify(save);
  open(app); await until(() => page.$('#lv-n0').textContent !== '', 5000, 'the kick-off'); page.press('quit'); await until(() => app.went.length > 0, 5000, 'the way out');
  assert.equal(goal(save).count, '0/1'); assert.equal(JSON.stringify(save), was); assert.equal(app.commits, 0);
  liveView.leave();
});
await test('a goal that is reached already says nothing new', async () => {
  const save = player(1), app = game(save);
  open(app); await until(() => !page.$('#lv-end').hidden, 25000, 'the end of the match');
  assert.equal(goal(save).count, '1/1'); assert.ok(!/이번 주 도전/.test(page.$('#lv-end-text').textContent));
  liveView.leave();
});
resetLive();
console.log(`${n} passed, ${bad} failed`); process.exit(bad ? 1 : 0);
