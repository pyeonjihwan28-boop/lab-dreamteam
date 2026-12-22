// live-snap.js - the picture of a state: small enough to send many times a second, read strictly on the other side,
// mixed for a smooth screen.

import { FIELD, N, PX_KEEP, T, TICK_HZ, clamp, isObj } from './live-base.js';
import { PK_MAX } from './live-pens.js';
import { STYLE_IDS } from './playstyle.js';

/** Positions in a picture are whole numbers of this many per metre (centimetres; tenths at first, which made slow players' steps look jagged). */
export const SNAP_K = 100;
const r1 = (v) => Math.round(v * SNAP_K);

/**
 * What the other browser needs to draw this moment, small enough to send many times a second:
 * { n (tick), c (clock), ph ('ready' | 'play' | 'goal' | 'over'), sc [home, away], b [x, y, owner] and
 *   p [x0, y0, x1, y1, ...] in 1 / SNAP_K metres, h [where each player looks, in steps of 2 degrees], ctl [home's
 *   player, away's player], d [ticks until home's / away's steered player may dribble again], a (how high the ball is, 0..100), x (the last styles at work: [counter, player, [style numbers]] each), s (who is stunned, a bit per player), e [event counter, event name], g (goals so far: [side, slot, minute] each) }.
 */
export function snapOf(st) {
  const p = [], h = [];
  let s = 0;
  for (let i = 0; i < st.players.length; i++) {
    p.push(r1(st.players[i].x), r1(st.players[i].y));
    h.push((Math.round((Math.atan2(st.players[i].dy, st.players[i].dx) * 90) / Math.PI) + 180) % 180);
    if (st.players[i].stun > 0) s |= 1 << i;
  }
  return {
    n: st.tick, c: st.clock, ph: st.phase, sc: [st.score[0], st.score[1]], b: [r1(st.ball.x), r1(st.ball.y), st.ball.owner],
    p, h, ctl: [st.ctl[0], st.ctl[1]], d: [st.players[st.ctl[0]].drbCd | 0, st.players[st.ctl[1]].drbCd | 0],
    a: st.ball.air > 0 && st.ball.airN > 0 ? Math.round(100 * Math.sin(Math.PI * (1 - st.ball.air / st.ball.airN))) : 0,
    x: st.px.list.map((v) => [v[0], v[1], v[2].slice()]), s, e: [st.ev.n, st.ev.k], g: st.goals.map((g) => [g.side, g.slot, g.minute]),
    et: st.et ? 1 : 0, w: st.win === 0 || st.win === 1 ? st.win : -1, pk: st.pk ? pkSnap(st.pk) : null,
  };
}

/**
 * The 승부차기 in a picture: [kick number, the side that kicks, home's goals, away's goals, stage (0 choosing | 1 shown),
 * ticks left, home has chosen, away has chosen, the kick's way, the keeper's way, goal, home's kicks as bits, how
 * many, away's kicks as bits, how many, decided by the toss]. The ways are only said once the kick is shown.
 */
function pkSnap(pk) {
  const bits = (l) => l.reduce((a, v, i) => a | ((v ? 1 : 0) << i), 0);
  const shown = pk.stage === 1;
  return [pk.n, pk.side, pk.sc[0], pk.sc[1], pk.stage, Math.max(0, pk.t), pk.pick[0] >= 0 ? 1 : 0, pk.pick[1] >= 0 ? 1 : 0, shown ? pk.kd : 1, shown ? pk.gd : 1, shown && pk.done ? pk.goal : 0,
    bits(pk.log[0]), pk.log[0].length, bits(pk.log[1]), pk.log[1].length, pk.toss ? 1 : 0];
}
/** A picture's 승부차기 for the screen: { n, side, sc, stage, t (ticks), picked [home, away], kd, gd, goal, log [[1|0, ...], [...]], toss } or null. */
export function readPk(raw) {
  if (!Array.isArray(raw) || raw.length < 15) return null;
  const v = raw.map((x) => Math.round(Number(x)));
  if (v.some((x) => !Number.isFinite(x) || x < 0)) return null;
  const list = (bits, n) => Array.from({ length: clamp(n, 0, PK_MAX + 1) }, (_, i) => (bits >> i) & 1);
  return {
    n: clamp(v[0], 0, 99), side: v[1] === 1 ? 1 : 0, sc: [clamp(v[2], 0, 99), clamp(v[3], 0, 99)], stage: v[4] === 1 ? 1 : 0, t: clamp(v[5], 0, T(30)),
    picked: [v[6] === 1, v[7] === 1], kd: clamp(v[8], 0, 2), gd: clamp(v[9], 0, 2), goal: v[10] === 1 ? 1 : 0, log: [list(v[11], v[12]), list(v[13], v[14])], toss: v[15] === 1 ? 1 : 0,
  };
}

