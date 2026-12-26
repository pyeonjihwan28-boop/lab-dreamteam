// node tests/sim.test.js - game/sim.js: the 9-match cup simulation (SPEC 3.19, 4.9, 7).
// Engine rules, determinism, every mode and replaced lab, the save-level functions, and the
// balance numbers over many thousand cups (printed at the end).
process.env.TZ = 'Asia/Seoul';

import assert from 'node:assert/strict';
import * as D from '../game/data.js';
import * as L from '../game/logic.js';
import * as S from '../game/sim.js';

const db = D.buildDB();
const tests = [];
const test = (name, fn) => tests.push([name, fn]);

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const LAB_CODES = D.LABS.map((l) => l.code);                 // KH SY KL PP
const day = (y, m, d, h = 10, min = 0) => new Date(y, m - 1, d, h, min);
const clone = (x) => JSON.parse(JSON.stringify(x));
const sum = (a) => a.reduce((x, y) => x + y, 0);
const mean = (a) => (a.length ? sum(a) / a.length : 0);
const pct = (n, d) => `${((100 * n) / (d || 1)).toFixed(1)} %`;
const card = (id) => db.byId[id];
/** rng that makes sim's newSeed() return exactly `seed`. */
const seedRng = (seed) => () => seed / 4294967296;

// 3-2-1 teams (FW, MF, MF, DF, DF, DF, GK)
const TEAM_KH01 = ['KH01-0', 'KH01-1', 'KH01-4', 'KH01-3', 'KH01-5', 'KH01-6', 'KH01-2'];   // one squad: chem 100
const TEAM_MIX = ['KL04-1', 'SY02-0', 'PP04-1', 'SY02-1', 'KH03-5', 'PP02-3', 'KL04-2'];
const TEAM_PP = ['PPB-4', 'PPB-1', 'PPB-2', 'PPB-0', 'PPB-3', 'PPB-5', 'PPB-6'];
// repeats (SPEC 3.6, "동일 카드 여러번 쓸 수 있어"): 이석진 01 twice, 김규승 02 (MOM) twice + 김규승 기본
const TEAM_REPEAT = ['KH01-0', 'KH01-1', 'KH01-1', 'SY02-1', 'SY02-1', 'SYB-1', 'KH01-2'];
const hasRepeat = (ids) => new Set(ids).size < ids.length;
const hasPersonTwice = (ids) => new Set(ids.map((id) => card(id).person)).size < ids.length;

function finishFixed(save, formation, ids, now) {
  L.startDraft(save, formation);
  save.current.slots = ids.slice();
  const r = L.finishDraft(save, now);
  assert.ok(r, 'fixed draft finishes');
  return r;
}

/** Independent table from the 6 group matches (pts, w, d, l, gf, ga, gd). */
function rowsFrom(group) {
  const rows = {};
  for (const m of group) {
    for (const c of m.teams) rows[c] = rows[c] || { played: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0 };
    const [a, b] = m.teams;
    const ga = m.goals[a], gb = m.goals[b];
    rows[a].played += 1; rows[b].played += 1;
    rows[a].gf += ga; rows[a].ga += gb; rows[b].gf += gb; rows[b].ga += ga;
    if (ga > gb) { rows[a].w += 1; rows[b].l += 1; } else if (gb > ga) { rows[b].w += 1; rows[a].l += 1; } else { rows[a].d += 1; rows[b].d += 1; }
  }
  for (const r of Object.values(rows)) { r.gd = r.gf - r.ga; r.pts = 3 * r.w + r.d; }
  return rows;
}

const H2H = { checked: 0 };

/** Every structural rule of a CupResult (SPEC 3.19 / 4.9). */
function checkCup(cup, { mode, replaced = null }) {
  const codes = mode === 'dream' ? LAB_CODES.map((c) => (c === replaced ? 'DT' : c)) : LAB_CODES;
  const code = (lab) => (mode === 'dream' && lab === replaced ? 'DT' : lab);
  assert.equal(cup.mode, mode);
  assert.equal(cup.replaced, mode === 'dream' ? replaced : null);
  assert.deepEqual(Object.keys(cup.teams).sort(), [...codes].sort(), 'the 4 teams taking part');
  for (const c of codes) {
    assert.equal(cup.teams[c].code, c);
    assert.equal(cup.teams[c].players.length, 7);
  }

  // 9 matches in play order with the poster's pairings
  assert.equal(cup.matches.length, 9);
  assert.deepEqual(cup.matches.map((m) => m.no), ['01', '02', '03', '04', '05', '06', '34', '23', 'F']);
  assert.deepEqual(cup.matches.map((m) => m.label), ['01', '02', '03', '04', '05', '06', '3·4위전', '2·3위전', '결승전']);
  assert.deepEqual(cup.matches.map((m) => m.stage), [...Array(6).fill('group'), 'ko', 'ko', 'ko']);
  S.CUP_GROUP.forEach((g, i) => assert.deepEqual(cup.matches[i].teams, g.teams.map(code), `pairing ${g.no}`));

  for (const m of cup.matches) {
    const [a, b] = m.teams;
    assert.notEqual(a, b);
    assert.deepEqual(Object.keys(m.goals).sort(), [a, b].sort());
    const ga = m.goals[a], gb = m.goals[b];
    for (const g of [ga, gb]) assert.ok(Number.isInteger(g) && g >= 0 && g <= 9, `goals ${g}`);
    // scorers: sum to the team goals, in minute order, players of that team
    if (m.real) {
      assert.deepEqual(m.scorers, [], 'real matches list no scorers');
    } else {
      for (const c of [a, b]) {
        const mine = m.scorers.filter((s) => s.team === c);
        assert.equal(mine.length, m.goals[c], `scorers of ${c} in ${m.no}`);
        for (const s of mine) {
          const p = cup.teams[c].players.find((x) => x.id === s.id);
          assert.ok(p, `scorer ${s.id} plays for ${c}`);
          assert.equal(s.name, p.name);
        }
      }
      assert.equal(m.scorers.length, ga + gb);
      for (const s of m.scorers) assert.ok(Number.isInteger(s.minute) && s.minute >= 1 && s.minute <= 30);
      for (let k = 1; k < m.scorers.length; k++) assert.ok(m.scorers[k - 1].minute <= m.scorers[k].minute, 'minute order');
    }
    // winner / PK: PK only on knockout draws
    if (m.stage === 'group') {
      assert.equal(m.pk, null, 'no PK in the group');
      assert.equal(m.winner, ga > gb ? a : gb > ga ? b : null);
    } else {
      assert.equal(m.real, false);
      assert.ok(m.winner === a || m.winner === b, 'a knockout match always has a winner');
      if (ga !== gb) {
        assert.equal(m.pk, null, 'PK only after a draw');
        assert.equal(m.winner, ga > gb ? a : b);
      } else {
        assert.ok(m.pk, 'knockout draw -> 승부차기');
        const pa = m.pk[a], pb = m.pk[b];
        assert.ok(Number.isInteger(pa) && Number.isInteger(pb) && pa >= 0 && pb >= 0 && pa <= 15 && pb <= 15);
        if (pa !== pb) assert.equal(m.winner, pa > pb ? a : b, 'the shootout winner goes through');
        else assert.ok(pa >= 0, 'level after sudden death: coin flip');
      }
    }
    // MOM from the winning team (both teams on equal goals)
    if (m.mom) {
      const p = cup.teams[m.mom.team] && cup.teams[m.mom.team].players.find((x) => x.id === m.mom.id);
      assert.ok(p, `MOM ${m.mom.id} plays for ${m.mom.team}`);
      assert.equal(m.mom.name, p.name);
      if (!m.real && ga !== gb) assert.equal(m.mom.team, ga > gb ? a : b, 'MOM from the winners');
      if (!m.real) assert.ok(m.teams.includes(m.mom.team));
    } else {
      assert.ok(m.real, 'every simulated match has a MOM');
    }
  }

  // table: consistent with the 6 group scores, sorted
  const rows = rowsFrom(cup.matches.slice(0, 6));
  assert.equal(cup.table.length, 4);
  assert.deepEqual(cup.table.map((r) => r.code).sort(), [...codes].sort());
  cup.table.forEach((r, i) => {
    assert.equal(r.rank, i + 1);
    const e = rows[r.code];
    for (const k of ['played', 'w', 'd', 'l', 'gf', 'ga', 'gd', 'pts']) assert.equal(r[k], e[k], `${r.code}.${k}`);
    assert.equal(r.played, 3);
    if (i > 0) {
      const p = cup.table[i - 1];
      const key = (x) => [x.pts, x.gd, x.gf];
      const [x, y] = [key(p), key(r)];
      assert.ok(x[0] > y[0] || (x[0] === y[0] && (x[1] > y[1] || (x[1] === y[1] && x[2] >= y[2]))), 'sorted by pts, gd, gf');
    }
  });
  // head-to-head between exactly two teams level on pts / gd / gf
  for (let i = 0; i < 3; i++) {
    const p = cup.table[i], q = cup.table[i + 1];
    const level = (x, y) => x && y && x.pts === y.pts && x.gd === y.gd && x.gf === y.gf;
    if (!level(p, q) || level(cup.table[i - 1], p) || level(q, cup.table[i + 2])) continue;
    const m = cup.matches.slice(0, 6).find((x) => x.teams.includes(p.code) && x.teams.includes(q.code));
    if (m.winner) {
      assert.equal(m.winner, p.code, 'head-to-head winner ranks first');
      H2H.checked += 1;
    }
  }

  // stepladder: 3·4위전 (3rd v 4th) -> 2·3위전 (2nd v winner) -> 결승전 (1st v winner)
  const [m34, m23, mF] = cup.matches.slice(6);
  const t = cup.table.map((r) => r.code);
  assert.deepEqual(m34.teams, [t[2], t[3]]);
  assert.deepEqual(m23.teams, [t[1], m34.winner]);
  assert.deepEqual(mF.teams, [t[0], m23.winner]);
  const loser = (m) => (m.winner === m.teams[0] ? m.teams[1] : m.teams[0]);
  assert.deepEqual(cup.places, [mF.winner, loser(mF), loser(m23), loser(m34)]);
  assert.deepEqual([...cup.places].sort(), [...codes].sort());
  assert.equal(cup.champion, cup.places[0]);
  assert.equal(cup.dreamPlace, mode === 'dream' ? cup.places.indexOf('DT') + 1 : null);

  // top scorers: per (team, player), summed from the matches, goals desc then name
  const total = sum(cup.matches.map((m) => m.scorers.length));
  assert.equal(sum(cup.scorers.map((s) => s.goals)), total);
  for (const s of cup.scorers) {
    const n = cup.matches.reduce((k, m) => k + m.scorers.filter((g) => g.team === s.team && g.id === s.id).length, 0);
    assert.equal(s.goals, n, `${s.name} (${s.team})`);
  }
  for (let k = 1; k < cup.scorers.length; k++) {
    const p = cup.scorers[k - 1], q = cup.scorers[k];
    assert.ok(p.goals > q.goals || (p.goals === q.goals && p.name <= q.name), 'goals desc, then name');
  }
  return cup;
}

