// node tests/two-windows.test.js - a match played by hand while the game is open in more than one window: the match is on for the
// others before its save is (live.js claimMatch), nobody books it as given up meanwhile (stadium.js), an older version that drops it
// from the save does not lose it and it never counts twice (league.js handKept, handBack); and the hands at the whistle (ui.js calmHands).
process.env.TZ = 'Asia/Seoul';

import assert from 'node:assert/strict';
import * as D from '../game/data.js';
import * as L from '../game/logic.js';
import * as G from '../game/league.js';
import * as T from '../game/league-data.js';

const box = new Map(), wrote = [];
globalThis.window = { localStorage: { getItem: (k) => (box.has(k) ? box.get(k) : null), setItem: (k, v) => { box.set(k, String(v)); wrote.push(k); }, removeItem: (k) => { box.delete(k); wrote.push(`-${k}`); } } };
const { stadiumView } = await import('../game/stadium.js');
const { claimMatch, playedElsewhere, BEAT_FRESH_MS } = await import('../game/live.js');
const { calmHands } = await import('../game/ui.js');

const db = D.buildDB(), tests = [], test = (name, fn) => tests.push([name, fn]);
const NOW = new Date(2026, 11, 23, 10), clone = (x) => JSON.parse(JSON.stringify(x)), rng = (n) => D.mulberry32(n);
const TEAM = ['KH01-0', 'KH01-1', 'KH01-4', 'KH01-3', 'KH01-5', 'KH01-6', 'KH01-2'], BEAT = 'lab-dreamteam.live-beat';

/** A save with `n` finished drafts and coins. */
function ready(n = 1) {
  const save = L.newSave(NOW);
  for (let i = 0; i < n; i++) {
    const left = TEAM.slice();
    L.startDraft(save, '321', new Date(NOW.getTime() + i * 1000));
    save.current.slots = D.FORMATIONS['321'].slots.map((s) => { const k = left.findIndex((id) => db.byId[id].pos === s.pos); return k >= 0 ? left.splice(k, 1)[0] : null; }).map((x) => x || left.shift());
    assert.ok(L.finishDraft(save, new Date(NOW.getTime() + i * 1000)));
  }
  save.coins = 1e6;
  return save;
}
const reload = (save) => L.migrate(clone(save), NOW);
/** What a tab of the version before the hand-played matches stores of this save. */
const older = (save) => { const s = clone(save); delete s.league.lm; return L.migrate(s, NOW); };
const teams = (save) => G.finishedTeams(save).filter((t) => !t.used), at = (save) => teams(save)[0].at;
const won = { gf: 2, ga: 0, scorers: [] };
const paid = T.STADIUMS.find((s) => s.fee > 0 && s.lv === 1), free = T.STADIUMS.find((s) => s.lv === 1 && s.id !== paid.id) || T.SPECIALS[0];
const kickOff = (save, id = paid.id) => { assert.ok(G.startHandMatch(save, at(save), id, rng(4), NOW).ok); return G.handKept(save); };

test('the match an older version dropped is put back, with how far it had come, and settled once', () => {
  let a = ready();
  const coins = a.coins, kept = kickOff(a);
  assert.equal(G.handBack(a, kept), true, 'nothing happened: it waits');
  G.handPlace(a, { clock: 40, goals: [{ side: 0, slot: 1, minute: 20 }] });
  assert.equal(G.handBack(a, kept), true);
  const lm = clone(a.league.lm);
  a = older(a);
  assert.equal(G.handMatch(a), null);
  a.coins += 500;   // (what was done there stays)
  assert.equal(G.handBack(a, kept), true);
  assert.deepEqual(clone(a.league.lm), lm);
  assert.deepEqual(reload(a).league.lm, lm, 'and it is stored like any other');
  // again, and then the whistle
  a = older(a);
  assert.equal(G.handBack(a, kept), true);
  assert.equal(G.finishHandMatch(a, won, NOW).result, 'W');
  assert.deepEqual([a.coins, a.league.stat.p, a.league.log.length], [coins + 500 - paid.fee + paid.coins, 1, 1]);
  for (const s of [a, reload(a), older(a)]) { const was = clone(s); assert.equal(G.handBack(s, kept), false); assert.deepEqual(clone(s), was, 'settled: nothing more comes of it'); }
});

test('given up in another window it does not come back, also when an older version stores after that', () => {
  const a = ready(), kept = kickOff(a), b = reload(a);
  assert.equal(G.forfeitHandMatch(b, NOW).result, 'L');
  assert.equal(G.handBack(b, kept), false);
  assert.equal(G.handBack(older(b), kept), false);
});

