// live-snap.js - what the screen gets of a match, and how it travels.
//
//   frameOf(state)      the frame: the match at one moment in metres and seconds, for the view, the HUD and the sound
//   snapOf(state)       the same as a small picture (at most PICTURE_MAX letters) for the other browser
//   readSnap(picture)   ... read strictly there: a frame again, or null
//   mixFrames, aheadOf  the frame between two frames, and a moment after one
//
// MATCH_CONTRACT.md shows both shapes with an example and says how a field is added.

import { FIELD, N, T, TICK_HZ, clamp, dangerOf, hyp, isObj } from './live-base.js';
import { dribbleWait } from './live-move.js';
import { PK_MAX } from './live-pens.js';
import { MOODS, PLAN_CODES, moodOf } from './live-tactics.js';
import { ACT_KINDS, EVENTS, PHASES } from './live-words.js';

const SECOND = 1 / TICK_HZ;
const MEN = N * 2;

/* ------------------------------------------------------------------ the frame */

/** The match at this moment as everything that shows it wants it; MATCH_CONTRACT.md "Frame". */
export function frameOf(st) {
  const b = st.ball, left = (st.len - st.clock) * SECOND, lead = st.score[0] - st.score[1];
  return {
    tick: st.tick, clock: st.clock * SECOND, phase: st.phase, score: [st.score[0], st.score[1]], et: st.et ? 1 : 0, soon: soonOf(st), win: st.win,
    ball: { x: b.x, y: b.y, z: b.z, vx: b.vx, vy: b.vy, vz: b.vz, spin: { side: b.spin.side, back: b.spin.back }, owner: b.owner, to: b.to },
    players: st.players.map((p) => ({ x: p.x, y: p.y, vx: p.vx, vy: p.vy, dir: Math.atan2(p.dy, p.dx), run: p.run, act: p.act ? actOf(p.act) : null })),
    ctl: [st.ctl[0], st.ctl[1]], next: [st.next[0], st.next[1]],
    drb: st.ctl.map((i) => clamp(1 - st.players[i].drbCd * SECOND / dribbleWait(st.players[i]), 0, 1)), sta: st.ctl.map((i) => st.players[i].sta),
    plan: [st.plan[0], st.plan[1]], mood: [moodOf(lead, left), moodOf(-lead, left)], danger: dangerOf(st),
    goals: st.goals.map((g) => ({ side: g.side, slot: g.slot, minute: g.minute })),
    events: st.ev.list.map((e) => ({ ...e })), pk: st.pk ? readPk(packPk(st.pk)) : null,
  };
}
/** The first whistle is less than SOON_S away (so it is at once when the way in is cut short): the picture has to be at the kick-off now (view/show.js enter). */
const SOON_S = 0.45, soonOf = (st) => (st.phase === 'ready' && !st.clock && !st.et && st.phaseT <= T(SOON_S) ? 1 : 0);
const actOf = (a) => ({ kind: a.kind, t: a.t * SECOND, len: a.len * SECOND, hit: a.hit < 0 ? -1 : a.hit * SECOND, dir: a.dir, v: a.v });

/**
 * The 승부차기 as numbers: [kick number, the side that kicks, home's goals, away's goals, stage (0 choosing | 1 shown),
 * ticks left, home has chosen, away has chosen, the kick's way, the keeper's way, goal, home's kicks as bits, how
 * many, away's kicks as bits, how many, decided by the toss]. The ways are only said once the kick is shown.
 */
function packPk(pk) {
  const bits = (l) => l.reduce((a, v, i) => a | ((v ? 1 : 0) << i), 0);
  const shown = pk.stage === 1;
  return [pk.n, pk.side, pk.sc[0], pk.sc[1], pk.stage, Math.max(0, pk.t), pk.pick[0] >= 0 ? 1 : 0, pk.pick[1] >= 0 ? 1 : 0, shown ? pk.kd : 1, shown ? pk.gd : 1, shown && pk.done ? pk.goal : 0,
    bits(pk.log[0]), pk.log[0].length, bits(pk.log[1]), pk.log[1].length, pk.toss ? 1 : 0];
}
/** ... and for the screen: { n, side, sc, stage, t (s left), picked [home, away], kd, gd, goal, log [[1|0, ...], [...]], toss } or null. */
function readPk(raw) {
  if (!Array.isArray(raw) || raw.length !== 16 || !raw.every((x) => Number.isInteger(x) && x >= 0 && x < 1e6)) return null;
  const v = raw, list = (bits, n) => Array.from({ length: Math.min(n, PK_MAX) }, (_, i) => (bits >> i) & 1);
  return {
    n: Math.min(v[0], 99), side: v[1] === 1 ? 1 : 0, sc: [Math.min(v[2], 99), Math.min(v[3], 99)], stage: v[4] === 1 ? 1 : 0, t: Math.min(v[5], T(30)) * SECOND,
    picked: [v[6] === 1, v[7] === 1], kd: Math.min(v[8], 2), gd: Math.min(v[9], 2), goal: v[10] === 1 ? 1 : 0, log: [list(v[11], v[12]), list(v[13], v[14])], toss: v[15] === 1 ? 1 : 0,
  };
}

