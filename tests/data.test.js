// node tests/data.test.js - checks game/data.js against SPEC 3.2-3.5 and 4.1.
import assert from 'node:assert/strict';
import * as D from '../game/data.js';

let passed = 0;
async function test(name, fn) {
  try {
    await fn();
    passed += 1;
    console.log(`ok   ${name}`);
  } catch (e) {
    console.error(`FAIL ${name}`);
    throw e;
  }
}

// ---------------------------------------------------------------------------
// Expected data, typed in again from SPEC 3.4: poster order (the member idx is part of every
// saved id) with each player's REAL position as the user gave it on 2026-12-17.
// ---------------------------------------------------------------------------

const EXPECTED_LABS = [
  { code: 'KH', name: '강승환·현지우 연구실', short: '강승환·현지우', mark: '강현', color: '#1ed760',
    members: ['천서준 FW', '이석진 MF', '신모수 GK', '박준현 DF', '김건우 MF', '남경모 DF', '김신우 DF'] },
  { code: 'SY', name: '신동호·육민정 연구실', short: '신동호·육민정', mark: '신육', color: '#ffd23f',
    members: ['전종우 MF', '김규승 DF', '김주영 FW', '이지환 GK', '김승수 DF', '오창윤 DF', '이동엽 FW'] },
  { code: 'KL', name: '김광호·이상문 연구실', short: '김광호·이상문', mark: '김이', color: '#ff6b3d',
    members: ['김현빈 FW', '편지환 FW', '문준혁 GK', '김성국 DF', '이백호 DF', '김태경 DF', '권은찬 MF'] },
  { code: 'PP', name: '박재현·박남규 연구실', short: '박재현·박남규', mark: '박박', color: '#5cc8ff',
    members: ['조우성 DF', '정하람 MF', '김지우 MF', '이민수 DF', '민길현 FW', '하다빈 DF', '윤지환 GK'] },
];
// Per lab [GK, DF, MF, FW] as the user listed them: 1 GK + 3 DF + 3 FW/MF everywhere.
const EXPECTED_SHAPE = { KH: [1, 3, 2, 1], SY: [1, 3, 1, 2], KL: [1, 3, 1, 2], PP: [1, 3, 2, 1] };

const EXPECTED_STANDINGS = [
  { code: 'KH', rank: 1, played: 2, w: 1, d: 1, l: 0, gf: 7, ga: 1, gd: 6, pts: 4 },
  { code: 'SY', rank: 2, played: 2, w: 1, d: 1, l: 0, gf: 3, ga: 2, gd: 1, pts: 4 },
  { code: 'KL', rank: 3, played: 2, w: 1, d: 0, l: 1, gf: 5, ga: 8, gd: -3, pts: 3 },
  { code: 'PP', rank: 4, played: 2, w: 0, d: 0, l: 2, gf: 3, ga: 7, gd: -4, pts: 0 },
];

const EXPECTED_MATCHES = [
  { no: '01', date: '12/14(월)', time: '5:10–5:40', teams: ['KH', 'KL'], goals: { KH: 6, KL: 0 }, mom: 'KH0', played: true },
  { no: '02', date: '12/14(월)', time: '6:20–6:50', teams: ['PP', 'SY'], goals: { PP: 1, SY: 2 }, mom: 'SY1', played: true },
  { no: '03', date: '12/15(화)', time: '12:20–12:50', teams: ['SY', 'KH'], goals: { SY: 1, KH: 1 }, mom: 'KH5', played: true },
  { no: '04', date: '12/15(화)', time: '6:20–6:50', teams: ['PP', 'KL'], goals: { PP: 2, KL: 5 }, mom: 'KL1', played: true },
  { no: '05', date: '미정', time: '', teams: ['KH', 'PP'], goals: null, mom: null, played: false },
  { no: '06', date: '미정', time: '', teams: ['KL', 'SY'], goals: null, mom: null, played: false },
];