test('gone on with in another window while this one slept, the match is that window\'s', () => {
  const a = ready(), kept = kickOff(a), b = reload(a);
  assert.ok(G.resumeHandMatch(b).ok);
  const theirs = G.handKept(b), was = clone(b);
  assert.equal(G.handBack(b, kept), false, 'the first window neither notes nor books');
  assert.deepEqual(clone(b), was);
  assert.equal(G.handBack(b, theirs), true);
  assert.equal(G.handBack(older(b), theirs), true, 'also when an older version dropped it');
  assert.equal(G.forfeitHandMatch(b, NOW).result, 'L');
  assert.equal(b.league.stat.p, 1);
});

test('other matches of the older tab do not stand in the way; one at the same place is taken for this one', () => {
  const a = ready(3), kept = kickOff(a), b = older(a), c = older(a);
  assert.ok(G.playStadium(b, at(b), free.id, rng(7), NOW).ok);
  assert.equal(G.handBack(b, kept), true);
  assert.ok(G.finishHandMatch(b, won, NOW).ok);
  assert.equal(b.league.stat.p, 2);
  assert.ok(G.playStadium(c, at(c), paid.id, rng(7), NOW).ok);
  assert.equal(G.handBack(c, kept), false);
});

test('another match that waits by now is not touched, nor a save that was started over or restored', () => {
  const a = ready(2), first = clone(a), kept = kickOff(a), b = older(a);
  assert.ok(G.startHandMatch(b, at(b), paid.id, rng(9), NOW).ok);
  const was = clone(b);
  assert.equal(G.handBack(b, kept), false);
  assert.deepEqual(clone(b), was);
  for (const s of [L.newSave(NOW), L.migrate(first, NOW)]) { assert.equal(G.handBack(s, kept), false); assert.ok(!s.league.lm); }
  assert.equal(G.handBack(a, null), false);
  assert.equal(G.handBack(null, kept), false);
  assert.equal(G.handKept(L.newSave(NOW)), null);
});

test('a tournament round: put back while its round is still open, not after the older tab has played it', () => {
  const cup = T.CUPS.find((c) => c.lv <= 1), a = ready();
  assert.ok(G.startCup(a, at(a), cup.id, rng(6), NOW).ok);
  assert.ok(G.startHandMatch(a, null, null, rng(60), NOW).ok);
  const kept = G.handKept(a), b = older(a), c = older(a);
  assert.equal(G.handBack(b, kept), true);
  assert.equal(G.finishHandMatch(b, won, NOW).won, true);
  assert.equal(G.cupRun(b).won, 1);
  assert.equal(G.handBack(b, kept), false);
  assert.ok(G.playCupRound(c, rng(3), NOW).ok);
  assert.equal(G.handBack(c, kept), false);
});

/* the 경기장 screen without a page: nothing is found on it, a press is handed over */
function screenOf(save) {
  const told = [], stored = [], went = [];
  const root = { innerHTML: '', isConnected: true, scrollTop: 0, classList: { add() {} }, querySelector: () => null, contains: () => true, addEventListener() {}, removeEventListener() {}, setAttribute() {}, removeAttribute() {} };
  const app = {
    save, db, fast: false, now: () => NOW, sfx() {}, commit() {}, toast: (t) => told.push(t), confirm: async () => true, go: (...x) => went.push(x),
    store: { save: (s) => { wrote.push('SAVE'); stored.push(clone(s)); return true; } },
  };
  stadiumView.render(root, {}, app);
  const press = (act) => root.onclick({ target: { closest: () => ({ dataset: { act }, disabled: false, id: '' }) } });
  return { root, app, told, stored, went, press, end: () => stadiumView.leave() };
}
const beat = (age = 0) => box.set(BEAT, JSON.stringify({ k: '', n: 0, t: Date.now() - age }));

test('a result that was left does not come back when another window stores', () => {
  box.clear();
  const save = ready(); kickOff(save);
  const res = G.finishHandMatch(save, won, NOW), s = screenOf(save), params = { tab: 'stadium', shown: res };
  stadiumView.render(s.root, params, s.app);
  assert.equal(stadiumView.place().shown, res, 'on screen it stays');
  s.press('st-list');
  assert.equal({ ...params, ...stadiumView.place() }.shown, null);
  s.end();
});

test('이어서 하기: the other windows hear that the match is on before they hear of its save', () => {
  box.clear();
  const save = ready(); kickOff(save);
  const s = screenOf(save);
  wrote.length = 0;
  s.press('hand');
  assert.deepEqual(wrote.slice(0, 2), [BEAT, 'SAVE']);
  assert.deepEqual([s.stored[0].league.lm.n, s.went[0][0], playedElsewhere()], [2, 'live', true]);
  s.end();
});

