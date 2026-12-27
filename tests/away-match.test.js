// 한 판 through the match screen itself (live.js): what is kept when it ends, when it is left, when the page goes away; and that nothing else moves.
// node tests/away-match.test.js
import assert from 'node:assert/strict';
import { hurry, makePage, saveOf, until } from './tools/page.mjs';
const page = makePage(); hurry();
const L = await import('../game/logic.js');
const G = await import('../game/league.js');
const { buildDB } = await import('../game/data.js');
const { liveView, resetLive, liveBusy, askLeave, startLive } = await import('../game/live.js');

let n = 0, bad = 0;
async function test(name, fn) { try { await fn(); n += 1; console.log(`ok - ${name}`); } catch (e) { bad += 1; console.log(`FAIL - ${name}\n  ${e && e.stack}`); } }
const NOW = new Date(2026, 11, 28, 12), T = 20815, db = buildDB(), BEAT = 'lab-dreamteam.live-beat';
const me = () => L.migrate(saveOf('mid'));
const xi = (() => { const s = me(), v = L.bestXIView(s); return { formation: v.formation, ids: v.slots, stars: v.slots.map(() => 5) }; })();
const friend = { uid: 'u-hajun', name: '하준', xi };
function game(save, answer = true) {
  const app = { save, db, fast: true, viewId: 'live', asked: [], toasts: [], went: [], commits: 0, now: () => NOW, sfx() {}, toast: (t) => app.toasts.push(t), store: { save() {} }, commit() { app.commits += 1; }, go: (id, p) => app.went.push([id, p]),
    dialog(o) { app.asked.push(o); const p = Promise.resolve(answer); p.close = () => {}; return p; } };
  return app;
}
const rest = (s) => { const c = JSON.parse(JSON.stringify(s)); delete c.away; return JSON.stringify(c); };
const score = () => [Number(page.$('#lv-s0').textContent) || 0, Number(page.$('#lv-s1').textContent) || 0];
function open(app, o = {}) { page.root.innerHTML = ''; for (const q of ['#lv-n0', '#lv-s0', '#lv-s1']) page.$(q).textContent = ''; liveView.render(page.root, { hand: true, at: G.BESTXI_AT, friend, from: 'day', ...o }, app); }
const kicked = () => until(() => page.$('#lv-n0').textContent !== '', 5000, 'the kick-off');
/** A match in which I am behind: a new one until that happens (nobody leads my seven here, but it scores now and then). */
async function openBehind(o, answer) {
  for (let k = 0; k < 6; k++) {
    const save = me(), app = game(save, answer), was = rest(save); open(app, o); await kicked();
    await until(() => { const [a, b] = score(); return b > a || app.went.length > 0; }, 25000, 'a goal against');
    if (!app.went.length) return { save, app, was };
    liveView.leave();
  }
  throw new Error('never behind');
}