const EXPECTED_SQUADS = {
  KHB: { label: '기본', result: null, score: null, resultText: '', opp: null, mom: null },
  KH01: { label: '01경기', result: 'W', score: '6:0', resultText: '6:0 승', opp: 'KL', mom: 'KH0' },
  KH03: { label: '03경기', result: 'D', score: '1:1', resultText: '1:1 무', opp: 'SY', mom: 'KH5' },
  SYB: { label: '기본', result: null, score: null, resultText: '', opp: null, mom: null },
  SY02: { label: '02경기', result: 'W', score: '2:1', resultText: '2:1 승', opp: 'PP', mom: 'SY1' },
  SY03: { label: '03경기', result: 'D', score: '1:1', resultText: '1:1 무', opp: 'KH', mom: null },
  KLB: { label: '기본', result: null, score: null, resultText: '', opp: null, mom: null },
  KL01: { label: '01경기', result: 'L', score: '0:6', resultText: '0:6 패', opp: 'KH', mom: null },
  KL04: { label: '04경기', result: 'W', score: '5:2', resultText: '5:2 승', opp: 'PP', mom: 'KL1' },
  PPB: { label: '기본', result: null, score: null, resultText: '', opp: null, mom: null },
  PP02: { label: '02경기', result: 'L', score: '1:2', resultText: '1:2 패', opp: 'SY', mom: null },
  PP04: { label: '04경기', result: 'L', score: '2:5', resultText: '2:5 패', opp: 'KL', mom: null },
};

const db = D.buildDB();

// ---------------------------------------------------------------------------

await test('positions, names and fit rule', () => {
  assert.deepEqual(D.POSITIONS, ['GK', 'DF', 'MF', 'FW']);
  assert.deepEqual(D.POS_NAME, { GK: '골키퍼', DF: '수비수', MF: '미드필더', FW: '공격수' });
  for (const a of D.POSITIONS) for (const b of D.POSITIONS) assert.equal(D.fits(a, b), a === b);
  assert.equal(D.fits(undefined, undefined), false);
  assert.equal(D.fits('', ''), false);
});

await test('formations: 4 x 7 slots with the SPEC coordinates and edges, 3-2-1 first and default', () => {
  assert.deepEqual(D.FORMATION_IDS, ['321', '312', '231', '222']);
  assert.equal(D.DEFAULT_FORMATION, '321');
  assert.deepEqual(Object.keys(D.FORMATIONS).sort(), ['222', '231', '312', '321']);
  const exp = {
    '321': { name: '3-2-1', slots: 'FW 50,13|MF 32,44|MF 68,44|DF 16,72|DF 50,75|DF 84,72|GK 50,90',
      edges: '0-1 0-2 1-2 1-3 1-4 2-4 2-5 3-4 4-5 3-6 4-6 5-6', shape: [1, 3, 2, 1] },
    '312': { name: '3-1-2', slots: 'FW 32,14|FW 68,14|MF 50,44|DF 16,72|DF 50,75|DF 84,72|GK 50,90',
      edges: '0-1 0-2 1-2 2-3 2-4 2-5 3-4 4-5 3-6 4-6 5-6', shape: [1, 3, 1, 2] },
    '231': { name: '2-3-1', slots: 'FW 50,13|MF 17,42|MF 50,46|MF 83,42|DF 30,72|DF 70,72|GK 50,90',
      edges: '0-1 0-2 0-3 1-2 2-3 1-4 2-4 2-5 3-5 4-5 4-6 5-6', shape: [1, 2, 3, 1] },
    '222': { name: '2-2-2', slots: 'FW 32,14|FW 68,14|MF 30,44|MF 70,44|DF 30,72|DF 70,72|GK 50,90',
      edges: '0-1 0-2 1-3 2-3 2-4 3-5 4-5 4-6 5-6', shape: [1, 2, 2, 2] },
  };
  const personsByPos = (pos) => EXPECTED_LABS.flatMap((l) => l.members).filter((m) => m.endsWith(` ${pos}`)).length;
  for (const id of D.FORMATION_IDS) {
    const f = D.FORMATIONS[id];
    assert.equal(f.id, id);
    assert.equal(f.name, exp[id].name);
    assert.equal(f.slots.length, 7);
    assert.equal(f.slots.map((s) => `${s.pos} ${s.x},${s.y}`).join('|'), exp[id].slots);
    assert.equal(f.edges.map(([a, b]) => `${a}-${b}`).join(' '), exp[id].edges);
    for (const [a, b] of f.edges) assert.ok(a >= 0 && a < 7 && b >= 0 && b < 7 && a !== b);
    assert.equal(new Set(f.edges.map(([a, b]) => `${Math.min(a, b)}-${Math.max(a, b)}`)).size, f.edges.length, `${id}: no edge twice`);
    // every slot is linked to the rest (chemistry can reach every player)
    const seen = new Set([0]);
    for (let grew = true; grew;) {
      grew = false;
      for (const [a, b] of f.edges) {
        if (seen.has(a) !== seen.has(b)) { seen.add(a); seen.add(b); grew = true; }
      }
    }
    assert.equal(seen.size, 7, `${id}: connected`);
    const shape = D.POSITIONS.map((p) => f.slots.filter((s) => s.pos === p).length);
    assert.deepEqual(shape, exp[id].shape, `${id}: GK/DF/MF/FW slots`);
    // the 28 real players can fill it (persons per position >= slots per position)
    D.POSITIONS.forEach((p, i) => assert.ok(personsByPos(p) >= shape[i], `${id}: enough ${p}`));
  }
});

