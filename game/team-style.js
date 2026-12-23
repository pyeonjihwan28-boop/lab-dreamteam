// team-style.js - what kind of team somebody has built: a name of its own with the reason, and what a formation gives and
// costs. No DOM, no save written; the words are ready to show. Every name says something that is true of the team: a line, a lab, a style
// it has more of than such teams usually have (tests/team-style.test.js).

import { FORMATIONS, FORMATION_IDS, LAB, POS_NAME, buildDB } from './data.js';
import { enhGain, slotStars, teamStats } from './logic.js';
import { strength } from './sim.js';
import { STYLE_GROUPS, stylesOfCard } from './playstyle.js';

const isObj = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const LINES = ['FW', 'MF', 'DF', 'GK'];
const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);

// ---------------------------------------------------------------------------
// Formations. In a simulated match a formation says whose strength counts: the more men a line has, the more of the attack or of the
// defence it carries (sim.js strength). In a match by hand it says how many men stand there. So the words are about men in a line,
// never about more or fewer goals: with the same players no formation scores more by itself.
// ---------------------------------------------------------------------------
const WORDS = Object.freeze({
  321: { gives: '수비수 셋이 뒤를 지킴', costs: '앞에는 공격수 한 명', when: '강한 수비수 셋이 있을 때' },
  312: { gives: '공격수 둘이 골을 노림', costs: '가운데는 한 명', when: '강한 공격수 둘이 있을 때' },
  231: { gives: '미드필더 셋이 이어 줌', costs: '뒤에는 수비수 두 명', when: '강한 미드필더 셋이 있을 때' },
  222: { gives: '줄마다 둘씩 고르게', costs: '골키퍼 몫이 커짐', when: '강한 골키퍼가 있을 때' },
});
/** How much of the attack and of the defence each line of these men ({ pos }) carries in a simulated match, in percent, read off the engine itself: { [line]: { atk, def } }. */
export function lineShares(men) {
  return Object.fromEntries(LINES.map((pos) => [pos, strength({ players: men.map((p) => ({ pos: p.pos, ovr: p.pos === pos ? 100 : 0 })) })]));
}
let sharesMemo = null;
/** lineShares of a formation, or null. */
export function formationShares(formation) {
  if (!sharesMemo) sharesMemo = Object.fromEntries(FORMATION_IDS.map((f) => [f, lineShares(FORMATIONS[f].slots)]));
  return Object.prototype.hasOwnProperty.call(sharesMemo, formation) ? sharesMemo[formation] : null;
}

/**
 * A formation in words, or null for an unknown one: { id, name ('3-2-1'), gives, costs (two to four words each, true for a simulated match and for
 * one by hand), when (the team it suits), men: { FW, MF, DF, GK }, attack, defence: [{ pos, name ('공격수'), pct }] (who carries them
 * in a simulated match, most first; the percent add up to about 100) }.
 */
export function formationInfo(formation) {
  const s = formationShares(formation);
  if (!s) return null;
  const f = FORMATIONS[formation], rows = (k) => LINES.map((pos) => ({ pos, name: POS_NAME[pos], pct: Math.round(s[pos][k]) })).filter((r) => r.pct > 0).sort((a, b) => b.pct - a.pct);
  return { id: String(formation), name: f.name, ...WORDS[formation], men: Object.fromEntries(LINES.map((p) => [p, f.slots.filter((x) => x.pos === p).length])), attack: rows('atk'), defence: rows('def') };
}

// ---------------------------------------------------------------------------
// The team in numbers
// ---------------------------------------------------------------------------

/**
 * A team's lines: { avg, chem, lines: { FW, MF, DF, GK } (the mean OVR of each, stars included), cards, ovrs } or null. team = { formation, ids, stars?,
 * at? } as finishedTeams, bestXITeam (with `save`: its stars are looked up) or a profile's xi gives it.
 */
export function teamLines(team, save = null) {
  const f = isObj(team) && Object.prototype.hasOwnProperty.call(FORMATIONS, team.formation) ? FORMATIONS[team.formation] : null;
  const byId = buildDB().byId, ids = f && Array.isArray(team.ids) && team.ids.length === 7 ? team.ids : [];
  const cards = ids.map((id) => (typeof id === 'string' && Object.prototype.hasOwnProperty.call(byId, id) ? byId[id] : null));
  if (cards.length !== 7 || cards.some((c) => !c)) return null;
  // only the 베스트 VII plays with stars (a drafted team never does)
  const xi = Array.isArray(team.stars) || team.bestxi === true || team.at === -1;
  const stars = Array.isArray(team.stars) ? team.stars : xi && save ? slotStars(save, ids) : [];
  const ovrs = cards.map((c, i) => c.ovr + Math.max(0, Math.min(5, Math.trunc(Number(stars[i])) || 0)) * enhGain(c.id));
  return {
    formation: String(team.formation), cards, ovrs, avg: mean(ovrs), chem: teamStats(team.formation, ids).chem, xi,
    lines: Object.fromEntries(LINES.map((pos) => [pos, mean(ovrs.filter((_, i) => f.slots[i].pos === pos))])),
  };
}

// ---------------------------------------------------------------------------
// Its name: "<who> <how>", 강현 철벽 수비. `who` are the labs, `how` is what the team has most of compared with other teams.
// ---------------------------------------------------------------------------