/** Bot-drafted teams through logic.js (the logic test's bot: OVR + chemistry gain). */
function botTeams(n, seed) {
  const rng = D.mulberry32(seed);
  const out = [];
  for (let k = 0; k < n; k++) {
    const save = L.newSave();
    L.startDraft(save, D.FORMATION_IDS[k % D.FORMATION_IDS.length]);
    for (let r = 0; r < 7; r++) {
      const roll = L.spin(save, {}, rng);
      let best = null;
      for (const id of roll.cards) {
        for (const slot of L.openSlotsFor(save, id)) {
          const ids = save.current.slots.slice();
          ids[slot] = id;
          const gain = L.teamStats(save.current.formation, ids).chem - L.teamStats(save.current.formation, save.current.slots).chem;
          const score = card(id).ovr + gain / 10;
          if (!best || score > best.score) best = { id, slot, score };
        }
      }
      assert.deepEqual(L.pick(save, best.id, best.slot).ok, true);
    }
    out.push(L.finishDraft(save, day(2026, 12, 17, 12)));
  }
  return out;
}

const BAL = {};
const PENDING = [];   // cross-module work that is not there yet (printed, not failed)

// ---------------------------------------------------------------------------
// Constants, teams, strength
// ---------------------------------------------------------------------------

test('exported constants match SPEC 3.19 / 4.9', () => {
  assert.deepEqual(S.CUP_GROUP.map((g) => g.no), ['01', '02', '03', '04', '05', '06']);
  assert.deepEqual(S.CUP_GROUP.map((g) => g.teams), [['KH', 'KL'], ['PP', 'SY'], ['SY', 'KH'], ['PP', 'KL'], ['KH', 'PP'], ['KL', 'SY']]);
  // the poster's schedule (data.js) has the same pairings in the same order
  assert.deepEqual(S.CUP_GROUP.map((g) => g.teams), D.MATCHES.map((m) => m.teams));
  assert.deepEqual([...S.CUP_KO], ['3·4위전', '2·3위전', '결승전']);
  assert.deepEqual({ ...S.CUP_PRIZES }, { 1: 250, 2: 150, 3: 100, 4: 60 });
  assert.deepEqual(S.CUP_MODES.map((m) => ({ ...m })), [
    { id: 'rest', name: '남은 경기 예측' }, { id: 'all', name: '9경기 새로' }, { id: 'dream', name: '드림팀 출전' },
  ]);
  assert.ok(Object.isFrozen(S.CUP_GROUP) && Object.isFrozen(S.CUP_PRIZES), 'shared constants are frozen');
  // every round robin pair exactly once
  const pairs = S.CUP_GROUP.map((g) => [...g.teams].sort().join('-')).sort();
  assert.equal(new Set(pairs).size, 6);
});

test('labTeam fields the 7 members with their 기본 card OVR', () => {
  for (const lab of D.LABS) {
    const t = S.labTeam(lab.code, db);
    assert.deepEqual({ code: t.code, name: t.name, short: t.short, mark: t.mark, color: t.color },
      { code: lab.code, name: lab.name, short: lab.short, mark: lab.mark, color: lab.color });
    assert.equal(t.players.length, 7);
    t.players.forEach((p, i) => {
      const c = card(`${lab.code}B-${i}`);
      assert.deepEqual(p, { id: c.id, person: c.person, name: c.name, pos: c.pos, ovr: c.ovr, lab: lab.code });
      assert.equal(p.ovr, db.personById[c.person].base, '기본 OVR = the person base (with OVR_ADJUST)');
      assert.equal(p.name, lab.members[i].name);
      assert.equal(p.pos, lab.members[i].pos);
    });
    // the poster's line-up: 1 GK, 3 DF, 3 FW/MF
    const n = (pos) => t.players.filter((p) => p.pos === pos).length;
    assert.deepEqual([n('GK'), n('DF'), n('MF') + n('FW')], [1, 3, 3], `${lab.code} line-up`);
  }
  // the user's hand-tuned buffs reach the cup teams
  for (const pid of Object.keys(D.OVR_ADJUST || {})) {
    const p = db.personById[pid];
    assert.ok(p, `OVR_ADJUST names a known player (${pid})`);
    assert.equal(S.labTeam(p.lab, db).players[p.idx].ovr, p.base, `${p.name} plays with the tuned OVR`);
  }
  assert.throws(() => S.labTeam('XX', db));
});

test('dreamTeam: 7 cards, OVR + chemBonus (cap 99), code DT, paper badge', () => {
  const t = S.dreamTeam(TEAM_KH01, db, { chemBonus: 3 });
  assert.deepEqual({ code: t.code, name: t.name, short: t.short, mark: t.mark, color: t.color },
    { code: 'DT', name: '드림팀', short: '드림팀', mark: '드림', color: '#ffffff' });
  // every OVR comes from data.js (buildDB: formula + MOM_BONUS + OVR_ADJUST), never a fixed number
  t.players.forEach((p, i) => {
    const c = card(TEAM_KH01[i]);
    assert.deepEqual(p, { id: c.id, person: c.person, name: c.name, pos: c.pos, ovr: Math.min(124, c.ovr + 3), lab: c.lab });
  });
  assert.deepEqual(S.dreamTeam(TEAM_MIX, db).players.map((p) => p.ovr), TEAM_MIX.map((id) => card(id).ovr), 'chemBonus defaults to 0');
  // cap 124 (data.OVR_MAX, 2026-12-20; 99 before): a bonus that takes the first card exactly 2 past it
  assert.equal(D.OVR_MAX, 124);
  const over = 124 - card(TEAM_KH01[0]).ovr + 2;
  const capped = S.dreamTeam(TEAM_KH01, db, { chemBonus: over }).players;
  assert.equal(capped[0].ovr, 124, 'cap 124');
  capped.forEach((p, i) => assert.equal(p.ovr, Math.min(124, card(TEAM_KH01[i]).ovr + over)));
  assert.ok(S.dreamTeam(TEAM_KH01, db, { chemBonus: 80 }).players.every((p) => p.ovr === 124));
  // a broken bonus counts as 0
  for (const bad of [NaN, -2, 'x', null]) {
    assert.deepEqual(S.dreamTeam(TEAM_MIX, db, { chemBonus: bad }).players.map((p) => p.ovr), TEAM_MIX.map((id) => card(id).ovr), `chemBonus ${bad}`);
  }
  assert.throws(() => S.dreamTeam(TEAM_KH01.slice(0, 6), db), '6 cards');
  assert.throws(() => S.dreamTeam([...TEAM_KH01.slice(0, 6), 'XX-1'], db), 'unknown card');
  assert.throws(() => S.dreamTeam([...TEAM_KH01.slice(0, 6), null], db), 'a missing card');
  // repeats are a valid dream team (SPEC 3.6): every slot plays, copies included, each with the bonus
  const rep = S.dreamTeam(TEAM_REPEAT, db, { chemBonus: 2 });
  assert.deepEqual(rep.players.map((p) => p.id), TEAM_REPEAT);
  rep.players.forEach((p, i) => {
    const c = card(TEAM_REPEAT[i]);
    assert.deepEqual(p, { id: c.id, person: c.person, name: c.name, pos: c.pos, ovr: Math.min(124, c.ovr + 2), lab: c.lab });
  });
  assert.notEqual(rep.players[1], rep.players[2], 'two copies are two separate players');
  const twice = S.dreamTeam([...TEAM_KH01.slice(0, 6), 'KHB-0'], db);
  assert.deepEqual(twice.players.filter((p) => p.person === 'KH0').map((p) => p.id), ['KH01-0', 'KHB-0'], '천서준 twice (two editions)');
});

test('strength: weighted means (atk FW3 MF2 DF1 GK0, def GK3 DF2 MF1 FW0)', () => {
  const team = { players: [
    { pos: 'FW', ovr: 90 }, { pos: 'MF', ovr: 80 }, { pos: 'DF', ovr: 70 }, { pos: 'GK', ovr: 60 },
  ] };
  const s = S.strength(team);
  assert.ok(Math.abs(s.atk - (3 * 90 + 2 * 80 + 70) / 6) < 1e-9);
  assert.ok(Math.abs(s.def - (3 * 60 + 2 * 70 + 80) / 6) < 1e-9);
  for (const lab of D.LABS) {
    const st = S.strength(S.labTeam(lab.code, db));
    assert.ok(st.atk >= 70 && st.atk <= 99 && st.def >= 70 && st.def <= 99);
  }
});

