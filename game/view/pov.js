// view/pov.js - HYPERLAB: a great moment of the match through the eyes of the man it belongs to (the user, 2026-12-25: "중요순간 중요 선수 1인칭을 구현해봐").
//
// createPov(o) is a drawer: it takes frames of the match (frameOf, Tape.frame) and draws what one man sees. It never touches the match, and it holds everything it needs itself:
// the place (pov-place.js), the men and the ball (pov-men.js), his own arms, legs and gloves (pov-own.js), and his head (pov-eye.js). Who sees, and when a moment is worth it, is decided elsewhere.

import { personOf } from '../faces.js';
import { FIELD, N, shirtNo } from '../live-sim.js';
import { INK } from '../palette.js';
import { JOINT, UNIT, inksOf } from './figure.js';
import { headComing, skinOf, warmHeads } from './heads.js';
import { Eye, HEAD, PITCH, PovHead, U, lensOf } from './pov-eye.js';
import { Men, PovActors } from './pov-men.js';
import { Own } from './pov-own.js';
import { Place } from './pov-place.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), smooth = (t) => { const k = clamp(t, 0, 1); return k * k * (3 - 2 * k); }, lerp = (a, b, t) => a + (b - a) * t, wrap = (a) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));
/** The measure of his skin is not here yet. */
const waits = (id) => { const s = skinOf(personOf(id)); return !!s && !!s.wait; };
/** The eyes of who has the ball: when he looks up at the goal once (s before the strike: from, to), from when they are down on the ball, how long after it they stay there; how far down they are while he runs (rad). */
//  open: a goal through his eyes that begins before he has the ball (further than `near` m from him) begins with his eyes up, so high (rad) and so far (0..1) to the goal: one sees where he is before he looks at the ball. For so long (s of the match) at the most, over `s` they go to it, `free` s before the strike they are there
export const GAZE = Object.freeze({ glance: [1.2, 0.66], down: 0.56, stay: 0.09, run: -0.4, open: Object.freeze({ up: -0.13, to: 0.45, most: 0.8, s: 0.5, free: 0.5, near: 2.5 }) });
/** How far his eyes are still up, 0 .. 1, t seconds after the piece began, when the strike comes at `strike` (s). */
export const upAt = (t, strike) => { const o = GAZE.open, end = Math.min(o.most, strike - o.free); return end < 0.2 ? 0 : 1 - smooth((t - end + o.s) / o.s); };

/**
 * Where the man `who` turns his eyes in the frame f: out = { a, p (rad, as an Eye has them), quick (0..1: they hang on a ball that flies), soft (0..1: they float) }. e = his eyes now { x, y, z, a }, b = the
 * middle of the ball, way = { x, y } the way he has been running lately, shot = { tick, side } the strike the piece is about (side = the goal it goes to: 0 left, 1 right), keep = he guards that goal, half, high = how far he sees to the side, and up and down (rad).
 */
