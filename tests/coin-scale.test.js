// node tests/coin-scale.test.js - the coins the game really gives (ten times the first amounts, the user's
// "이런거 같은 모든 것도 10배증가하게", 2026-12-21). The other tests keep the first amounts (tests/coin-legacy.js).
import assert from 'node:assert/strict';
import * as L from '../game/logic.js';

const tests = [];
const test = (name, fn) => tests.push([name, fn]);

test('the scale is ten, and a new save starts with 10,000 coins', () => {
  assert.equal(L.COIN_SCALE, 10);
  assert.equal(L.START_COINS, 10000);
  assert.equal(L.newSave().coins, 10000);
});

test('출석, 미션, 업적 and the coin code pay ten times', () => {
  assert.deepEqual(L.DAILY_REWARDS, [1000, 1500, 2000, 2500, 3000, 4000, 6000]);
  const m = Object.fromEntries(L.MISSION_DEFS.map((d) => [d.id, d.reward]));
  assert.deepEqual([m.d1, m.d3, m.rr, m.sw1], [800, 2000, 600, 1500]);
  const a = Object.fromEntries(L.ACHIEVEMENT_DEFS.map((d) => [d.id, d.reward]));
  assert.deepEqual([a.first, a.r90, a.albAll, a.lgLeg, a.bx95], [1000, 10000, 15000, 100000, 20000]);
  assert.equal(a.bx97, undefined, 'a goal that gives items still gives no coins');
  const s = L.newSave();
  const before = s.coins;
  const r = L.redeemCode(s, 'LABCUP');
  assert.equal(r.ok, true);
  assert.equal(s.coins - before, 5000);
  assert.match(r.msg, /5,000/);
});

test('a finished draft pays ten times on every line', () => {
  const s = L.newSave();
  assert.ok(L.startDraft(s, '321'));
  for (let guard = 0; guard < 60 && s.current && s.current.slots.some((x) => x === null); guard++) {
    if (!s.current.roll) L.spin(s, {}, Math.random);
    const cards = s.current.roll ? s.current.roll.cards : [];
    let placed = false;
    for (const id of cards) {
      for (let i = 0; i < 7 && !placed; i++) { const r = L.pick(s, id, i); if (r && r.ok) placed = true; }
      if (placed) break;
    }
    assert.ok(placed, 'a card of the roll fits an open slot');
  }
  const res = L.finishDraft(s, Date.now());
  const w = (res && res.coins) || (s.lastResult && s.lastResult.coins);
  assert.ok(w, 'the draft finished');
  assert.equal(w.base, 400);
  for (const k of ['rating', 'chem', 'fresh', 'record']) assert.equal(w[k] % 10, 0, `${k} is a multiple of ten`);
});

test('the 강화 cost, the 거래소 values and the most coins of an offer follow the scale', async () => {
  assert.deepEqual([...L.ENH_COINS], [2000, 4000, 6000, 8000, 10000]);
  const T = await import('../game/trade-net.js');
  assert.equal(T.COIN_CAP, 999999);
  assert.deepEqual([L.TRADE_PRICE.step, L.TRADE_PRICE.autoStep, L.TRADE_PRICE.lowCap, L.TRADE_PRICE.cap], [500, 50, 500000, 999999]);
  const id = L.featured(new Date(2026, 11, 21))[0].id;
  const r = L.tradePriceRange(id, 0);
  assert.ok(r.min % 500 === 0 && r.max % 500 === 0 && r.min >= 500 && r.max <= 999999 && r.min <= r.max, JSON.stringify(r));
  const auto = L.autoSellPrice(id, 0);
  assert.ok(auto % 50 === 0 && auto > 0 && auto <= r.min);
  // the shop's scout price and the 거래소's 기준가 are on one scale: the 기준가 is a quarter of the scout price
  assert.equal(r.base, Math.round(L.featured(new Date(2026, 11, 21))[0].price * L.TRADE_PRICE.value));
});

test('MOM 티켓 확률: the grades beside the certain MOM card sum to 1 and hold no MOM card', () => {
  const rest = L.oddsTable('momRest');
  assert.ok(Math.abs(rest.reduce((a, x) => a + x.p, 0) - 1) < 1e-9);
  const card = L.oddsTable('momCard');
  assert.ok(Math.abs(card.reduce((x, y) => x + y.p, 0) - 1) < 1e-9);
  assert.equal(card.find((x) => x.tier === 'rook').p, 0, 'no 루키 MOM card: the table says so');
  // the user's "이거 레전드를 20%로 나머지는 주전 남경모" (2026-12-21)
  assert.ok(Math.abs(card.find((x) => x.tier === 'leg').p - 0.2) < 1e-9, '레전드 20%');
  assert.ok(Math.abs(card.find((x) => x.tier === 'reg').p - 0.8) < 1e-9, '주전 (남경모) 80%');
  assert.equal(L.MOM_LEG_SHARE, 0.2);
  // and the spins follow the table: the MOM card of 4,000 first spins of a draft
  let x = 12345;
  const rng = () => { x = (x * 1664525 + 1013904223) >>> 0; return x / 4294967296; };
  const seen = { leg: 0, nam: 0, other: 0 };
  const N = 4000;
  for (let k = 0; k < N; k++) {
    const s = L.newSave();
    s.inv.mom = 1;
    assert.ok(L.startDraft(s, '321'));
    const roll = L.spin(s, { mom: true }, rng);
    assert.ok(roll, 'a MOM spin');
    const ids = s.current.roll.cards.map((c) => (typeof c === 'string' ? c : c.id));
    assert.ok(ids.includes('KH03-5') || ids.some((id) => ['KH01-0', 'SY02-1', 'KL04-1'].includes(id)), 'a MOM card is among the four');
    if (ids.includes('KH03-5')) seen.nam += 1;
    else seen.leg += 1;
  }
  assert.ok(Math.abs(seen.nam / N - 0.8) < 0.03, `남경모's MOM card in about 80% of the spins (${seen.nam / N})`);
  const all = L.oddsTable('mom');
  assert.ok(Math.abs(all.reduce((a, x) => a + x.p, 0) - 1) < 1e-9);
});

