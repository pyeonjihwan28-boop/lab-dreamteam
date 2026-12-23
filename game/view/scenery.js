// view/scenery.js - the place a match is played in, as the picture of the match (match-view.js) wants it: what lies behind the
// men, and what stands in front of them. How it is made of ground, stands, goals, crowd and dust, and what of it is kept as
// pictures, is known in here only. MATCH_CONTRACT.md "Scenery" is the agreement.

import { LAB } from '../data.js';
import { FIELD } from '../live-sim.js';
import { WORLD, clouds, groundJobs, plainGround } from './ground.js';
import { Fx } from './fx.js';
import { drawFlag, drawGoal, goalShade, netHit } from './goal.js';
import { FIELD as GREEN } from '../palette.js';
import { placeOf } from './places.js';
import { Crowd } from './stands.js';
import { venueOf } from './venues.js';

/**
 * How fine a place is painted, by the player's setting: k = pixels a metre the still picture has at most, mb = what all pictures
 * together may take (what the still one leaves is for the people), low = half of what flies and falls, sky = the shade of clouds by
 * day (a picture costs 1.3 ms more for it with the processor slowed down four times). 'auto' is 'high': 39 MB for the ground, on a
 * phone 21 to 30. 'top' is for screens of 4K; no picture of it passes the 16.7 million pixels a phone can hold.
 */
export const GRADES = Object.freeze({ low: { k: 9, mb: 20, low: true }, mid: { k: 14, mb: 34 }, high: { k: 20, mb: 57, sky: true }, top: { k: 26, mb: 118, sky: true } });
const SLICE = 4, FIRST = 14;   // ms of painting in a picture: while an older one still stands there, and when there is none yet
const REST = 140;              // ms without another new size before a new size is painted (a window being pulled)

/**
 * The letters of the boards and signs are fonts of the page. If they have not arrived yet: a promise of them, else null. (The
 * place is painted with the letters there are, and once more when the right ones have come.)
 */
function lettersToCome() {
  const f = globalThis.document && document.fonts, all = `LAB FOOTBALL CUP 0123456789 연구실드림팀동기숙사체육관학생회본공종합운장보조개교념더비명예의전당 ${Object.values(LAB).map((l) => l.short).join('')}`;
  if (!f || !f.check || !f.load) return null;
  const miss = ['900 20px "Barlow Condensed"', '900 20px "Gothic A1"'].filter((face) => !f.check(face, all));
  return miss.length ? Promise.all(miss.map((face) => f.load(face, all))) : null;
}
/** What an event is for the people round the pitch: [mood, whose people feel it (0, 1, -1 all), its length and reach], or null. */
function moodOf(ev, f) {
  const by = ev.actor >= 0 && ev.actor < 7 ? 0 : 1, right = ev.x > FIELD.w / 2 ? 1 : 0;
  switch (ev.name) {
    // (a goal that levels a match is louder than the third of three, one that puts a side ahead louder still)
    case 'goal': case 'own': { const s = ev.extra ? 1 : 0, d = f ? f.score[s] - f.score[1 - s] : 1; return ['joy', s, { ms: d === 1 ? 6400 : d === 0 ? 5800 : 4400 }]; }
    case 'pkin': return ['joy', by, { ms: 2600 }];
    case 'pkno': return ['joy', 1 - by, { ms: 2600 }];
    case 'miss': case 'post': case 'bar': return ['groan', right ? 0 : 1];
    case 'parry': case 'catch': return ev.extra ? ['clap', by] : null;
    case 'shot': case 'power': case 'finesse': case 'volley': case 'chip': return ['rise', -1, { reach: 90 }];
    // the pass that opens the way: near a goal the people behind it stand up before the shot is there
    case 'through': case 'long': case 'lob': return Math.min(ev.x, FIELD.w - ev.x) < 58 ? ['rise', -1, { reach: 70, ms: 1300 }] : null;
    case 'dribble': return ['clap', by, { ms: 800, reach: 45 }];
    case 'slide': case 'steal': return ev.extra ? ['clap', by, { ms: 1000, reach: 60 }] : null;
    case 'whistle': return ev.extra ? ['clap', -1] : null;
    case 'end': { const w = !f ? -1 : f.win >= 0 ? f.win : f.score[0] === f.score[1] ? -1 : f.score[1] > f.score[0] ? 1 : 0; return w < 0 ? ['clap', -1, { ms: 4000 }] : ['joy', w, { ms: 9000 }]; }
    default: return null;
  }
}