// What is usual, [mean, spread], measured on 2026-12-23 over 8,000 drafted teams (every formation, five ways to draft) and 1,200 베스트 VII
// (albums of every size, stars put on their own line-up). A line: how far its mean OVR is from the team's, by the number of its
// men; a style group: how many of the seven have one of its styles. `flat`: a team is even when its lines differ by no more.
const USUAL = Object.freeze({
  draft: {
    FW: { 1: [3, 2.9], 2: [2.6, 2.15] }, MF: { 1: [1.3, 4.4], 2: [0.9, 3], 3: [0.7, 2.1] }, DF: { 2: [-0.9, 2.5], 3: [-0.9, 1.85] }, GK: { 1: [-3.6, 4.7] },
    chem: [34, 16], even: [9.6, 3.9], flat: 6, star: [0.4, 0.6], stars: 2, score: [0.9, 0.8], pass: [0.6, 0.7], ball: [1.1, 0.75], phys: [0.75, 0.8],
  },
  xi: {
    FW: { 1: [7.1, 10.4], 2: [1.3, 6.4] }, MF: { 1: [3.5, 7.8], 2: [-0.4, 5.9], 3: [-1.5, 4.5] }, DF: { 2: [3.8, 6.6], 3: [1.3, 4.4] }, GK: { 1: [-9.8, 6] },
    chem: [68, 19], even: [20.6, 8.5], flat: 10, star: [4.1, 1.6], stars: 6, score: [0.7, 0.8], pass: [3, 1.4], ball: [1.8, 0.8], phys: [3, 1.1],
  },
});
const LINE_NAME = Object.freeze({ FW: { 1: '원톱 공격', 2: '투톱 공격' }, MF: { 1: '중원의 심장', 2: '중원 콤비', 3: '중원 장악' }, DF: { 2: '철벽 수비', 3: '철벽 스리백' }, GK: { 1: '든든한 골문' } });
// a pair is no legion: the name for two of the seven, for more of them, and what they share
const GROUP_NAME = Object.freeze({ score: ['골잡이 콤비', '골잡이 군단', '득점 스타일'], pass: ['패스 콤비', '패스 축구', '패스 스타일'], ball: ['드리블 콤비', '드리블 군단', '볼 컨트롤'], phys: ['철인 콤비', '철인 군단', '피지컬'] });
const LAB_OF_TEAM = 4;

/** Everything that could name this team: [{ id, how, why, score }]; only what is true of it. */
function traitsOf(t) {
  const out = [], usual = USUAL[t.xi ? 'xi' : 'draft'], z = (x, [m, sd]) => (x - m) / sd, add = (id, how, why, score) => out.push({ id, how, why, score });
  const f = FORMATIONS[t.formation], vals = Object.values(t.lines);
  for (const pos of LINES) {
    const n = f.slots.filter((s) => s.pos === pos).length, ovr = Math.round(t.lines[pos]), over = t.lines[pos] - t.avg;
    // a strong line is stronger than the team is; a keeper is measured against keepers, who are weaker by nature
    if (over >= (pos === 'GK' ? 0 : 1)) add(pos, LINE_NAME[pos][n], `${POS_NAME[pos]}${n > 1 ? ' 평균' : ''} ${ovr}`, z(over, usual[pos][n]));
  }
  if (t.chem >= 50) add('chem', '찰떡 호흡', `케미 ${t.chem}`, z(t.chem, usual.chem));
  const spread = Math.max(...vals) - Math.min(...vals);
  if (Math.round(spread) <= usual.flat) add('even', '고른 전력', `라인 차이 ${Math.round(spread)}`, z(-spread, [-usual.even[0], usual.even[1]]));
  const stars = t.cards.filter((c) => c.tier === 'star' || c.tier === 'leg').length;
  if (stars >= usual.stars) add('star', stars > 2 ? '별들의 팀' : '스타 콤비', `스타 이상 ${stars}명`, z(stars, usual.star));
  for (const g of STYLE_GROUPS) {
    const n = t.cards.filter((c) => stylesOfCard(c).some((s) => s.group === g.id)).length;
    if (GROUP_NAME[g.id] && n >= 2) add(g.id, GROUP_NAME[g.id][n > 2 ? 1 : 0], `${GROUP_NAME[g.id][2]} ${n}명`, z(n, usual[g.id]));
  }
  return out.sort((a, b) => b.score - a.score);
}

/** The labs of a team in a word: { who, why }. */
function labsOf(t) {
  const n = {};
  for (const c of t.cards) n[c.lab] = (n[c.lab] | 0) + 1;
  const row = Object.keys(LAB).filter((k) => n[k]).sort((a, b) => n[b] - n[a]), [a, b] = row, mark = (k) => LAB[k].mark;
  if (n[a] >= LAB_OF_TEAM) return { who: mark(a), why: `${mark(a)} ${n[a]}명` };
  if (n[a] === 3 && n[b] === 3) return { who: `${mark(a)}·${mark(b)}`, why: `${mark(a)} · ${mark(b)} 3명씩` };
  return n[a] === 3 ? { who: `${mark(a)} 연합`, why: `${mark(a)} 3명` } : { who: '연합', why: '네 연구실' };   // seven men, no lab with three: all four are there
}

/**
 * The name of a team: { name ('강현 철벽 수비'), who ('강현'), how ('철벽 수비'), why ('강현 4명 · 수비수 평균 89'), trait (what gave `how`:
 * 'FW' | 'MF' | 'DF' | 'GK' | 'chem' | 'even' | 'star' | 'score' | 'pass' | 'ball' | 'phys' | 'plain') } or null when it is no team. team as for teamLines: a row of
 * finishedTeams, G.bestXITeam(save) with `save`, or a profile's xi. The same team always has the same name.
 */
export function teamStyle(team, save = null) {
  const t = teamLines(team, save);
  if (!t) return null;
  const labs = labsOf(t), top = traitsOf(t)[0] || { id: 'plain', how: '도전자들', why: `평균 ${Math.round(t.avg)}` };
  return { name: `${labs.who} ${top.how}`, who: labs.who, how: top.how, why: `${labs.why} · ${top.why}`, trait: top.id };
}
