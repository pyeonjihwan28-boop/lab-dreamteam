// node tests/lab.test.js - 랩 (game/lab.js): the helper's answers. Nothing is sent anywhere; the answers come
// from the topics in the file and from the game's own data.
import assert from 'node:assert/strict';
import * as B from '../game/lab.js';
import * as L from '../game/logic.js';
import { PLAYSTYLES } from '../game/playstyle.js';
import { buildDB, OVR_MAX } from '../game/data.js';
import { NOTICES } from '../game/notices.js';

const tests = [];
const test = (name, fn) => tests.push([name, fn]);
const save = L.newSave();

test('말풍선: short lines of our own, each with a question 랩 can answer; one about the save when there is one', () => {
  assert.ok(B.LAB_SAYS.length >= 8);
  for (const x of B.LAB_SAYS) {
    assert.ok(x.t.length >= 6 && x.t.length <= 40, x.t);
    assert.ok(!/https?:|www\./.test(x.t));
    assert.notEqual(B.answer(x.q, save).id, 'unknown', `${x.t}: ${x.q}`);
  }
  assert.equal(new Set(B.LAB_SAYS.map((x) => x.t)).size, B.LAB_SAYS.length, 'no line twice');
  // without a save: a tip for every roll
  for (const r of [0, 0.3, 0.5, 0.99, 1]) assert.ok(B.LAB_SAYS.includes(B.pickSay(null, () => r)));
  // with coins for a pack: the first half of the rolls speaks of the player's own game
  const rich = L.newSave();
  rich.coins = 1e6;
  const own = B.pickSay(rich, () => 0.1);
  assert.match(own.t, /팩을 살 수 있어요/);
  assert.notEqual(B.answer(own.q, rich).id, 'unknown');
  assert.ok(B.LAB_SAYS.includes(B.pickSay(rich, () => 0.9)));
  assert.ok(B.LAB_SAY_SHOW_MS >= 4000 && B.LAB_SAY_EVERY_MS[0] >= 60000, 'now and then, not all the time');
});

test('a question finds its topic by the words in it, spaces and marks aside', () => {
  for (const [q, id] of [
    ['처음에 뭐부터 해요?', 'start'], ['드래프트 어떻게 해', 'draft'], ['강화 어떻게 해?', 'enhance'], ['강화 하는 방법', 'enhance'],
    ['팩 언제 열려', 'pack'], ['리그 올라가려면', 'league'], ['트로피', 'league'], ['카드 등급', 'tier'], ['포메이션 뭐 있어', 'formation'],
    ['스페이스 누르면 뭐해', 'controls'], ['드리블 어떻게', 'controls'], ['온라인 대전', 'duel'], ['컴퓨터랑 연습', 'practice'],
    ['마이크 켜는 법', 'mic'], ['친구 추가', 'friends'], ['친선 경기', 'friendly'], ['거래소', 'trade'], ['카드 팔기', 'trade'],
    ['베스트 VII', 'bestxi'], ['베스트11이 뭐야', 'bestxi'], ['베스트 XI', 'bestxi'], ['베스트7', 'bestxi'], ['케미', 'chem'], ['리롤', 'reroll'], ['페널티킥', 'penalty'],
    ['승부차기', 'shootout'], ['추천 오버롤', 'rec'], ['도감', 'album'], ['플레이스타일', 'styles'], ['노래 끄기', 'music'],
    ['튜토리얼 다시', 'tutorial'], ['우편함', 'mail'], ['순위표', 'rank'], ['상점', 'shop'], ['토너먼트', 'cup'],
    ['내 상태', 'me'], ['랩은 AI야?', 'who'], ['안녕', 'hello'], ['고마워', 'thanks'], ['경기장 입장료', 'stadium'], ['코인 어떻게 모아', 'coins'],
  ]) assert.equal(B.answer(q, save).id, id, q);
  assert.equal(B.norm('  베스트 VII가, 뭐예요?! '), '베스트vii가뭐예요');
  assert.equal(B.answer('슛', save).id, 'controls');
  assert.equal(B.answer('팩', save).id, 'pack');
  assert.equal(B.answer('슛돌이', save).id, 'unknown', 'a one-letter key inside another word is not a match');
});

