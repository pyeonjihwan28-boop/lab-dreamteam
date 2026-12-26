// node tests/stadium-list.test.js - the 경기장 list (stadium.js): its order, where it stands after a match, what a card says that can
// not be entered, the tabs' rows (2026-12-26: a player of fifty matches a day scrolled to the same stadium after every one of them).
process.env.TZ = 'Asia/Seoul';

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as D from '../game/data.js';
import * as L from '../game/logic.js';
import * as G from '../game/league.js';

globalThis.window = { localStorage: { getItem: () => null, setItem() {}, removeItem() {} } };
const { stadiumView, listOrder } = await import('../game/stadium.js');
const css = readFileSync(new URL('../game/stadium.css', import.meta.url), 'utf8');

const db = D.buildDB(), tests = [], test = (name, fn) => tests.push([name, fn]);
const NOW = new Date(2026, 11, 26, 10);
const save = (file) => L.migrate(JSON.parse(readFileSync(new URL(`./saves/${file}.json`, import.meta.url), 'utf8')), NOW);

/** The screen without a page: nothing is found on it, a press is handed over. */
function screenOf(s) {
  const root = { innerHTML: '', isConnected: true, scrollTop: 0, classList: { add() {} }, querySelector: () => null, contains: () => true };
  const app = { save: s, db, fast: true, now: () => NOW, sfx() {}, commit() {}, toast() {}, confirm: async () => true, go() {}, store: { save: () => true } };
  stadiumView.render(root, {}, app);
  const press = async (dataset) => { root.onclick({ target: { closest: () => ({ dataset, disabled: false, id: '' }) } }); await new Promise((r) => setTimeout(r, 0)); };
  return { root, press };
}
const cards = (html) => [...html.matchAll(/<article class="st-card( is-locked)?" data-id="(s\d)"[\s\S]*?<\/article>/g)].map((m) => ({ id: m[2], locked: !!m[1], html: m[0] }));

test('the open stadiums from the own league down, the locked ones behind, the next league first', () => {
  const s = save('mid'), lv = G.leagueInfo(s).lv, list = listOrder(G.stadiumList(s, true)), open = list.filter((x) => x.open), shut = list.filter((x) => !x.open);
  assert.equal(list.length, 9);
  assert.deepEqual(list, [...open, ...shut]);
  assert.equal(open[0].lv, lv);
  assert.deepEqual(open.map((x) => x.lv), open.map((x) => x.lv).sort((a, b) => b - a));
  assert.deepEqual(shut.map((x) => x.lv), shut.map((x) => x.lv).sort((a, b) => a - b));
});

test('without coins the free stadium is the first one', () => {
  const s = save('mid'); s.coins = 0;
  const first = listOrder(G.stadiumList(s, true))[0];
  assert.deepEqual([first.id, first.free], ['s1', true]);
});

test('after a match the list stands where it stood; on another tab or a new visit at the top', async () => {
  const s = save('mid'), p = screenOf(s), id = cards(p.root.innerHTML)[2].id;
  p.root.scrollTop = 1234;
  await p.press({ act: 'play', id });
  assert.match(p.root.innerHTML, /st-match/, 'the match is on screen');
  assert.equal(p.root.scrollTop, 0);
  await p.press({ act: 'st-list' });
  assert.match(p.root.innerHTML, /st-list/);
  assert.equal(p.root.scrollTop, 1234);
  await p.press({ act: 'st-list' });
  assert.equal(p.root.scrollTop, 0, 'the place is used once');
  stadiumView.leave();
});

test('an open card says its fee once, on the button; a locked one is low and says why, the prize and the fee', () => {
  const p = screenOf(save('mid')), all = cards(p.root.innerHTML);
  assert.equal(all.length, 9);
  for (const c of all) {
    assert.match(c.html, /상금/); assert.match(c.html, /추천 오버롤/);
    if (c.locked) { assert.match(c.html, /리그부터 열려요/); assert.match(c.html, /입장료/); assert.doesNotMatch(c.html, /st-go/); }
    else { assert.doesNotMatch(c.html, /<dt>입장료/); assert.match(c.html, /data-act="play"/); assert.match(c.html, /내 팀 예상 승률/); }
  }
  stadiumView.leave();
});

test('a new player reads at the dead button why, and gets to the draft from there', () => {
  const p = screenOf(save('new'));
  for (const c of cards(p.root.innerHTML).filter((x) => !x.locked)) {
    assert.match(c.html, /class="st-lock st-noteam" data-act="draft"[\s\S]*팀이 없어요[\s\S]*st-go" disabled/);
  }
  stadiumView.leave();
});

test('five tabs stand in at most two rows on a phone', () => {
  const narrow = css.slice(css.indexOf('@media (max-width: 479px)'));
  assert.ok(3 * Number(/\.st-tabs > button \{ flex: 1 1 (\d+)%/.exec(narrow)[1]) <= 100);
});

let failed = 0;
for (const [name, fn] of tests) {
  try { await fn(); console.log(`ok   ${name}`); } catch (err) { failed++; console.error(`FAIL ${name}\n${err && err.stack}`); }
}
console.log(`${tests.length - failed} of ${tests.length} passed`);
process.exit(failed ? 1 : 0);