test('the last ticket, the question open in two windows: the second 출전 takes nothing and says why; after 취소 there is nothing to say', async () => {
  for (const yes of [true, false]) {
    box.clear();
    const save = ready(1), s = screenOf(save), said = []; let now = null;
    save.tk.e = 1; s.app.viewId = 'stadium'; s.app.toast = (t) => said.push(t);
    s.app.confirm = async () => { now = clone(save); now.tk.e = 0; s.app.save = now; s.root.isConnected = false; return yes; };   // (the other window played it: this screen was drawn anew under the question)
    s.root.onclick({ target: { closest: () => ({ dataset: { act: 'play', id: paid.id }, disabled: false, id: '' }) } });
    for (let i = 0; i < 6; i++) await null;
    assert.deepEqual(said, yes ? ['다른 탭에서 진행 상황이 바뀌었어요 · 경기장을 다시 골라 주세요'] : []);
    assert.deepEqual([now.tk.e, now.coins, now.league.stat.p], [0, save.coins, save.league.stat.p]);
    s.end();
  }
});

test('a save that was refused opens no match', () => {
  box.clear();
  const save = ready(); kickOff(save);
  const s = screenOf(save);
  s.app.store.save = () => { s.app.save = older(save); return false; };
  s.press('hand');
  assert.deepEqual(s.went, []);
  s.end();
});

test('a match that is being played in another window is not given up here, neither by itself nor by the button', async () => {
  box.clear();
  const save = ready(); kickOff(save); G.resumeHandMatch(save);   // (opened for the last time)
  beat();
  let s = screenOf(save);
  assert.ok(s.app.save.league.lm && s.root.innerHTML.includes('다른 탭에서 진행 중인 경기') && !s.root.innerHTML.includes('data-act="hand'));
  s.press('hand-out');
  await null; await null;
  assert.ok(s.app.save.league.lm); assert.deepEqual(s.told, ['다른 탭에서 진행 중인 경기']); assert.equal(s.stored.length, 0);
  s.end();
  // it is opened there while the question stands here
  box.clear();
  const open = ready(); kickOff(open);
  s = screenOf(open);
  s.app.confirm = async () => { beat(); return true; };
  s.press('hand-out');
  for (let i = 0; i < 5; i++) await null;
  assert.ok(open.league.lm);
  s.end();
  // nobody has been heard of for long: then it is a defeat
  beat(BEAT_FRESH_MS + 1000);
  s = screenOf(save);
  assert.equal(save.league.lm, undefined); assert.equal(save.league.stat.l, 1);
  s.end();
  box.clear();
  claimMatch();
  assert.equal(playedElsewhere(), true);
});

test('calmHands: Space and Enter wait until they have been still, a click only for the first moment', async () => {
  const on = {}, attrs = new Set();
  const root = { addEventListener: (k, f) => { on[k] = f; }, removeEventListener: (k) => { delete on[k]; }, setAttribute: (k) => attrs.add(k), removeAttribute: (k) => attrs.delete(k) };
  const send = (type, o = {}) => { let dropped = false; if (on[type]) on[type]({ type, isTrusted: true, preventDefault() { dropped = true; }, stopImmediatePropagation() {}, ...o }); return dropped; };
  const wait = (ms) => new Promise((f) => { setTimeout(f, ms); });
  calmHands(root, 60);
  assert.ok(attrs.has('data-calm'));
  assert.deepEqual([send('keydown', { code: 'Space' }), send('keyup', { code: 'Enter' }), send('keydown', { code: 'Tab' }), send('click'), send('click', { isTrusted: false })], [true, true, false, true, false]);
  for (let i = 0; i < 4; i++) { await wait(35); assert.equal(send('keydown', { code: 'Space' }), true, 'still tapping'); }
  on.calm();   // a gamepad's A
  await wait(150);
  assert.equal(send('keydown', { code: 'Space' }), false);
  assert.equal(attrs.size, 0);
  calmHands(root, 60);
  await wait(40); assert.equal(send('click'), true); await wait(60); assert.equal(send('click'), false, 'a dropped click starts nothing again');
  // the first drawing of a screen can take longer than the moment: a press made in time and handled late is still the second half of a double press
  const at = performance.now(); calmHands(root, 60); await wait(120); assert.equal(attrs.size, 0);
  assert.deepEqual([send('click', { timeStamp: at + 20 }), send('click', { timeStamp: performance.now() }), send('click', { timeStamp: Date.now() })], [true, false, false]);
  await wait(2100); assert.deepEqual(Object.keys(on), [], 'and nothing stays behind');
});

let failed = 0;
for (const [name, fn] of tests) { try { await fn(); console.log(`ok   ${name}`); } catch (err) { failed += 1; console.error(`FAIL ${name}\n`, err); } }
console.log(`\ntwo-windows.test.js: ${tests.length - failed}/${tests.length} tests passed`);
process.exit(failed ? 1 : 0);   // (a screen that a failed test left open would go on ticking)