await test('played to its end: one line in save.away, nothing else of the save has moved; the result goes to the 경기장 screen', async () => {
  const save = me(), app = game(save), was = rest(save);
  open(app);
  await kicked(); assert.ok(save.away.run && save.away.run.u === 'u-hajun'); assert.ok(page.window.localStorage.getItem(BEAT), 'the other windows know');
  await until(() => app.went.length > 0, 25000, 'the end');
  const [view, p] = app.went[0], r = p.shown;
  assert.equal(view, 'stadium'); assert.deepEqual([r.ok, r.friendly, r.coins, r.away.uid, r.away.from, r.away.kept], [true, true, 0, 'u-hajun', 'day', true]);
  assert.equal(save.away.out.length, 1); assert.deepEqual(save.away.out[0].s, [r.match.gf, r.match.ga]); assert.equal(save.away.out[0].m, 0); assert.equal(save.away.run, null); assert.equal(save.away.out[0].d, T);
  assert.deepEqual(save.away.out[0].p, [r.team.power, r.opp.power]);
  assert.equal(rest(save), was); assert.equal(page.window.localStorage.getItem(BEAT), null); liveView.leave(); assert.deepEqual(save.away.out[0].w.reduce((a, b) => a + b), 1);
});
await test('before the kick-off: the true strength of both, that the difference counts half, and that he can read the result', async () => {
  const save = me(), app = game(save); app.fast = false; open(app); const said = page.$('#lv-how-wait').innerHTML.replace(/<[^>]*>/g, '');
  const mine = G.bestXITeam(save).power, theirs = G.xiTeam(xi).power; assert.ok(theirs > mine);
  assert.ok(said.includes(`경기력 나 ${mine} · 하준 ${theirs} · 이 경기는 차이를 반만 쳐요`), said); assert.ok(said.includes('결과는 하준 님도 볼 수 있어요'), said);
  liveView.leave(); assert.deepEqual([save.away.out, save.away.run], [[], null], 'left before the kick-off');
  page.root.innerHTML = ''; liveView.render(page.root, { practice: true, at: G.BESTXI_AT }, app); assert.ok(!/경기력|반만|볼 수/.test(page.$('#lv-how-wait').innerHTML), 'not in a 연습'); liveView.leave();
});
await test('left at 0 : 0: no question, nothing kept, back to where it was opened', async () => {
  const save = me(), app = game(save), was = rest(save);
  open(app); await kicked(); assert.equal(liveBusy(), false); page.press('quit'); await until(() => app.went.length > 0, 5000, 'the way out');
  assert.equal(app.asked.length, 0); assert.deepEqual(save.away.out, []); assert.equal(save.away.run, null); assert.equal(app.went[0][0], 'day'); assert.equal(rest(save), was); liveView.leave();
});
await test('left while behind: it asks with the minute and the score, and that is what stays', async () => {
  const { save, app, was } = await openBehind({ from: 'profile' }); assert.equal(liveBusy(), true);
  assert.equal(await askLeave(), true); await until(() => app.went.length > 0, 5000, 'the way out');
  const r = save.away.out[0], [, min, a, b] = /지금 나가면 (\d+)분 (\d+) : (\d+)(?:으로|로) 남아요/.exec(app.asked[0].body);
  assert.deepEqual([r.w, r.s, r.m], [[0, 0, 1], [Number(a), Number(b)], Number(min)]); assert.deepEqual(app.went[0], ['profile', { uid: 'u-hajun', from: 'lobby' }]); assert.equal(rest(save), was); liveView.leave();
  assert.equal(save.away.out[0].w[2], 1);
});
await test('계속하기: the match goes on', async () => {
  const { save, app } = await openBehind({}, false);
  assert.equal(await askLeave(), false); assert.deepEqual(app.went, []); assert.equal(save.away.out.length, 0); assert.ok(save.away.run);
  await until(() => app.went.length > 0, 25000, 'the end'); assert.equal(save.away.out.length, 1); liveView.leave();
});
await test('the page is closed while behind: the next start of the game books it, once, and says so', async () => {
  const { save, app } = await openBehind({});
  page.window.fire('pagehide'); assert.equal(page.window.localStorage.getItem(BEAT), null, 'the next start need not wait');
  const stored = L.migrate(JSON.parse(JSON.stringify(save))), run = stored.away.run; assert.ok(run.s[1] > run.s[0]);
  const next = game(stored); startLive(next); await until(() => next.toasts.length > 0, 3000, 'the word at the start');
  assert.deepEqual([stored.away.out[0].w, stored.away.out[0].s, stored.away.run], [[0, 0, 1], run.s, null]); assert.match(next.toasts[0], /지난 한 판은 \d+분 \d+ : \d+(으로|로) 남았어요/); assert.ok(next.commits >= 1);
  // ... and the window that comes back to life can not count it again
  app.save = stored; await until(() => app.went.length > 0, 25000, 'the end'); assert.deepEqual(stored.away.out[0].w, [0, 0, 1]); assert.match(app.toasts[0], /기록되지 않음/); assert.equal(app.went[0][1].shown.away.kept, false); liveView.leave();
});
await test('a match with no opponent to tell (첫 경기, 연습) keeps nothing', async () => {
  const save = me(), app = game(save); page.root.innerHTML = ''; liveView.render(page.root, { practice: true, at: G.BESTXI_AT }, app); await kicked(); assert.equal(save.away.run, null); liveView.leave(); assert.deepEqual(save.away.out, []);
});
resetLive();
console.log(`${n} passed, ${bad} failed`); process.exit(bad ? 1 : 0);
