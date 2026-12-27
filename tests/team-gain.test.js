// What a card does to my team, said where the card comes from (team-gain.js; the pack, the end of a draft, the 거래소; 2026-12-27). node tests/team-gain.test.js
import assert from 'node:assert/strict';
import { buildDB, FORMATIONS } from '../game/data.js';
import * as L from '../game/logic.js';
import { gain, gainHTML, gainWith, gainWords, lineup, pack, unpack } from '../game/team-gain.js';

let n = 0, bad = 0;
function test(name, fn) { try { fn(); n += 1; console.log(`ok - ${name}`); } catch (e) { bad += 1; console.log(`FAIL - ${name}\n  ${e && e.stack}`); } }
const DB = buildDB(), clone = (x) => JSON.parse(JSON.stringify(x));
/** A team of the weakest cards, one of each man, and nothing else. */
function weak() {
  const s = L.newSave(), used = new Set(), slots = FORMATIONS['321'].slots.map(({ pos }) => { const c = DB.cards.filter((x) => x.pos === pos && !used.has(x.id)).sort((a, b) => a.ovr - b.ovr)[0]; used.add(c.id); return c.id; });
  for (const id of slots) L.addCopy(s, id);
  s.bestXI = { formation: '321', slots, at: 1 };
  L.syncBestXI(s);
  return s;
}
const best = (pos) => DB.cards.filter((c) => c.pos === pos).sort((a, b) => b.ovr - a.ovr)[0];

test('for every card of the game the 거래소 says exactly what buying it does, and asking changes nothing', () => {
  const s = weak(), before = JSON.stringify(s), a = lineup(s);
  let plays = 0, rises = 0;
  for (const c of DB.cards) {
    const g = gainWith(s, c.id), q = clone(s);
    L.addCopy(q, c.id); L.syncBestXI(q);
    const real = gain(a, lineup(q));
    if (!g) { assert.ok(!real || real.in.id !== c.id, c.id); continue; }
    plays += 1;
    assert.deepEqual(g, real, c.id);
    assert.equal(g.in.id, c.id);
    assert.equal(g.out.pos, g.in.pos);
    assert.equal(g.from, L.bestXIView(s).stats.rating);
    assert.equal(g.to, L.bestXIView(q).stats.rating);
    assert.ok(g.to >= g.from);
    if (g.to > g.from) { rises += 1; assert.equal(gainWords(g).team, `팀 ${g.from} → ${g.to}`); } else assert.equal(gainWords(g).team, '', 'no 평점 where it stays the same');
  }
  assert.equal(JSON.stringify(s), before);
  assert.ok(plays > 20 && rises > 5 && rises < plays, `${plays} would play, ${rises} raise the 평점`);
});

test('the words name the two men with the numbers the team counts, stars included', () => {
  const s = weak(), top = best('GK'), was = lineup(s), old = was.men.find((m) => m.pos === 'GK');
  assert.equal(gainWords(gainWith(s, top.id)).men, `${old.name} ${old.ovr} → ${top.name} ${top.ovr}`);
  const q = clone(s); L.addCopy(q, top.id); q.enh[top.id] = 2; L.syncBestXI(q);
  assert.equal(gainWith(s, top.id, 2).in.ovr, L.enhancedOvr(q, top.id));
  L.addCopy(s, top.id); L.syncBestXI(s);
  const more = weak(), a = lineup(more); for (const p of ['FW', 'DF', 'GK']) L.addCopy(more, best(p).id); L.syncBestXI(more);
  const g = gain(a, lineup(more));
  assert.ok(g.more >= 1); assert.match(gainWords(g).men, new RegExp(`외 ${g.more}명$`));
  assert.match(gainHTML(g), /내 베스트 VII가 세졌어요/);
});

test('silence where nothing got stronger: no team yet, a card that would not play, a line-up set by hand, another formation', () => {
  assert.equal(lineup(L.newSave()), null);
  assert.equal(gainWith(L.newSave(), 'KH01-0'), null);
  assert.equal(gain(null, lineup(weak())), null);
  const s = weak();
  assert.equal(gain(lineup(s), lineup(s)), null);
  assert.equal(gainWith(s, s.bestXI.slots[0]), null, 'a second copy of a man who plays');
  const hand = clone(s); hand.bestXI.manual = true;
  assert.equal(gainWith(hand, best('GK').id), null);
  assert.equal(gain({ ...lineup(s), formation: '222' }, lineup(s)), null);
});

test('a draft that is loaded again in the middle still knows the team before it; a broken note goes and the draft stays', () => {
  const s = weak(); s.coins = 1e5; s.enh[s.bestXI.slots[0]] = 1;
  const a = lineup(s); L.startDraft(s, '321', new Date()); s.current.was = pack(a);
  const q = L.migrate(clone(s)); assert.deepEqual(unpack(q.current.was), a); assert.deepEqual(L.migrate(clone(q)).current.was, q.current.was);
  L.addCopy(q, best('GK').id); L.syncBestXI(q); assert.equal(gain(unpack(q.current.was), lineup(q)).in.id, best('GK').id);
  for (const w of [undefined, 7, 'x', {}, { formation: '321', rating: 80, men: [] }, { formation: 'zz', rating: 1, men: q.current.was.men }, { ...q.current.was, men: q.current.was.men.map(() => ['nobody', 99]) }]) { const r = clone(s); r.current.was = w; const m = L.migrate(r); assert.ok(m.current); assert.equal('was' in m.current, false); assert.equal(unpack(m.current.was), null); }
  assert.equal(pack(null), null);
});

console.log(`\nteam-gain.test: ${n}/${n + bad} passed`);
if (bad) process.exit(1);
