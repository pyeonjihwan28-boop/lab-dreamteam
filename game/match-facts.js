// match-facts.js - why a simulated match ended as it did: up to three facts, each true of the two teams that played and read off the
// engine that played them (sim.js strength, matchOdds). And what went well in a match by hand, from its statistics.
// No DOM; a result is only read, never changed.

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

/** What a team brings to every one of its matches: true each time, so it stands behind what happened in this one. */
const STEADY = ['formation', 'chem'];
const heavier = (x, y) => STEADY.includes(x.id) - STEADY.includes(y.id) || y.weight - x.weight;
/** At most three facts, the heaviest first: after a win the good ones, after a defeat what was missing and then something good. */
function inOrder(facts, out) {
  const by = (good) => facts.filter((x) => x.good === good).sort(heavier);
  const list = out === 'L' ? [...by(false).slice(0, 2), ...by(true).slice(0, 1)] : out === 'W' ? [...by(true), ...by(false).filter((x) => x.weight >= 4).slice(0, 1)] : [...facts].sort(heavier);
  return list.slice(0, 3).map(({ weight, ...x }) => x); // eslint-disable-line no-unused-vars -- the weight only orders them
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
      if (top && Math.abs(w) >= 0.7) add('formation', w > 0, 2.5 * Math.abs(w), FORMATIONS[f].name, w > 0 ? `강한 ${POS_NAME[top.pos]} ${COUNT[FORMATIONS[f].slots.filter((s) => s.pos === top.pos).length]}` : `${POS_NAME[top.pos]} 몫이 큼`);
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

    return inOrder(facts, out);
  } catch { return []; }
}

// ---------------------------------------------------------------------------
// A match by hand: there the players decided it, so its statistics speak
// ---------------------------------------------------------------------------
const whole = (n) => Math.max(0, Math.trunc(Number(n)) || 0);
/** The numbers of a finished match by hand for one side, from what live-net.js gives to onEnd (score, stats); `side` 0 | 1. */
export function handSums(end, side) {
  const e = isObj(end) ? end : {}, score = Array.isArray(e.score) ? e.score : [0, 0], st = isObj(e.stats) ? e.stats : {};
  const men = Array.isArray(st.men) ? st.men.slice(side * 7, side * 7 + 7).map((m) => (isObj(m) ? m : {})) : [];
  const sum = (k) => men.reduce((n, m) => n + whole(m[k]), 0), goals = men.map((m) => whole(m.goals)), top = Math.max(0, ...goals);
  const gf = whole(score[side]), ga = whole(score[1 - side]), own = Math.min(100, whole(st.own));
  return { gf, ga, by: gf - ga, win: gf > ga, top, best: top ? goals.indexOf(top) : -1, assists: sum('assists'), on: sum('on'), passes: sum('passes'), done: sum('done'), steals: sum('steals'), saves: sum('saves'), own: men.length ? (side ? 100 - own : own) : 50 };
}

/** What to try next time, by what was missing: things the keys can do (SPEC: a shot within 30 m is always on target, the yellow circle is the reach of a tackle). */
const TRY = Object.freeze({ on: '골대 30m 안에서 슛', pass: '가까운 동료에게 짧은 패스', steals: '노란 원 안에서 태클', own: '빈 동료에게 패스', finish: '키퍼 반대쪽으로 슛' });

/**
 * A match by hand in up to three facts, in the shape and the order of matchFacts (my number first), and after a draw or a defeat one thing to
 * try: { facts, tip: { id, text } | null }. `end` as live-net.js gives it to onEnd. id: 'on' (shots on target) · 'pass' · 'steals' · 'own' (the ball) · 'finish' ·
 * 'saves' · 'nil' · 'scorer' · 'even'. Empty for a match that was not played to its end. Never throws.
 */
export function handReport(end) {
  const none = { facts: [], tip: null };
  try {
    if (!isObj(end) || end.reason !== 'full' || !Array.isArray(end.score) || !isObj(end.stats) || !Array.isArray(end.stats.men)) return none;
    const me = end.me === 1 ? 1 : 0, a = handSums(end, me), b = handSums(end, 1 - me), facts = [];
    const add = (id, good, weight, name, value) => facts.push({ id, good, weight, name, value, text: `${name} ${value}` });
    // only a difference that is no accident of one or two actions, weighed by how clear it is
    const pair = (id, name, x, y, min, unit = '') => { if (Math.abs(x - y) >= min) add(id, x > y, (3 * Math.abs(x - y)) / min, name, `${x}${unit} 대 ${y}${unit}`); };
    pair('on', '유효 슛', a.on, b.on, 2);
    if (a.passes >= 8 && b.passes >= 8) pair('pass', '패스 성공', Math.round((100 * a.done) / a.passes), Math.round((100 * b.done) / b.passes), 8, '%');
    pair('steals', '공 뺏기', a.steals, b.steals, Math.max(4, Math.round(0.2 * Math.max(a.steals, b.steals))));
    pair('own', '점유', a.own, 100 - a.own, 14, '%');
    if (a.on >= 4 && a.gf >= a.on * 0.6) add('finish', true, 5, '마무리', `유효 슛 ${a.on}개에 ${a.gf}골`);
    if (a.on >= 5 && a.gf <= a.on * 0.2) add('finish', false, 6, '마무리', `유효 슛 ${a.on}개에 ${a.gf}골`);
    if (a.ga === 0 && b.on >= 1) add('nil', true, 6, '무실점', `상대 유효 슛 ${b.on}개`);
    else if (a.saves >= 3) add('saves', true, 1.5 * a.saves, '선방', `${a.saves}번`);
    const men = Array.isArray(end.teams) && isObj(end.teams[me]) ? end.teams[me].players : null, best = Array.isArray(men) && a.top >= 2 ? men[a.best] : null;
    if (isObj(best) && best.name) add('scorer', true, 3 * a.top - 1, best.name, `${a.top}골`);
    const out = a.by > 0 ? 'W' : a.by < 0 ? 'L' : 'D';
    if (Math.abs(a.by) <= 1 && !facts.some((x) => out === 'D' || x.good === (out === 'W'))) add('even', out !== 'L', 1, '팽팽한 승부', `${a.gf} 대 ${a.ga}`);
    const missing = facts.filter((x) => !x.good && TRY[x.id]).sort((x, y) => y.weight - x.weight)[0];
    return { facts: inOrder(facts, out), tip: out !== 'W' && missing ? { id: missing.id, text: TRY[missing.id] } : null };
  } catch { return none; }
}
