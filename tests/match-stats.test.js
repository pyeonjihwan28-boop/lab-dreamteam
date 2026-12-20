// node tests/match-stats.test.js - game/match-stats.js: the 경기 데이터 between a match's 주요 장면 (2026-12-20).
process.env.TZ = 'Asia/Seoul';

import assert from 'node:assert/strict';
import { buildStats, STAT_ROWS, MATCH_MINUTES } from '../game/match-stats.js';
import { buildScenes } from '../game/highlight.js';
import * as D from '../game/data.js';
import * as S from '../game/sim.js';

const db = D.buildDB();
const tests = [];
const test = (name, fn) => tests.push([name, fn]);

function matchOf(a, b, seed, shift = 0) {
  const home = S.squadTeam(a, db);
  const away = S.squadTeam(b, db, { shift });
  const m = S.simulateMatch(home, away, seed);
  const scenes = buildScenes({ scorers: m.scorers, home: { name: '드림팀', players: home.players }, away: { name: '상대', players: away.players }, seed });
  return { home, away, m, scenes };
}

test('the data agree with the match: goals are shots on target, every count only grows, possession sums to 100', () => {
  let n = 0;
  for (const a of db.squads.slice(0, 6)) {
    for (const b of db.squads.slice(6, 12)) {
      for (let k = 0; k < 4; k++) {
        const seed = (n * 2654435761) >>> 0; n += 1;
        const { home, away, m, scenes } = matchOf(a.id, b.id, seed);
        const st = buildStats({ scorers: m.scorers, scenes, home, away, seed });
        assert.deepEqual(st.full, st.at(MATCH_MINUTES));
        const gf = m.goals.DT, ga = m.goals.OP;
        assert.ok(st.full.onTarget[0] >= gf && st.full.onTarget[1] >= ga, 'a goal is a shot on target');
        const chances = (side, kinds) => scenes.filter((s) => s.side === side && kinds.includes(s.kind)).length;
        assert.ok(st.full.onTarget[0] >= gf + chances('home', ['save']));
        assert.ok(st.full.shots[0] >= gf + chances('home', ['save', 'post', 'wide']));
        assert.ok(st.full.shots[1] >= ga + chances('away', ['save', 'post', 'wide']));
        let prev = st.at(0);
        assert.deepEqual(prev, { minute: 0, poss: [50, 50], shots: [0, 0], onTarget: [0, 0], corners: [0, 0], fouls: [0, 0] });
        for (let min = 1; min <= MATCH_MINUTES; min++) {
          const cur = st.at(min);
          assert.equal(cur.poss[0] + cur.poss[1], 100);
          assert.ok(cur.poss[0] >= 25 && cur.poss[0] <= 75);
          for (const [key] of STAT_ROWS) {
            if (key === 'poss') continue;
            for (const side of [0, 1]) {
              assert.ok(cur[key][side] >= prev[key][side], `${key} never falls`);
              assert.ok(cur.onTarget[side] <= cur.shots[side], 'on target is part of the shots');
            }
          }
          // at a goal's minute its shot is counted
          const goalsSoFar = m.scorers.filter((g) => g.minute <= min && g.team === 'DT').length;
          assert.ok(cur.onTarget[0] >= goalsSoFar);
          prev = cur;
        }
      }
    }
  }
  assert.ok(n >= 100);
});

test('the same match gives the same data; the stronger side has more of the ball; bad input does not throw', () => {
  const { home, away, m, scenes } = matchOf('KH01', 'KLB', 77);
  const a = buildStats({ scorers: m.scorers, scenes, home, away, seed: 77 });
  const b = buildStats({ scorers: m.scorers, scenes, home, away, seed: 77 });
  for (let min = 0; min <= MATCH_MINUTES; min++) assert.deepEqual(a.at(min), b.at(min));
  const strong = matchOf('KH01', 'KLB', 5, -12);
  const st = buildStats({ scorers: strong.m.scorers, scenes: strong.scenes, home: strong.home, away: strong.away, seed: 5 });
  assert.ok(st.full.poss[0] > 55, `possession ${st.full.poss[0]}`);
  for (const bad of [undefined, null, {}, { scorers: 7, scenes: 'x', home: 3, away: [], seed: 'q' }]) {
    const z = buildStats(bad === undefined ? undefined : bad || {});
    assert.equal(z.at(99).minute, MATCH_MINUTES);
    assert.equal(z.at(-5).minute, 0);
    assert.equal(z.full.poss[0] + z.full.poss[1], 100);
  }
  assert.deepEqual(STAT_ROWS.map((r) => r[1]), ['점유율', '슈팅', '유효 슈팅', '코너킥', '파울']);
});

let failed = 0;
for (const [name, fn] of tests) {
  try { fn(); console.log(`ok   ${name}`); } catch (err) {
    failed += 1;
    console.log(`FAIL ${name}`);
    console.log(err && err.stack ? err.stack.split('\n').slice(0, 10).join('\n') : err);
  }
}
console.log(`\nmatch-stats.test.js: ${tests.length - failed}/${tests.length} tests passed`);
if (failed) process.exitCode = 1;