/* ------------------------------------------------------------------ the picture that travels */

/** A match counts its steps from before 0 (live-sim.js WHISTLE_AT); a picture carries them from this much earlier, so that they are never below 0. */
const FROM_TICK = T(10);
/** The longest picture (letters of JSON); tests/live-snap.test.js builds the worst one. */
export const PICTURE_MAX = 650;
/** Numbers are written in base 36 with a fixed number of letters each, so a field's length says how many there are. */
const put = (v, n) => clamp(Math.round(v) || 0, 0, 36 ** n - 1).toString(36).padStart(n, '0');
const get = (s, at, n) => parseInt(s.substr(at, n), 36);
/** The least a place can be (m): behind the goal lines, in the nets. */
const EDGE = 6;
const cm = (v) => (v + EDGE) * 100;
const DIRS = 1296;   // steps of a full turn (two letters)
const turn = (rad) => ((Math.round((rad / (2 * Math.PI)) * DIRS) % DIRS) + DIRS) % DIRS;
const rad = (n) => { const a = (n / DIRS) * 2 * Math.PI; return a > Math.PI ? a - 2 * Math.PI : a; };
/** An event is repeated in the pictures of this long (s), the newest EV_MAX of them (EV_PENS in a 승부차기): a lost picture loses nothing. */
const EV_BACK_S = 0.25;
const EV_MAX = 5, EV_PENS = 3;
const ACT_L = 11, EV_L = 18, GOAL_L = 3, GOALS_MAX = 12;
const NOBODY = 35;

/** The picture of a state: MATCH_CONTRACT.md "Picture". */
export function snapOf(st) {
  const b = st.ball, f = { drb: st.ctl.map((i) => 1 - st.players[i].drbCd * SECOND / dribbleWait(st.players[i])), sta: st.ctl.map((i) => st.players[i].sta) };
  const left = (st.len - st.clock) * SECOND, lead = st.score[0] - st.score[1], pct = (v) => Math.round(clamp(v, -1, 1) * 100);
  let p = '', h = '', a = '', r = 0;
  st.players.forEach((m, i) => {
    p += put(cm(m.x), 3) + put(cm(m.y), 3);
    h += put(turn(Math.atan2(m.dy, m.dx)), 2);
    if (m.run) r |= 1 << i;
    if (m.act) a += put(i, 1) + put(ACT_KINDS.indexOf(m.act.kind), 1) + put(m.act.t, 2) + put(m.act.len, 2) + put(m.act.hit + 1, 2) + put(turn(m.act.dir), 2) + put(m.act.v, 1);
  });
  const events = st.ev.list.filter((e) => st.tick - e.tick <= T(EV_BACK_S)).slice(st.pk ? -EV_PENS : -EV_MAX);
  const o = {
    n: st.tick + FROM_TICK, c: st.clock, ph: [PHASES.indexOf(st.phase), (st.et ? 1 : 0) + 2 * soonOf(st), st.win], sc: [st.score[0], st.score[1]],
    p, h, b: [Math.round(b.x * 100), Math.round(b.y * 100), Math.round(b.z * 100), b.owner, b.to, pct(b.spin.side), pct(b.spin.back)],
    ct: [st.ctl[0], st.ctl[1], st.next[0], st.next[1]], g: [pct(f.drb[0]), pct(f.drb[1]), pct(f.sta[0]), pct(f.sta[1])].map((v) => Math.max(0, v)), r, a,
    e: [st.ev.n, events.map((e) => put(st.tick - e.tick, 1) + put(EVENTS.indexOf(e.name), 2) + put(e.actor < 0 ? NOBODY : e.actor, 1) + put(e.other < 0 ? NOBODY : e.other, 1) + put(cm(e.x), 3) + put(cm(e.y), 3) + put(e.z * 100, 2) + put(e.power * 100, 2) + put(e.extra, 3)).join('')],
    gl: st.goals.slice(-GOALS_MAX).map((g) => put(g.side * MEN + g.slot + N, 1) + put(g.minute, 2)).join(''),
    t: [st.plan[0], st.plan[1], MOODS.indexOf(moodOf(lead, left)), MOODS.indexOf(moodOf(-lead, left)), pct(dangerOf(st))],
  };
  if (st.pk) o.pk = packPk(st.pk);
  return o;
}