/**
 * o = { venue (venues.js), inks [home, away] (the shirts' colours, for the crowd and the boards of light), me (whose screen it is, -1 a
 * scene), cup (a won match ends in paper from the roof), quality 'auto' or one of GRADES, reduced(), canvas(w, h) -> an empty
 * canvas of that many pixels, or null where nothing can be drawn }. What it can do:
 *   fit(k, dpr)                     the picture shows k pixels a metre from now on, dpr of them to a pixel of the screen
 *   busy                            it is still being painted, a little in every picture; the old size stands there meanwhile
 *                                   (the first time a plain ground, for a quarter of a second to one)
 *   cue(ev, frame, now)             something happened, at the moment it is drawn
 *   under(ctx, cam, frame, now)     paints what is behind the men       ctx takes metres of the pitch, cam = { x, y, w, h } is
 *   over(ctx, cam, frame, now)      ... and what is in front of them    the part that shows, now is in ms
 *   destroy()                       lets the pictures go
 */
export function createScenery({ venue = 'night', inks = ['#fbf8ee', '#ff7a3d'], me = -1, cup = venue === 'final', quality = 'auto', reduced = () => false, canvas }) {
  let still = null, sky = null, size = 1, k = 0, dots = 1, want = null, jobs = [], crowd = null, life = null, joy = null, over = 0, fits = 0, fly = { vx: 0, vy: 0, vz: 0 };
  const v = venueOf(venue), grade = GRADES[quality] || GRADES.high, low = !!grade.low, made = new Set();
  const make = (w, h) => { const c = canvas(Math.max(1, Math.ceil(w)), Math.max(1, Math.ceil(h))); if (c) made.add(c); return c; };
  /** Gives back the memory of every picture nobody looks at any more (a phone would keep it until its next great tidying). */
  const tidy = () => { const used = new Set([still, sky && sky.pic, ...(crowd ? crowd.sets.map((s) => s.pic) : [])]); for (const c of made) if (!used.has(c)) { c.width = c.height = 0; made.delete(c); } };
  const hit = [{ net: null, frame: null }, { net: null, frame: null }], fx = new Fx({ v, inks, me, cup, low });
  const since = (h, now, calm = false) => (h ? { ...h, calm, t: Math.max(0, now - h.t0) / 1000 } : null);
  /** The match is over: its last picture may move for a while, then it stands. */
  const clock = (f, now) => { if (!f || f.phase !== 'over') { over = 0; return now; } over = over || now; return Math.min(now, over + 9000); };
  const goal = (ctx, part, cam, frame, now) => {
    const calm = reduced();
    for (const side of [0, 1]) {
      const x = side ? FIELD.w : 0;
      if (x < cam.x - 5 || x > cam.x + cam.w + 5) continue;
      drawGoal(ctx, side, part, { k, net: since(hit[side].net, now), frame: since(hit[side].frame, now, calm), ball: frame && frame.ball });
      const t = calm ? 0.3 : now / 1000;
      if (cam.y < 2 && part === 'back') drawFlag(ctx, x, 0, 'cloth', { k, t, ink: GREEN });
      if (cam.y + cam.h > FIELD.h - 6 && part === 'front') drawFlag(ctx, x, FIELD.h, 'cloth', { k, t, ink: GREEN });
    }
  };
  const work = (ms) => { const t0 = performance.now(); while (jobs.length && performance.now() - t0 < ms) jobs.shift()(); };
  /** Begins to paint the place anew. anew = the people too (else only what stands still: the letters have come). */
  const paint = (anew) => {
    tidy();
    const pic = make(WORLD.w * k, WORLD.h * k), g = pic && pic.getContext('2d');
    if (!g) { still = null; jobs = []; return; }
    g.setTransform(k, 0, 0, k, -WORLD.x * k, -WORLD.y * k);
    const o = { venue, k, dpr: dots, make, line: Math.max(0.3, (2 * dots) / k) }, place = placeOf(g, o), people = anew || !crowd ? new Crowd({ v, inks, k, make, sets: place.sets, room: (grade.mb * 1e6) / 4 - WORLD.w * WORLD.h * k * k, most: quality === 'top' ? 22 : 16 }) : null;
    jobs = [...groundJobs(g, o), () => { goalShade(g, v.shade); for (const x of [0, FIELD.w]) for (const y of [0, FIELD.h]) drawFlag(g, x, y, 'shade', { ink: v.shade }); }, ...place.jobs, () => { still = pic; size = k; fx.fit(g); life = place.life; if (v.light === 'day' && grade.sky && !sky) sky = clouds(make, v.seed); }, ...(people ? [...people.jobs(), () => { crowd = people; }] : []), tidy];
  };
  const start = (to) => {
    const n = (fits += 1), late = lettersToCome();
    k = to.k; dots = to.dots; want = null; paint(true);
    if (late) late.then(() => { if (n === fits) paint(!!jobs.length); }, () => {});
  };
  return {
    fit(pxPerMetre, dpr = globalThis.devicePixelRatio || 1) {
      const q = Math.min(grade.k, pxPerMetre), to = { k: q, dots: dpr * (q / pxPerMetre), at: performance.now() };
      if (to.k === k && to.dots === dots && (still || jobs.length)) want = null; else if (still) want = to; else start(to);
    },
    get busy() { return jobs.length > 0 || !!want; },
    cue(ev, frame, now) {
      const at = { y: ev.y, z: ev.z, power: ev.power, t0: now }, h = hit[ev.x > FIELD.w / 2 ? 1 : 0], m = moodOf(ev, frame);
      if (ev.name === 'net') h.net = { ...at, ...netHit(ev, fly) };
      if (ev.name === 'post' || ev.name === 'bar') h.frame = { ...at, which: ev.name === 'bar' ? 2 : ev.extra ? 1 : 0 };
      if (ev.name === 'goal' || ev.name === 'own') joy = { side: ev.extra ? 1 : 0, right: ev.x > FIELD.w / 2, t0: now };
      fx.cue(ev, frame, now, reduced());
      if (!crowd) return;
      if (m) crowd.cue(m[0], m[1], ev.x, ev.y, now, m[2]);
      if (ev.name === 'late') crowd.late = !frame || Math.abs(frame.score[0] - frame.score[1]) < 2;
      if (ev.name === 'end' || (ev.name === 'whistle' && ev.extra)) crowd.late = false;
    },
    under(ctx, cam, frame, t) {
      if (want && performance.now() - want.at > REST) start(want);
      work(still ? SLICE : FIRST);
      const calm = reduced(), now = clock(frame, t), b = frame && frame.ball;
      if (b && b.vx * b.vx + b.vy * b.vy > 36) fly = { vx: b.vx, vy: b.vy, vz: b.vz || 0 };        // how it came, for the net it goes into
      if (still) ctx.drawImage(still, WORLD.x, WORLD.y, still.width / size, still.height / size); else plainGround(ctx, { venue, line: Math.max(0.3, (2 * dots) / k) });
      if (still && sky) sky.paint(ctx, cam, calm ? 20 : now / 1000);
      fx.ground(ctx, cam, frame, now, calm, still, WORLD, size);
      if (crowd) crowd.draw(ctx, cam, frame ? frame.danger : 0, now, calm);
      // what moves by itself stands along the edges only
      if (life && (cam.y < 0 || cam.x < 0 || cam.x + cam.w > FIELD.w)) {
        const m = ctx.getTransform && ctx.getTransform();
        life(ctx, cam, { t: now / 1000, still: calm, joy: joy && { side: joy.side, right: joy.right, t: (now - joy.t0) / 1000 }, score: frame ? frame.score : [0, 0], inks, k: (m && m.a) || k, dpr: dots });
      }
      fx.air(ctx, cam, frame, now, calm);
      goal(ctx, 'back', cam, frame, now);
    },
    over(ctx, cam, frame, t) { const now = clock(frame, t); goal(ctx, 'front', cam, frame, now); fx.front(ctx, cam, frame, now, reduced()); },
    destroy() { still = null; sky = null; crowd = null; life = null; want = null; jobs = []; fits += 1; tidy(); },
  };
}
