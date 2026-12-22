// sim.js - the 9-match cup simulation (SPEC 3.19, 4.9).
// A pure, seeded engine (simulateCup and its helpers) plus three save-level functions that the
// cup view calls before app.commit(). No DOM. Imports data.js and logic.js, never the reverse.
//
// Format (the poster's): 4 teams, 6 group matches (round robin, poster pairings) and a 3-match
// stepladder knockout: 3·4위전 (3rd vs 4th) -> 2·3위전 (2nd vs that winner) -> 결승전 (1st vs that
// winner). Places: 1 final winner, 2 final loser, 3 the 2·3위전 loser, 4 the 3·4위전 loser.
//
// Determinism: every random number comes from mulberry32(seed), drawn in this fixed order:
//   for each match in play order (01..06, 3·4위전, 2·3위전, 결승전; real matches draw nothing):
//     1. goals of the first team, 2. goals of the second team (one draw each, inverse transform)
//     3. per goal, first team's goals then the second team's: scorer, then minute
//     4. MOM: one draw per candidate, first team's players then the second team's (squad order)
//     5. knockout draws only: the shootout (first team kicks first; 5 rounds with early finish,
//        then up to PK_SUDDEN_MAX sudden-death rounds of two kicks, then one coin-flip draw)
//   after the 6th group match: one tiebreak draw per team, in team order, always.
//
// The 베스트 VII (DEC-0009) plays too: finishedTeams lists it as the team with at -1 (key 'bestxi'),
// with its current lineup (every swap included). It only ever plays practice runs.
// 선수 강화 (2026-12-18): the 베스트 VII plays with its stars - each player's OVR is the drafted-team OVR
// (card OVR + the team's chemBonus, cap 99) plus that card's star bonus (logic.enhBonus), which may
// take it past 99; drafted teams and the labs never have stars. Every strength formula below takes
// any OVR (weighted means; lambda, the PK chance and the scorer weights are clamped).
// cupShareText builds the plain text of the cup screen's "결과 복사" (pillar P5).

import { LABS, LAB, MATCHES, standings, mulberry32, buildDB, OVR_MAX } from './data.js';
import { teamStats, bestXIView, enhBonus } from './logic.js';

// ---------------------------------------------------------------------------
// Tunable constants (SPEC 3.19). Change only these when balancing.
// lambda = clamp(GOAL_BASE * exp((atk_A - def_B) / GOAL_SCALE), LAMBDA_MIN, LAMBDA_MAX)
// Balance (tests/sim.test.js; targets: a typical dream team, rating 82-86, wins 35-65 % of its cups;
// 1.8-2.8 goals per team per match). SPEC's GOAL_SCALE 12 misses them with the 2026-12-17 ratings
// (MOM_BONUS 4 + the user's OVR_ADJUST buffs, still being tuned): 65-75 % and 3.0-3.1 goals.
// GOAL_SCALE 24 measured 54-55 % / 2.5 goals on the early-evening ratings and 45.6 % / 2.6 goals
// on the 22:51 ones (rating 82 ~35 % -> 86 ~53 %; every lab can still win). Lower scale = ratings
// matter more and more goals. Buffing the labs lowers the dream share at any scale. Nothing else
// was changed.
// 2026-12-20 (the user's "경기 별 기복이 거의 없게"): the goals of a side are no longer a Poisson draw around lambda
// but lambda rounded up or down by chance (goalsFor), so luck moves a score by at most one goal a side. Ratings
// decide more that way: at GOAL_SCALE 24 the typical dream team won 65.6 % of its cups (82: 31.5 % -> 86: 90.3 %),
// just over the band, so the scale went to 26: 63.7 % (82: 30.3 % -> 86: 87.4 %), 2.54 goals per team, 39.6 %
// draws. A lab cup's weakest lab now wins about 1 % of the real-lab cups.
// ---------------------------------------------------------------------------

const GOAL_BASE = 2.2;
const GOAL_SCALE = 26;                                 // SPEC: 12; 24 until 2026-12-20 (see the balance note above)
const LAMBDA_MIN = 0.25;
const LAMBDA_MAX = 6.5;
const GOAL_CAP = 9;
const ATK_W = { FW: 3, MF: 2, DF: 1, GK: 0 };
const DEF_W = { GK: 3, DF: 2, MF: 1, FW: 0 };
const SCORER_W = { FW: 6, MF: 3, DF: 1, GK: 0.05 };   // weight = posW * max(1, ovr - SCORER_FLOOR)
const SCORER_FLOOR = 65;
const MINUTES = 30;                                    // a match is 30 minutes (poster: 5:10-5:40)
const MOM_PER_GOAL = 3;                                // 3 * goals + (ovr - 70) / 4 + rng() (+2 clean sheet GK/DF)
const MOM_OVR_BASE = 70;
const MOM_OVR_DIV = 4;
const MOM_CLEAN_SHEET = 2;
const PK_BASE = 0.78;                                  // p = clamp(0.78 - (keeperOvr - 75) * 0.01, 0.55, 0.9)
const PK_KEEPER_REF = 75;
const PK_PER_OVR = 0.01;
const PK_MIN = 0.55;
const PK_MAX = 0.9;
const PK_KICKS = 5;
const PK_SUDDEN_MAX = 10;