test('defaultReplaced: the lab with the most cards, ties -> standings order', () => {
  assert.equal(S.defaultReplaced(TEAM_KH01, db), 'KH');
  assert.equal(S.defaultReplaced(TEAM_PP, db), 'PP');
  // MIX: KL 2, SY 2, PP 2, KH 1 -> SY (rank 2) before KL (3) and PP (4)
  assert.equal(S.defaultReplaced(TEAM_MIX, db), 'SY');
  assert.equal(S.defaultReplaced(['KL04-1', 'PP04-1', 'SY02-1', 'KH03-5', 'PP02-3', 'KL04-2', 'SYB-6'], db), 'SY');
  assert.equal(S.defaultReplaced(['KL04-1', 'PP04-1', 'KL01-0', 'KH03-5', 'PP02-3', 'PPB-6', 'KHB-6'], db), 'PP', 'PP 3 beats KL 2');
  // a card fielded twice is two of the team's cards (SPEC 3.6): PP 3 (PP04-1 twice + PP02-3) beats KL 2;
  // counted once it would tie with KL and lose on standings order
  assert.equal(S.defaultReplaced(['KL04-1', 'PP04-1', 'PP04-1', 'SY02-1', 'KH03-5', 'PP02-3', 'KL04-2'], db), 'PP', 'copies count');
  assert.equal(S.defaultReplaced(TEAM_REPEAT, db), 'KH', 'KH 4 (이석진 twice) beats SY 3 (김규승 three times)');
  const order = D.standings().map((r) => r.code);
  assert.equal(order[0], 'KH');
  assert.equal(S.defaultReplaced([], db), order[0]);
});

// ---------------------------------------------------------------------------
// Engine
// ---------------------------------------------------------------------------

test('simulateCup is deterministic per seed (same inputs + seed -> same cup)', () => {
  for (const args of [{ mode: 'all' }, { mode: 'rest' }, { mode: 'dream', dream: TEAM_MIX, replaced: 'KL', chemBonus: 1 }]) {
    for (const seed of [0, 1, 12345, 4294967295]) {
      const a = S.simulateCup({ ...args, seed }, db);
      const b = S.simulateCup({ ...args, seed }, db);
      assert.deepEqual(a, b);
      assert.deepEqual(clone(a), a, 'plain JSON data');
      assert.equal(a.seed, seed >>> 0);
    }
    const x = S.simulateCup({ ...args, seed: 7 }, db);
    const y = S.simulateCup({ ...args, seed: 8 }, db);
    assert.notDeepEqual(x.matches, y.matches, 'another seed, another cup');
  }
  // dream may also be passed as { ids, chemBonus }
  assert.deepEqual(
    S.simulateCup({ mode: 'dream', dream: { ids: TEAM_MIX, chemBonus: 2 }, replaced: 'PP', seed: 5 }, db),
    S.simulateCup({ mode: 'dream', dream: TEAM_MIX, chemBonus: 2, replaced: 'PP', seed: 5 }, db),
  );
  // the chemistry bonus is part of the input
  const c0 = S.simulateCup({ mode: 'dream', dream: TEAM_MIX, replaced: 'PP', seed: 5 }, db);
  assert.deepEqual(c0.teams.DT.players.map((p) => p.ovr), TEAM_MIX.map((id) => card(id).ovr));
});

test('9 matches, right order and pairings for every mode and every replaced lab', () => {
  let n = 0;
  for (const mode of ['rest', 'all']) for (let seed = 0; seed < 150; seed++) { checkCup(S.simulateCup({ mode, seed }, db), { mode }); n++; }
  for (const replaced of LAB_CODES) {
    for (const ids of [TEAM_KH01, TEAM_MIX, TEAM_PP]) {
      for (let seed = 0; seed < 60; seed++) {
        const cup = S.simulateCup({ mode: 'dream', dream: ids, replaced, seed, chemBonus: L.teamStats('321', ids).chemBonus }, db);
        checkCup(cup, { mode: 'dream', replaced });
        assert.ok(!(replaced in cup.teams), 'the replaced lab is out');
        assert.equal(cup.matches.slice(0, 6).filter((m) => m.teams.includes('DT')).length, 3, 'DT plays 3 group matches');
        n++;
      }
    }
  }
  assert.ok(n >= 1000);
});

test("rest keeps the real 01-04 (score, MOM, no scorers, tagged real); 05, 06 and the knockout are simulated", () => {
  for (let seed = 0; seed < 50; seed++) {
    const cup = S.simulateCup({ mode: 'rest', seed }, db);
    D.MATCHES.forEach((real, i) => {
      const m = cup.matches[i];
      assert.equal(m.real, real.played, `${real.no} real`);
      if (!real.played) return;
      assert.deepEqual(m.goals, real.goals);
      assert.deepEqual(m.scorers, []);
      const p = db.personById[real.mom];
      assert.deepEqual(m.mom, { team: p.lab, id: `${p.lab}B-${p.idx}`, name: p.name });
    });
    assert.deepEqual(cup.matches.slice(0, 4).map((m) => m.real), [true, true, true, true]);
    assert.ok(cup.matches.slice(4).every((m) => !m.real));
    // all / dream never use the real scores
    assert.ok(S.simulateCup({ mode: 'all', seed }, db).matches.every((m) => !m.real));
  }
  // with the real 01-04 fixed, the table can only change through 05 and 06
  const real = D.standings();
  const cup = S.simulateCup({ mode: 'rest', seed: 3 }, db);
  const after4 = rowsFrom(cup.matches.slice(0, 4));
  for (const r of real) assert.equal(after4[r.code].pts, r.pts, `${r.code} points after 04 = poster`);
});

test('standings, places and the stepladder are consistent with the scores; PK only on knockout draws', () => {
  let ko = 0, pkN = 0, coin = 0;
  for (let seed = 0; seed < 2000; seed++) {
    const cup = checkCup(S.simulateCup({ mode: 'all', seed }, db), { mode: 'all' });
    for (const m of cup.matches.slice(6)) {
      ko += 1;
      if (m.pk) { pkN += 1; if (m.pk[m.teams[0]] === m.pk[m.teams[1]]) coin += 1; }
    }
  }
  assert.ok(pkN > 0, 'some knockout matches go to penalties');
  assert.ok(H2H.checked > 0, 'head-to-head tiebreak exercised');
  BAL.pk = { ko, pkN, coin };
});

test('simulateCup throws on invalid input', () => {
  assert.throws(() => S.simulateCup({ mode: 'cup', seed: 1 }, db), /mode/);
  assert.throws(() => S.simulateCup({ mode: 'all' }, db), /seed/);
  assert.throws(() => S.simulateCup({ mode: 'all', seed: NaN }, db), /seed/);
  assert.throws(() => S.simulateCup({ mode: 'dream', replaced: 'KH', seed: 1 }, db), 'dream needs the 7 ids');
  assert.throws(() => S.simulateCup({ mode: 'dream', dream: TEAM_MIX, seed: 1 }, db), /replace/);
  assert.throws(() => S.simulateCup({ mode: 'dream', dream: TEAM_MIX, replaced: 'DT', seed: 1 }, db), /replace/);
  assert.throws(() => S.simulateCup({ mode: 'dream', dream: TEAM_MIX.slice(1), replaced: 'KH', seed: 1 }, db));
  // replaced is ignored outside the dream mode
  assert.deepEqual(S.simulateCup({ mode: 'all', replaced: 'KH', dream: TEAM_MIX, seed: 4 }, db), S.simulateCup({ mode: 'all', seed: 4 }, db));
});

test('dream team players keep playing for their own lab too', () => {
  // 이석진 (KH1) and 김규승 (SY1) in a dream team that replaces PP: both labs still field them
  const ids = ['KH01-0', 'KH01-1', 'SY02-0', 'SY02-1', 'KL04-3', 'KL04-4', 'KL04-2'];
  const cup = S.simulateCup({ mode: 'dream', dream: ids, replaced: 'PP', seed: 11 }, db);
  assert.ok(cup.teams.DT.players.some((p) => p.person === 'SY1'));
  assert.ok(cup.teams.SY.players.some((p) => p.person === 'SY1'));
  checkCup(cup, { mode: 'dream', replaced: 'PP' });
});

test('repeated-card dream teams (SPEC 3.6): valid cups for every lab, deterministic, through cupOfficial / cupPractice', () => {
  const chemBonus = L.teamStats('321', TEAM_REPEAT).chemBonus;
  const t = S.dreamTeam(TEAM_REPEAT, db, { chemBonus });
  // strength counts every slot: the copies weigh like any other player
  const st = S.strength(t);
  const W = (w) => sum(t.players.map((p) => (w[p.pos] || 0) * p.ovr)) / sum(t.players.map((p) => w[p.pos] || 0));
  assert.ok(Math.abs(st.atk - W({ FW: 3, MF: 2, DF: 1, GK: 0 })) < 1e-9);
  assert.ok(Math.abs(st.def - W({ GK: 3, DF: 2, MF: 1, FW: 0 })) < 1e-9);
  let copyGoals = 0, copyMoms = 0;
  for (const replaced of LAB_CODES) {
    for (let seed = 0; seed < 80; seed++) {
      const cup = S.simulateCup({ mode: 'dream', dream: TEAM_REPEAT, replaced, seed, chemBonus }, db);
      checkCup(cup, { mode: 'dream', replaced });
      assert.deepEqual(S.simulateCup({ mode: 'dream', dream: TEAM_REPEAT, replaced, seed, chemBonus }, db), cup, 'deterministic');
      assert.deepEqual(cup.teams.DT.players.map((p) => p.id), TEAM_REPEAT);
      // a card fielded twice is one line of the top scorers (its goals added up), never two
      const dt = cup.scorers.filter((s) => s.team === 'DT');
      assert.equal(new Set(dt.map((s) => s.id)).size, dt.length, 'one scorer line per card');
      copyGoals += sum(dt.filter((s) => s.id === 'KH01-1' || s.id === 'SY02-1').map((s) => s.goals));
      copyMoms += cup.matches.filter((m) => m.mom && m.mom.team === 'DT' && (m.mom.id === 'KH01-1' || m.mom.id === 'SY02-1')).length;
    }
  }
  assert.ok(copyGoals > 0 && copyMoms > 0, `the repeated cards play: ${copyGoals} goals, ${copyMoms} MOM awards`);

  // the same team through logic.js (as the game does): listed (and as the 베스트 VII, practice only),
  // official run pays once, replay = same cup
  const save = L.newSave();
  const r = finishFixed(save, '321', TEAM_REPEAT, day(2026, 12, 18, 9));
  assert.deepEqual(r.ids, TEAM_REPEAT);
  assert.deepEqual(S.finishedTeams(save).map((x) => [x.at, x.ids, x.inHistory]), [[r.at, TEAM_REPEAT, true], [-1, TEAM_REPEAT, false]]);
  const coins = save.coins;
  const first = S.cupOfficial(save, r.at, null, seedRng(4242));
  assert.ok(first && !first.stored);
  checkCup(first.cup, { mode: 'dream', replaced: 'KH' });
  assert.equal(first.cup.replaced, 'KH', 'default lab');
  assert.deepEqual(first.cup, S.simulateCup({ mode: 'dream', dream: TEAM_REPEAT, replaced: 'KH', seed: 4242, chemBonus }, db));
  assert.equal(save.coins, coins + S.CUP_PRIZES[first.cup.dreamPlace]);
  assert.deepEqual(S.cupOfficial(save, r.at, 'PP', seedRng(1)), { cup: first.cup, coins: 0, stored: true });
  assert.equal(save.coins, coins + S.CUP_PRIZES[first.cup.dreamPlace], 'paid once');
  const back = L.migrate(clone(save));
  assert.deepEqual(back, save, 'a reload keeps the team and its cup');
  assert.deepEqual(S.cupOfficial(back, r.at, null, seedRng(2)).cup, first.cup);
  const before = clone(save);
  const practice = S.cupPractice(save, { mode: 'dream', at: r.at, replaced: 'KL' }, seedRng(7));
  checkCup(practice.cup, { mode: 'dream', replaced: 'KL' });
  assert.deepEqual(save, before, 'practice changes nothing');
});