await test('tiers cover 70-99 contiguously; tierOf boundaries; 루키 is the most common grade', () => {
  // The boundaries are tuned by the user (SPEC 3.3): check their shape, not fixed numbers.
  assert.deepEqual(D.TIERS.map((t) => [t.id, t.name]), [
    ['rook', '루키'], ['reg', '주전'], ['ace', '에이스'], ['star', '스타'], ['leg', '레전드'],
  ]);
  assert.equal(D.TIERS[0].min, 70);
  assert.equal(D.TIERS[D.TIERS.length - 1].max, 99);
  for (let i = 1; i < D.TIERS.length; i++) {
    assert.equal(D.TIERS[i].min, D.TIERS[i - 1].max + 1, `${D.TIERS[i].id} starts right after ${D.TIERS[i - 1].id}`);
    assert.ok(D.TIERS[i].max >= D.TIERS[i].min, `${D.TIERS[i].id} is not empty`);
  }
  assert.deepEqual(D.TIERS.map((t) => [t.bg, t.ink]), [
    ['#2a2a2a', '#ffffff'], ['#ffffff', '#121212'], ['#1ed760', '#121212'], ['#121212', '#ffffff'], ['#1ed760', '#121212'],
  ]);
  for (let v = 70; v <= 99; v++) {
    const t = D.tierOf(v);
    assert.ok(v >= t.min && v <= t.max, `tierOf(${v})`);
  }
  for (let i = 1; i < D.TIERS.length; i++) {
    assert.equal(D.tierOf(D.TIERS[i].min - 0.1).id, D.TIERS[i - 1].id, `just below ${D.TIERS[i].id}`);
  }
  assert.equal(D.tierOf(60).id, 'rook');
  assert.equal(D.tierOf(120).id, 'leg');
  assert.equal(D.tierOf(NaN).id, 'rook');
  // The user's request: 루키 is drawn most often, 레전드 is the rarest.
  const db = D.buildDB();
  const count = Object.fromEntries(D.TIERS.map((t) => [t.id, 0]));
  for (const c of db.cards) count[c.tier] += 1;
  const most = Math.max(...Object.values(count));
  const least = Math.min(...Object.values(count));
  assert.equal(count.rook, most, `루키 should be the most common grade: ${JSON.stringify(count)}`);
  assert.equal(count.leg, least, `레전드 should be the rarest grade: ${JSON.stringify(count)}`);
});

