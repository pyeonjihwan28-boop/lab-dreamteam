// match-stats.js - 경기 데이터 between the 주요 장면 of a match (the user's "주요장면 사이는 경기 데이터 보여줘",
// 2026-12-20): possession, shots, shots on target, corners and fouls of both sides, as they stand at any minute.
// The numbers are drawn from a seed and agree with what the match and its scenes show: every goal is a shot on
// target, every 선방 scene is a shot on target, every 골대 / 빗나감 scene is a shot. They never change the result.
// Pure and deterministic. No DOM. Nothing here throws.

import { mulberry32 } from './data.js';

export const MATCH_MINUTES = 30;
/** The rows of the panel, in order: [key, label]. `poss` is a share (the two sides sum to 100), the rest are counts. */
export const STAT_ROWS = Object.freeze([['poss', '점유율'], ['shots', '슈팅'], ['onTarget', '유효 슈팅'], ['corners', '코너킥'], ['fouls', '파울']]);

const isObj = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const meanOvr = (team) => {
  const ps = isObj(team) && Array.isArray(team.players) ? team.players.filter((p) => isObj(p) && Number.isFinite(Number(p.ovr))) : [];
  return ps.length ? ps.reduce((s, p) => s + Number(p.ovr), 0) / ps.length : 75;
};
const minuteOf = (x) => clamp(Math.trunc(Number(x)) || 1, 1, MATCH_MINUTES);

/**
 * { at(minute) -> { minute, poss: [home, away], shots, onTarget, corners, fouls }, full (= at(MATCH_MINUTES)) }.
 * scorers = the match's [{ team: 'DT' | other, minute }] ('DT' = home); scenes = highlight.buildScenes' list (their
 * chances count as shots); home / away = { players: [{ ovr }] }.
 */
export function buildStats({ scorers = [], scenes = [], home = null, away = null, seed = 0 } = {}) {
  const rng = mulberry32((Number(seed) >>> 0) ^ 0x51ed270b);
  const int = (lo, hi) => lo + Math.min(hi - lo, Math.floor(rng() * (hi - lo + 1)));
  const diff = meanOvr(home) - meanOvr(away);
  const possHome = Math.round(clamp(50 + diff * 1.6 + (rng() * 6 - 3), 30, 70));
  // events: [minute, side (0 home | 1 away), key]
  const events = [];
  const add = (minute, side, ...keys) => { for (const k of keys) events.push([minuteOf(minute), side, k]); };
  for (const g of Array.isArray(scorers) ? scorers : []) {
    if (isObj(g)) add(g.minute, g.team === 'DT' ? 0 : 1, 'shots', 'onTarget');
  }
  for (const sc of Array.isArray(scenes) ? scenes : []) {
    if (!isObj(sc) || sc.kind === 'goal') continue;
    const side = sc.side === 'home' ? 0 : 1;
    if (sc.kind === 'save') add(sc.minute, side, 'shots', 'onTarget');
    else add(sc.minute, side, 'shots');
  }
  for (const side of [0, 1]) {
    const share = (side === 0 ? possHome : 100 - possHome) / 100;
    const extraShots = int(1, 3) + Math.round(share * 3);
    for (let i = 0; i < extraShots; i++) {
      const m = int(1, MATCH_MINUTES);
      if (rng() < 0.3) add(m, side, 'shots', 'onTarget');
      else add(m, side, 'shots');
    }
    const corners = int(0, 2) + Math.round(share * 3);
    for (let i = 0; i < corners; i++) add(int(1, MATCH_MINUTES), side, 'corners');
    const fouls = int(1, 4);
    for (let i = 0; i < fouls; i++) add(int(1, MATCH_MINUTES), side, 'fouls');
  }
  const wobble = [rng() * 8 - 4, rng() * 6 - 3, rng() * 4 - 2]; // possession early in the match strays from its final share
  const at = (minute) => {
    const m = clamp(Math.trunc(Number(minute)) || 0, 0, MATCH_MINUTES);
    const out = { minute: m, poss: [50, 50], shots: [0, 0], onTarget: [0, 0], corners: [0, 0], fouls: [0, 0] };
    for (const [em, side, key] of events) if (em <= m) out[key][side] += 1;
    if (m > 0) {
      const left = 1 - m / MATCH_MINUTES;
      const w = wobble[Math.min(wobble.length - 1, Math.floor((m / MATCH_MINUTES) * wobble.length))] * left;
      const h = Math.round(clamp(possHome + w, 25, 75));
      out.poss = [h, 100 - h];
    }
    return out;
  };
  return { at, full: at(MATCH_MINUTES) };
}