// ---------------------------------------------------------------------------
// Save-level functions
// ---------------------------------------------------------------------------

/**
 * A save with 3 finished drafts of the fixed teams: a (12/15, the lowest rated), b (12/16, the
 * highest: the best team), c (12/17, the middle one: the latest result). The roles follow the
 * ratings from data.js, so they hold whatever the ratings are tuned to.
 */
function threeDrafts() {
  const [lo, mid, hi] = [TEAM_MIX, TEAM_KH01, TEAM_PP]
    .map((ids) => ({ ids, rating: L.teamStats('321', ids).rating }))
    .sort((x, y) => x.rating - y.rating);
  assert.ok(hi.rating > lo.rating, 'fixture teams need different ratings');
  const save = L.newSave();
  const a = finishFixed(save, '321', lo.ids, day(2026, 12, 15, 9, 5));
  const b = finishFixed(save, '321', hi.ids, day(2026, 12, 16, 21, 30));
  const c = finishFixed(save, '321', mid.ids, day(2026, 12, 17, 14, 2));
  return { save, a, b, c };
}

test('finishedTeams: latest result, then best, then the 베스트 VII, then history, deduped by at', () => {
  const { save, a, b, c } = threeDrafts();
  assert.equal(save.best.at, b.at);
  assert.deepEqual(save.bestXI.slots, b.ids, 'the best draft is the 베스트 VII (no swaps yet)');
  let list = S.finishedTeams(save);
  assert.deepEqual(list.map((t) => t.at), [c.at, b.at, -1, a.at]);
  assert.deepEqual(list.map((t) => t.key), [String(c.at), String(b.at), 'bestxi', String(a.at)]);
  assert.deepEqual(list.map((t) => t.label), ['방금 뽑은 팀 · 평점 ' + c.rating, '최고 기록 팀 · 평점 ' + b.rating,
    `베스트 VII · 평점 ${b.rating}`, `12/15 09:05 드래프트 · 평점 ${a.rating}`]);
  assert.deepEqual(list.map((t) => t.rating), [c.rating, b.rating, b.rating, a.rating]);
  assert.deepEqual(list.map((t) => t.bestXI), [false, false, true, false]);
  assert.deepEqual(list[1].ids, b.ids);
  assert.equal(list[1].formation, '321');
  assert.equal(list[1].rating, b.rating);
  assert.ok(list.filter((t) => !t.bestXI).every((t) => t.inHistory && t.cup === null));
  assert.deepEqual([list[2].ids, list[2].formation, list[2].inHistory, list[2].cup], [b.ids, '321', false, null], 'the 베스트 VII: practice only');
  list[0].ids.push('x');
  list[2].ids.push('x');
  assert.equal(S.finishedTeams(save)[0].ids.length, 7, 'returns copies');
  assert.deepEqual(save.bestXI.slots, b.ids, 'the 베스트 VII entry is a copy too');

  // no pending result: best first, the 베스트 VII, then the rest of the history
  L.clearResult(save);
  list = S.finishedTeams(save);
  assert.deepEqual(list.map((t) => t.at), [b.at, -1, c.at, a.at]);
  assert.equal(list[2].label, `12/17 14:02 드래프트 · 평점 ${c.rating}`);

  // a best team that fell out of the history is still listed, as practice only
  save.history = save.history.filter((h) => h.at !== b.at);
  list = S.finishedTeams(save);
  assert.deepEqual(list.map((t) => [t.at, t.inHistory]), [[b.at, false], [-1, false], [c.at, true], [a.at, true]]);

  // latest result that is also the best (and the 베스트 VII)
  const s2 = L.newSave();
  const r = finishFixed(s2, '321', TEAM_MIX, day(2026, 12, 17, 8));
  assert.deepEqual(S.finishedTeams(s2).map((t) => [t.at, t.label]), [[r.at, `방금 뽑은 팀 (최고 기록) · 평점 ${r.rating}`], [-1, `베스트 VII · 평점 ${r.rating}`]]);

  assert.deepEqual(S.finishedTeams(L.newSave()), []);
  assert.deepEqual(S.finishedTeams(null), []);
  assert.deepEqual(S.finishedTeams({ history: [{ at: 1, ids: ['nope'] }], best: 7 }), [], 'invalid entries are skipped');
});

/** A 베스트 VII swap the way the game does it: the card joins the collection, then logic.replaceBestXI. */
function swapBestXI(save, slot, id) {
  // the 도감 is the permanent collection since 2026-12-18 (addCopy); builds before it had a vault
  if (typeof L.addCopy === 'function') L.addCopy(save, id);
  else if (typeof L.addVault === 'function') L.addVault(save, id);
  const r = L.replaceBestXI(save, slot, id);
  assert.ok(r && r.ok, `replaceBestXI(${slot}, ${id}): ${r && r.reason}`);
}

test('베스트 VII in the cup (DEC-0009): at -1 with its swaps and its own chemistry, after last and best; practice only', () => {
  const { save, a, b, c } = threeDrafts();
  // swap cards in until the chemistry bonus moves (each pick: the card of that position that moves
  // the chemistry most, then the higher OVR): the cup must use the 베스트 VII's own bonus, not the draft's
  const f = D.FORMATIONS['321'];
  const bonus0 = L.teamStats('321', b.ids).chemBonus;
  const dir = bonus0 === 0 ? -1 : 1;
  const swapped = b.ids.slice();
  for (const slot of [4, 1, 0, 6, 2, 3, 5]) {
    if (L.teamStats('321', swapped).chemBonus !== bonus0) break;
    const chemWith = (id) => { const t = swapped.slice(); t[slot] = id; return L.teamStats('321', t).chem; };
    const pick = db.cards.filter((x) => x.pos === f.slots[slot].pos && x.id !== swapped[slot])
      .map((x) => ({ id: x.id, ovr: x.ovr, chem: chemWith(x.id) }))
      .sort((x, y) => dir * (x.chem - y.chem) || (y.ovr - x.ovr) || (x.id < y.id ? -1 : 1))[0];
    swapBestXI(save, slot, pick.id);
    swapped[slot] = pick.id;
  }
  const ts = L.teamStats('321', swapped);
  assert.notEqual(ts.chemBonus, bonus0, 'the swaps changed the chemistry bonus');
  assert.deepEqual(save.bestXI.slots, swapped);

  // listed after the latest result and the best team, before the history, with the swapped lineup
  const list = S.finishedTeams(save);
  assert.deepEqual(list.map((t) => t.key), [String(c.at), String(b.at), 'bestxi', String(a.at)]);
  assert.deepEqual(list[2], {
    key: 'bestxi', label: `베스트 VII · 평점 ${ts.rating}`, at: -1, formation: '321', ids: swapped,
    rating: ts.rating, inHistory: false, cup: null, bestXI: true,
  });
  assert.deepEqual(list[1].ids, b.ids, 'the drafted best team keeps its own cards');
  assert.equal(list.filter((t) => t.at === -1).length, 1);

  // practice only: cupOfficial(-1) is null and pays / stores nothing
  const before = clone(save);
  for (const at of [-1, '-1']) assert.equal(S.cupOfficial(save, at, 'KH', seedRng(5)), null, `cupOfficial(${at})`);
  assert.deepEqual(save, before, 'coins, stats, history unchanged');

  // cupPractice at -1 fields exactly the 베스트 VII cards, each + the 베스트 VII's own chemBonus (cap 99)
  const p = S.cupPractice(save, { mode: 'dream', at: -1, replaced: 'KL' }, seedRng(77));
  checkCup(p.cup, { mode: 'dream', replaced: 'KL' });
  assert.deepEqual(p.cup.teams.DT.players.map((x) => x.id), swapped);
  assert.deepEqual(p.cup.teams.DT.players.map((x) => x.ovr), swapped.map((id) => Math.min(124, card(id).ovr + ts.chemBonus)));
  assert.deepEqual(p.cup, S.simulateCup({ mode: 'dream', dream: swapped, replaced: 'KL', seed: 77, chemBonus: ts.chemBonus }, db));
  assert.deepEqual(Object.keys(p), ['cup'], 'no coins');
  assert.equal(S.cupPractice(save, { mode: 'dream', at: '-1' }, seedRng(3)).cup.replaced, S.defaultReplaced(swapped, db), 'default lab');
  assert.deepEqual(save, before, 'practice never changes the save');

  // the drafted best team still has its official run, with its own cards; the 베스트 VII gets no cup
  const o = S.cupOfficial(save, b.at, 'KL', seedRng(77));
  assert.ok(o && !o.stored);
  assert.deepEqual(o.cup.teams.DT.players.map((x) => x.id), b.ids);
  assert.equal(S.finishedTeams(save).find((t) => t.key === 'bestxi').cup, null);
  assert.equal(S.cupOfficial(save, -1, 'KL', seedRng(77)), null);

  // a reload keeps the 베스트 VII and its swaps
  const back = L.migrate(clone(save));
  assert.deepEqual(S.finishedTeams(back).find((t) => t.bestXI), S.finishedTeams(save).find((t) => t.bestXI));

  // present only with a complete 베스트 VII
  const none = clone(save);
  none.bestXI = null;
  assert.ok(!S.finishedTeams(none).some((t) => t.bestXI || t.at === -1), 'no 베스트 VII, no entry');
  assert.equal(S.cupPractice(none, { mode: 'dream', at: -1 }, seedRng(3)), null, 'nothing to play at -1');
  for (const broken of [
    { formation: '321', slots: [...swapped.slice(0, 6), 'XX9-9'], at: 1 },
    { formation: '321', slots: [...swapped.slice(0, 6), null], at: 1 },
    { formation: '321', slots: swapped.slice(0, 6), at: 1 },
    { formation: 'nope', slots: swapped, at: 1 },
    'bestxi',
  ]) {
    const s = clone(save);
    s.bestXI = broken;
    assert.ok(!S.finishedTeams(s).some((t) => t.bestXI || t.at === -1), `broken 베스트 VII ${JSON.stringify(broken)}`);
  }

  // without a best team the 베스트 VII follows the latest result
  const nob = clone(save);
  nob.best = null;
  assert.deepEqual(S.finishedTeams(nob).map((t) => t.key), [String(c.at), 'bestxi', String(b.at), String(a.at)]);

  // at -1 is never a drafted team's: a hand-made history entry with it is not listed and never pays
  const odd = clone(save);
  odd.history.push({ ...clone(odd.history.find((h) => h.at === a.at)), at: -1 });
  assert.deepEqual(S.finishedTeams(odd).filter((t) => t.at === -1).map((t) => t.key), ['bestxi']);
  const coins = odd.coins;
  assert.equal(S.cupOfficial(odd, -1, 'KH', seedRng(5)), null);
  assert.equal(odd.coins, coins);
});

