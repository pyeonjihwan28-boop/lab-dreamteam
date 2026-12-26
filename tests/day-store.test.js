// 오늘의 드래프트 over the store: 1, 3 and 30 people live two days with the game's own profile.js against the stand-in of Firestore and its documented
// rules (no network). Everybody must see the same table. node tests/day-store.test.js
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as L from '../game/logic.js';
import * as R from '../game/day-rules.js';
import { buildDB } from '../game/data.js';
import { createProfiles } from '../game/profile.js';
import { createFirestoreDb } from '../game/cloud-firebase.js';
import { createFakeFirestore, parseRules } from './fake-db.js';
globalThis.document ||= { activeElement: null, hidden: false, addEventListener() {}, removeEventListener() {}, documentElement: { dataset: {} } };
const { peopleOf } = await import('../game/day.js');

const RULES = parseRules(/```\n(rules_version[\s\S]*?)```/.exec(readFileSync(new URL('../docs/02-systems/firebase.md', import.meta.url), 'utf8').replace(/\r/g, ''))[1]);
const D0 = 20814, at = (d, h = 12, m = 0) => (D0 + d) * 864e5 - 9 * 36e5 + h * 36e5 + m * 6e4, db = buildDB();
let n = 0, bad = 0;
async function test(name, fn) { try { await fn(); n += 1; console.log(`ok - ${name}`); } catch (e) { bad += 1; console.log(`FAIL - ${name}\n  ${e && e.stack}`); } }
const ways = [(c) => c.ovr, (c, z) => -Math.abs(c.ovr - z.fair), (c, z) => z.chem, (c, z) => 10 * z.mates - Math.abs(c.ovr - z.fair), (c, z) => -c.ovr + z.fair / 9];

function world(count) {
  const pr = createFakeFirestore({ rules: RULES, clock: { t: at(1) } });
  const people = Array.from({ length: count }, (_, i) => {
    const uid = `someone-${String(i).padStart(2, '0')}`, save = L.newSave(), box = new Map();
    L.setProfileName(save, `감독${i}`);
    const open = () => createProfiles({ db, now: () => pr.clock.t, storage: { getItem: (k) => box.get(k) ?? null, setItem: (k, v) => { box.set(k, v); }, removeItem: (k) => { box.delete(k); } }, cloud: async () => ({ uid, canWrite: true, db: createFirestoreDb({ sdk: pr.forUser(uid), fs: pr.fs, serverNow: () => pr.clock.t }) }) });
    const me = { uid, save, i, open, ps: open() };
    me.play = async (d, when) => {
      pr.clock.t = when; assert.ok(R.beginDay(save, D0 + d, when), 'may play');
      const p = R.pickBy(R.dayBoard(D0 + d), (c, z) => ways[i % 5](c, z) + (i * 7 + c.ovr * 3) % 4);
      for (let k = 0; k < 7; k++) assert.ok(R.takeCard(save, D0 + d, p.slice(0, k), Number(p[k]), when).ok);
      assert.equal(await me.ps.publish(save, { force: true }), 'ok');
    };
    me.table = async (d, opts = { fresh: true }) => {
      const r = await me.ps.dailyEntries(D0 + d, opts); assert.equal(r.ok, true); assert.ok(!r.stale);
      const mine = save.day.got.find((g) => g.d === D0 + d) || null;
      return R.dayTable(R.dayBoard(D0 + d), peopleOf(r.rows, D0 + d, mine, uid, L.profileName(save))).map((x) => [x.k, x.lab || x.uid, x.name, x.pts, x.gd, x.gf].join('|')).sort();   // (of those who share a place I stand first on my own screen)
    };
    return me;
  });
  return { pr, people };
}

for (const count of [1, 3, 30]) {
  await test(`${count} people, two days: one table for all, yesterday's stays as it was, nobody reads more than there are people`, async () => {
    const { pr, people } = world(count), order = people.slice().sort((a, b) => (a.i * 7) % 11 - (b.i * 7) % 11);
    for (const [k, x] of order.entries()) await x.play(1, at(1, 9) + k * 60000);
    const noon = await people[0].table(1); assert.equal(noon.length, count + 4);
    for (const x of people) assert.deepEqual(await x.table(1), noon, x.uid);
    // the next day half of them have played again, one closed the game and came back, one is still at yesterday's until 0:09, one is too late
    const late = people[count - 1];
    for (const x of people.filter((p) => p.i % 2 === 0 && p !== late)) await x.play(2, at(2, 10, x.i));
    const again = people[0]; again.ps = again.open(); pr.log.length = 0;
    pr.clock.t = at(2, 20);
    assert.deepEqual(await again.table(1), noon, 'the final table is the one of the evening');
    assert.equal(pr.log.length, 1);
    const two = await people[0].table(2); assert.equal(two.length, people.filter((p) => p.i % 2 === 0 && p !== late).length + 4);
    for (const x of people) assert.deepEqual((await x.table(2)).filter((r) => !r.includes(late.uid)), two.filter((r) => !r.includes(late.uid)));
    assert.equal(pr.refused.length, 0, 'the documented rules let everything through');
  });
}

await test('finished at 0:09 it still counts for the day before, at 0:11 it is mine alone', async () => {
  const { people: [a, b, c] } = world(3);
  await a.play(1, at(1, 13)); await b.play(1, at(2, 0, 9)); await c.play(1, at(2, 0, 11));
  assert.deepEqual((await a.table(1)).filter((r) => r.includes('someone')).map((r) => r.split('|')[1]).sort(), ['someone-00', 'someone-01']);
  assert.equal(c.save.day.got[0].late, 1); assert.equal((await c.table(1)).filter((r) => r.includes('someone')).length, 3, 'I see where I would have stood');
});

console.log(`${n} passed, ${bad} failed`); process.exit(bad ? 1 : 0);
