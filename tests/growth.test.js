// node tests/growth.test.js - the growth curve of 2026-12-22 (the owner's "고점에 도달하기 너무 쉬워 어느 순간부터", "6~8주로 해",
// "훨씬 더 많이 하는걸로 하루 기준"): simulated players (growth-bot.js) with the real rules. A regular player - about 20 drafts,
// each team's one match, and the 15 베스트 VII matches a day - reaches the 레전드 리그 in weeks, not days; one who plays less
// moves on every week; the win rate in one's own league stays a contest. The bounds are wide: a run is a few seeds.
import assert from 'node:assert/strict';
import { playDays } from './growth-bot.js';

const tests = [];
const test = (name, fn) => tests.push([name, fn]);
const median = (a) => a.slice().sort((x, y) => x - y)[Math.floor(a.length / 2)];
const said = [];

test('a regular player (20 drafts + 15 베스트 VII matches a day): 레전드 리그 after 6 to 8 weeks or so', () => {
  const runs = [11, 222, 3333].map((seed) => playDays({ drafts: 20, bx: 15 }, 75, seed));
  const days = (lv) => runs.map((x) => x.reached[lv] || Infinity);
  said.push(`regular: 에이스 day ${days(3)}, 스타 day ${days(4)}, 레전드 day ${days(5)}; 베스트 VII at day 7 / 28 / 75: ${[7, 28, 75].map((d) => median(runs.map((x) => x.days[d - 1].rating))).join(' / ')}`);
  assert.ok(days(2).every((d) => d === 1), '주전 리그 on the first day');
  assert.ok(days(5).every((d) => d >= 35 && d <= 70), `레전드 리그 within 5 to 10 weeks: ${days(5)}`);
  assert.ok(median(days(5)) >= 40 && median(days(5)) <= 60, `about 6 to 8 weeks: ${median(days(5))}`);
  assert.ok(median(days(4)) >= 8 && median(days(4)) <= 25, `스타 리그 in the second or third week: ${median(days(4))}`);
  // the top of the 베스트 VII is a matter of months: every step longer than the one before
  const at = (rating) => median(runs.map((x) => { const i = x.days.findIndex((d) => d.rating >= rating); return i < 0 ? 999 : i + 1; }));
  assert.ok(at(100) <= 7 && at(110) >= 10 && at(117) >= 50, `평점 100 / 110 / 117 on day ${at(100)} / ${at(110)} / ${at(117)}`);
  // at the stadiums of one's own league: a contest in the upper ones, friendlier below, never a sure thing
  const won = (lv) => { const a = [0, 0]; for (const x of runs) (x.own[lv] || [0, 0]).forEach((n, i) => { a[i] += n; }); return (100 * a[0]) / a[1]; };
  said.push(`won in one's own league: 주전 ${won(2).toFixed(0)}%, 에이스 ${won(3).toFixed(0)}%, 스타 ${won(4).toFixed(0)}%, 레전드 ${won(5).toFixed(0)}%`);
  for (const [lv, lo, hi] of [[2, 65, 88], [3, 65, 85], [4, 55, 68], [5, 50, 67]]) assert.ok(won(lv) >= lo && won(lv) <= hi, `own league ${lv}: ${won(lv).toFixed(1)}% won`);
  for (const x of runs) {
    assert.equal(x.refused, 0, 'there is always a match to play');
    for (let w = 14; w <= 75; w += 7) assert.ok(x.days[w - 1].coins >= 100000 && x.days[w - 1].coins <= 30000000, `day ${w}: ${x.days[w - 1].coins} coins, neither dry nor piled up`);
  }
});

test('a player who plays less (3 drafts + 10 베스트 VII matches a day) moves on every week and is in the 스타 리그 within two months', () => {
  const runs = [44, 555, 6666].map((seed) => playDays({ drafts: 3, bx: 10 }, 60, seed));
  said.push(`light: 에이스 day ${runs.map((x) => x.reached[3])}, 스타 day ${runs.map((x) => x.reached[4])}`);
  for (const x of runs) {
    assert.ok(x.reached[2] <= 2 && x.reached[4] <= 55, `주전 day ${x.reached[2]}, 스타 day ${x.reached[4]}`);
    for (let w = 7; w <= 56; w += 7) assert.ok(x.days[w + 3].tr > x.days[w - 4].tr * 1.03, `week ${w / 7}: ${x.days[w - 4].tr} -> ${x.days[w + 3].tr}`);
    assert.equal(x.refused, 0);
  }
});

let pass = 0;
for (const [name, fn] of tests) {
  try { await fn(); pass += 1; } catch (err) { console.error(`FAIL ${name}\n`, err); }
}
for (const s of said) console.log(s);
console.log(`growth.test.js: ${pass}/${tests.length} tests passed`);
process.exit(pass === tests.length ? 0 : 1);