// ---------------------------------------------------------------------------
// 선수 강화 (2026-12-18): the 베스트 VII plays with its stars; drafted teams and the labs never do
// ---------------------------------------------------------------------------

/** Raises `id` to `stars` through logic.enhance with forced successes, adding the copies and coins each step needs. */
function enhanceTo(save, id, stars) {
  while (L.enhLevel(save, id) < stars) {
    const n = L.enhLevel(save, id);
    while (L.copiesOf(save, id) < L.ENH_COPIES[n] + 1) L.addCopy(save, id);
    if (save.coins < L.enhCoins(id, n)) save.coins = L.enhCoins(id, n);
    const r = L.enhance(save, id, () => 0);
    assert.ok(r.ok && r.success, `enhance ${id} ★${n}: ${r.reason || ''}`);
  }
}
/** A card's star bonus recomputed from the exported table (stars × OVR per star of its grade). */
const starBonus = (save, id) => L.enhLevel(save, id) * L.ENH_OVR_BY_TIER[card(id).tier];

test('dreamTeam boosts (선수 강화): each slot + its star bonus after the 99 cap; junk counts as 0; no boosts = as before', () => {
  const plain = S.dreamTeam(TEAM_KH01, db, { chemBonus: 3 });
  assert.deepEqual(S.dreamTeam(TEAM_KH01, db, { chemBonus: 3, boosts: null }), plain);
  assert.deepEqual(S.dreamTeam(TEAM_KH01, db, { chemBonus: 3, boosts: Array(7).fill(0) }), plain);
  const boosts = [25, 0, 8, 10, 25, 5, 15];
  const t = S.dreamTeam(TEAM_KH01, db, { chemBonus: 3, boosts });
  t.players.forEach((p, i) => {
    const c = card(TEAM_KH01[i]);
    assert.deepEqual(p, { id: c.id, person: c.person, name: c.name, pos: c.pos, ovr: Math.min(124, c.ovr + 3 + boosts[i]), lab: c.lab }, 'same shape, the bonus on top');
  });
  // the cap applies to OVR + chemistry only: a 99 card with stars passes 99
  const top = db.cards.filter((c) => c.pos === 'DF').sort((x, y) => y.ovr - x.ovr)[0];
  const ids = [...TEAM_KH01.slice(0, 3), top.id, ...TEAM_KH01.slice(4)];
  assert.equal(S.dreamTeam(ids, db, { chemBonus: 3, boosts: [0, 0, 0, 25, 0, 0, 0] }).players[3].ovr, Math.min(124, top.ovr + 3 + 25));
  // junk boosts count as 0 (whole numbers otherwise)
  const junk = S.dreamTeam(TEAM_KH01, db, { boosts: ['x', -5, NaN, null, 2.6, Infinity, '4'] }).players.map((p) => p.ovr);
  assert.deepEqual(junk, TEAM_KH01.map((id, i) => card(id).ovr + [0, 0, 0, 0, 3, 0, 4][i]));
  assert.deepEqual(S.dreamTeam(TEAM_KH01, db, { boosts: 'x' }).players, S.dreamTeam(TEAM_KH01, db).players);
});

test('선수 강화 in the cup: the 베스트 VII fields its stars (past 99) with its own chemBonus; drafted teams (practice and official) and the labs keep their OVRs', () => {
  const { save, a, b, c } = threeDrafts();
  const ids = L.bestXIView(save).slots;
  // its strongest card to ★5 (past 99), the others 1-3 stars
  const order = [...new Set(ids)].sort((x, y) => (card(y).ovr - card(x).ovr) || (x < y ? -1 : 1));
  order.forEach((id, k) => enhanceTo(save, id, k === 0 ? L.ENH_MAX : 1 + (k % 3)));
  const { chemBonus } = L.teamStats('321', ids);
  const v = L.bestXIView(save);
  assert.equal(v.stats.chemBonus, chemBonus, 'its chemistry is the lineup\'s, as before');
  // finishedTeams: the 베스트 VII's rating is the one with its stars (no 99 cap)
  const bx = S.finishedTeams(save).find((t) => t.bestXI);
  assert.deepEqual([bx.rating, bx.label], [v.stats.rating, `베스트 VII · 평점 ${v.stats.rating}`]);
  assert.ok(bx.rating > L.teamStats('321', ids).rating);
  // cupPractice at -1: every player min(99, OVR + chemBonus) + its star bonus
  const before = clone(save);
  const p = S.cupPractice(save, { mode: 'dream', at: -1, replaced: 'KL' }, seedRng(77));
  checkCup(p.cup, { mode: 'dream', replaced: 'KL' });
  const want = ids.map((id) => Math.min(124, card(id).ovr + chemBonus + starBonus(save, id)));
  assert.deepEqual(p.cup.teams.DT.players.map((x) => x.ovr), want);
  assert.ok(want.some((x) => x > 99), `a player past 99: ${want}`);
  const boosts = ids.map((id) => starBonus(save, id));
  assert.deepEqual(p.cup, S.simulateCup({ mode: 'dream', dream: { ids, chemBonus, boosts }, replaced: 'KL', seed: 77 }, db));
  assert.deepEqual(p.cup, S.simulateCup({ mode: 'dream', dream: ids, replaced: 'KL', seed: 77, chemBonus, boosts }, db));
  for (const code of ['KH', 'SY', 'PP']) assert.deepEqual(p.cup.teams[code], S.labTeam(code, db), `${code} as always`);
  const st = S.strength(p.cup.teams.DT);
  assert.ok(Number.isFinite(st.atk) && Number.isFinite(st.def) && Math.max(st.atk, st.def) > 0);
  assert.deepEqual(save, before, 'practice never changes the save');
  // drafted teams keep their base OVRs even though their cards now have stars
  for (const t of [a, b, c]) {
    const cb = L.teamStats('321', t.ids).chemBonus;
    const d = S.cupPractice(save, { mode: 'dream', at: t.at, replaced: 'KL' }, seedRng(78));
    assert.deepEqual(d.cup.teams.DT.players.map((x) => x.ovr), t.ids.map((id) => Math.min(124, card(id).ovr + cb)));
    assert.deepEqual(d.cup, S.simulateCup({ mode: 'dream', dream: t.ids, replaced: 'KL', seed: 78, chemBonus: cb }, db));
  }
  assert.ok(a.ids.concat(b.ids, c.ids).some((id) => L.enhLevel(save, id) > 0), 'the drafted teams hold starred cards');
  const o = S.cupOfficial(save, b.at, 'SY', seedRng(79));
  assert.ok(o && !o.stored);
  const ob = L.teamStats('321', b.ids).chemBonus;
  assert.deepEqual(o.cup.teams.DT.players.map((x) => x.ovr), b.ids.map((id) => Math.min(124, card(id).ovr + ob)), 'an official run has no stars');
  assert.deepEqual(S.cupOfficial(save, b.at, 'SY', seedRng(80)).cup, o.cup, 'and replays the same');
  // a reload keeps it all
  const back = L.migrate(clone(save));
  assert.deepEqual(S.cupPractice(back, { mode: 'dream', at: -1, replaced: 'KL' }, seedRng(77)).cup, p.cup);
});