// ---------------------------------------------------------------------------
// Public constants
// ---------------------------------------------------------------------------

const deepFreeze = (o) => {
  for (const v of Object.values(o)) if (v && typeof v === 'object') deepFreeze(v);
  return Object.freeze(o);
};

/** The 6 group matches in schedule order, with the poster's pairings. */
export const CUP_GROUP = deepFreeze([
  { no: '01', teams: ['KH', 'KL'] },
  { no: '02', teams: ['PP', 'SY'] },
  { no: '03', teams: ['SY', 'KH'] },
  { no: '04', teams: ['PP', 'KL'] },
  { no: '05', teams: ['KH', 'PP'] },
  { no: '06', teams: ['KL', 'SY'] },
]);

/** The stepladder knockout, in play order. */
export const CUP_KO = deepFreeze(['3·4위전', '2·3위전', '결승전']);

/** Coins for the dream team's final place (official runs only). */
export const CUP_PRIZES = deepFreeze({ 1: 250, 2: 150, 3: 100, 4: 60 });

export const CUP_MODES = deepFreeze([
  { id: 'rest', name: '남은 경기 예측' },
  { id: 'all', name: '9경기 새로' },
  { id: 'dream', name: '드림팀 출전' },
]);

const KO_NO = ['34', '23', 'F'];
const MODE_IDS = CUP_MODES.map((m) => m.id);
const DREAM = { code: 'DT', name: '드림팀', short: '드림팀', mark: '드림', color: '#ffffff' };
// The 베스트 VII's place in finishedTeams (the shared contract): `at` -1 is never a drafted team's
// (finishDraft stamps a time, migrate keeps at >= 0), so it can never be official.
const BEST_XI_AT = -1;
const BEST_XI_KEY = 'bestxi';
const BEST_XI_NAME = '베스트 VII';

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

const hasOwn = (o, k) => o != null && Object.prototype.hasOwnProperty.call(o, k);
const isObj = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const isLab = (code) => typeof code === 'string' && hasOwn(LAB, code);

/** One float in [0, 1) from a caller's rng; tolerates broken rngs (like logic.js). */
function rand(rng) {
  let x;
  try { x = Number((typeof rng === 'function' ? rng : Math.random)()); } catch { x = NaN; }
  if (!Number.isFinite(x) || x < 0) x = 0;
  if (x >= 1) x = 1 - 1e-12;
  return x;
}

/** A fresh 32-bit seed from the caller's rng. */
function newSeed(rng) {
  return Math.floor(rand(rng) * 4294967296) >>> 0;
}

/** 7 known card ids, or null. The same card may appear several times (SPEC 3.6). */
function teamIds(db, ids) {
  if (!Array.isArray(ids) || ids.length !== 7) return null;
  for (const id of ids) {
    const c = typeof id === 'string' && hasOwn(db.byId, id) ? db.byId[id] : null;
    if (!c) return null;
  }
  return ids.slice();
}

/** A stored cup record { seed, replaced, place } (copy), or null when it is not one. */
function cupRecord(c) {
  if (!isObj(c)) return null;
  const seed = Number(c.seed);
  const place = Number(c.place);
  if (!Number.isInteger(seed) || seed < 0 || seed > 4294967295) return null;
  if (!isLab(c.replaced) || !Number.isInteger(place) || place < 1 || place > 4) return null;
  return { seed, replaced: c.replaced, place };
}

/** A cup player: card OVR + the team's chemistry bonus + its star bonus, at most data.OVR_MAX (124; until 2026-12-20 the chemistry bonus stopped at 99). */
function player(card, bonus = 0, boost = 0) {
  return { id: card.id, person: card.person, name: card.name, pos: card.pos, ovr: Math.min(OVR_MAX, card.ovr + bonus + boost), lab: card.lab };
}

/** Per-slot star bonuses (the 베스트 VII's 강화): 7 whole numbers >= 0; anything else counts as 0. */
function boostsOf(raw) {
  const arr = Array.isArray(raw) ? raw : [];
  return Array.from({ length: 7 }, (_, i) => {
    const b = Number(arr[i]);
    return Number.isFinite(b) && b > 0 ? Math.round(b) : 0;
  });
}

// ---------------------------------------------------------------------------
// Teams and strength
// ---------------------------------------------------------------------------

/** A real lab: its 7 members with their 기본 card OVR (`<LAB>B-<idx>`). */
export function labTeam(labCode, db = buildDB()) {
  if (!isLab(labCode)) throw new Error(`labTeam: unknown lab "${labCode}"`);
  const lab = LAB[labCode];
  const squad = db.squadById[`${labCode}B`];
  if (!squad) throw new Error(`labTeam: no 기본 squad for "${labCode}"`);
  return {
    code: lab.code, name: lab.name, short: lab.short, mark: lab.mark, color: lab.color,
    players: squad.cardIds.map((id) => player(db.byId[id])),
  };
}

