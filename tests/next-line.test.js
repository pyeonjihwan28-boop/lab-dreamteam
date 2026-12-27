// The lobby's 다음 line for somebody new (next-line.js, 2026-12-27): one thing at a time, true, gone for good once known; nothing new for whoever knows the game. node tests/next-line.test.js
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as L from '../game/logic.js';
import * as G from '../game/league.js';
import { FEW_DRAFTS, FEW_MATCHES, LOOKS, STEPS, buyDue, isNew, look, nextLine, opened } from '../game/next-line.js';
import { mulberry32 } from '../game/data.js';

let n = 0, bad = 0;
function test(name, fn) { try { fn(); n += 1; console.log(`ok - ${name}`); } catch (e) { bad += 1; console.log(`FAIL - ${name}\n  ${e && e.stack}`); } }
const NOW = new Date(2026, 11, 27, 15), DAY2 = new Date(2026, 11, 28, 15), clone = (x) => JSON.parse(JSON.stringify(x));
const old = (f) => L.migrate(JSON.parse(readFileSync(new URL(`./saves/${f}.json`, import.meta.url), 'utf8')));
function draft(s, seed = 7) {
  const rng = mulberry32(seed); L.startDraft(s, '321', NOW);
  for (let i = 0; i < 7; i++) { const r = L.spin(s, {}, rng), id = r.cards.filter((c) => L.openSlotsFor(s, c).length).sort((a, b) => L.enhancedOvr(s, b) - L.enhancedOvr(s, a))[0]; L.pick(s, id, L.openSlotsFor(s, id)[0]); }
  L.finishDraft(s, NOW); L.syncBestXI(s);
}
const id = (s, now = NOW, x) => { const l = nextLine(s, now, x); return l && l.id; };
const buy = () => ({ id: 'o-1', name: '천서준', ovr: 88, out: '김현빈 85' });

test('the way through the first days, each thing only until it is done, opened or passed', () => {
  const s = L.newSave();
  assert.equal(id(s), 'first');
  assert.equal(look(s, NOW), false, 'a fresh save is not written to because of it');
  assert.equal(opened(s, 'first'), false); assert.equal('tips' in s, false);
  L.startDraft(s, '321', NOW); assert.equal(nextLine(s, NOW).why, '7명 남음'); s.current = null;
  draft(s);
  const m = nextLine(s, NOW);
  assert.equal(m.id, 'match'); assert.equal(m.why, '첫 승 도전'); assert.equal(m.action.view, 'stadium');
  assert.equal(opened(s, 'match'), false, 'only a match played is a match known'); assert.equal(id(s), 'match');
  s.league.stat.p = 1; s.league.stat.w = 1;
  const { rating, next } = L.bestXIGoals(s), g = nextLine(s, NOW);
  assert.equal(g.id, 'goal'); assert.equal(g.title, `베스트 VII 평점 ${next.target}`); assert.equal(g.why, `${next.target - rating}점 남음 · ${next.reward.toLocaleString('ko-KR')}코인`);
  assert.equal(g.action.view, 'bestxi');
  assert.equal(opened(s, 'goal'), true); assert.notEqual(id(s), 'goal');
  assert.equal(id(s, NOW, { buy }), 'buy'); assert.equal(nextLine(s, NOW, { buy }).title, '거래소의 천서준 88'); assert.equal(nextLine(s, NOW, { buy }).why, '김현빈 85 대신');
  assert.deepEqual(nextLine(s, NOW, { buy }).action, { label: '거래소', view: 'trade', params: { first: 'o-1' } }, 'the market shows the listing it names first');
  assert.notEqual(id(s, NOW, { buy: () => null }), 'buy', 'no listing for him: no word of it');
  opened(s, 'buy');
  s.league.stat.p = 2;
  const seen = [];
  for (let i = 0; i < 20; i++) { const l = nextLine(s, DAY2); if (!l || l.back) break; assert.ok(!seen.includes(l.id), l.id); seen.push(l.id); assert.ok(l.title && l.why && l.action, l.id); if (!opened(s, l.id)) break; }
  assert.equal(seen[seen.length - 1], 'lab', String(seen)); assert.ok(seen.includes('practice') && seen.includes('day'));
  // the goal he works for is the resting word: it stands there until it is reached and is not counted, whatever was opened
  const was = JSON.stringify(s.tips), r = nextLine(s, DAY2);
  assert.equal(r.id, 'goal'); assert.equal(r.back, true);
  for (let i = 0; i < 5; i++) assert.equal(look(s, DAY2), false);
  assert.equal(opened(s, 'goal'), false); assert.equal(JSON.stringify(s.tips), was); assert.equal(id(s, DAY2), 'goal');
});