export function gazeOf(out, f, who, e, b, way, shot, keep = false, half = 0.8, high = 0.53) {
  const s = shot ? (f.tick - shot.tick) / 60 : -9, gx = (shot && shot.side === 0 ? 0 : PITCH.w) - e.x, gy = PITCH.mid - e.y, bx = b[0] - e.x, by = b[1] - e.y, bd = Math.hypot(bx, by) || 1e-3, gd = Math.hypot(gx, gy) || 1e-3, has = f.ball.owner === who;
  // (a ball that all but touches him does not turn his head round)
  const ba = e.a + wrap(Math.atan2(by, bx) - e.a) * smooth((bd - 0.2) / 0.45), ga = Math.atan2(gy, gx), bp = Math.atan2(b[2] - e.z, bd), gp = Math.atan2(1.0 - e.z, gd); out.quick = 0; out.soft = 0;
  if (keep) { out.quick = s > 0 ? 2 : 0; out.a = ba; const p = bp + (s > 0 || bd < 4 ? 0 : 0.05); out.p = p > 0.12 ? 0.12 + (p - 0.12) * (s > 0 ? 0.72 : 0.52) : p; return out; }
  const air = b[2] > 1.2 && s > -1;
  if (!has && s < (air ? 0 : GAZE.stay)) { const k = shot ? smooth((s + 1.1) / 0.9) : 0; out.a = ba + clamp(wrap(ga - ba) * lerp(0.12, 0.5, k), -0.62 * half, 0.62 * half); const p = bp + clamp(bd / 40, 0.03, 0.14); out.p = p > 0.12 ? 0.12 + (p - 0.12) * 0.55 : p; return out; }
  if (s >= GAZE.stay || !has) { const far = smooth((bd - 2) / 9), up = smooth((s - GAZE.stay) / 0.25); out.quick = 1; if (b[2] > 1.4 && bd < 7) { out.quick = 2; out.a = ba + clamp(wrap(ga - ba), -0.55 * half, 0.55 * half); out.p = Math.min(bp * 0.7, gp + 0.1); return out; } out.a = ba + clamp(wrap(ga - ba), -0.8, 0.8) * lerp(0.12, 0.3, far); out.p = lerp(bp, lerp(bp, Math.max(gp, bp * 0.8), 0.55), up); return out; }
  // he runs with it: his eyes go where he runs, and a little to the goal, low enough that the ball is at the lower edge; then once up at the goal, then down to the ball, and there they stay while he strikes
  const l = Math.hypot(way.x, way.y), wx = l > 0.3 ? way.x / l : bx / bd, wy = l > 0.3 ? way.y / l : by / bd, near = clamp(1.4 - gd / 50, 0.35, 1.1), ax = 0.8 * wx + near * (gx / gd) + 0.45 * (bx / bd), ay = 0.8 * wy + near * (gy / gd) + 0.45 * (by / bd);
  const glance = smooth((s + GAZE.glance[0]) / 0.25) * (1 - smooth((s + GAZE.glance[1]) / 0.2)), down = smooth((s + GAZE.down) / 0.3), run = Math.atan2(ay, ax);
  out.soft = 1 - down; out.a = run + wrap(ga - run) * 0.8 * glance; out.p = lerp(GAZE.run, gp - 0.12, glance); if (down <= 0) return out;
  const da = ba + clamp(wrap(ga - ba) * 0.45, -0.55, 0.55); out.a += wrap(da - out.a) * down; out.p = lerp(out.p, clamp(bp + 0.45 * high, -0.92, 0.5), down); return out;
}

/**
 * o = { venue, kits [{ id, shirt }, ...] home and away, teams [home, away] (liveTeam), me (whose keeper wears our keeper's kit), reduced () => bool }.
 *   warm(ms)       paints ahead what it needs for at most so many ms; true when all is there (also the faces)
 *   begin(piece)   piece = { who 0..13, side 0 | 1 (the goal it goes to), strike (tick), keep (his own goal is shot at), from (tick), to (tick) }
 *   cue(event)     something happened (tick x y z power extra, as the match tells it)
 *   draw(ctx, w, h, f, now)   what he sees at the frame f, on a canvas of w x h px
 *   destroy()      gives back its pictures
 */
