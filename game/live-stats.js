// live-stats.js - who did what in a match: counted tick by tick from what happened (the events) and from how the bodies ran,
// shown only after the match. st.tal is the count so far; statsOf() is what the result screen and the other browser get.

import { DT, N, clamp, hyp } from './live-base.js';
import { PASSES, SHOTS } from './live-words.js';

/** What is counted for a man, in the order it travels: goals, assists, shots, on target, passes, of these arrived, balls won, saves, metres, best speed (m/s). */
export const COUNTS = Object.freeze(['goals', 'assists', 'shots', 'on', 'passes', 'done', 'steals', 'saves', 'dist', 'top']);
const nobody = () => Object.fromEntries(COUNTS.map((k) => [k, 0]));

/**
 * The count of a new match: men = one line each · own = ticks each side had the ball · n = the last event counted ·
 * pass = who played the pass that is on its way (-1) · fed = whose pass the present man on the ball got: [from, to] ·
 * shot = the shot on its way: [by, on target, saved].
 */
export const newTally = () => ({ men: Array.from({ length: N * 2 }, nobody), own: [0, 0], n: 0, pass: -1, fed: null, shot: null });

const sideOf = (i) => (i < N ? 0 : 1);
/** Whose pass man k scored from, or -1. */
export const assistOf = (st, k) => (st.tal.fed && st.tal.fed[1] === k ? st.tal.fed[0] : -1);

/** The end of a tick of play: the runs and the ball, then every event that is new. */
export function tally(st) {
  const t = st.tal, b = st.ball;
  if (st.phase === 'play') {
    st.players.forEach((p, i) => {
      const v = hyp(p.vx, p.vy), m = t.men[i];
      m.dist += v * DT;
      if (v > m.top) m.top = v;
    });
    if (b.owner >= 0) t.own[sideOf(b.owner)] += 1;
  }
  for (const e of st.ev.list) if (e.n > t.n) { t.n = e.n; count(t, e); }
}

/** Man i has the ball now, `from` whoever: a pass has arrived, or has been cut out. */
function got(t, i) {
  if (t.pass >= 0 && t.pass !== i) {
    if (sideOf(t.pass) === sideOf(i)) { t.men[t.pass].done += 1; t.fed = [t.pass, i]; }
    else t.men[i].steals += 1;
  }
  if (t.fed && sideOf(t.fed[0]) !== sideOf(i)) t.fed = null;
  t.pass = -1;
}

function count(t, e) {
  const m = e.actor >= 0 ? t.men[e.actor] : null;
  if (!m) return;
  if (PASSES.includes(e.name)) {
    t.shot = null;
    t.pass = -1;
    if (e.name === 'pass' && e.extra === 1) return;   // the kick-off goes back by itself
    m.passes += 1; t.pass = e.actor;
  } else if (SHOTS.includes(e.name)) { m.shots += 1; t.shot = [e.actor, 0, 0]; t.pass = -1; }
  else if (e.name === 'touch') { if (e.extra !== 2) { got(t, e.actor); t.shot = null; } }
  else if (e.name === 'steal' || (e.name === 'slide' && e.extra === 1)) { m.steals += 1; t.pass = -1; t.fed = null; t.shot = null; }
  else if (e.name === 'catch' || e.name === 'parry') {
    const s = t.shot;
    if (s && sideOf(s[0]) !== sideOf(e.actor)) {
      if (!s[1]) { s[1] = 1; t.men[s[0]].on += 1; }
      if (!s[2]) { s[2] = 1; m.saves += 1; }
      t.fed = null;
      if (e.name === 'catch') t.shot = null;
    } else if (e.name === 'catch') got(t, e.actor);
  } else if (e.name === 'goal') {
    m.goals += 1;
    if (e.other >= 0) t.men[e.other].assists += 1;
    // a ball that goes in was a shot on target, whatever it was meant to be
    const s = t.shot && t.shot[0] === e.actor ? t.shot : null;
    if (!s) m.shots += 1;
    if (!s || !s[1]) m.on += 1;
    t.shot = null; t.fed = null; t.pass = -1;
  } else if (e.name === 'own') { t.shot = null; t.fed = null; t.pass = -1; }
}

