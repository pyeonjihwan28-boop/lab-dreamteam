// view/lineup.js - before the first whistle: two files of seven come out of the tunnel at the far touchline, side by side, the captain first and the keeper behind him; on the pitch they fan out, one file to the
// left and one to the right, until all fourteen stand in ONE row, turned to us; then the picture goes along the row, face by face (the owner, 2026-12-26: "처음 등장할때 경기장에 나란히 서는 것도 추가",
// "걸어나와서 나란히 서게"). Numbers only: the time goes in, places, ways, looks and the picture come out. It knows nothing of the match and the match nothing of it; show.js enter() asks for a moment, actors.js
// walks the men there, tunnel.js draws where they come from.

import { FIELD, N } from '../live-base.js';
import { KY, UNIT, hash } from './figure.js';

const TAU = Math.PI * 2, US = Math.PI / 2, lim = (v, lo, hi) => Math.max(lo, Math.min(hi, v)), mix = (a, b, u) => a + (b - a) * u, wrap = (a) => a - TAU * Math.round(a / TAU);
/** 0 .. 1 without a jerk at either end. */
export const glide = (u) => { const v = lim(u, 0, 1); return v * v * v * (v * (v * 6 - 15) + 10); };
/** Bodies are drawn nearly four times life size and seen from a raised angle: so many metres of the pitch are one metre of a body, along the touchline and into the pitch. */
export const LONG = UNIT, DEEP = UNIT * KY;
/** How far apart two places are for the bodies (m of a body): nobody stands in another as long as that is more than half a metre. */
export const apart = (a, b) => Math.hypot((a.x - b.x) / LONG, (a.y - b.y) / DEEP);

/** The middle of the row, and of the tunnel. */
export const MID = FIELD.w / 2;
/**
 * The row and the files. On the pitch (m): gap = from man to man in the row, mid = so much more between the two teams, y = where the row stands, two = so far a file goes beside the middle, from = where the first two
 * are when the picture begins, fan = where a file begins to open. In metres and seconds of a body: file = from man to man in the file, pace = how fast they walk, stop = so long he takes to come to rest, turn = to turn round to us.
 */
export const ROW = Object.freeze({ gap: 3.5, mid: 0.8, y: 7.2, two: 2.2, from: 4.2, fan: 3.9, file: 0.88, pace: 1.78, stop: 0.6, turn: 0.55 });
/** The mouth of the tunnel: its foot (m), and how wide and high it is inside. */
export const GATE = Object.freeze({ x: MID, y: -1.3, w: 9.6, h: 7.8 });
/** The times (s): near the first two until `back`, the picture goes back until `wide` and holds until `near`, goes to the left end of the row (`left`) and along it until `right`; the two teams are named from `names` until `end`, each man from `each` on; kick = so long before the whistle the men stand at their kick-off places. */
export const TIMES = Object.freeze({ back: 0.8, wide: 2.5, names: 2.3, end: 4.75, near: 4.6, each: 5.1, left: 5.6, right: 7.65, kick: 0.7 });

/** The men of a team in the order in which they come out: the captain, the keeper, then the others from the front backwards. */
export function fileOf(team, captain) {
  const all = team.players.map((_, i) => i), gk = N - 1, rest = all.filter((i) => i !== captain && i !== gk).reverse();
  return captain === gk ? [gk, ...rest] : [captain, gk, ...rest];
}
/** The place of the k-th of a file in the row; side -1 left, 1 right: the captain stands furthest out. */
export const placeOf = (k, side) => ({ x: MID + side * (ROW.mid / 2 + ROW.gap * (N - 0.5 - k)), y: ROW.y });