/**
 * The drafted team (code 'DT'): its 7 cards with OVR + the team's chemBonus (cap 99). boosts: the
 * 베스트 VII's star bonus per slot (logic.enhBonus), added after the cap, so a player may pass 99.
 */
export function dreamTeam(cardIds, db = buildDB(), { chemBonus = 0, boosts = null } = {}) {
  const ids = teamIds(db, cardIds);
  if (!ids) throw new Error('dreamTeam: need 7 known card ids');
  const b = Number(chemBonus);
  const bonus = Number.isFinite(b) ? Math.max(0, Math.round(b)) : 0;
  const up = boostsOf(boosts);
  return { ...DREAM, players: ids.map((id, i) => player(db.byId[id], bonus, up[i])) };
}

function weightedMean(players, W) {
  let s = 0, w = 0;
  for (const p of players) {
    const k = W[p.pos] || 0;
    s += k * p.ovr;
    w += k;
  }
  if (w > 0) return s / w;
  return players.length ? players.reduce((a, p) => a + p.ovr, 0) / players.length : 0;
}

/** { atk, def }: weighted mean OVR (atk FW 3 MF 2 DF 1 GK 0; def GK 3 DF 2 MF 1 FW 0). */
export function strength(team) {
  const players = team && Array.isArray(team.players) ? team.players : [];
  return { atk: weightedMean(players, ATK_W), def: weightedMean(players, DEF_W) };
}

/** The lab with the most cards in the team; ties -> current standings order. */
export function defaultReplaced(cardIds, db = buildDB()) {
  const order = standings().map((r) => r.code);
  const count = Object.fromEntries(order.map((c) => [c, 0]));
  for (const id of Array.isArray(cardIds) ? cardIds : []) {
    const c = typeof id === 'string' && hasOwn(db.byId, id) ? db.byId[id] : null;
    if (c && hasOwn(count, c.lab)) count[c.lab] += 1;
  }
  let best = order[0];
  for (const code of order) if (count[code] > count[best]) best = code;
  return best;
}

// ---------------------------------------------------------------------------
// Match engine
// ---------------------------------------------------------------------------

function lambda(atk, def) {
  return clamp(GOAL_BASE * Math.exp((atk - def) / GOAL_SCALE), LAMBDA_MIN, LAMBDA_MAX);
}

/**
 * The goals of one side for its expected goals `lam`: the whole part, plus one more with the chance of the rest
 * (one draw, capped at GOAL_CAP). The mean is lam, like the Poisson draw this replaced, but the spread is as small
 * as a whole number of goals allows (the user's "경기 별 기복이 거의 없게", 2026-12-20): the same two teams end
 * within a goal of the same score every time, a clearly stronger team no longer loses, equal teams draw often.
 */
function goalsFor(rng, lam) {
  const u = rng();
  const base = Math.floor(lam);
  return Math.min(GOAL_CAP, base + (u < lam - base ? 1 : 0));
}

/**
 * The exact chances { win, draw, loss } (0..1, for the first side) of a match between two strengths ({ atk, def }: `strength`),
 * from the same goals as playMatch: each side scores the whole part of its expected goals or one more.
 */
export function matchOdds(a, b) {
  const x = lambda(a.atk, b.def), y = lambda(b.atk, a.def);
  const i = Math.floor(x), j = Math.floor(y), p = x - i, q = y - j;   // i goals or i + 1 (p) against j or j + 1 (q)
  const ahead = i - j;
  const win = ahead > 1 ? 1 : ahead === 1 ? 1 - (1 - p) * q : ahead === 0 ? p * (1 - q) : 0;
  const draw = ahead === 1 ? (1 - p) * q : ahead === 0 ? p * q + (1 - p) * (1 - q) : ahead === -1 ? p * (1 - q) : 0;
  return { win, draw, loss: Math.max(0, 1 - win - draw) };
}

function pickScorer(rng, team) {
  const w = team.players.map((p) => (SCORER_W[p.pos] || 0) * Math.max(1, p.ovr - SCORER_FLOOR));
  const total = w.reduce((a, b) => a + b, 0);
  let x = rng() * total;
  for (let i = 0; i < w.length; i++) {
    x -= w[i];
    if (x < 0) return team.players[i];
  }
  return team.players[team.players.length - 1];
}

function keeperOf(team) {
  return team.players.find((p) => p.pos === 'GK')
    || team.players.reduce((best, p) => (p.ovr > best.ovr ? p : best), team.players[0]);
}

function kickP(keeper) {
  return clamp(PK_BASE - (keeper.ovr - PK_KEEPER_REF) * PK_PER_OVR, PK_MIN, PK_MAX);
}