await test('TIER_WEIGHT: one positive draw weight per grade, lower for every higher grade', () => {
  // SPEC 3.6 (2026-12-18): a spin draws its 4 cards with these weights; the user asked that higher grades
  // come up less often ("높은 등급일수록 확률 더 낮게"). The values are tuned in data.js: check the shape only.
  assert.ok(D.TIER_WEIGHT && typeof D.TIER_WEIGHT === 'object', 'TIER_WEIGHT is exported');
  assert.deepEqual(Object.keys(D.TIER_WEIGHT).sort(), D.TIERS.map((t) => t.id).sort(), 'a weight for every grade and nothing else');
  const w = D.TIERS.map((t) => D.TIER_WEIGHT[t.id]);
  w.forEach((x, i) => assert.ok(typeof x === 'number' && Number.isFinite(x) && x > 0, `${D.TIERS[i].id}: ${x}`));
  for (let i = 1; i < w.length; i++) {
    assert.ok(w[i] < w[i - 1], `${D.TIERS[i].name} (${w[i]}) must weigh less than ${D.TIERS[i - 1].name} (${w[i - 1]})`);
  }
});

await test('tournament header', () => {
  assert.equal(D.TOURNAMENT.name, '연구실 대항 축구대회');
  assert.equal(D.TOURNAMENT.eng, 'LAB FOOTBALL CUP');
  assert.equal(D.TOURNAMENT.teams, 4);
  assert.equal(D.TOURNAMENT.players, 28);
  assert.equal(D.TOURNAMENT.matches, 9);
  assert.equal(D.TOURNAMENT.asOf, '포스터 기준 · 12/15(화) 경기까지');
});

await test('labs: codes, names, marks, colours and the full roster with positions', () => {
  assert.equal(D.LABS.length, 4);
  for (let i = 0; i < 4; i++) {
    const lab = D.LABS[i], exp = EXPECTED_LABS[i];
    assert.equal(lab.code, exp.code);
    assert.equal(lab.name, exp.name);
    assert.equal(lab.short, exp.short);
    assert.equal(lab.mark, exp.mark);
    assert.equal(lab.color, exp.color);
    assert.deepEqual(lab.members.map((m) => `${m.name} ${m.pos}`), exp.members);
    assert.deepEqual(D.POSITIONS.map((p) => lab.members.filter((m) => m.pos === p).length), EXPECTED_SHAPE[lab.code], `${lab.code} shape`);
    assert.equal(D.LAB[lab.code], lab);
  }
  assert.deepEqual(Object.keys(D.LAB).sort(), ['KH', 'KL', 'PP', 'SY']);
});

await test('matches, knockout and scorers as on the poster', () => {
  assert.deepEqual(D.MATCHES, EXPECTED_MATCHES);
  assert.deepEqual(D.KNOCKOUT.map((k) => [k.name, k.date]), [['3·4위전', '미정'], ['2·3위전', '미정'], ['결승전', '미정']]);
  assert.deepEqual(D.SCORERS.map((s) => [s.person, s.goals]), [['KH0', 4], ['KH1', 3], ['KL0', 3], ['KL1', 2]]);
  assert.deepEqual(D.SCORERS.map((s) => s.rank), [1, 2, 2, 3]);
});

await test('standings() equals the poster exactly', () => {
  assert.deepEqual(D.standings(), EXPECTED_STANDINGS);
  // fresh objects each call
  const a = D.standings();
  a[0].pts = 99;
  assert.equal(D.standings()[0].pts, 4);
});

await test('hashStr and mulberry32 are deterministic', () => {
  const h = D.hashStr('KH0:b');
  assert.ok(Number.isInteger(h) && h >= 0 && h <= 0xffffffff);
  assert.equal(D.hashStr('KH0:b'), h);
  assert.notEqual(D.hashStr('KH0:b'), D.hashStr('KH1:b'));
  assert.equal(D.hashStr(''), D.hashStr(''));
  const r1 = D.mulberry32(42), r2 = D.mulberry32(42);
  const xs = Array.from({ length: 1000 }, () => r1());
  assert.deepEqual(xs, Array.from({ length: 1000 }, () => r2()));
  assert.ok(xs.every((x) => x >= 0 && x < 1));
  const mean = xs.reduce((a, b) => a + b, 0) / xs.length;
  assert.ok(mean > 0.45 && mean < 0.55, `mean ${mean}`);
});