test('선수 강화 balance: a 베스트 VII with every card at ★5 (OVRs past 99) plays valid cups and wins more than without stars', () => {
  // the best card of every position of the formation (from data.js), swapped into a 베스트 VII
  const save = L.newSave();
  finishFixed(save, '321', TEAM_MIX, day(2026, 12, 18, 9));
  const f = D.FORMATIONS['321'];
  const topOf = (pos) => db.cards.filter((x) => x.pos === pos).sort((x, y) => (y.ovr - x.ovr) || (x.id < y.id ? -1 : 1))[0].id;
  f.slots.forEach((sl, i) => swapBestXI(save, i, topOf(sl.pos)));
  const ids = L.bestXIView(save).slots;
  const plainSave = clone(save);
  for (const id of new Set(ids)) enhanceTo(save, id, L.ENH_MAX);
  const ovrs = ids.map((id) => L.enhancedOvr(save, id));
  assert.ok(ovrs.every((x) => x > 99), `every 베스트 VII card past 99 at ★5: ${ovrs}`);
  const SEEDS = 400;
  const wins = { stars: 0, plain: 0 };
  const margin = { stars: 0, plain: 0 };   // the dream team's goals for minus against, over all its matches
  let goals = 0, sides = 0;
  for (let seed = 0; seed < SEEDS; seed++) {
    for (const [key, sv] of [['stars', save], ['plain', plainSave]]) {
      const cup = S.cupPractice(sv, { mode: 'dream', at: -1, replaced: 'KH' }, seedRng(seed)).cup;
      if (seed < 40) checkCup(cup, { mode: 'dream', replaced: 'KH' });
      if (cup.dreamPlace === 1) wins[key] += 1;
      for (const m of cup.matches) {
        if (!m.teams.includes('DT')) continue;
        const other = m.teams.find((code) => code !== 'DT');
        margin[key] += m.goals.DT - m.goals[other];
      }
      if (key === 'stars') {
        for (const m of cup.matches) {
          for (const code of m.teams) assert.ok(Number.isInteger(m.goals[code]) && m.goals[code] >= 0 && m.goals[code] <= 9, `goals ${m.goals[code]}`);
          goals += m.goals[m.teams[0]] + m.goals[m.teams[1]];
          sides += 2;
        }
      }
    }
  }
  // Since 2026-12-20 a score follows the teams' strength with at most a goal of luck a side ("경기 별 기복이 거의
  // 없게"), so the best cards of every position win every cup even without stars. Stars still show: never fewer
  // titles, and clearly bigger wins.
  assert.ok(wins.stars >= wins.plain, `stars never cost titles: ${wins.stars} vs ${wins.plain} titles in ${SEEDS} cups`);
  assert.ok(margin.stars > margin.plain * 1.2, `stars matter: goal margin ${margin.stars} vs ${margin.plain} in ${SEEDS} cups`);
  BAL.enh = { SEEDS, wins, gpm: goals / sides, rating: L.bestXIView(save).stats.rating, plain: L.bestXIView(plainSave).stats.rating };
});

test('cupOfficial: the first run pays once and is stored; reopening replays the same cup; null for an unknown at', () => {
  const { save, b, c } = threeDrafts();
  const chemBonus = L.teamStats('321', b.ids).chemBonus;
  assert.equal(chemBonus, b.chemBonus);
  // a winning seed for the best team (b) replacing SY, and a second seed for the later runs: one where b does not
  // win when there is one. Since 2026-12-20 ("경기 별 기복이 거의 없게") a team this strong may win every cup, and
  // then any other seed serves: the later runs only need a seed that differs from the stored one.
  let win = null, lose = null;
  for (let seed = 1; (win === null || lose === null) && seed < 300; seed++) {
    const cup = S.simulateCup({ mode: 'dream', dream: b.ids, replaced: 'SY', seed, chemBonus }, db);
    if (cup.dreamPlace === 1 && win === null) win = seed;
    if (cup.dreamPlace > 1 && lose === null) lose = seed;
  }
  assert.ok(win !== null, 'the best fixture team wins a cup');
  if (lose === null) lose = win + 1;

  // unknown at -> null, nothing changes
  const before = clone(save);
  assert.equal(S.cupOfficial(save, 12345, 'KH', seedRng(win)), null);
  assert.equal(S.cupOfficial(save, 'nope', 'KH', seedRng(win)), null);
  assert.deepEqual(save, before);

  // first run for the best team (b): official, paid, stored on history and best.
  // An older save has no stats.cups / cupWins: they are created on demand.
  delete save.stats.cups;
  delete save.stats.cupWins;
  const coins0 = save.coins, earned0 = save.stats.coinsEarned;
  const r1 = S.cupOfficial(save, b.at, 'SY', seedRng(win));
  assert.equal(r1.stored, false);
  assert.equal(r1.cup.seed, win);
  assert.equal(r1.cup.replaced, 'SY');
  assert.equal(r1.cup.dreamPlace, 1);
  assert.equal(r1.coins, S.CUP_PRIZES[1]);
  assert.deepEqual(r1.cup, S.simulateCup({ mode: 'dream', dream: b.ids, replaced: 'SY', seed: win, chemBonus }, db), 'uses the team chemBonus');
  assert.deepEqual(r1.cup.teams.DT.players.map((p) => p.ovr), b.ids.map((id) => Math.min(124, card(id).ovr + chemBonus)));
  assert.equal(save.coins, coins0 + 250);
  assert.equal(save.stats.coinsEarned, earned0 + 250);
  assert.equal(save.stats.cups, 1);
  assert.equal(save.stats.cupWins, 1);
  const h = save.history.find((x) => x.at === b.at);
  assert.deepEqual(h.cup, { seed: win, replaced: 'SY', place: 1 });
  assert.deepEqual(save.best.cup, { seed: win, replaced: 'SY', place: 1 }, 'best has the same at');
  assert.notEqual(save.best.cup, h.cup, 'separate objects');
  assert.equal(save.history.filter((x) => x.cup).length, 1, 'only that entry');
  assert.ok(S.finishedTeams(save).find((t) => t.at === b.at).cup);

  // reopening (string at, another lab, another rng): same stored cup, no coins, no changes
  const snap = clone(save);
  const r2 = S.cupOfficial(save, String(b.at), 'PP', seedRng(lose));
  assert.deepEqual(r2, { cup: r1.cup, coins: 0, stored: true });
  assert.deepEqual(save, snap);
  // ... also after a JSON round trip of the save (reload)
  const reloaded = clone(save);
  assert.deepEqual(S.cupOfficial(reloaded, b.at, null, Math.random).cup, r1.cup);

  // the latest draft (c): another official run, invalid lab -> default lab; best untouched
  const r3 = S.cupOfficial(save, c.at, 'XX', seedRng(lose));
  const labC = S.defaultReplaced(c.ids, db);
  assert.equal(r3.cup.replaced, labC);
  assert.equal(r3.stored, false);
  assert.equal(r3.coins, S.CUP_PRIZES[r3.cup.dreamPlace]);
  assert.equal(save.coins, snap.coins + r3.coins);
  assert.equal(save.stats.coinsEarned, snap.stats.coinsEarned + r3.coins);
  assert.equal(save.stats.cups, 2);
  assert.equal(save.stats.cupWins, r3.cup.dreamPlace === 1 ? 2 : 1);
  assert.deepEqual(save.history.find((x) => x.at === c.at).cup, { seed: lose, replaced: labC, place: r3.cup.dreamPlace });
  assert.deepEqual(save.best.cup, { seed: win, replaced: 'SY', place: 1 }, 'another team: best keeps its own cup');
  assert.deepEqual(save.lastResult.cup, undefined, 'lastResult carries no cup');

  // a team that is not in the history (best only): no official run
  save.history = save.history.filter((x) => x.at !== b.at);
  assert.equal(S.cupOfficial(save, b.at, 'SY', seedRng(win)), null);
});

test('cupOfficial on a fresh save made by logic.js (as the e2e does)', () => {
  const save = L.newSave();
  const rng = D.mulberry32(99);
  L.startDraft(save, '321');
  while (save.current) {
    const roll = L.spin(save, {}, rng);
    const id = roll.cards.find((x) => L.openSlotsFor(save, x).length);
    const res = L.pick(save, id, L.openSlotsFor(save, id)[0]);
    if (res.complete) L.finishDraft(save, day(2026, 12, 17, 20));
  }
  const at = save.lastResult.at;
  const coins = save.coins;
  const r = S.cupOfficial(save, at, null, D.mulberry32(5));
  assert.ok(r && !r.stored);
  assert.equal(r.cup.replaced, S.defaultReplaced(save.lastResult.ids, db));
  assert.equal(save.coins, coins + S.CUP_PRIZES[r.cup.dreamPlace]);
  assert.deepEqual(S.cupOfficial(save, at, null, D.mulberry32(6)).cup, r.cup);
  assert.equal(save.coins, coins + S.CUP_PRIZES[r.cup.dreamPlace], 'paid once');
  assert.equal(save.stats.cups, 1);
  // migrate today keeps the save valid (the logic agent adds cup / cups / cupWins to the schema)
  assert.ok(L.migrate(clone(save)));
});

test('reload: logic.migrate keeps the official cup, so it never pays twice', () => {
  const save = L.newSave();
  const r = finishFixed(save, '321', TEAM_MIX, day(2026, 12, 17, 21));
  const first = S.cupOfficial(save, r.at, 'KL', D.mulberry32(8));
  assert.ok(first && !first.stored);
  const reloaded = L.migrate(clone(save));
  // SPEC 4.4: logic.js owns the save schema (stats.cups / cupWins, history[].cup, best.cup).
  if (!Object.prototype.hasOwnProperty.call(L.newSave().stats, 'cups')) {
    PENDING.push('logic.js: newSave()/migrate() have no stats.cups / cupWins and drop history[].cup / best.cup (SPEC 4.4) - '
      + `until they do, a reload forgets the official cup and it pays again (now: ${S.cupOfficial(clone(reloaded), r.at, 'KL', D.mulberry32(9)).stored ? 'replays' : 'pays again'})`);
    return;
  }
  assert.deepEqual(reloaded.history[0].cup, save.history[0].cup, 'history[].cup survives migrate');
  assert.deepEqual(reloaded.best.cup, save.best.cup, 'best.cup survives migrate');
  assert.equal(reloaded.stats.cups, save.stats.cups);
  assert.equal(reloaded.stats.cupWins, save.stats.cupWins);
  const again = S.cupOfficial(reloaded, r.at, 'SY', D.mulberry32(9));
  assert.deepEqual(again, { cup: first.cup, coins: 0, stored: true }, 'after a reload: the same cup, no coins');
});