/** Penalty shootout; the first team kicks first. { a, b, first: boolean (first team won) }. */
function shootout(rng, A, B) {
  const pA = kickP(keeperOf(B));
  const pB = kickP(keeperOf(A));
  let a = 0, b = 0;
  const over = (ta, tb) => a > b + (PK_KICKS - tb) || b > a + (PK_KICKS - ta);
  for (let r = 0; r < PK_KICKS; r++) {
    if (rng() < pA) a += 1;
    if (over(r + 1, r)) break;
    if (rng() < pB) b += 1;
    if (over(r + 1, r + 1)) break;
  }
  if (a === b) {
    for (let r = 0; r < PK_SUDDEN_MAX; r++) {
      const sa = rng() < pA;
      const sb = rng() < pB;
      if (sa) a += 1;
      if (sb) b += 1;
      if (sa !== sb) break;
    }
  }
  // Still level after the sudden death: a coin flip (the PK score then shows equal numbers).
  const first = a !== b ? a > b : rng() < 0.5;
  return { a, b, first };
}

function playMatch(rng, ctx, { no, stage, label }, a, b) {
  const A = ctx.teams[a], B = ctx.teams[b];
  const ga = goalsFor(rng, lambda(ctx.str[a].atk, ctx.str[b].def));
  const gb = goalsFor(rng, lambda(ctx.str[b].atk, ctx.str[a].def));

  const scorers = [];
  const goalsBy = new Map();
  const addGoals = (code, team, n) => {
    for (let k = 0; k < n; k++) {
      const p = pickScorer(rng, team);
      const minute = 1 + Math.floor(rng() * MINUTES);
      scorers.push({ team: code, id: p.id, name: p.name, minute });
      const key = `${code}|${p.id}`;
      goalsBy.set(key, (goalsBy.get(key) || 0) + 1);
    }
  };
  addGoals(a, A, ga);
  addGoals(b, B, gb);
  scorers.sort((x, y) => x.minute - y.minute); // stable: same minute keeps draw order

  // MOM from the winning team (both teams on equal goals).
  const cands = [];
  if (ga >= gb) for (const p of A.players) cands.push([a, p, gb === 0]);
  if (gb >= ga) for (const p of B.players) cands.push([b, p, ga === 0]);
  let mom = null;
  let top = -Infinity;
  for (const [code, p, clean] of cands) {
    const score = MOM_PER_GOAL * (goalsBy.get(`${code}|${p.id}`) || 0)
      + (p.ovr - MOM_OVR_BASE) / MOM_OVR_DIV
      + rng()
      + (clean && (p.pos === 'GK' || p.pos === 'DF') ? MOM_CLEAN_SHEET : 0);
    if (score > top) {
      top = score;
      mom = { team: code, id: p.id, name: p.name };
    }
  }

  let pk = null;
  let winner = ga > gb ? a : gb > ga ? b : null;
  if (stage === 'ko' && ga === gb) {
    const so = shootout(rng, A, B);
    pk = { [a]: so.a, [b]: so.b };
    winner = so.first ? a : b;
  }
  return { no, stage, label, teams: [a, b], goals: { [a]: ga, [b]: gb }, pk, winner, scorers, mom, real: false };
}

/** A played real match (mode 'rest'): real score and MOM, no scorer list. */
function realMatch(ctx, real, a, b) {
  const ga = real.goals[a], gb = real.goals[b];
  let mom = null;
  if (real.mom) {
    for (const code of [a, b]) {
      const p = ctx.teams[code].players.find((x) => x.person === real.mom);
      if (p) { mom = { team: code, id: p.id, name: p.name }; break; }
    }
  }
  return {
    no: real.no, stage: 'group', label: real.no, teams: [a, b], goals: { [a]: ga, [b]: gb },
    pk: null, winner: ga > gb ? a : gb > ga ? b : null, scorers: [], mom, real: true,
  };
}

/** Group table: pts, goal difference, goals for, head-to-head (pts, gd, gf), then the tiebreak draw. */
function groupTable(codes, group, tb) {
  const rows = codes.map((code) => ({ code, rank: 0, played: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, gd: 0, pts: 0 }));
  const by = Object.fromEntries(rows.map((r) => [r.code, r]));
  for (const m of group) {
    const [a, b] = m.teams;
    const ga = m.goals[a], gb = m.goals[b];
    const ra = by[a], rb = by[b];
    ra.played += 1; rb.played += 1;
    ra.gf += ga; ra.ga += gb; rb.gf += gb; rb.ga += ga;
    if (ga > gb) { ra.w += 1; rb.l += 1; } else if (ga < gb) { rb.w += 1; ra.l += 1; } else { ra.d += 1; rb.d += 1; }
  }
  for (const r of rows) {
    r.gd = r.gf - r.ga;
    r.pts = 3 * r.w + r.d;
  }
  const primary = (x, y) => (y.pts - x.pts) || (y.gd - x.gd) || (y.gf - x.gf);
  rows.sort((x, y) => primary(x, y) || (tb[y.code] - tb[x.code]));
  // Head-to-head inside every run of rows level on pts / gd / gf.
  for (let i = 0; i < rows.length;) {
    let j = i + 1;
    while (j < rows.length && primary(rows[i], rows[j]) === 0) j += 1;
    if (j - i > 1) {
      const set = new Set(rows.slice(i, j).map((r) => r.code));
      const h = Object.fromEntries([...set].map((c) => [c, { pts: 0, gd: 0, gf: 0 }]));
      for (const m of group) {
        const [a, b] = m.teams;
        if (!set.has(a) || !set.has(b)) continue;
        const ga = m.goals[a], gb = m.goals[b];
        h[a].gf += ga; h[a].gd += ga - gb;
        h[b].gf += gb; h[b].gd += gb - ga;
        if (ga > gb) h[a].pts += 3; else if (gb > ga) h[b].pts += 3; else { h[a].pts += 1; h[b].pts += 1; }
      }
      const run = rows.slice(i, j).sort((x, y) => (h[y.code].pts - h[x.code].pts) || (h[y.code].gd - h[x.code].gd)
        || (h[y.code].gf - h[x.code].gf) || (tb[y.code] - tb[x.code]));
      rows.splice(i, j - i, ...run);
    }
    i = j;
  }
  rows.forEach((r, k) => { r.rank = k + 1; });
  return rows;
}