test('the last word waits for a second match and a second day; 직접 조작 연습 is nothing new to whoever has played 바로 한 경기', () => {
  const s = L.newSave(); draft(s); s.league.stat.p = 1; s.tips = { at: '', n: 0, seen: ['goal', 'buy'] };
  assert.equal(id(s, DAY2), 'practice'); assert.notEqual(id(s, DAY2, { hand: () => true }), 'practice'); assert.equal(id(s, DAY2, { hand: () => false }), 'practice');
  s.tips.seen.push('practice', 'day', 'card'); assert.equal(nextLine(s, DAY2).back, true, 'one match only: 랩 waits, the goal stands there');
  s.league.stat.p = 2; s.tips.seen.push('cup'); assert.equal(id(s, DAY2), 'lab');
  s.tips.seen = s.tips.seen.filter((x) => x !== 'day'); s.current = null; assert.notEqual(id(s, NOW), 'lab', 'the first day');
});

test('the listings of the 거래소 are asked for only while its line may still come, and never for whoever knows the game', () => {
  const s = L.newSave(); assert.equal(buyDue(s), false); draft(s); assert.equal(buyDue(s), false); s.league.stat.p = 1; assert.equal(buyDue(s), true);
  opened(s, 'buy'); assert.equal(buyDue(s), false);
  for (const f of ['mid', 'late', 'pk']) assert.equal(buyDue(old(f)), false, f);
});

test('오늘의 드래프트 not on the first day', () => {
  const s = L.newSave(); draft(s); s.league.stat.p = 3; s.tips = { at: '', n: 0, seen: STEPS.map((x) => x.id).filter((x) => x !== 'day') };
  assert.equal(nextLine(s, NOW).back, true); assert.equal(id(s, DAY2), 'day');
  s.day.met = 1; assert.equal(nextLine(s, DAY2).back, true);
});

test('whoever walks past a line sees the next one; what stands there does not change under his finger', () => {
  const s = L.newSave(); draft(s); s.league.stat.p = 1;
  for (let i = 0; i < LOOKS; i++) { assert.equal(look(s, NOW), true); assert.equal(id(s), 'goal'); }
  assert.equal(id(s, NOW, { buy }), 'goal');
  look(s, NOW); const now = id(s); assert.equal(now, 'practice');
  assert.equal(id(s, NOW, { buy }), now, 'a listing that comes in meanwhile waits for its turn');
});

test('a save that knows the game has no line, no field and loses nothing', () => {
  for (const f of ['mid', 'late', 'pk']) { const s = old(f), was = JSON.stringify(s); assert.equal(isNew(s), false, f); assert.equal(nextLine(s, NOW, { buy }), null); assert.equal(look(s, NOW), false); assert.equal(JSON.stringify(s), was); assert.equal('tips' in s, false); }
  const s = L.newSave(); s.stats.drafts = FEW_DRAFTS + 1; assert.equal(nextLine(s, NOW), null);
  s.stats.drafts = 1; s.league.stat.p = FEW_MATCHES + 1; assert.equal(nextLine(s, NOW), null);
});

test('what is known comes through a reload; a broken field goes and nothing else with it', () => {
  const s = L.newSave(); draft(s); s.league.stat.p = 1; opened(s, 'goal'); look(s, NOW);
  assert.deepEqual(L.migrate(clone(s)).tips, s.tips);
  for (const t of [7, 'x', { seen: 5 }, { at: {}, seen: [] }]) { const q = clone(s); q.tips = t; const m = L.migrate(q); assert.doesNotThrow(() => nextLine(m, NOW)); assert.deepEqual(m.owned, L.migrate(clone(s)).owned); }
  assert.deepEqual(L.migrate({ ...clone(s), tips: { at: '<b>', n: 1e9, seen: ['goal', 'goal', 3, '__proto__'] } }).tips, { at: '', n: 0, seen: ['goal'] });
});

console.log(`\nnext-line.test: ${n}/${n + bad} passed`);
if (bad) process.exit(1);
