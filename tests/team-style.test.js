// node tests/team-style.test.js - the name of a team and the words of a formation (team-style.js, 2026-12-23): every word is true of the
// team and of the engine, clearly different teams have different names, and no team breaks it.
import assert from 'node:assert/strict';
import { FORMATIONS, FORMATION_IDS, LABS, LAB, POS_NAME, buildDB } from '../game/data.js';
import * as L from '../game/logic.js';
import * as G from '../game/league.js';
import { STYLE_GROUPS, stylesOfCard } from '../game/playstyle.js';
import { formationInfo, formationShares, teamLines, teamStyle } from '../game/team-style.js';

const tests = [];
const test = (name, fn) => tests.push([name, fn]);
const DB = buildDB(), NOW = new Date(2027, 0, 4, 12);
const rngOf = (seed) => () => { seed = (seed + 0x6d2b79f5) >>> 0; let t = seed; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;

/** A drafted team, as the game drafts it: `value` says which card of a roll this player takes. */
function draft(formation, value, r) {
  const s = L.newSave();
  s.coins = 1e9;
  L.startDraft(s, formation, NOW);
  while (s.current.slots.some((x) => x === null)) {
    if (!s.current.roll) L.spin(s, {}, r);
    const opts = s.current.roll.cards.flatMap((id) => L.openSlotsFor(s, id).map((i) => [id, i]));
    if (!opts.length) { s.inv.reroll += 1; L.reroll(s, r, NOW); continue; }
    L.pick(s, ...opts.reduce((a, b) => (value(s.current, b, r) > value(s.current, a, r) ? b : a)));
  }
  const x = L.finishDraft(s, NOW);
  return { formation, ids: x.ids };
}
const withCard = (cur, [id, i]) => { const sl = cur.slots.slice(); sl[i] = id; return L.teamStats(cur.formation, sl).chem; };
const PLAYERS = [(cur, o) => DB.byId[o[0]].ovr + withCard(cur, o) * 0.12, (cur, o) => DB.byId[o[0]].ovr * 0.3 + withCard(cur, o), (cur, o, r) => r()];
const TEAMS = [];
for (const [k, value] of PLAYERS.entries()) for (const f of FORMATION_IDS) for (let i = 0; i < 100; i++) TEAMS.push(draft(f, value, rngOf(1000 * k + Number(f) * 7 + i)));

test('a formation in words: what it says is true of its men and of the engine\'s shares', () => {
  const men = (f, pos) => FORMATIONS[f].slots.filter((s) => s.pos === pos).length;
  for (const f of FORMATION_IDS) {
    const i = formationInfo(f), s = formationShares(f);
    assert.equal(i.name, FORMATIONS[f].name);
    for (const w of [i.gives, i.costs, i.when]) assert.ok([...w].length <= 18 && w.split(' ').length <= 6 && !/[.!?]|요$|다$/.test(w), w);
    for (const w of [i.gives, i.costs]) assert.ok(w.split(' ').length >= 2 && w.split(' ').length <= 4, w);
    for (const pos of ['FW', 'MF', 'DF', 'GK']) assert.equal(i.men[pos], men(f, pos));
    for (const [rows, k] of [[i.attack, 'atk'], [i.defence, 'def']]) {
      assert.ok(Math.abs(rows.reduce((n, r) => n + r.pct, 0) - 100) <= 1);
      assert.ok(rows.every((r, n) => r.name === POS_NAME[r.pos] && r.pct === Math.round(s[r.pos][k]) && (!n || rows[n - 1].pct >= r.pct)));
    }
  }
  const share = (f, pos, k) => formationShares(f)[pos][k], most = (pos, k) => FORMATION_IDS.reduce((a, b) => (share(b, pos, k) > share(a, pos, k) ? b : a));
  const [a, b, c, d] = ['321', '312', '231', '222'].map(formationInfo);
  assert.ok(/수비수 셋/.test(a.gives) && men('321', 'DF') === 3 && a.defence[0].pos === 'DF' && /공격수 한 명/.test(a.costs) && men('321', 'FW') === 1);
  assert.ok(/공격수 둘/.test(b.gives) && men('312', 'FW') === 2 && b.attack[0].pos === 'FW' && most('FW', 'atk') === '312' && /가운데는 한 명/.test(b.costs) && men('312', 'MF') === 1);
  assert.ok(/미드필더 셋/.test(c.gives) && men('231', 'MF') === 3 && c.attack[0].pos === 'MF' && most('MF', 'atk') === '231' && /수비수 두 명/.test(c.costs) && men('231', 'DF') === 2);
  assert.ok(/둘씩/.test(d.gives) && ['FW', 'MF', 'DF'].every((p) => men('222', p) === 2) && /골키퍼/.test(d.costs) && most('GK', 'def') === '222');
  for (const x of [null, undefined, '', '999', '__proto__', 'constructor', 7, {}]) assert.equal(formationInfo(x), null);
});

test('a name says what is true of the team', () => {
  for (const t of TEAMS) {
    const n = teamStyle(t), cards = t.ids.map((id) => DB.byId[id]), slots = FORMATIONS[t.formation].slots, avg = mean(cards.map((c) => c.ovr));
    assert.equal(n.name, `${n.who} ${n.how}`);
    assert.ok([...n.name].length <= 15 && [...n.why].length <= 26, `${n.name} | ${n.why}`);
    const labs = LABS.map((l) => ({ mark: l.mark, n: cards.filter((c) => c.lab === l.code).length })).filter((x) => x.n).sort((x, y) => y.n - x.n);
    if (labs[0].n >= 4) assert.ok(n.who === labs[0].mark && n.why.startsWith(`${labs[0].mark} ${labs[0].n}명 · `));
    else if (labs[0].n === 3 && labs[1].n === 3) assert.ok(n.who.includes(labs[0].mark) && n.who.includes(labs[1].mark) && /3명씩/.test(n.why));
    else if (labs[0].n === 3) assert.equal(n.who, `${labs[0].mark} 연합`);
    else assert.ok(n.who === '연합' && n.why.startsWith(labs.length === 4 ? '네 연구실' : '세 연구실'));
    const say = Number((/(\d+)명?$/.exec(n.why) || [])[1]);
    if (['FW', 'MF', 'DF', 'GK'].includes(n.trait)) {
      const line = mean(cards.filter((_, i) => slots[i].pos === n.trait).map((c) => c.ovr));
      assert.ok(say === Math.round(line) && line >= avg - 1e-9 && n.why.includes(POS_NAME[n.trait]), n.why);
    } else if (n.trait === 'chem') assert.ok(say === L.teamStats(t.formation, t.ids).chem && say >= 50);
    else if (n.trait === 'even') { const row = ['FW', 'MF', 'DF', 'GK'].map((p) => mean(cards.filter((_, i) => slots[i].pos === p).map((c) => c.ovr))); assert.ok(say === Math.round(Math.max(...row) - Math.min(...row)) && say <= 6); }
    else if (n.trait === 'star') assert.ok(say === cards.filter((c) => c.tier === 'star' || c.tier === 'leg').length && say >= 2);
    else if (n.trait !== 'plain') { assert.ok(STYLE_GROUPS.some((g) => g.id === n.trait)); assert.ok(say === cards.filter((c) => stylesOfCard(c).some((s) => s.group === n.trait)).length && say >= 2, n.why); }
    assert.deepEqual(teamStyle({ ...t, ids: t.ids.slice() }), n, 'the same team, the same name');
  }
});

test('1,200 drafted teams: the names are spread, and two different teams seldom share one', () => {
  const names = TEAMS.map((t) => teamStyle(t)), count = (k) => { const o = {}; for (const n of names) o[n[k]] = (o[n[k]] | 0) + 1; return Object.values(o).sort((a, b) => b - a); };
  const all = count('name'), hows = count('how');
  assert.ok(all.length >= 130 && all[0] <= 0.06 * TEAMS.length, `${all.length} names, the most common ${all[0]} times`);
  assert.ok(hows.length >= 14 && hows[0] <= 0.2 * TEAMS.length, `${hows.length} kinds, the most common ${hows[0]} times`);
  let same = 0, pairs = 0;
  for (let i = 0; i < TEAMS.length; i++) for (let j = i + 1; j < Math.min(TEAMS.length, i + 60); j++) if (TEAMS[i].ids.filter((id) => TEAMS[j].ids.includes(id)).length <= 1) { pairs += 1; if (names[i].name === names[j].name) same += 1; }
  assert.ok(same / pairs < 0.03, `${same} of ${pairs}`);
});

test('the 베스트 VII is named with its stars, somebody else\'s as their profile shows it', () => {
  const s = L.newSave();
  for (const c of DB.cards) L.addCopy(s, c.id);
  const t = TEAMS[0], gk = t.ids[6];
  s.bestXI = { formation: t.formation, slots: t.ids.slice(), at: 1, auto: true };
  for (const id of t.ids) s.enh[id] = 3;
  const xi = G.bestXITeam(s), a = teamStyle(xi, s);
  assert.deepEqual(a, teamStyle({ formation: xi.formation, ids: xi.ids, stars: xi.ids.map(() => 3) }), 'a profile\'s xi says the same');
  assert.ok(teamLines(xi, s).avg > teamLines(t).avg, 'the stars count');
  for (const id of t.ids) s.enh[id] = id === gk ? 5 : 0;
  assert.equal(teamStyle(G.bestXITeam(s), s).trait, 'GK', 'a keeper with five stars is what stands out');
  assert.equal(teamStyle(t, s).name, teamStyle(t).name, 'a drafted team plays without stars');
});

test('no team, half a team, junk: null, and never an error', () => {
  const t = TEAMS[1];
  for (const x of [null, undefined, 0, 'x', [], {}, { formation: '321' }, { ...t, formation: '999' }, { ...t, formation: 'constructor' }, { ...t, ids: t.ids.slice(0, 6) }, { ...t, ids: [...t.ids.slice(0, 6), 'nobody'] },
    { ...t, ids: [...t.ids.slice(0, 6), '__proto__'] }, { ...t, ids: [...t.ids.slice(0, 6), null] }, { ...t, ids: 'abcdefg' }]) { assert.equal(teamStyle(x), null); assert.equal(teamStyle(x, L.newSave()), null); }
  for (const stars of [null, 'x', [9, -3, NaN, '2', null, {}, []], []]) assert.ok(teamStyle({ ...t, stars }).name);
  for (const save of [null, {}, 5]) assert.ok(teamStyle({ ...t, bestxi: true, at: -1 }, save).name);
  assert.ok(LABS.every((l) => LAB[l.code].mark));
});

let pass = 0;
for (const [name, fn] of tests) {
  try { await fn(); pass += 1; } catch (err) { console.error(`FAIL ${name}\n`, err); }
}
console.log(`team-style.test.js: ${pass}/${tests.length} tests passed`);
process.exit(pass === tests.length ? 0 : 1);