/**
 * Simulates the whole cup. mode 'rest' | 'all' | 'dream'.
 * dream: the 7 card ids (or { ids, chemBonus, boosts }), required in mode 'dream'; chemBonus: the
 * dream team's chemistry bonus from the caller (logic.teamStats); boosts: the 베스트 VII's star bonus
 * per slot (dreamTeam; none for a drafted team); replaced: the lab the dream team replaces (required
 * in mode 'dream', ignored otherwise); seed: a 32-bit integer.
 * Throws on invalid input (the save-level functions validate first).
 */
export function simulateCup({ mode, dream = null, replaced = null, seed, chemBonus = 0, boosts = null } = {}, db = buildDB()) {
  if (!MODE_IDS.includes(mode)) throw new Error(`simulateCup: unknown mode "${mode}"`);
  const s = Number(seed);
  if (!Number.isFinite(s)) throw new Error('simulateCup: seed must be a number');
  const seedU = s >>> 0;

  const teams = {};
  const codeOf = (lab) => (mode === 'dream' && lab === replaced ? DREAM.code : lab);
  if (mode === 'dream') {
    if (!isLab(replaced)) throw new Error(`simulateCup: unknown lab to replace "${replaced}"`);
    const ids = Array.isArray(dream) ? dream : isObj(dream) ? dream.ids : null;
    const bonus = isObj(dream) && dream.chemBonus !== undefined ? dream.chemBonus : chemBonus;
    const up = isObj(dream) && dream.boosts !== undefined ? dream.boosts : boosts;
    for (const lab of LABS) {
      teams[codeOf(lab.code)] = lab.code === replaced ? dreamTeam(ids, db, { chemBonus: bonus, boosts: up }) : labTeam(lab.code, db);
    }
  } else {
    for (const lab of LABS) teams[lab.code] = labTeam(lab.code, db);
  }
  const codes = Object.keys(teams);
  const str = Object.fromEntries(codes.map((c) => [c, strength(teams[c])]));
  const ctx = { teams, str };
  const rng = mulberry32(seedU);

  const matches = [];
  for (const g of CUP_GROUP) {
    const a = codeOf(g.teams[0]), b = codeOf(g.teams[1]);
    const real = mode === 'rest' ? MATCHES.find((m) => m.no === g.no && m.played && m.goals) : null;
    matches.push(real ? realMatch(ctx, real, a, b) : playMatch(rng, ctx, { no: g.no, stage: 'group', label: g.no }, a, b));
  }

  const tb = {};
  for (const c of codes) tb[c] = rng();
  const table = groupTable(codes, matches, tb);

  const loser = (m) => (m.winner === m.teams[0] ? m.teams[1] : m.teams[0]);
  const ko = (k, a, b) => playMatch(rng, ctx, { no: KO_NO[k], stage: 'ko', label: CUP_KO[k] }, a, b);
  const m34 = ko(0, table[2].code, table[3].code);
  const m23 = ko(1, table[1].code, m34.winner);
  const mF = ko(2, table[0].code, m23.winner);
  matches.push(m34, m23, mF);

  const places = [mF.winner, loser(mF), loser(m23), loser(m34)];

  const tally = new Map();
  for (const m of matches) {
    for (const g of m.scorers) {
      const key = `${g.team}|${g.id}`;
      const row = tally.get(key) || { id: g.id, name: g.name, team: g.team, goals: 0 };
      row.goals += 1;
      tally.set(key, row);
    }
  }
  const cmp = (x, y) => (x < y ? -1 : x > y ? 1 : 0);
  const scorers = [...tally.values()].sort((x, y) => (y.goals - x.goals) || cmp(x.name, y.name)
    || (codes.indexOf(x.team) - codes.indexOf(y.team)) || cmp(x.id, y.id));

  return {
    mode,
    replaced: mode === 'dream' ? replaced : null,
    seed: seedU,
    teams,
    matches,
    table,
    places,
    champion: places[0],
    scorers,
    dreamPlace: mode === 'dream' ? places.indexOf(DREAM.code) + 1 : null,
  };
}