const STEPS = 48;
/** The way of the k-th of a file: down from the tunnel, then in his own bow to his place. A table of points with how far (m of a body) it is to each: { at, len }. */
function wayOf(k, side) {
  const to = placeOf(k, side), x0 = MID + side * ROW.two, y0 = ROW.from - k * ROW.file * DEEP, yb = Math.max(ROW.fan, y0), far = Math.abs(to.x - x0), wide = Math.min(1, far / 14), at = [{ x: x0, y: y0 - 6, s: -6 / DEEP }, { x: x0, y: y0, s: 0 }];
  if (yb > y0) at.push({ x: x0, y: yb, s: (yb - y0) / DEEP });
  // (who has far to go bows out and comes along the row, who has his place before him goes there straight)
  const b = [[x0, yb], [x0, mix(yb, to.y, 0.55)], [to.x - (to.x - x0) * 0.62, to.y - (to.y - yb) * 0.3 * (1 - wide)], [to.x, to.y]];
  for (let n = 1; n <= STEPS; n++) {
    const u = n / STEPS, v = 1 - u, w = [v * v * v, 3 * v * v * u, 3 * v * u * u, u * u * u], p = { x: 0, y: 0, s: 0 }, l = at[at.length - 1];
    b.forEach((q, i) => { p.x += q[0] * w[i]; p.y += q[1] * w[i]; }); p.s = l.s + apart(l, p); at.push(p);
  }
  return { side, k, at, len: at[at.length - 1].s };
}
/** Where one is who has gone s of his way, and which way that goes there. */
function onWay(w, s) {
  const l = w.at; let i = 1; while (i < l.length - 1 && l[i].s < s) i++;
  const head = (n) => Math.atan2(l[n].y - l[n - 1].y, l[n].x - l[n - 1].x), a = l[i - 1], b = l[i], u = lim((s - a.s) / (b.s - a.s || 1), 0, 1), d = head(i), e = u > 0.5 ? head(Math.min(l.length - 1, i + 1)) : head(Math.max(1, i - 1));
  return { x: mix(a.x, b.x, u), y: mix(a.y, b.y, u), dir: d + wrap(e - d) * Math.abs(u - 0.5) };
}

/** What the fourteen will do: teams = [home, away] (live-sim.js liveTeam), captains = who leads each file (0 .. 6). It follows from who they are alone, so both screens of a match see the same. */
export function planLineup(teams, captains) {
  const men = Array(2 * N), files = teams.map((t, s) => fileOf(t, captains[s]));
  teams.forEach((t, s) => files[s].forEach((slot, k) => {
    const p = t.players[slot], key = `${p.id || p.name || slot}`, r = (n) => (hash(`${n} walks out ${key}`) % 1000) / 1000, w = wayOf(k, s ? 1 : -1);
    // (step: so far he is in his double step when the picture opens, the two of a pair and the one behind each at another part of it. Nobody keeps the time of another: he is a little faster or slower for a while, never so much that he comes near the one before him)
    men[s * N + slot] = { ...w, r: r('a'), sway: 0.02 + 0.03 * r('b'), beat: 0.4 + 0.2 * r('c'), ph: r('d') * TAU, step: 1 + ((0.25 * s + 0.19 * k + 0.06 * r('e')) % 1), glance: r('f'), stops: w.len / ROW.pace + ROW.stop / 2 };
  }));
  // (the captain of the home side lifts his hand to the people when the picture comes to him, one of the others nods)
  return { men, files, lead: captains.slice(), wave: files[0][0], nod: N + files[1][3], still: Math.max(...men.map((m) => m.stops)) };
}

/** How far a man has gone t s after the picture began (m of a body), and how fast he goes. */
function gone(m, t) {
  const { pace, stop } = ROW, left = m.stops - t, u = lim(left / stop, 0, 1), calm = glide(left / 1.4);
  // (he comes to rest exactly on his place: his speed goes down softly, this is what is left of the way)
  const s = m.len - pace * (left > stop ? left - stop / 2 : stop * (u * u * u - (u * u * u * u) / 2)), a = TAU * m.beat * t + m.ph;
  return { s: s + m.sway * calm * Math.sin(a), v: pace * u * u * (3 - 2 * u) };
}

/** Man i at the time t (s; it may be a little before 0: he is under way already): { x, y, dir, stroll (his steps are those of a walk at the size he is drawn, and 1 less than it = how far he is in a double step at the first picture, gait.js underWay), look (where on the plan he looks), up, mood, pose }. */
export function manAt(plan, i, t) {
  const m = plan.men[i], g = gone(m, t), p = onWay(m, g.s);
  // round to us: the head first (look), the body after it
  const turns = glide((t - (m.stops - ROW.turn * 0.8)) / ROW.turn), dir = p.dir + wrap(US - p.dir) * turns;
  // where he looks: on the way before him and to us, along the row past the camera; in the row at us, with a look to a mate and back now and then
  const sees = glide((t - (m.stops - 0.8)) / 0.6), drift = 0.14 * Math.sin(1.1 * t + m.ph) + 0.06 * Math.sin(2.3 * t + 2 * m.ph), way = p.dir + wrap(US - p.dir) * 0.6 + drift * 1.4;
  const at = lim((t - plan.still - 0.2 - 1.4 * m.glance) / 1, 0, 1), aside = m.r > 0.4 ? Math.sin(Math.PI * glide(at)) * (m.r > 0.7 ? 0.5 : -0.5) : 0, look = mix(way, US + drift * 0.7 + aside, sees);
  let up = 0.03 * Math.sin(0.9 * t + m.ph), pose = null; if (plan.nod === i) up -= 0.16 * Math.sin(Math.PI * lim((t - TIMES.right + 0.75) / 0.7, 0, 1)) ** 2;
  if (plan.wave === i) { const a = t - TIMES.left + 0.85, w = glide(a / 0.4) * (1 - glide((a - 1.35) / 0.5)), s = Math.sin(TAU * 1.7 * a); if (w > 0) pose = { w, k: { ra: 2.5, ro: 0.55 + 0.2 * s, re: 0.75 - 0.3 * s } }; }
  return { x: p.x, y: p.y, dir, stroll: m.step, look, up, mood: '', pose };
}