/** A list of exactly these whole numbers (each [lowest, highest]), or null. */
const ints = (raw, bounds) => (Array.isArray(raw) && raw.length === bounds.length && raw.every((v, i) => Number.isInteger(v) && v >= bounds[i][0] && v <= bounds[i][1]) ? raw : null);
/** Letters of base 36, `len` of them or a multiple of `per` up to `max` times, or null. */
const letters = (raw, per, max) => (typeof raw === 'string' && raw.length <= per * max && raw.length % per === 0 && /^[0-9a-z]*$/.test(raw) ? raw : null);

/**
 * A picture that came over the network -> its frame, or null when anything in it is not as snapOf() writes it. A word this
 * page does not know (a newer one's act or event) is left out, the rest stays. Speeds are not in a picture: 0 here,
 * mixFrames() finds them between two.
 */
export function readSnap(raw) {
  if (!isObj(raw)) return null;
  const man = [-1, MEN - 1], bit = [0, 1], cent = [0, 100];
  const head = ints([raw.n, raw.c, raw.r], [[0, 1e9], [0, T(1300)], [0, 2 ** MEN - 1]]);
  const ph = ints(raw.ph, [[0, PHASES.length - 1], [0, 3], [-1, 1]]), sc = ints(raw.sc, [[0, 99], [0, 99]]);
  const p = letters(raw.p, 6 * MEN, 1), h = letters(raw.h, 2 * MEN, 1);
  const b = ints(raw.b, [[-EDGE * 100, (FIELD.w + EDGE) * 100], [-EDGE * 100, (FIELD.h + EDGE) * 100], [0, 9999], man, man, [-100, 100], [-100, 100]]);
  const ct = ints(raw.ct, [[0, N - 1], [N, MEN - 1], man, man]), g = ints(raw.g, [cent, cent, cent, cent]);
  const a = letters(raw.a, ACT_L, MEN), gl = letters(raw.gl, GOAL_L, GOALS_MAX);
  const t = ints(raw.t, [[0, PLAN_CODES - 1], [0, PLAN_CODES - 1], [0, 35], [0, 35], [-100, 100]]);
  const en = Array.isArray(raw.e) && raw.e.length === 2 ? ints([raw.e[0]], [[0, 1e9]]) : null, es = en ? letters(raw.e[1], EV_L, EV_MAX) : null;
  const pk = raw.pk === undefined ? null : readPk(raw.pk);
  if (!head || !ph || !sc || !p || !h || !b || !ct || !g || a === null || gl === null || !t || es === null || (raw.pk !== undefined && !pk)) return null;
  const players = [];
  for (let i = 0; i < MEN; i++) {
    const x = get(p, i * 6, 3) / 100 - EDGE, y = get(p, i * 6 + 3, 3) / 100 - EDGE;
    if (x > FIELD.w + EDGE || y > FIELD.h + EDGE) return null;
    players.push({ x, y, vx: 0, vy: 0, dir: rad(get(h, i * 2, 2)), run: (raw.r >> i) & 1, act: null });
  }
  for (let k = 0; k < a.length; k += ACT_L) {
    const i = get(a, k, 1), kind = ACT_KINDS[get(a, k + 1, 1)];
    if (i < MEN && kind) players[i].act = { kind, t: get(a, k + 2, 2) * SECOND, len: Math.max(1, get(a, k + 4, 2)) * SECOND, hit: get(a, k + 6, 2) > 0 ? (get(a, k + 6, 2) - 1) * SECOND : -1, dir: rad(get(a, k + 8, 2)), v: get(a, k + 10, 1) };
  }
  const events = [], many = es.length / EV_L, who = (v) => (v < MEN ? v : -1);
  for (let j = 0; j < many; j++) {
    const k = j * EV_L, name = EVENTS[get(es, k + 1, 2)];
    if (name) events.push({ n: raw.e[0] - (many - 1 - j), tick: raw.n - FROM_TICK - get(es, k, 1), name, actor: who(get(es, k + 3, 1)), other: who(get(es, k + 4, 1)), x: get(es, k + 5, 3) / 100 - EDGE, y: get(es, k + 8, 3) / 100 - EDGE, z: get(es, k + 11, 2) / 100, power: Math.min(100, get(es, k + 13, 2)) / 100, extra: get(es, k + 15, 3) });
  }
  const goals = [];
  for (let k = 0; k < gl.length; k += GOAL_L) {
    const v = get(gl, k, 1);
    if (v < MEN * 2) goals.push({ side: v < MEN ? 0 : 1, slot: (v % MEN) - N, minute: clamp(get(gl, k + 1, 2), 1, 90) });
  }
  return {
    tick: raw.n - FROM_TICK, clock: raw.c * SECOND, phase: PHASES[ph[0]], score: sc.slice(), et: ph[1] & 1, soon: ph[1] >> 1, win: ph[2],
    ball: { x: b[0] / 100, y: b[1] / 100, z: b[2] / 100, vx: 0, vy: 0, vz: 0, spin: { side: b[5] / 100, back: b[6] / 100 }, owner: b[3], to: b[4] },
    players, ctl: [ct[0], ct[1]], next: [ct[2], ct[3]], drb: [g[0] / 100, g[1] / 100], sta: [g[2] / 100, g[3] / 100],
    plan: [t[0], t[1]], mood: [MOODS[t[2]] || '', MOODS[t[3]] || ''], danger: t[4] / 100, goals, events, pk,
  };
}