test('cupPractice: new seed every time, nothing stored, no coins', () => {
  const { save, a, b } = threeDrafts();
  const before = clone(save);
  for (const mode of ['rest', 'all']) {
    const x = S.cupPractice(save, { mode }, seedRng(1));
    const y = S.cupPractice(save, { mode }, seedRng(2));
    assert.equal(x.cup.seed, 1);
    assert.equal(y.cup.seed, 2);
    checkCup(x.cup, { mode });
    assert.notDeepEqual(x.cup.matches, y.cup.matches);
    assert.deepEqual(Object.keys(x), ['cup']);
  }
  const d = S.cupPractice(save, { mode: 'dream', at: a.at, replaced: 'KL' }, seedRng(77));
  checkCup(d.cup, { mode: 'dream', replaced: 'KL' });
  assert.deepEqual(d.cup, S.simulateCup({ mode: 'dream', dream: a.ids, replaced: 'KL', seed: 77, chemBonus: L.teamStats('321', a.ids).chemBonus }, db));
  assert.equal(S.cupPractice(save, { mode: 'dream', at: String(b.at) }, seedRng(3)).cup.replaced, S.defaultReplaced(b.ids, db), 'default lab');
  assert.equal(S.cupPractice(save, { mode: 'dream', at: b.at, replaced: 'XX' }, seedRng(3)).cup.replaced, S.defaultReplaced(b.ids, db), 'unknown lab -> default');
  assert.deepEqual(save, before, 'practice never changes the save');
  // a stored official cup does not change practice runs of the same team
  S.cupOfficial(save, b.at, 'SY', seedRng(9));
  const after = clone(save);
  const p = S.cupPractice(save, { mode: 'dream', at: b.at, replaced: 'SY' }, seedRng(10));
  assert.equal(p.cup.seed, 10);
  assert.deepEqual(save, after);
  // a best team no longer in the history can still practise
  save.history = save.history.filter((x) => x.at !== b.at);
  assert.ok(S.cupPractice(save, { mode: 'dream', at: b.at }, seedRng(4)).cup);
  // unknown things -> null
  assert.equal(S.cupPractice(save, { mode: 'dream', at: 42 }, seedRng(4)), null);
  assert.equal(S.cupPractice(save, { mode: 'final' }, seedRng(4)), null);
  assert.equal(S.cupPractice(save, {}, seedRng(4)), null);
});

// ---------------------------------------------------------------------------
// Share text (pillar P5: "결과 복사" on the cup screen)
// ---------------------------------------------------------------------------

const PLACE_WORD = { 1: '우승', 2: '준우승', 3: '3위', 4: '4위' };
const BRAND = '[연구실 드림팀] 9경기 시뮬레이션 · ';