await test('persons: 28 with ids, names, positions, goals and MOM counts', () => {
  assert.equal(db.persons.length, 28);
  const goals = { KH0: 4, KH1: 3, KL0: 3, KL1: 2 };
  const moms = { KH0: 1, SY1: 1, KH5: 1, KL1: 1 };
  let k = 0;
  for (const lab of EXPECTED_LABS) {
    lab.members.forEach((m, idx) => {
      const [name, pos] = m.split(' ');
      const p = db.persons[k++];
      assert.equal(p.id, lab.code + idx);
      assert.equal(p.lab, lab.code);
      assert.equal(p.idx, idx);
      assert.equal(p.name, name);
      assert.equal(p.pos, pos);
      assert.equal(p.goals, goals[p.id] || 0, `goals ${p.id}`);
      assert.equal(p.moms, moms[p.id] || 0, `moms ${p.id}`);
      assert.ok(Number.isInteger(p.base) && p.base >= 70 && p.base <= 99);
      assert.equal(db.personById[p.id], p);
    });
  }
  assert.equal(db.personById.KH0.name, '천서준');
});

await test('squads: 12 with the SPEC ids, labels and results', () => {
  assert.equal(db.squads.length, 12);
  assert.deepEqual(db.squads.map((s) => s.id), Object.keys(EXPECTED_SQUADS));
  for (const s of db.squads) {
    const exp = EXPECTED_SQUADS[s.id];
    assert.equal(s.lab, s.id.slice(0, 2));
    assert.equal(s.edition, s.id.slice(2));
    for (const k of Object.keys(exp)) assert.equal(s[k], exp[k], `${s.id}.${k}`);
    assert.equal(s.cardIds.length, 7);
    assert.deepEqual(s.cardIds, [0, 1, 2, 3, 4, 5, 6].map((i) => `${s.id}-${i}`));
    const mean = s.cardIds.reduce((a, id) => a + db.byId[id].ovr, 0) / 7;
    assert.ok(Math.abs(s.strength - mean) < 1e-9);
    assert.equal(db.squadById[s.id], s);
    const pos = s.cardIds.map((id) => db.byId[id].pos);
    const n = (p) => pos.filter((x) => x === p).length;
    assert.deepEqual([n('GK'), n('DF'), n('MF') + n('FW')], [1, 3, 3], `${s.id}: 1 GK / 3 DF / 3 FW+MF`);
    assert.deepEqual(['GK', 'DF', 'MF', 'FW'].map(n), EXPECTED_SHAPE[s.lab], `${s.id} positions`);
  }
});

await test('cards: 84, unique ids, contract fields, OVR 70-99, tiers', () => {
  assert.equal(db.cards.length, 84);
  assert.equal(db.total, 84);
  assert.equal(new Set(db.cards.map((c) => c.id)).size, 84);
  assert.equal(Object.keys(db.byId).length, 84);
  for (const c of db.cards) {
    const s = db.squadById[c.squad];
    const p = db.personById[c.person];
    assert.ok(s && p, c.id);
    assert.equal(c.id, `${c.squad}-${p.idx}`);
    assert.equal(c.lab, s.lab);
    assert.equal(c.edition, s.edition);
    assert.equal(c.label, s.label);
    assert.equal(c.pos, p.pos);
    assert.equal(c.name, p.name);
    assert.ok(Number.isInteger(c.ovr) && c.ovr >= 70 && c.ovr <= 99, `${c.id} ovr ${c.ovr}`);
    assert.equal(c.tier, D.tierOf(c.ovr).id);
    assert.equal(typeof c.mom, 'boolean');
    assert.equal(db.byId[c.id], c);
    assert.ok(p.cardIds.includes(c.id));
  }
  for (const p of db.persons) assert.equal(p.cardIds.length, db.squads.filter((s) => s.lab === p.lab).length, p.id);
});