// ---------------------------------------------------------------------------
// One match (the 경기장 리그, league.js; DEC-0016): the same engine, two teams, one seed.
// ---------------------------------------------------------------------------

/**
 * A lab squad as an opponent (any edition: 'KHB', 'KH01', ...): its 7 cards, every OVR moved by `shift`
 * (a whole number, any sign) and floored at 40. code 'OP'; name = the lab's short name, `label` = the edition.
 */
export function squadTeam(squadId, db = buildDB(), { shift = 0 } = {}) {
  const squad = typeof squadId === 'string' && hasOwn(db.squadById, squadId) ? db.squadById[squadId] : null;
  if (!squad) throw new Error(`squadTeam: unknown squad "${squadId}"`);
  const lab = LAB[squad.lab];
  const d = Number(shift);
  const k = Number.isFinite(d) ? Math.round(d) : 0;
  return {
    code: 'OP', name: lab.name, short: lab.short, mark: lab.mark, color: lab.color, lab: lab.code, squad: squad.id, label: squad.label,
    players: squad.cardIds.map((id) => {
      const c = db.byId[id];
      return { id: c.id, person: c.person, name: c.name, pos: c.pos, ovr: Math.max(40, c.ovr + k), lab: c.lab };
    }),
  };
}

/**
 * One match between two teams ({ players: [{ id, name, pos, ovr }] }), drawn from mulberry32(seed) in
 * playMatch's order. ko true = a draw goes to the shootout (pk and a winner). The home team is 'DT', the
 * away team 'OP': { goals: { DT, OP }, pk: { DT, OP } | null, winner: 'DT' | 'OP' | null, scorers, mom, seed }.
 */
export function simulateMatch(home, away, seed, { ko = false } = {}) {
  const ok = (t) => isObj(t) && Array.isArray(t.players) && t.players.length > 0 && t.players.every((p) => isObj(p) && Number.isFinite(Number(p.ovr)));
  if (!ok(home) || !ok(away)) throw new Error('simulateMatch: need two teams with players');
  const s = Number(seed);
  if (!Number.isFinite(s)) throw new Error('simulateMatch: seed must be a number');
  const seedU = s >>> 0;
  const teams = { DT: home, OP: away };
  const ctx = { teams, str: { DT: strength(home), OP: strength(away) } };
  const m = playMatch(mulberry32(seedU), ctx, { no: '', stage: ko ? 'ko' : 'group', label: '' }, 'DT', 'OP');
  return { goals: m.goals, pk: m.pk, winner: m.winner, scorers: m.scorers, mom: m.mom, seed: seedU };
}

// ---------------------------------------------------------------------------
// Save-level functions (mutate the save; the UI then calls app.commit())
// ---------------------------------------------------------------------------