/** All fourteen, with their speeds: the players of a frame. */
export function menAt(plan, t) {
  const h = 1 / 120;
  return plan.men.map((_, i) => { const m = manAt(plan, i, t), a = manAt(plan, i, t - h), b = manAt(plan, i, t + h); return { ...m, vx: (b.x - a.x) / (2 * h), vy: (b.y - a.y) / (2 * h), run: 0, act: null }; });
}

/** The grass under the row, on a small stage (건너뛰기 stands over the men there) and on the others. */
export const FOOT = Object.freeze({ small: 2, wide: 3.3 });
/**
 * Where the picture stands at t (s): { x, y (its middle), zoom }. size = the metres it shows at zoom 1 (match-view.js size()); foot = so much grass (m) is under the row while it goes along it: the names stand there and, on a stage that is not small, 건너뛰기 under them. Three pictures and the ways between them, each way a glide: near the first two and back with them, all of
 * it, along the row at the height of the faces.
 */
export function cameraAt(t, size, foot = FOOT.wide) {
  const { back, wide, near, left, right } = TIMES, tall = size.h / size.w, fit = (w, h) => Math.max(w / size.w, h / size.h), edge = ROW.mid / 2 + ROW.gap * (N - 0.5), a = glide((t - back) / (wide - back)), b = glide((t - near) / (left + 0.2 - near));
  // near the first two (further away where the scoreboard lies over a low picture); all of it, the row a little over the middle and the lists of the teams on the grass under it; along the row, the boards over their heads
  const z0 = fit(15.5, size.w > 2 * size.h ? 18 : 15.6), z1 = fit(2 * edge + 6, 30), z2 = fit(13.5, 12.8), first = onWay(LEADER, gone(LEADER, t).s);
  // (going back it keeps the first two in the picture, however narrow the stage is)
  const z = Math.exp(mix(mix(Math.log(z0), Math.log(z1), a), Math.log(z2), b)), both = (2 * (first.x - MID) + 5) / size.w * (1 - b), zoom = both > 0 ? (z ** 12 + both ** 12) ** (1 / 12) : z, h = size.h * zoom;
  const end = Math.max(0, edge + 2.6 - (size.w * z2) / 2), x = mix(MID, MID - end + 2 * end * along((t - left) / (right - left)), b);
  // (what lies at which height of the picture: the boots of the first two at its foot, then the row)
  const y = mix(mix(first.y + 1.4, ROW.y, a), ROW.y + foot, b) + h * mix(mix(-0.5, 0.05, a), tall > 1 ? -0.62 : -0.5, b);
  return { x, y: Math.max(-16 + h / 2, y), zoom };
}
/** How far down the stage (0 .. 1) the grass under the row begins in the picture of all of it: there the lists of the teams stand. */
export function underRow(size) { const c = cameraAt((TIMES.wide + TIMES.near) / 2, size), h = size.h * c.zoom; return (ROW.y + 1.1 - c.y) / h + 0.5; }
/** He who leads a file, as the picture follows him. */
const LEADER = (() => { const w = wayOf(0, 1); return { ...w, sway: 0, beat: 1, ph: 0, stops: w.len / ROW.pace + ROW.stop / 2 }; })();
/** Along the row: soft away, even past the faces, soft at the end. */
function along(t) { const u = lim(t, 0, 1), e = 0.16, k = 1 / (1 - e); return k * (u < e ? (u * u) / (2 * e) : u > 1 - e ? 1 - e - ((1 - u) * (1 - u)) / (2 * e) : u - e / 2); }