test('every topic: its own question finds it, the answer is plain text of a readable length, a one-letter key counts only alone', () => {
  const ids = new Set();
  for (const t of B.LAB_TOPICS) {
    assert.ok(!ids.has(t.id), t.id); ids.add(t.id);
    const r = B.answer(t.q, save);
    assert.equal(r.id, t.id, t.q);
    assert.ok(r.text.length >= 10 && r.text.length <= 420, `${t.id}: ${r.text.length}`);
    assert.doesNotMatch(r.text, /undefined|NaN|\[object|null|<|>|https?:/, t.id);
    for (const k of t.keys) assert.ok(B.norm(k).length >= 1, `${t.id}: ${k}`);
    if (t.go) { assert.ok(t.go.label && (t.go.view || t.go.modal), t.id); assert.deepEqual(r.go, t.go); }
  }
  assert.ok(B.labChips().length >= 4 && B.labChips().length <= 8);
});

test('a playstyle or a player by name is answered from the game\'s data', () => {
  for (const s of PLAYSTYLES) {
    const r = B.answer(`${s.name}이 뭐야?`, save);
    assert.equal(r.id, `style:${s.id}`, s.name);
    assert.ok(r.text.includes(s.desc));
  }
  const db = buildDB();
  for (const p of db.persons) {
    const r = B.answer(`${p.name} 카드 어때`, save);
    assert.equal(r.id, `person:${p.id}`, p.name);
    assert.ok(r.text.includes(String(p.base)));
  }
  assert.match(B.answer('래피드', save).text, /보유 선수: .+/);
});

test('answers read the save and the game\'s numbers, so they stay true', () => {
  const s = L.newSave();
  s.coins = 4321; s.league.tr = 1500; s.league.lv = 2;
  assert.match(B.answer('코인', s).text, /4,321/);
  assert.match(B.answer('내 상태', s).text, /4,321/);
  assert.match(B.answer('리그', s).text, /주전 리그 1만, 에이스 리그 100만, 스타 리그 3,000만, 레전드 리그 1억 7,000만부터 · 지금 주전 리그 · 트로피 1,500 · 에이스 리그까지 99만 8,500$/);
  assert.match(B.answer('강화', s).text, new RegExp(`최대 ${OVR_MAX}`));
  assert.match(B.answer('팩', s).text, /4칸/);
  assert.match(B.answer('팩', s).text, /1분, 5분, 15분, 30분, 1시간/);
  // a broken save does not break an answer
  for (const bad of [null, undefined, {}, { coins: 'x', league: 7 }]) assert.ok(B.answer('내 상태', bad).text.length > 10);
});

test('what 랩 does not know it says, and offers the nearest topics; nothing typed is ever put out as markup', () => {
  const r = B.answer('오늘 날씨 어때', save);
  assert.equal(r.id, 'unknown');
  assert.match(r.text, /아직 모르는 내용/);
  assert.equal(r.more.length, 3);
  for (const q of r.more) assert.notEqual(B.answer(q, save).id, 'unknown');
  assert.deepEqual(B.answer('강화가 궁금한데 팩도', save).more, []);
  assert.equal(B.answer('', save).id, 'empty');
  assert.equal(B.answer('   ?!  ', save).id, 'empty');
  for (const odd of ['<img src=x onerror=1>', 'x'.repeat(5000), '\u0000\u0007', '😀😀', '%%%%']) {
    const a = B.answer(odd, save);
    assert.ok(['unknown', 'empty'].includes(a.id), odd.slice(0, 20));
    assert.doesNotMatch(a.text, /<|onerror/);
  }
});

test('랩 explains the growth curve of 2026-12-22 with the numbers the game plays with', () => {
  const league = B.answer('리그는 어떻게 올라가요?', save);
  for (const n of ['주전 리그 1만', '에이스 리그 100만', '스타 리그 3,000만', '레전드 리그 1억 7,000만']) assert.ok(league.text.includes(n), `${n}: ${league.text}`);
  const s = B.answer('시즌이 뭐예요?', save);
  assert.equal(s.id, 'season');
  assert.match(s.text, /브론즈, 실버, 골드, 다이아, 챔피언/);
  assert.match(s.text, /한 달에 15경기부터/);
  assert.match(B.answer('추천 오버롤이 뭐예요?', save).text, /추천 오버롤보다 강하면 상대도 조금 강해짐 · 상대 전력은 경기마다 5까지 달라짐/);
  assert.match(B.answer('토너먼트는 어떻게 해요?', save).text, /상대 전력이 3씩/);
});

test('the 공지 tells of 랩 and carries its button', () => {
  const n = NOTICES.find((x) => x.id === 'n-20261221-lab');
  assert.equal(n.act, 'lab');
  assert.match(n.title, /랩/);
  assert.ok(NOTICES.every((x, i) => i === 0 || NOTICES[i - 1].t >= x.t), 'newest first');
  assert.equal(new Set(NOTICES.map((x) => x.id)).size, NOTICES.length);
});

let pass = 0;
for (const [name, fn] of tests) {
  try { await fn(); pass += 1; } catch (err) { console.error(`FAIL ${name}\n`, err); }
}
console.log(`lab.test.js: ${pass}/${tests.length} tests passed`);
if (pass !== tests.length) process.exit(1);
