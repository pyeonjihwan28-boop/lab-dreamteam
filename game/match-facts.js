// match-facts.js - why a simulated match ended as it did: up to three facts, each true of the two teams that played and read off the
// engine that played them (sim.js strength, matchOdds). No DOM; a result is only read, never changed.

import { POS_NAME, FORMATIONS, FORMATION_IDS } from './data.js';
import { matchOdds, strength } from './sim.js';
import { teamStats } from './logic.js';
import { formationShares, lineShares } from './team-style.js';

const isObj = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const LINES = ['FW', 'MF', 'DF', 'GK'];
const COUNT = ['', '한 명', '둘', '셋'];
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
const line = (players, pos) => players.filter((p) => p.pos === pos).map((p) => p.ovr);

/** 'W' | 'D' | 'L' of a result as league.js gives it, '' for none. */
export function outcomeOf(res) {
  const w = isObj(res) && res.ok === true && res.shootout !== true && isObj(res.match) ? res.match.winner : undefined;
  return w === undefined ? '' : w === 'DT' ? 'W' : w === 'OP' ? 'L' : 'D';
}

/**
 * What decided a simulated match (경기장, 스페셜, 토너먼트, 온라인): [{ id, good, name, value, text }], at most three, the most important
 * first; after a win what was good comes first, after a defeat what was missing, with something good at the end when there is any.
 * id: 'power' (the two 경기력) · 'line' (a line against theirs) · 'formation' · 'chem' · 'luck' (it went against the chances) · 'scorer' · 'nil' · 'pk'.
 * [] for a match by hand (res.live: the two teams did not decide it) and for anything that is no result.
 */
export function matchFacts(res) {
  try {
    const out = outcomeOf(res);
    if (!out || res.live === true || !isObj(res.team) || !isObj(res.opp)) return [];
    const mine = res.team.players, theirs = res.opp.players, m = res.match;
    if (!Array.isArray(mine) || !Array.isArray(theirs) || !mine.length || !theirs.length) return [];
    const facts = [], add = (id, good, weight, name, value) => facts.push({ id, good, weight, name, value, text: `${name}${['luck', 'formation', 'chem'].includes(id) ? ' · ' : ' '}${value}` });
    const a = strength({ players: mine }), b = strength({ players: theirs });

    // the chances of these two teams. In a knockout a level match is an even shootout
    const o = matchOdds(a, b), ko = Array.isArray(m.pk) || typeof res.round === 'number', win = Math.round(100 * (ko ? o.win + o.draw / 2 : o.win)), loss = Math.round(100 * o.loss);
    // (these two: the number before kick-off is a mean over all the opponents that may come)
    const luck = (good, weight, name) => add('luck', good, weight, name, `이 상대 승률 ${Math.max(1, Math.min(99, win))}%`);
    if (out === 'W' && win < 40) luck(true, 100 - win, '이변');
    if (out === 'L' && win >= 50) luck(false, win, '아쉬운 패배');
    if (out === 'D' && win >= 50) luck(false, win, '아쉬운 무승부');
    if (out === 'D' && loss >= 50) luck(true, loss, '값진 무승부');
    if (Array.isArray(m.pk)) add('pk', out === 'W', 9, '승부차기', `${m.pk[0]} 대 ${m.pk[1]}`);

    const ahead = Math.round(res.team.power) - Math.round(res.opp.power);
    if (Math.abs(ahead) >= 2) add('power', ahead > 0, 2 * Math.abs(ahead), '경기력', `${Math.round(res.team.power)} 대 ${Math.round(res.opp.power)}`);

    // What a line is worth: its share of the attack and of the defence, against theirs. Over all the lines these add up to the whole difference
    const mid = (mean(mine.map((p) => p.ovr)) + mean(theirs.map((p) => p.ovr))) / 2, sa = lineShares(mine), sb = lineShares(theirs), lines = [];
    for (const pos of LINES) {
      const x = line(mine, pos), y = line(theirs, pos);
      if (!x.length || !y.length) continue;
      const w = ((sa[pos].atk + sa[pos].def) * (mean(x) - mid) - (sb[pos].atk + sb[pos].def) * (mean(y) - mid)) / 100, u = Math.round(mean(x)), v = Math.round(mean(y));
      // only a difference that can be seen in the two numbers, and that points the same way
      if (Math.abs(u - v) >= 3 && (u > v) === (w > 0)) lines.push({ pos, good: u > v, w: Math.abs(w), text: `${u} 대 ${v}` });
    }
    for (const good of [true, false]) { const top = lines.filter((l) => l.good === good).sort((x, y) => y.w - x.w)[0]; if (top) add('line', good, top.w, POS_NAME[top.pos], top.text); }

    // The formation: it gives one line more to carry than the others do. Good when that line is the team's strong one
    const f = String(res.team.formation), own = formationShares(f), ids = Array.isArray(res.team.ids) ? res.team.ids : [];
    if (own && mine.length === 7) {
      const all = FORMATION_IDS.map(formationShares), avg = mean(mine.map((p) => p.ovr));
      const more = LINES.map((pos) => ({ pos, by: own[pos].atk + own[pos].def - mean(all.map((s) => s[pos].atk + s[pos].def)), over: mean(line(mine, pos)) - avg }));
      const w = more.reduce((n, x) => n + (x.by * x.over) / 100, 0), top = more.filter((x) => x.by > 0 && Math.abs(x.over) >= 2 && (x.over > 0) === (w > 0)).sort((x, y) => Math.abs(y.by * y.over) - Math.abs(x.by * x.over))[0];
      if (top && Math.abs(w) >= 0.7) add('formation', w > 0, 2.5 * Math.abs(w), FORMATIONS[f].name, `${w > 0 ? '강한' : '약한'} ${POS_NAME[top.pos]} ${COUNT[FORMATIONS[f].slots.filter((s) => s.pos === top.pos).length]}`);
    }

    const ts = ids.length === 7 && own ? teamStats(f, ids) : null, bonus = ts ? ts.chemBonus * (res.twist === 'chem2' ? 2 : 1) : 0;
    if (bonus > 0) add('chem', true, 2 * bonus, `케미 ${ts.chem}`, `능력치 +${bonus}`);
    else if (ts) add('chem', false, 1.5, `케미 ${ts.chem}`, '보너스 없음');

    const goals = {};
    for (const s of Array.isArray(m.scorers) ? m.scorers : []) if (isObj(s) && s.team === 'DT' && s.name) goals[s.name] = (goals[s.name] | 0) + 1;
    const best = Object.keys(goals).sort((x, y) => goals[y] - goals[x])[0];
    if (best && goals[best] >= 2) add('scorer', true, 3.5 * goals[best] - 3, best, `${goals[best]}골`);
    const keeper = mine.find((p) => p.pos === 'GK');
    if (m.ga === 0 && keeper && keeper.name) add('nil', true, 7, keeper.name, '무실점');

    // two teams that were level in everything
    if (!facts.some((x) => out === 'D' || x.good === (out === 'W'))) luck(out !== 'L', 1, '팽팽한 승부');

    const by = (good) => facts.filter((x) => x.good === good).sort((x, y) => y.weight - x.weight);
    const list = out === 'L' ? [...by(false).slice(0, 2), ...by(true).slice(0, 1)] : out === 'W' ? [...by(true), ...by(false).filter((x) => x.weight >= 4).slice(0, 1)] : [...facts].sort((x, y) => y.weight - x.weight);
    return list.slice(0, 3).map(({ weight, ...x }) => x); // eslint-disable-line no-unused-vars -- the weight only orders them
  } catch { return []; }
}