export function createPov({ venue = 'night', kits, teams, me = 0, reduced = () => false }) {
  const inks = [0, 1].flatMap((s) => [inksOf(kits[s].id || (s ? 'KL' : 'DT'), kits[s].shirt), inksOf(s === Math.max(0, me) ? 'GKme' : 'GKopp')]), nos = Array.from({ length: 2 * N }, (_, i) => shirtNo(teams[Math.floor(i / N)], i % N));
  const place = new Place({ venue, inks: kits.map((k) => k.shirt) }), actors = new PovActors({ reduced }), men = new Men(actors), eye = new Eye(), head = new PovHead(), own = new Own(), look = { a: 0, p: 0, quick: 0, soft: 0 }, way = { x: 0, y: 0 }, at = { x: 0, y: 0, z: 0 }, state = { x: 0, y: 0, vx: 0, vy: 0, dir: 0, v: 0, ph: 0, look, z: 0, at: null, lay: 0, calm: false }, mood = { up: 0, joy: -1, since: 0, t: 0, calm: false };
  actors.setTeams(teams); let jobs = [...place.jobs()], piece = null, last = NaN, start = NaN, cues = [], goalAt = NaN, opens = false; const fly = { vx: 0, vy: 0, vz: 0 };
  const pov = {
    eye, head, men, place, own, actors,
    warm(ms = 4) {
      const t0 = performance.now(); warmHeads(teams.flatMap((t) => t.players)); while (jobs.length && performance.now() - t0 < ms) jobs.shift()(); if (jobs.length) return false;
      if (piece && !own.warm(ms - (performance.now() - t0))) return false; return !teams.some((t) => t.players.some((p) => headComing(personOf(p.id)) || waits(p.id)));
    },
    begin(p) { piece = p; last = NaN; start = p.from ?? NaN; cues = []; goalAt = NaN; place.clear(); actors.watch(p.who, p.side ? FIELD.w : 0); const m = actors.men[p.who]; own.wear(m.look, inks[m.side * 2 + (m.gk ? 1 : 0)], m.gk, teams[m.side].players[p.who % N].id); return pov; },
    cue(ev) { cues.push(ev); },
    draw(c, w, h, f, now = 0) {
      const who = piece.who, m = actors.men[who], dt = (f.tick - last) / 60, cut = !(dt >= 0) || dt > 0.4; if (!(start === start)) start = f.tick; const t = (f.tick - start) / 60; last = f.tick;
      if (cut) eye.set(0, 0, HEAD.tall, 0, 0, 0, lensOf(w, h), w, h);
      actors.update(f, now); const fresh = !(f.tick === pov.tick); pov.tick = f.tick; if (cut) { men.was[0] = NaN; head.place(); }
      if (cut || dt > 0 || fresh) men.roll(cut ? 0 : dt);
      for (const ev of cues) { place.cue(ev, (ev.tick - start) / 60, fly); if (ev.name === 'net') goalAt = t; } cues.length = 0; fly.vx = f.ball.vx; fly.vy = f.ball.vy; fly.vz = f.ball.vz;   // (how it flew before the net took hold of it)
      // his body first: where his head is comes from it, and his head is where we see from
      men.body(m, eye); const p = f.players[who]; state.x = m.wx0; state.y = m.wy0; state.vx = p.vx / U; state.vy = p.vy / U; state.dir = m.a; state.v = m.act && m.act.kind === 'cheer' ? m.v / UNIT : Math.hypot(state.vx, state.vy); state.ph = m.ph; state.calm = reduced(); state.since = goalAt === goalAt ? t - goalAt : -1;
      // (for his head and his arms: how long ago he struck the ball, s, or -1; and how much he is beside himself after his goal, 0..1, from the moment the net has it)
      state.hit = piece.strike === undefined || piece.keep ? -1 : (f.tick - piece.strike) / 60; state.joy = piece.turn !== undefined && goalAt === goalAt ? smooth((t - goalAt - 0.12) / 0.45) : 0; own.joy = state.joy; own.joyT = state.joy > 0 ? t - goalAt : 0; own.hit = state.hit;
      { const k = cut ? 1 : 1 - Math.exp(-dt / 0.5); way.x += (state.vx - way.x) * k; way.y += (state.vy - way.y) * k; }
      gazeOf(look, f, who, cut ? { x: m.wx0, y: m.wy0, z: HEAD.tall, a: m.a } : head, men.at, way, piece.strike === undefined ? null : { tick: piece.strike, side: piece.side }, piece.keep, Math.atan(w / 2 / eye.f), Math.atan(h / 2 / eye.f));
      if (cut) opens = piece.turn !== undefined && piece.strike !== undefined && !piece.keep && Math.hypot(f.ball.x - p.x, f.ball.y - p.y) / U > GAZE.open.near;
      if (opens) {
        const up = upAt((f.tick - piece.from) / 60, (piece.strike - piece.from) / 60);
        if (up > 0) { const ga = Math.atan2(PITCH.mid - m.wy0, (piece.side ? PITCH.w : 0) - m.wx0); look.a += wrap(ga - look.a) * GAZE.open.to * up; look.p = lerp(look.p, GAZE.open.up, up); }
      }
      // (승부차기, before he has struck the ball: he stands behind it and looks at the goal, the ball at the lower edge of what he sees - reel.js stand)
      if (piece.aim && piece.strike === undefined) { look.a = Math.atan2(PITCH.mid - m.wy0, (piece.side ? PITCH.w : 0) - m.wx0); look.p = -0.29; look.quick = 0; look.soft = 0; }
      // (the last moment of a goal: he turns his head away to run off, the way his body goes, and there the piece is cut: show.js POV_NET)
      // (2026-12-25: the piece goes on while he runs off to celebrate. His eyes leave the net and go where his body runs)
      if (piece.turn !== undefined && f.tick > piece.turn) {
        const k = smooth((f.tick - piece.turn) / 27); look.a += wrap(m.a - look.a) * k; look.p = lerp(look.p, 0.04, k); look.quick = k < 1 ? 3 : 1; look.soft = 0;
        // (2026-12-26: on his way he looks round for his mates - the nearest of them who comes after him, as far as a neck turns - and the picture ends on them, not on a wall)
        const back = smooth((f.tick - piece.turn - 44) / 26); let best = null, bd = 26;
        if (back > 0) for (const o of actors.men) { if (o.i === who || o.side !== m.side || o.gk || !(o.wx0 === o.wx0)) continue; const d = Math.hypot(o.wx0 - m.wx0, o.wy0 - m.wy0); if (d > 1.2 && d < bd) { bd = d; best = o; } }
        if (best) { const to = Math.atan2(best.wy0 - m.wy0, best.wx0 - m.wx0), d = clamp(wrap(to - m.a), -1.75, 1.75); look.a += wrap(m.a + d - look.a) * back; look.p = lerp(look.p, clamp(-0.04 - 0.3 / bd, -0.3, 0), back); look.quick = 2; }
      }
      const J = JOINT, W = m.w, act = m.act ? m.act.kind : '', low = W[3 * J.HEAD + 2] + 0.02, down = act === 'dive' || act === 'parry' || act === 'punch' || act === 'catch' || act === 'header' || m.lies; state.z = 0; state.at = null; state.lay = 0;
      if (down) { at.x = W[3 * J.HEAD]; at.y = W[3 * J.HEAD + 1]; at.z = Math.max(0.3, low); state.at = at; const nx = W[3 * J.HEAD] - W[3 * J.CHEST], ny = W[3 * J.HEAD + 1] - W[3 * J.CHEST + 1], nz = W[3 * J.HEAD + 2] - W[3 * J.CHEST + 2], sd = -nx * Math.sin(head.a) + ny * Math.cos(head.a); state.lay = Math.atan2(sd, Math.max(0.12, nz)) * 0.36;
        // (a keeper sees the ball come onto his gloves: his eyes stay an arm's length from it)
        if (m.gk) { const B = men.at, ex = at.x - B[0], ey = at.y - B[1], ez = at.z - B[2], l = Math.hypot(ex, ey, ez) || 1, gone = m.act ? m.act.t - m.act.hit : 9; if (l < 1.3 && gone < 0.12) { const back = piece.side ? 1 : -1, k = clamp(0.72 - Math.max(0, back * ex), 0, 0.72) * smooth((1.3 - l) / 0.5); at.x += back * k; at.z = Math.max(at.z, B[2] - 0.38); } }
      } else state.z = HEAD.tall * m.look.tall;
      head.update(state, cut ? 0 : dt); head.lend(eye, w, h);
      mood.t = t; mood.calm = reduced(); mood.up = piece.strike === undefined ? 0 : smooth(((f.tick - piece.strike) / 60 + 1.4) / 1.2); mood.joy = goalAt === goalAt ? (piece.side ? 0 : 1) : -1; mood.since = t - goalAt;
      c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1; place.behind(c, eye, mood); men.pose(eye, who); men.shadows(c, eye, who);
      // the goals, and who stands behind the line, in the net, before it: from far to near
      const near = [0, 1].map((s) => { eye.see(s ? PITCH.w : 0, PITCH.mid, 1); return { s, d: eye.D, x: s ? PITCH.w : 0 }; }).filter((g) => g.d > -6).sort((a, b) => b.d - a.d); let from = Infinity;
      for (const g of near) {
        place.goal(c, eye, g.s, 'net', t, men.at); men.draw(c, eye, from, Math.min(from, Math.max(0, g.d)), inks, nos); from = Math.min(from, Math.max(0, g.d)); place.goal(c, eye, g.s, 'frame', t, men.at);
      }
      men.draw(c, eye, from, 0, inks, nos);
      own.draw(c, eye, m, men, f, piece, cut ? 0 : dt);
      if (head.lid > 0) { const e = head.lid; c.fillStyle = INK; for (const s of [0, 1]) { c.beginPath(); const y = s ? h : 0, k = s ? -1 : 1, d = h * 0.53 * e; c.moveTo(0, y); c.lineTo(w, y); c.lineTo(w, y + k * d * 0.72); c.quadraticCurveTo(w / 2, y + k * d * 1.28, 0, y + k * d * 0.72); c.fill(); } }
      return pov;
    },
    /** Gives back its pictures. */
    destroy() { place.destroy(); own.destroy(); men.destroy(); jobs = []; piece = null; },
  };
  return pov;
}