const PHASES = ['ready', 'play', 'goal', 'over', 'pens'];
const EVENTS = ['', 'pass', 'through', 'shot', 'tackle', 'save', 'miss', 'goal', 'own', 'whistle', 'end', 'dribble', 'chip', 'power', 'long', 'lthrow', 'finesse', 'extra', 'pens', 'pkin', 'pkno', 'post'];

/** A picture that came over the network, checked: the same shape or null. */
export function readSnap(raw) {
  try {
    if (!isObj(raw) || !Array.isArray(raw.p) || raw.p.length !== N * 4 || !Array.isArray(raw.b) || raw.b.length !== 3) return null;
    const int = (v, lo, hi) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? clamp(n, lo, hi) : null; };
    const p = raw.p.map((v, i) => int(v, -5 * SNAP_K, ((i % 2 ? FIELD.h : FIELD.w) + 5) * SNAP_K));
    if (p.some((v) => v === null)) return null;
    const b = [int(raw.b[0], -6 * SNAP_K, (FIELD.w + 6) * SNAP_K), int(raw.b[1], -6 * SNAP_K, (FIELD.h + 6) * SNAP_K), int(raw.b[2], -1, N * 2 - 1)];
    if (b.some((v) => v === null)) return null;
    const sc = Array.isArray(raw.sc) ? [int(raw.sc[0], 0, 99), int(raw.sc[1], 0, 99)] : [0, 0];
    const ctl = Array.isArray(raw.ctl) ? [int(raw.ctl[0], 0, N - 1), int(raw.ctl[1], N, N * 2 - 1)] : [0, N];
    if (sc.some((v) => v === null) || ctl.some((v) => v === null)) return null;
    const h = Array.isArray(raw.h) && raw.h.length === N * 2 ? raw.h.map((v) => int(v, 0, 179)) : null;
    if (!h || h.some((v) => v === null)) return null;
    const g = (Array.isArray(raw.g) ? raw.g : []).slice(0, 99).map((x) => (Array.isArray(x) ? [x[0] === 1 ? 1 : 0, int(x[1], -N, N - 1) ?? -1, int(x[2], 1, 90) ?? 1] : null)).filter(Boolean);
    const e = Array.isArray(raw.e) ? [int(raw.e[0], 0, 1e9) ?? 0, EVENTS.includes(raw.e[1]) ? raw.e[1] : ''] : [0, ''];
    return {
      n: int(raw.n, 0, 1e9) ?? 0, c: int(raw.c, 0, TICK_HZ * 600) ?? 0, ph: PHASES.includes(raw.ph) ? raw.ph : 'play',
      sc, b, p, h, ctl, d: Array.isArray(raw.d) ? [int(raw.d[0], 0, 9999) ?? 0, int(raw.d[1], 0, 9999) ?? 0] : [0, 0], a: int(raw.a, 0, 100) ?? 0,
      x: (Array.isArray(raw.x) ? raw.x : []).slice(-PX_KEEP).map((v) => (Array.isArray(v) && Array.isArray(v[2]) ? [int(v[0], 0, 1e9), int(v[1], 0, N * 2 - 1), v[2].slice(0, 6).map((k) => int(k, 0, STYLE_IDS.length - 1)).filter((k) => k !== null)] : null)).filter((v) => v && v[0] !== null && v[1] !== null && v[2].length),
      s: int(raw.s, 0, (1 << (N * 2)) - 1) ?? 0, e, g,
      et: raw.et === 1 ? 1 : 0, w: raw.w === 0 || raw.w === 1 ? raw.w : -1,
      pk: Array.isArray(raw.pk) && raw.pk.length <= 20 && readPk(raw.pk) ? raw.pk.slice(0, 16).map((x) => Math.max(0, Math.round(Number(x)) || 0)) : null,
    };
  } catch {
    return null;
  }
}

/**
 * The picture between two pictures (u = 0..1), for a smooth screen; the later one's words. With max > 1 the
 * movement from a to b may be carried on past b (u up to max), for a moment when the next picture is late.
 */
export function mixSnap(a, b, u, max = 1) {
  if (!a) return b;
  if (!b) return a;
  const t = clamp(u, 0, Math.max(1, Number(max) || 1));
  const mix = (x, y) => x + (y - x) * t;
  // a jump (a kick-off puts everybody back) is not slid through
  const jump = Math.abs(b.b[0] - a.b[0]) > 15 * SNAP_K || Math.abs(b.b[1] - a.b[1]) > 15 * SNAP_K;
  if (jump) return b;
  return { ...b, b: [mix(a.b[0], b.b[0]), mix(a.b[1], b.b[1]), b.b[2]], p: b.p.map((v, i) => mix(a.p[i], v)) };
}
