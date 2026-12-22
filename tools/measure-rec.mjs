// tools/measure-rec.mjs - measures how often a team wins by how far its 경기력 is above the opponent's strength,
// with the real match engine, as each kind of stadium plays (league.trialMatch): the plain match, the tournament
// round (a draw goes to the shootout), 5 대 5 and 케미 2배. Prints the table league-data.js keeps as WIN_CURVES (CURVES_FORM)
// (the user's "경기장 별 추천 오버롤을 더 잘맞게", 2026-12-21).
//
//   node tools/measure-rec.mjs [matches per point, default 6000]
import { buildDB, FORMATIONS } from '../game/data.js';
import { trialMatch } from '../game/league.js';

const DB = buildDB();
export const CURVE_FROM = -14;
export const CURVE_TO = 16;
export const KINDS = [['plain', '', false], ['ko', '', true], ['five', 'five', false], ['chem2', 'chem2', false]];

function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
}
const byPos = {};
for (const c of DB.cards) (byPos[c.pos] ||= []).push(c.id);

/** A team as a draft can make it: a formation, one card per slot of the slot's position. */
export function randomTeam(r) {
  const fid = ['231', '321', '312', '222'][Math.floor(r() * 4)];
  return { formation: fid, ids: FORMATIONS[fid].slots.map((sl) => byPos[sl.pos][Math.floor(r() * byPos[sl.pos].length)]) };
}

/** [win %, draw %, loss %] of `n` matches at margin d (the team's shown 경기력 minus the opponent's strength). */
export function measure(twist, ko, d, n, r) {
  let w = 0, dr = 0, l = 0;
  for (let i = 0; i < n; i++) {
    const t = randomTeam(r);
    const shown = trialMatch({ opp: 80, twist: '' }, t.formation, t.ids, 1).shown;
    const m = trialMatch({ opp: shown - d, twist }, t.formation, t.ids, Math.floor(r() * 4294967296), null, ko);
    if (m.result === 'W') w++; else if (m.result === 'L') l++; else dr++;
  }
  return [Math.round((1000 * w) / n) / 10, Math.round((1000 * dr) / n) / 10, Math.round((1000 * l) / n) / 10];
}

import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const n = Number(process.argv[2]) || 6000;
  const r = rng(20261221);
  for (const [name, twist, ko] of KINDS) {
    const win = [], loss = [];
    for (let d = CURVE_FROM; d <= CURVE_TO; d++) { const [w, , l] = measure(twist, ko, d, n, r); win.push(w); loss.push(l); }
    console.log(`  ${name}: { win: [${win.join(', ')}], loss: [${loss.join(', ')}] },`);
  }
}