/* ------------------------------------------------------------------ moments between frames */

/** A step this long (m) between two frames is a new place (a kick-off puts everybody back), not a way. */
const JUMP = 15;
/** An act as it stood `s` seconds later (or earlier, s < 0). */
const later = (a, s) => (a ? { ...a, t: clamp(a.t + s, 0, a.len) } : null);

/**
 * The frame between two frames (u = 0 .. 1), for a smooth screen; the later one's words. With max > 1 the movement from a
 * to b is carried on past b (u up to max), for a moment when the next picture is late. The speeds are those between the two.
 */
export function mixFrames(a, b, u, max = 1) {
  if (!a || !b || a.tick === b.tick) return b || a;
  const t = clamp(u, 0, Math.max(1, max)), span = (b.tick - a.tick) * SECOND, back = (t - 1) * span;
  if (hyp(b.ball.x - a.ball.x, b.ball.y - a.ball.y) > JUMP || (a.phase === 'goal' && b.phase === 'ready')) return b;
  const mix = (x, y) => x + (y - x) * t;
  const way = (x, y) => { let d = y - x; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return x + d * Math.min(1, t); };
  const p = a.ball, q = b.ball;
  return {
    ...b, tick: b.tick + (t - 1) * (b.tick - a.tick), clock: b.clock === a.clock ? b.clock : Math.max(0, b.clock + back),
    ball: { ...q, x: mix(p.x, q.x), y: mix(p.y, q.y), z: Math.max(0, mix(p.z, q.z)), vx: (q.x - p.x) / span, vy: (q.y - p.y) / span, vz: (q.z - p.z) / span },
    players: b.players.map((m, i) => { const l = a.players[i]; return { ...m, x: mix(l.x, m.x), y: mix(l.y, m.y), vx: (m.x - l.x) / span, vy: (m.y - l.y) / span, dir: way(l.dir, m.dir), act: later(m.act, back) }; }),
  };
}

/**
 * The frame `s` seconds after one (at most a tick or two): everybody goes on as he goes. The host draws this, so that what
 * his player presses shows without waiting for the next tick.
 */
export function aheadOf(f, s) {
  if (!(s > 0)) return f;
  const b = f.ball, going = f.phase === 'play' || f.phase === 'goal' || f.phase === 'pens';
  // the ball stops at the goal lines and at the boards: past them the next tick decides
  const x = b.x + b.vx * s, y = b.y + b.vy * s, inside = b.x > 0 && b.x < FIELD.w;
  return {
    ...f, tick: f.tick + s * TICK_HZ, clock: f.phase === 'play' ? f.clock + s : f.clock,
    ball: going ? { ...b, x: inside ? clamp(x, 0, FIELD.w) : x, y: clamp(y, 0, FIELD.h), z: Math.max(0, b.z + b.vz * s) } : b,
    players: f.players.map((p) => ({ ...p, x: p.x + p.vx * s, y: p.y + p.vy * s, act: later(p.act, s) })),
  };
}