/** The 5 lines of a cup share text, checked against the cup itself. Returns the lines. */
function shareLines(text, cup, dtName) {
  const nm = (code) => (code === 'DT' ? dtName : D.LAB[code].short);
  assert.equal(typeof text, 'string');
  assert.ok(!/undefined|NaN|\[object|null|<|>/.test(text), `plain text, nothing broken: ${text}`);
  const lines = text.split('\n');
  assert.equal(lines.length, 5, text);
  assert.ok(lines[0].startsWith(BRAND), lines[0]);
  // the final places 1-4
  assert.equal(lines[1], `최종 순위 ${cup.places.map((code, i) => `${i + 1}위 ${nm(code)}`).join(' · ')}`);
  // the final's score, champion first, with the PK note when there was a shootout, then its MOM
  const F = cup.matches[8];
  const champ = cup.champion;
  const opp = F.teams.find((x) => x !== champ);
  assert.ok(lines[2].startsWith(`결승전 ${nm(champ)} ${F.goals[champ]}:${F.goals[opp]}`), lines[2]);
  assert.ok(lines[2].includes(` ${nm(opp)}`), lines[2]);
  assert.equal(lines[2].includes('(PK '), !!F.pk, lines[2]);
  if (F.pk) assert.ok(lines[2].includes(`(PK ${F.pk[champ]}:${F.pk[opp]}`), lines[2]);
  if (F.mom) assert.ok(lines[2].endsWith(` · MOM ${F.mom.name}`), lines[2]);
  // the simulation's top scorer(s)
  if (cup.scorers.length) {
    const top = cup.scorers.filter((s) => s.goals === cup.scorers[0].goals);
    assert.ok(lines[3].includes(`득점 1위 ${top[0].name} (${nm(top[0].team)})`) && lines[3].includes(` ${top[0].goals}골`), lines[3]);
    assert.equal(lines[3].startsWith('공동 '), top.length > 1, lines[3]);
    assert.equal(lines[3].endsWith(' · 시뮬레이션 경기만'), cup.mode === 'rest', lines[3]);
  } else {
    assert.equal(lines[3], '득점 순위: 골 없음');
  }
  assert.equal(lines[4], '/// LAB FOOTBALL CUP');
  return lines;
}

test('cupShareText: plain text for 남은 경기 예측 / 9경기 새로 / 드림팀 (공식, 연습, 다시 보기) and the 베스트 VII', () => {
  const short = (code) => D.LAB[code].short;
  let pkFinals = 0, ties = 0, example = null;
  for (let seed = 0; seed < 240; seed++) {
    // real-lab modes: the mode name and the champion; no 공식 / 연습 tag, whatever info says
    for (const mode of ['rest', 'all']) {
      const cup = S.simulateCup({ mode, seed }, db);
      const name = mode === 'rest' ? '남은 경기 예측' : '9경기 새로';
      for (const info of [undefined, null, {}, { kind: 'official' }, { kind: 'replay' }, { bestXI: true }]) {
        const lines = shareLines(S.cupShareText(cup, info), cup, '드림팀');
        assert.equal(lines[0], `${BRAND}${name} · ${short(cup.champion)} 우승`);
      }
      if (cup.matches[8].pk) pkFinals += 1;
    }
    // dream mode: place, the lab it replaced, and 공식 기록 / 연습 경기 as it applies
    const replaced = LAB_CODES[seed % 4];
    const chemBonus = L.teamStats('321', TEAM_MIX).chemBonus;
    const cup = S.simulateCup({ mode: 'dream', dream: TEAM_MIX, replaced, seed, chemBonus }, db);
    const place = cup.dreamPlace;
    const head = (who, kind) => `${BRAND}${who} ${PLACE_WORD[place]} (${short(replaced)} 자리) · ${kind}`;
    assert.equal(shareLines(S.cupShareText(cup, { kind: 'official' }), cup, '드림팀')[0], head('드림팀', '공식 기록'));
    assert.equal(shareLines(S.cupShareText(cup, { kind: 'replay', record: { seed, replaced, place } }), cup, '드림팀')[0], head('드림팀', '공식 기록'));
    // a replay that no longer matches its stored place (the ratings changed since) says so
    assert.equal(shareLines(S.cupShareText(cup, { kind: 'replay', record: { place: place === 1 ? 2 : 1 } }), cup, '드림팀')[0], head('드림팀', '공식 기록 다시 보기'));
    for (const info of [{ kind: 'practice' }, {}, undefined, null, { kind: 'bogus' }]) {
      assert.equal(shareLines(S.cupShareText(cup, info), cup, '드림팀')[0], head('드림팀', '연습 경기'), JSON.stringify(info));
    }
    // the 베스트 VII: named so on every line, always a practice run
    for (const kind of ['practice', 'official', 'replay']) {
      const lines = shareLines(S.cupShareText(cup, { kind, bestXI: true, record: { place } }), cup, '베스트 VII');
      assert.equal(lines[0], head('베스트 VII', '연습 경기'));
      assert.ok(!lines.join('\n').slice(BRAND.length).includes('드림팀'), `the 베스트 VII is never called 드림팀: ${lines.join(' / ')}`);
    }
    if (cup.scorers.length > 1 && cup.scorers[0].goals === cup.scorers[1].goals) ties += 1;
    if (!example && replaced === 'KH' && place === 1) example = cup;
  }
  assert.ok(pkFinals > 0, 'a final decided on penalties');
  assert.ok(ties > 0, 'tied top scorers');
  // the coordinator's example line
  assert.ok(example, 'a seed where the dream team wins in place of 강승환·현지우');
  assert.equal(S.cupShareText(example, { kind: 'official' }).split('\n')[0],
    '[연구실 드림팀] 9경기 시뮬레이션 · 드림팀 우승 (강승환·현지우 자리) · 공식 기록');

  // the shootout after sudden death that a coin flip decided, and many tied top scorers
  const base = S.simulateCup({ mode: 'all', seed: 3 }, db);
  const flip = clone(base);
  const [fa, fb] = flip.matches[8].teams;
  flip.matches[8].goals = { [fa]: 1, [fb]: 1 };
  flip.matches[8].pk = { [fa]: 5, [fb]: 5 };
  assert.ok(S.cupShareText(flip).split('\n')[2].includes(`1:1 (PK 5:5, 동전 던지기) `));
  const many = clone(base);
  const t0 = many.places[0];
  many.scorers = ['가', '나', '다', '라', '마'].map((name, i) => ({ id: `${t0}B-${i}`, name, team: t0, goals: 2 }));
  assert.equal(S.cupShareText(many).split('\n')[3], `공동 득점 1위 가 (${short(t0)}) · 나 (${short(t0)}) · 다 (${short(t0)}) 외 2명 2골`);
  const quiet = clone(base);
  quiet.scorers = [];
  assert.equal(S.cupShareText(quiet).split('\n')[3], '득점 순위: 골 없음');

  // not a cup -> '' (never a broken text)
  const dream = S.simulateCup({ mode: 'dream', dream: TEAM_MIX, replaced: 'SY', seed: 9 }, db);
  const broken = [
    null, undefined, 7, 'cup', [], {}, { mode: 'all' },
    { ...base, mode: 'final' },
    { ...base, matches: base.matches.slice(0, 8) },
    { ...base, places: base.places.slice(0, 3) },
    { ...base, places: [base.places[0], base.places[0], base.places[2], base.places[3]] },
    { ...base, champion: base.places[1] },
    { ...base, teams: null },
    { ...dream, replaced: null },
    { ...dream, replaced: 'DT' },
  ];
  for (const bad of broken) assert.equal(S.cupShareText(bad, { kind: 'official' }), '', JSON.stringify(bad && bad.mode));
  const noGoals = clone(base);
  delete noGoals.matches[8].goals;
  assert.equal(S.cupShareText(noGoals), '');
});

// ---------------------------------------------------------------------------
// Balance (>= 5,000 cups each): goals per team per match, dream team title share, lab shares
// ---------------------------------------------------------------------------

test('balance: goals per team per match 1.8-2.8; a typical dream team (rating 82-86) wins 35-65 %', () => {
  const pool = botTeams(1500, 2026);
  const typical = pool.filter((t) => t.rating >= 82 && t.rating <= 86);
  assert.ok(typical.length >= 100, `${typical.length} typical teams`);
  // the bot drafts through logic.js, so the pool has repeated cards / players like real play (SPEC 3.6)
  const rep = { pool: pool.filter((t) => hasRepeat(t.ids)).length, poolPerson: pool.filter((t) => hasPersonTwice(t.ids)).length };
  rep.typical = typical.filter((t) => hasRepeat(t.ids)).length;
  assert.ok(rep.pool > 0 && rep.typical > 0, `repeated-card teams in the pool (${rep.pool}) and in the 82-86 band (${rep.typical})`);
  const split = { rep: { n: 0, w: 0 }, plain: { n: 0, w: 0 } };
  const CUPS = 6000;
  const byRating = {};
  const places = [0, 0, 0, 0, 0];
  const reps = {};
  let wins = 0, goals = 0, sides = 0, draws = 0, played = 0;
  for (let i = 0; i < CUPS; i++) {
    const t = typical[i % typical.length];
    const replaced = S.defaultReplaced(t.ids, db);
    reps[replaced] = (reps[replaced] || 0) + 1;
    const cup = S.simulateCup({ mode: 'dream', dream: t.ids, replaced, seed: 100000 + i, chemBonus: t.chemBonus }, db);
    const sp = split[hasRepeat(t.ids) ? 'rep' : 'plain'];
    sp.n += 1;
    if (cup.dreamPlace === 1) sp.w += 1;
    if (cup.dreamPlace === 1) wins += 1;
    places[cup.dreamPlace] += 1;
    const r = (byRating[t.rating] = byRating[t.rating] || { n: 0, w: 0 });
    r.n += 1;
    if (cup.dreamPlace === 1) r.w += 1;
    for (const m of cup.matches) {
      goals += m.goals[m.teams[0]] + m.goals[m.teams[1]];
      sides += 2;
      played += 1;
      if (m.goals[m.teams[0]] === m.goals[m.teams[1]]) draws += 1;
    }
  }
  const share = wins / CUPS;
  BAL.dream = { CUPS, share, byRating, places, reps, gpm: goals / sides, draws: draws / played, pool, typical: typical.length, rep, split };
  const HINT = 'retune GOAL_SCALE (lower: ratings matter more, more goals) / GOAL_BASE (goals) in game/sim.js';
  assert.ok(share >= 0.35 && share <= 0.65, `typical dream team wins ${pct(wins, CUPS)} (aim 35-65 %): ${HINT}`);
  assert.ok(goals / sides >= 1.8 && goals / sides <= 2.8, `dream cups: ${(goals / sides).toFixed(2)} goals per team per match (aim 1.8-2.8): ${HINT}`);
  // better teams win more often (lowest vs highest rating of the band with enough cups)
  const rs = Object.keys(byRating).map(Number).filter((r) => byRating[r].n >= 150).sort((x, y) => x - y);
  assert.ok(rs.length >= 2, 'ratings spread inside the 82-86 band');
  const lo = byRating[rs[0]], hi = byRating[rs[rs.length - 1]];
  assert.ok(hi.w / hi.n > lo.w / lo.n, `rating ${rs[rs.length - 1]} wins more cups than ${rs[0]}`);

  BAL.labs = {};
  const byPos = { FW: 0, MF: 0, DF: 0, GK: 0 };
  for (const mode of ['all', 'rest']) {
    const champ = Object.fromEntries(LAB_CODES.map((c) => [c, 0]));
    let g = 0, s = 0;
    for (let seed = 0; seed < 5000; seed++) {
      const cup = S.simulateCup({ mode, seed }, db);
      champ[cup.champion] += 1;
      for (const m of cup.matches) {
        if (m.real) continue;
        g += m.goals[m.teams[0]] + m.goals[m.teams[1]];
        s += 2;
        for (const x of m.scorers) byPos[cup.teams[x.team].players.find((p) => p.id === x.id).pos] += 1;
      }
    }
    BAL.labs[mode] = { champ, gpm: g / s };
    assert.ok(g / s >= 1.8 && g / s <= 2.8, `${mode}: ${(g / s).toFixed(2)} goals per team per match (aim 1.8-2.8): ${HINT}`);
    assert.ok(Object.values(champ).every((n) => n > 0), `${mode}: every lab can win`);
  }
  // the labs keep the order of their strength from data.js (not a fixed lab): the strongest lab
  // (atk + def) wins more cups than the weakest
  const power = Object.fromEntries(LAB_CODES.map((c) => {
    const st = S.strength(S.labTeam(c, db));
    return [c, st.atk + st.def];
  }));
  const order = [...LAB_CODES].sort((x, y) => power[y] - power[x]);
  BAL.power = { power, order };
  assert.ok(BAL.labs.all.champ[order[0]] > BAL.labs.all.champ[order[3]], 'the strongest lab wins more cups than the weakest');
  // scorers by position: forwards score most, keepers almost never (posW FW 6, MF 3, DF 1, GK 0.05)
  const goalsAll = sum(Object.values(byPos));
  BAL.byPos = { byPos, goalsAll };
  assert.ok(byPos.FW > byPos.DF && byPos.MF > byPos.DF, 'FW and MF outscore DF');
  assert.ok(byPos.GK / goalsAll < 0.02, 'keepers rarely score');
});

// ---------------------------------------------------------------------------
// Runner + report
// ---------------------------------------------------------------------------

let failed = 0;
for (const [name, fn] of tests) {
  try {
    await fn();
    console.log(`ok   ${name}`);
  } catch (e) {
    failed += 1;
    console.error(`FAIL ${name}\n${e && e.stack ? e.stack : e}`);
  }
}

const labName = (c) => (c === 'DT' ? '드림팀' : D.LAB[c].short);
if (BAL.dream) {
  const d = BAL.dream;
  const ratings = d.pool.map((t) => t.rating).sort((x, y) => x - y);
  console.log(`\nDream team cups: ${d.CUPS} (bot-drafted teams rated 82-86: ${d.typical} of ${d.pool.length}, pool median rating ${ratings[ratings.length >> 1]}; default lab replaced)`);
  console.log(`  title share ${pct(d.share * d.CUPS, d.CUPS)} (aim 35-65 %) · places 1/2/3/4: ${d.places.slice(1).map((n) => pct(n, d.CUPS)).join(' / ')}`);
  console.log(`  by rating: ${Object.keys(d.byRating).sort().map((r) => `${r}: ${pct(d.byRating[r].w, d.byRating[r].n)} (n=${d.byRating[r].n})`).join(' · ')}`);
  console.log(`  replaced lab: ${Object.entries(d.reps).map(([c, n]) => `${labName(c)} ${pct(n, d.CUPS)}`).join(' · ')}`);
  console.log(`  goals per team per match ${d.gpm.toFixed(2)} (target 1.8-2.8) · draws ${pct(d.draws * 100, 100)}`);
  const { rep, split } = d;
  console.log(`  repeats (SPEC 3.6): ${pct(rep.pool, d.pool.length)} of the pool has the same card twice, ${pct(rep.poolPerson, d.pool.length)} a player twice;`
    + ` ${rep.typical} of the ${d.typical} typical teams have a card twice`);
  console.log(`  title share, typical teams with a card twice ${pct(split.rep.w, split.rep.n)} (${split.rep.n} cups) · without ${pct(split.plain.w, split.plain.n)} (${split.plain.n} cups)`);
}
if (BAL.labs) {
  for (const mode of ['all', 'rest']) {
    const { champ, gpm } = BAL.labs[mode];
    console.log(`Real-lab cups, mode ${mode} (5000): champion ${LAB_CODES.map((c) => `${labName(c)} ${pct(champ[c], 5000)}`).join(' · ')} · goals per team per match ${gpm.toFixed(2)}`);
  }
}
if (BAL.power) {
  console.log(`Lab strength (atk + def, 기본 OVRs from data.js): ${BAL.power.order.map((c) => `${labName(c)} ${BAL.power.power[c].toFixed(1)}`).join(' > ')}`);
}
if (BAL.byPos) {
  const { byPos, goalsAll } = BAL.byPos;
  console.log(`Goals by position (real-lab cups): ${Object.keys(byPos).map((k) => `${k} ${pct(byPos[k], goalsAll)}`).join(' · ')}`);
}
if (BAL.pk) console.log(`Knockout: ${BAL.pk.pkN}/${BAL.pk.ko} matches went to penalties (${pct(BAL.pk.pkN, BAL.pk.ko)}), coin flips ${BAL.pk.coin}; head-to-head tiebreaks checked ${H2H.checked}`);
{
  const cup = S.simulateCup({ mode: 'rest', seed: 20261217 }, db);
  console.log('Sample cup (rest, seed 20261217):');
  for (const m of cup.matches) {
    const [a, b] = m.teams;
    const pk = m.pk ? ` (PK ${m.pk[a]}:${m.pk[b]})` : '';
    const mom = m.mom ? `  MOM ${m.mom.name}` : '';
    console.log(`  ${m.label.padEnd(5)} ${labName(a)} ${m.goals[a]}:${m.goals[b]}${pk} ${labName(b)}${mom}${m.real ? '  [실제 결과]' : ''}`);
  }
  console.log(`  우승 ${labName(cup.champion)} · places ${cup.places.map(labName).join(' > ')}`);
}

if (BAL.enh) {
  const e = BAL.enh;
  console.log(`선수 강화: a 베스트 VII of the top card per position, rating ${e.plain} -> ${e.rating} with every card at ★${L.ENH_MAX}:`
    + ` titles ${pct(e.wins.stars, e.SEEDS)} with stars vs ${pct(e.wins.plain, e.SEEDS)} without (${e.SEEDS} practice cups each);`
    + ` goals per team per match ${e.gpm.toFixed(2)}`);
}
for (const p of PENDING) console.log(`PENDING ${p}`);
console.log(`\nsim.test.js: ${tests.length - failed}/${tests.length} tests passed${PENDING.length ? ` (${PENDING.length} pending, see above)` : ''}`);
if (failed) process.exitCode = 1;