// SPEC 3.5, written out again. The user keeps tuning MOM_BONUS and OVR_ADJUST (data.js), so the
// expected OVRs always come from those exports: no player's rating is typed in here.
const clamp = (v) => Math.max(70, Math.min(99, v));
const rankBonus = Object.fromEntries(D.standings().map((r) => [r.code, r.rank === 1 ? 2 : r.rank === 2 ? 1 : 0]));
function expectedBase(p, adjust) {
  return clamp(73 + (D.hashStr(p.id + ':b') % 5) + 2 * p.goals + 2 * p.moms + rankBonus[p.lab] + (adjust[p.id] || 0));
}
function expectedOvr(c, base, momBonus) {
  if (c.edition === 'B') return base;
  const s = db.squadById[c.squad];
  const m = D.MATCHES.find((x) => x.no === c.edition);
  const opp = m.teams.find((t) => t !== c.lab);
  const cleanSheet = m.goals[opp] === 0;
  return clamp(base + { W: 3, D: 1, L: 0 }[s.result] + (cleanSheet && (c.pos === 'GK' || c.pos === 'DF') ? 2 : 0)
    + (m.mom === c.person ? momBonus : 0) + ((D.hashStr(c.id + ':j') % 3) - 1));
}

await test('ratings follow the SPEC 3.5 formula exactly (with MOM_BONUS and OVR_ADJUST from data.js)', () => {
  assert.deepEqual(rankBonus, { KH: 2, SY: 1, KL: 0, PP: 0 }, 'rank bonus from the poster standings');
  for (const p of db.persons) assert.equal(p.base, expectedBase(p, D.OVR_ADJUST), p.id);
  for (const c of db.cards) assert.equal(c.ovr, expectedOvr(c, db.personById[c.person].base, D.MOM_BONUS), c.id);
  // a MOM card is its edition's card plus MOM_BONUS (unless clamped at 99)
  for (const id of db.momCardIds) {
    const c = db.byId[id];
    assert.equal(c.ovr, Math.min(99, expectedOvr(c, db.personById[c.person].base, 0) + D.MOM_BONUS), id);
  }
});

await test('tuning knobs: MOM_BONUS and OVR_ADJUST are well-formed and really drive the ratings (floor 70)', async () => {
  assert.ok(Number.isInteger(D.MOM_BONUS) && D.MOM_BONUS >= 0 && D.MOM_BONUS <= 20, `MOM_BONUS ${D.MOM_BONUS}`);
  assert.ok(D.OVR_ADJUST && typeof D.OVR_ADJUST === 'object' && !Array.isArray(D.OVR_ADJUST));
  for (const [id, v] of Object.entries(D.OVR_ADJUST)) {
    assert.ok(db.personById[id], `OVR_ADJUST key ${id} is a real person id`);
    assert.ok(Number.isInteger(v) && Math.abs(v) <= 30, `OVR_ADJUST.${id} = ${v}`);
  }
  // A separate module instance with other knob values: only the tuned persons' cards move, exactly
  // as the formula says, and nobody drops below 70 even with a large negative adjustment.
  const F = await import('../game/data.js?knobs=1');
  if (Object.isFrozen(F.OVR_ADJUST)) {
    console.log('     (OVR_ADJUST is frozen: knob instance check skipped)');
    return;
  }
  // `up`: no card near a clamp, so 4 more on the person is +4 on every card; `down`: far below the floor
  const up = db.persons.find((p) => p.base < 95 && p.cardIds.every((id) => db.byId[id].ovr > 70 && db.byId[id].ovr <= 90));
  const down = db.persons.find((p) => p !== up);
  assert.ok(up, 'a person with every card between 71 and 90');
  const upWas = D.OVR_ADJUST[up.id];
  F.OVR_ADJUST[up.id] = (upWas || 0) + 4;
  F.OVR_ADJUST[down.id] = -60;
  const adjust = { ...F.OVR_ADJUST };
  const k = F.buildDB();
  assert.equal(k.personById[down.id].base, 70, 'a large negative adjustment stops at the floor');
  for (const c of db.cards) {
    const p = db.personById[c.person];
    const kc = k.byId[c.id];
    assert.equal(kc.ovr, expectedOvr(c, expectedBase(p, adjust), F.MOM_BONUS), `${c.id} with the knobs changed`);
    assert.ok(kc.ovr >= 70 && kc.ovr <= 99, `${c.id} ${kc.ovr}`);
    if (c.person === up.id) assert.equal(kc.ovr, c.ovr + 4, `${c.id}: +4 for ${up.name}`);
    else if (c.person === down.id) assert.ok(c.edition !== 'B' || kc.ovr === 70, `${c.id}: the 기본 card sits on the floor`);
    else assert.equal(kc.ovr, c.ovr, `${c.id} untouched`);
    assert.equal(kc.tier, D.tierOf(kc.ovr).id);
  }
  for (const s of k.squads) assert.ok(Math.abs(s.strength - s.cardIds.reduce((a, id) => a + k.byId[id].ovr, 0) / 7) < 1e-9, s.id);
  assert.equal(D.OVR_ADJUST[up.id], upWas, 'the main instance is untouched');
});