/** What a match says about its men: { men: [14 x COUNTS], own: the home side's share of the ball in percent, score }. */
export function statsOf(st) {
  const [a, b] = st.tal.own;
  return { men: st.tal.men.map((m) => ({ ...m, dist: Math.round(m.dist), top: Math.round(m.top * 10) / 10 })), own: a + b > 0 ? Math.round((100 * a) / (a + b)) : 50, score: st.score.slice() };
}

/** What the 활약 of a man goes by: everybody begins at `from`; the first goal, every further one, an assist, a shot on target that did not go in, a save, a ball won, a pass that arrived (at most `passes` in all) and one that did not, a win or a loss, a goal his keeper lets in. */
const WORTH = { from: 6, goal: 1.3, more: 0.8, assist: 0.8, on: 0.15, save: 0.35, steal: 0.15, done: 0.05, passes: 0.8, gone: 0.05, result: 0.3, let: 0.3 };
/**
 * The 활약 of a man, 3.0 .. 10.0, from nothing but the counts of the match: man = his line of statsOf(), side = { gf, ga, keeper }: the goals his
 * side scored and conceded, and whether he kept its goal.
 */
export function ratingOf(man, side = {}) {
  const w = WORTH, { gf = 0, ga = 0, keeper = false } = side;
  const v = w.from + (man.goals ? w.goal + (man.goals - 1) * w.more : 0) + man.assists * w.assist + Math.max(0, man.on - man.goals) * w.on + man.saves * w.save + man.steals * w.steal
    + clamp(man.done * w.done - (man.passes - man.done) * w.gone, -w.passes, w.passes) + Math.sign(gf - ga) * w.result - (keeper ? ga * w.let : 0);
  return Math.round(clamp(v, 3, 10) * 10) / 10;
}

/** The 활약 of all fourteen, by their place: stats = statsOf() or what arrived at the end of a match. */
export const ratingsOf = ({ men, score }) => men.map((m, i) => { const s = sideOf(i); return ratingOf(m, { gf: score[s], ga: score[1 - s], keeper: i % N === N - 1 }); });

/** The best man of the match, his place 0 .. 13: who has the highest 활약; of several alike the one with more goals, then assists, saves and passes. */
export function bestPlayer(stats) {
  const worth = ratingsOf(stats).map((v, i) => { const m = stats.men[i]; return v * 1e4 + m.goals * 100 + m.assists * 50 + m.saves * 10 + m.steals * 3 + m.done; });
  return worth.indexOf(Math.max(...worth));
}

/** The same as it travels with the end of a match: [own, [14 x the numbers in the order of COUNTS]] (speed in tenths). */
export const packStats = (s) => [s.own, s.men.map((m) => COUNTS.map((k) => Math.round(k === 'top' ? m[k] * 10 : m[k])))];
/** ... and read back strictly (it comes from the other browser): the shape of statsOf(), or null. */
export function readStats(raw, score) {
  if (!Array.isArray(raw) || raw.length !== 2 || !Array.isArray(raw[1]) || raw[1].length !== N * 2) return null;
  const num = (v, hi) => (Number.isInteger(v) && v >= 0 ? clamp(v, 0, hi) : null);
  const men = raw[1].map((r) => {
    if (!Array.isArray(r) || r.length !== COUNTS.length) return null;
    const m = {};
    for (let i = 0; i < COUNTS.length; i++) {
      const v = num(r[i], COUNTS[i] === 'dist' ? 9999 : 999);
      if (v === null) return null;
      m[COUNTS[i]] = COUNTS[i] === 'top' ? v / 10 : v;
    }
    return m;
  });
  const own = num(raw[0], 100);
  if (own === null || men.includes(null)) return null;
  return { men, own, score: Array.isArray(score) ? score.slice(0, 2) : [0, 0] };
}