const pad2 = (n) => String(n).padStart(2, '0');
function whenText(at) {
  const d = new Date(at);
  if (!at || !Number.isFinite(d.getTime())) return '';
  return `${d.getMonth() + 1}/${d.getDate()} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

function historyOf(save) {
  return save && Array.isArray(save.history) ? save.history : [];
}

/**
 * The 베스트 VII as a cup team (DEC-0009), or null without a complete 7-card 베스트 VII: its current
 * lineup with every swap, rated now as the 베스트 VII is (logic.bestXIView: with its stars, no 99 cap).
 * Practice runs only (inHistory false, no cup).
 */
function bestXITeam(save, db) {
  let v = null;
  try { v = save ? bestXIView(save) : null; } catch { v = null; }
  const ids = v ? teamIds(db, v.slots) : null;
  if (!ids) return null;
  const rating = v.stats.rating;
  return {
    key: BEST_XI_KEY, label: `${BEST_XI_NAME} · 평점 ${rating}`, at: BEST_XI_AT, formation: v.formation,
    ids, rating, inHistory: false, cup: null, bestXI: true,
  };
}

/**
 * Finished teams for the cup setup: [{ key, label, at, formation, ids, rating, inHistory, cup, bestXI }],
 * the latest result first, then the best team, then the 베스트 VII (key 'bestxi', at -1, its current
 * lineup with swaps, practice only), then the history (deduped by `at`).
 * cup = the stored official cup { seed, replaced, place } or null; bestXI = true only for the 베스트 VII.
 */
export function finishedTeams(save) {
  const db = buildDB();
  const hist = historyOf(save);
  const best = save && isObj(save.best) ? save.best : null;
  const last = save && isObj(save.lastResult) ? save.lastResult : null;
  const out = [];
  const seen = new Set([BEST_XI_AT]);   // at -1 belongs to the 베스트 VII, never to a drafted team
  const add = (src, kind) => {
    if (!isObj(src)) return;
    const ids = teamIds(db, src.ids);
    if (!ids) return;
    const at = Number(src.at) || 0;
    if (seen.has(at)) return;
    seen.add(at);
    const h = hist.find((x) => isObj(x) && Number(x.at) === at) || null;
    const isBest = !!best && Number(best.at) === at;
    const cup = cupRecord(h && h.cup) || (isBest ? cupRecord(best.cup) : null);
    const rating = Number(src.rating) || 0;
    let label;
    if (kind === 'last') label = `방금 뽑은 팀${isBest ? ' (최고 기록)' : ''} · 평점 ${rating}`;
    else if (kind === 'best') label = `최고 기록 팀 · 평점 ${rating}`;
    else label = `${whenText(at) || '지난'} 드래프트 · 평점 ${rating}`;
    out.push({ key: String(at), label, at, formation: src.formation, ids, rating, inHistory: !!h, cup, bestXI: false });
  };
  add(last, 'last');
  add(best, 'best');
  const bx = bestXITeam(save, db);
  if (bx) out.push(bx);
  for (const h of hist) add(h, 'history');
  return out;
}

/**
 * The official dream run of a drafted team that is still in save.history (matched by `at`).
 * First call: new seed, simulate, store `cup: { seed, replaced, place }` on the history entry (and
 * on save.best when it has the same `at`), pay CUP_PRIZES[place] coins, count stats.cups (and
 * stats.cupWins on a win) -> { cup, coins, stored: false }.
 * Later calls replay the stored cup (its seed and lab, whatever `replaced` says) -> { cup, coins: 0, stored: true }.
 * null when `at` is not in the history, and always for the 베스트 VII (at -1: practice only, DEC-0009).
 */
export function cupOfficial(save, at, replaced, rng = Math.random) {
  const db = buildDB();
  const atN = Number(at);
  if (!Number.isFinite(atN) || atN < 0) return null;
  const h = historyOf(save).find((x) => isObj(x) && Number(x.at) === atN);
  if (!h) return null;
  const ids = teamIds(db, h.ids);
  if (!ids) return null;
  const { chemBonus } = teamStats(h.formation, ids);
  const best = isObj(save.best) && Number(save.best.at) === atN ? save.best : null;

  const stored = cupRecord(h.cup) || (best ? cupRecord(best.cup) : null);
  if (stored) {
    const cup = simulateCup({ mode: 'dream', dream: ids, replaced: stored.replaced, seed: stored.seed, chemBonus }, db);
    return { cup, coins: 0, stored: true };
  }

  const lab = isLab(replaced) ? replaced : defaultReplaced(ids, db);
  const seed = newSeed(rng);
  const cup = simulateCup({ mode: 'dream', dream: ids, replaced: lab, seed, chemBonus }, db);
  const place = cup.dreamPlace;
  h.cup = { seed, replaced: lab, place };
  if (best) best.cup = { seed, replaced: lab, place };

  const coins = CUP_PRIZES[place] || 0;
  save.coins = (Number(save.coins) || 0) + coins;
  if (!isObj(save.stats)) save.stats = {};
  const st = save.stats;
  st.coinsEarned = (Number(st.coinsEarned) || 0) + coins;
  st.cups = (Number(st.cups) || 0) + 1;
  st.cupWins = (Number(st.cupWins) || 0) + (place === 1 ? 1 : 0);
  return { cup, coins, stored: false };
}

/**
 * A practice run: new seed, nothing stored, no coins. mode 'rest' | 'all', or 'dream' with the
 * `at` of a finished team (finishedTeams; -1 = the 베스트 VII with its swaps, its own chemBonus and
 * its stars: each slot + logic.enhBonus, past 99 if need be) and the lab it replaces (default:
 * defaultReplaced). { cup } or null when the mode or team is unknown.
 */
export function cupPractice(save, { mode, at = null, replaced = null } = {}, rng = Math.random) {
  const db = buildDB();
  if (mode === 'rest' || mode === 'all') return { cup: simulateCup({ mode, seed: newSeed(rng) }, db) };
  if (mode !== 'dream') return null;
  const atN = Number(at);
  const t = finishedTeams(save).find((x) => x.at === atN);
  if (!t) return null;
  const { chemBonus } = teamStats(t.formation, t.ids);
  const boosts = t.bestXI ? t.ids.map((id) => enhBonus(save, id)) : null;
  const lab = isLab(replaced) ? replaced : defaultReplaced(t.ids, db);
  return { cup: simulateCup({ mode: 'dream', dream: t.ids, replaced: lab, seed: newSeed(rng), chemBonus, boosts }, db) };
}

// ---------------------------------------------------------------------------
// Share text (pillar P5: a result you cannot show others is a violation)
// ---------------------------------------------------------------------------

const PLACE_WORD = { 1: '우승', 2: '준우승', 3: '3위', 4: '4위' };
const SHARE_SCORERS_MAX = 3;   // tied top scorers named on the line, then "외 n명"

/** A CupResult that is safe to describe (every code a team of the cup, 9 scored matches), or null. */
function shareableCup(cup) {
  if (!isObj(cup) || !MODE_IDS.includes(cup.mode) || !isObj(cup.teams)) return null;
  const isTeam = (c) => typeof c === 'string' && hasOwn(cup.teams, c) && (c === DREAM.code || isLab(c));
  const goalsOk = (g, teams) => isObj(g) && teams.every((c) => Number.isInteger(g[c]) && g[c] >= 0);
  if (!Array.isArray(cup.places) || cup.places.length !== 4 || !cup.places.every(isTeam)) return null;
  if (new Set(cup.places).size !== 4 || cup.champion !== cup.places[0]) return null;
  if (!Array.isArray(cup.matches) || cup.matches.length !== 9) return null;
  const F = cup.matches[8];
  if (!isObj(F) || !Array.isArray(F.teams) || F.teams.length !== 2 || !F.teams.every(isTeam)) return null;
  if (!F.teams.includes(cup.champion) || !goalsOk(F.goals, F.teams) || (F.pk !== null && F.pk !== undefined && !goalsOk(F.pk, F.teams))) return null;
  if (cup.mode === 'dream' && (!isLab(cup.replaced) || !cup.places.includes(DREAM.code))) return null;
  return cup;
}

/**
 * Plain text (no HTML) for the cup screen's "결과 복사"; '' when `cup` is not a CupResult.
 * info: { kind: 'official' | 'replay' | 'practice' (dream mode, default practice), bestXI: the 베스트 VII
 * played (always practice), record: the stored official cup { place } of a replay }. Example:
 *   [연구실 드림팀] 9경기 시뮬레이션 · 드림팀 우승 (강승환·현지우 자리) · 공식 기록
 *   최종 순위 1위 드림팀 · 2위 신동호·육민정 · 3위 박재현·박남규 · 4위 김광호·이상문
 *   결승전 드림팀 2:2 (PK 4:3) 신동호·육민정 · MOM 천서준
 *   득점 1위 천서준 (드림팀) 4골
 *   /// LAB FOOTBALL CUP
 * 남은 경기 예측 / 9경기 새로 name the mode and the champion instead ("... · 9경기 새로 · 신동호·육민정 우승").
 */
export function cupShareText(cup, info = {}) {
  try {
    const c = shareableCup(cup);
    if (!c) return '';
    const o = isObj(info) ? info : {};
    const bestXI = o.bestXI === true;
    const dtName = bestXI ? BEST_XI_NAME : DREAM.short;
    const nm = (code) => (code === DREAM.code ? dtName : LAB[code].short);

    let head;
    if (c.mode === 'dream') {
      const place = c.places.indexOf(DREAM.code) + 1;
      const rec = isObj(o.record) ? Number(o.record.place) : NaN;
      let kind = '연습 경기';
      if (!bestXI && o.kind === 'official') kind = '공식 기록';
      else if (!bestXI && o.kind === 'replay') kind = Number.isInteger(rec) && rec !== place ? '공식 기록 다시 보기' : '공식 기록';
      head = `${dtName} ${PLACE_WORD[place]} (${nm(c.replaced)} 자리) · ${kind}`;
    } else {
      head = `${CUP_MODES.find((m) => m.id === c.mode).name} · ${nm(c.champion)} 우승`;
    }

    const F = c.matches[8];
    const champ = c.champion;
    const opp = F.teams[0] === champ ? F.teams[1] : F.teams[0];
    let pk = '';
    if (isObj(F.pk)) pk = ` (PK ${F.pk[champ]}:${F.pk[opp]}${F.pk[champ] === F.pk[opp] ? ', 동전 던지기' : ''})`;
    const mom = isObj(F.mom) && typeof F.mom.name === 'string' && F.mom.name ? ` · MOM ${F.mom.name}` : '';

    const list = (Array.isArray(c.scorers) ? c.scorers : [])
      .filter((s) => isObj(s) && typeof s.name === 'string' && s.name && hasOwn(c.teams, s.team)
        && (s.team === DREAM.code || isLab(s.team)) && Number.isInteger(s.goals) && s.goals > 0);
    let scorers;
    if (!list.length) {
      scorers = '득점 순위: 골 없음';
    } else {
      const n = Math.max(...list.map((s) => s.goals));
      const top = list.filter((s) => s.goals === n);
      const names = top.slice(0, SHARE_SCORERS_MAX).map((s) => `${s.name} (${nm(s.team)})`).join(' · ');
      const more = top.length > SHARE_SCORERS_MAX ? ` 외 ${top.length - SHARE_SCORERS_MAX}명` : '';
      scorers = `${top.length > 1 ? '공동 ' : ''}득점 1위 ${names}${more} ${n}골${c.mode === 'rest' ? ' · 시뮬레이션 경기만' : ''}`;
    }

    return [
      `[연구실 드림팀] 9경기 시뮬레이션 · ${head}`,
      `최종 순위 ${c.places.map((code, i) => `${i + 1}위 ${nm(code)}`).join(' · ')}`,
      `결승전 ${nm(champ)} ${F.goals[champ]}:${F.goals[opp]}${pk} ${nm(opp)}${mom}`,
      scorers,
      '/// LAB FOOTBALL CUP',
    ].join('\n');
  } catch {
    return '';
  }
}