await test('MOM cards: exactly the 4 match MOMs', () => {
  const moms = db.cards.filter((c) => c.mom).map((c) => c.id).sort();
  assert.deepEqual(moms, ['KH01-0', 'KH03-5', 'KL04-1', 'SY02-1']);
  assert.deepEqual([...db.momCardIds].sort(), moms);
  assert.deepEqual(db.squads.filter((s) => s.mom).map((s) => s.id), ['KH01', 'KH03', 'SY02', 'KL04']);
  for (const id of moms) assert.equal(db.byId[id].person, db.squadById[db.byId[id].squad].mom);
});

await test('scorer goals add up to the lab goals where the poster lists every scorer', () => {
  const st = Object.fromEntries(D.standings().map((r) => [r.code, r]));
  const sum = (lab) => db.persons.filter((p) => p.lab === lab).reduce((a, p) => a + p.goals, 0);
  assert.equal(sum('KH'), st.KH.gf);
  assert.equal(sum('KL'), st.KL.gf);
  assert.ok(sum('SY') <= st.SY.gf && sum('PP') <= st.PP.gf);
});

const db2 = (await import('../game/data.js?fresh=1')).buildDB();
await test('determinism: buildDB is memoized and a fresh module instance builds a deep-equal DB', () => {
  assert.equal(D.buildDB(), db);
  assert.notEqual(db2, db);
  assert.deepEqual(db2, db);
});

// ---------------------------------------------------------------------------
// Report: every card's OVR and the tier counts
// ---------------------------------------------------------------------------

console.log('\nCard OVR table (members 0-6 in poster order, each with the real position; * = MOM)');
console.log('squad  label   result   ' + [0, 1, 2, 3, 4, 5, 6].map((i) => String(i).padStart(6)).join('') + '   strength');
for (const s of db.squads) {
  const cells = s.cardIds.map((id) => {
    const c = db.byId[id];
    return (c.pos + String(c.ovr) + (c.mom ? '*' : ' ')).padStart(6);
  }).join('');
  console.log(`${s.id.padEnd(6)} ${s.label.padEnd(6)} ${(s.resultText || '-').padEnd(7)}  ${cells}   ${s.strength.toFixed(2)}`);
}
console.log(`\nTuning (data.js): MOM_BONUS +${D.MOM_BONUS} · OVR_ADJUST ${Object.entries(D.OVR_ADJUST)
  .map(([id, v]) => `${db.personById[id].name}(${id}) ${v >= 0 ? '+' : ''}${v}`).join(', ') || 'none'}`);
console.log('Persons (base OVR):');
for (const lab of D.LABS) {
  console.log(`  ${lab.code} ${lab.short.padEnd(8)} ` + db.persons.filter((p) => p.lab === lab.code)
    .map((p) => `${p.name}(${p.pos}) ${p.base}`).join(', '));
}
const tierCounts = Object.fromEntries(D.TIERS.map((t) => [t.id, 0]));
for (const c of db.cards) tierCounts[c.tier] += 1;
console.log('\nTier counts: ' + D.TIERS.map((t) => `${t.name}(${t.id}) ${tierCounts[t.id]}`).join(' · ') + `  = ${db.cards.length}`);
console.log('Draw weights (TIER_WEIGHT): ' + D.TIERS.map((t) => `${t.name} ${D.TIER_WEIGHT[t.id]}`).join(' · '));
const ovrs = db.cards.map((c) => c.ovr);
console.log(`OVR min ${Math.min(...ovrs)} · max ${Math.max(...ovrs)} · mean ${(ovrs.reduce((a, b) => a + b, 0) / ovrs.length).toFixed(2)}`);

console.log(`\ndata.test.js: ${passed} tests passed`);