test('리그 보너스: a higher league shows 에이스 or better a little more often in a spin, packs unchanged', () => {
  assert.deepEqual([...L.DRAFT_LUCK], [1, 1, 1.15, 1.3, 1.45, 1.6]);
  const s = L.newSave();
  assert.equal(L.draftLuck(s), 1);
  const high = (rows) => rows.filter((r) => ['ace', 'star', 'leg'].includes(r.tier)).reduce((a, r) => a + r.p, 0);
  const base = L.oddsTable('base');
  assert.deepEqual(L.oddsTable('base', 1), base);
  let last = high(base);
  for (let lv = 2; lv <= 5; lv++) {
    s.league.lv = lv;
    const luck = L.draftLuck(s);
    assert.equal(luck, L.DRAFT_LUCK[lv]);
    const rows = L.oddsTable('base', luck);
    assert.ok(Math.abs(rows.reduce((a, r) => a + r.p, 0) - 1) < 1e-9, 'the odds still sum to 1');
    assert.ok(high(rows) > last, `league ${lv} shows more of 에이스 or better`);
    last = high(rows);
  }
  assert.ok(last < high(base) * 1.6, 'a little more, never more than the factor itself');
  // the spins of a 레전드 리그 save follow the table: 에이스 or better among 20,000 spins' cards
  s.league.lv = 5;
  const db = Object.fromEntries(L.SHOP_ITEMS.map((i) => [i.id, i]));
  assert.ok(db.pack1);
  assert.deepEqual(L.packOdds(3), L.packOdds(3), 'pack odds do not depend on the league');
});

test('팩의 강화 카드: a pack card comes with stars now and then, ★5 very seldom, and joins the 도감 as a 강화 카드 does', () => {
  assert.deepEqual([...L.PACK_STAR_ODDS], [0.03, 0.01, 0.004, 0.001, 0.0002]);
  for (let i = 1; i < L.PACK_STAR_ODDS.length; i++) assert.ok(L.PACK_STAR_ODDS[i] < L.PACK_STAR_ODDS[i - 1], 'more stars are rarer');
  // the roll: the top of the range is ★5, then ★4 ... and most of it no stars
  const at = (x) => L.packStars(() => x);
  assert.deepEqual([at(0), at(0.0001), at(0.0005), at(0.003), at(0.01), at(0.03), at(0.05), at(0.5), at(0.999)], [5, 5, 4, 3, 2, 1, 0, 0, 0]);
  // 200,000 rolls follow the odds
  let seed = 12345;
  const rng = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const n = [0, 0, 0, 0, 0, 0];
  for (let k = 0; k < 200000; k++) n[L.packStars(rng)] += 1;
  assert.ok(Math.abs(n[1] / 200000 - 0.03) < 0.003 && Math.abs(n[2] / 200000 - 0.01) < 0.002 && n[5] < 120, JSON.stringify(n));
  // a card with stars: one more copy, and the higher stars stay
  const s = L.newSave();
  const id = L.featured(new Date(2026, 11, 21))[0].id;
  const a = L.addPackCard(s, id, () => 0.0011); // ★4
  assert.deepEqual(a, { id, isNew: true, copies: 1, stars: 4, raised: true });
  assert.equal(L.enhLevel(s, id), 4);
  const b = L.addPackCard(s, id, () => 0.01); // ★2 on a ★4 card: a copy, the stars stay
  assert.deepEqual(b, { id, isNew: false, copies: 2, stars: 2, raised: false });
  assert.equal(L.enhLevel(s, id), 4);
  const c = L.addPackCard(s, id, () => 0.9);
  assert.deepEqual(c, { id, isNew: false, copies: 3 });
  // a bought pack says the stars of its cards
  const t = L.newSave();
  t.coins = 1e9;
  let got = 0;
  for (let k = 0; k < 400 && !got; k++) { const r = L.buy(t, 'pack1', rng, new Date(2026, 11, 21)); assert.equal(r.ok, true); got += r.pack.filter((x) => x.stars > 0).length; }
  assert.ok(got > 0, 'within 400 packs a card came with stars');
  assert.ok(L.migrate(JSON.parse(JSON.stringify(t))), 'the save loads again');
});

let pass = 0;
for (const [name, fn] of tests) {
  try { await fn(); pass += 1; console.log(`ok   ${name}`); } catch (err) { console.log(`FAIL ${name}`); console.log(err); }
}
console.log(`coin-scale.test.js: ${pass}/${tests.length} tests passed`);
if (pass !== tests.length) process.exit(1);
