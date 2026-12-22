// view/scenery.js - the place a match is played in, as the picture of the match (match-view.js) wants it: what lies behind the
// men, and what stands in front of them. How it is made of ground, stands, goals, crowd and dust, and what of it is kept as
// pictures, is known in here only. MATCH_CONTRACT.md "Scenery" is the agreement.

import { FIELD } from '../live-sim.js';
import { WORLD, groundJobs } from './ground.js';
import { drawFlag, drawGoal, goalShade } from './goal.js';
import { FIELD as GREEN } from '../palette.js';
import { placeOf } from './places.js';
import { Crowd } from './stands.js';
import { venueOf } from './venues.js';

const K_MAX = 16;             // the still picture has at most so many pixels a metre: 25 MB
const SLICE = 4;              // ms of painting a frame, until the place is finished

/**
 * o = { venue (venues.js), inks [home, away] (the shirts' colours, for the crowd), quality 'auto' | 'high' | 'low', reduced(),
 * canvas(w, h) -> an empty canvas of that many pixels, or null where nothing can be drawn }. What it can do:
 *   fit(k, dpr)                     the picture shows k pixels a metre from now on, dpr of them to a pixel of the screen
 *   cue(ev, frame, now)             something happened, at the moment it is drawn
 *   under(ctx, cam, frame, now)     paints what is behind the men       ctx takes metres of the pitch, cam = { x, y, w, h } is
 *   over(ctx, cam, frame, now)      ... and what is in front of them    the part that shows, now is in ms
 *   destroy()                       lets the pictures go
 */
export function createScenery({ venue = 'night', inks = ['#fbf8ee', '#ff7a3d'], reduced = () => false, canvas }) {
  let still = null, k = 1, dots = 1, jobs = [], crowd = null, life = null, joy = null;
  const v = venueOf(venue), make = (w, h) => canvas(Math.max(1, Math.ceil(w)), Math.max(1, Math.ceil(h)));
  const hit = [{ net: null, frame: null }, { net: null, frame: null }];
  const since = (h, now) => (h ? { ...h, t: Math.max(0, now - h.t0) / 1000 } : null);
  const goal = (ctx, part, cam, frame, now) => {
    for (const side of [0, 1]) {
      const x = side ? FIELD.w : 0;
      if (x < cam.x - 5 || x > cam.x + cam.w + 5) continue;
      drawGoal(ctx, side, part, { k, net: since(hit[side].net, now), frame: since(hit[side].frame, now), ball: frame && frame.ball });
      if (cam.y < 2 && part === 'back') drawFlag(ctx, x, 0, 'cloth', { k, t: now / 1000, ink: GREEN });
      if (cam.y + cam.h > FIELD.h - 6 && part === 'front') drawFlag(ctx, x, FIELD.h, 'cloth', { k, t: now / 1000, ink: GREEN });
    }
  };
  const work = (ms) => { const t0 = performance.now(); while (jobs.length && performance.now() - t0 < ms) jobs.shift()(); };
  return {
    fit(pxPerMetre, dpr = globalThis.devicePixelRatio || 1) {
      k = Math.min(K_MAX, pxPerMetre); dots = dpr;
      const pic = make(WORLD.w * k, WORLD.h * k), g = pic && pic.getContext('2d');
      if (!g) { still = null; jobs = []; return; }
      g.setTransform(k, 0, 0, k, -WORLD.x * k, -WORLD.y * k);
      const o = { venue, k, dpr, make, line: Math.max(0.3, (2 * dpr) / k) }, place = placeOf(g, o), people = new Crowd({ v, inks, k, make, sets: place.sets });
      jobs = [...groundJobs(g, o), () => { goalShade(g, v.shade); for (const x of [0, FIELD.w]) for (const y of [0, FIELD.h]) drawFlag(g, x, y, 'shade', { ink: v.shade }); }, ...place.jobs, () => { still = pic; }, ...people.jobs(), () => { crowd = people; life = place.life; }];
    },
    get busy() { return jobs.length > 0; },
    cue(ev, frame, now) {
      const at = { y: ev.y, z: ev.z, power: ev.power, t0: now }, h = hit[ev.x > FIELD.w / 2 ? 1 : 0];
      if (ev.name === 'net') h.net = at;
      if (ev.name === 'post' || ev.name === 'bar') h.frame = { ...at, which: ev.name === 'bar' ? 2 : ev.extra ? 1 : 0 };
      if (ev.name === 'goal' || ev.name === 'own') joy = { side: ev.extra ? 1 : 0, t0: now };
      if (!crowd) return;
      if (ev.name === 'goal' || ev.name === 'own' || ev.name === 'pkin') crowd.cue('joy', ev.extra, ev.x, ev.y, now);
      if (ev.name === 'miss' || ev.name === 'post' || ev.name === 'bar') crowd.cue('groan', ev.x > FIELD.w / 2 ? 0 : 1, ev.x, ev.y, now);
      if (ev.name === 'parry' || ev.name === 'catch') crowd.cue('clap', ev.x > FIELD.w / 2 ? 1 : 0, ev.x, ev.y, now);
    },
    under(ctx, cam, frame, now) {
      work(SLICE);
      if (still) ctx.drawImage(still, WORLD.x, WORLD.y, still.width / k, still.height / k);
      const calm = reduced();
      if (crowd) crowd.draw(ctx, cam, frame ? frame.danger : 0, now, calm);
      // what moves by itself stands along the edges only
      if (life && (cam.y < 0 || cam.x < 0 || cam.x + cam.w > FIELD.w)) life(ctx, cam, { t: now / 1000, still: calm, joy: joy && { side: joy.side, t: (now - joy.t0) / 1000 }, score: frame ? frame.score : [0, 0], inks, k: ctx.getTransform ? ctx.getTransform().a || k : k, dpr: dots });
      goal(ctx, 'back', cam, frame, now);
    },
    over(ctx, cam, frame, now) { goal(ctx, 'front', cam, frame, now); },
    destroy() { still = null; crowd = null; life = null; jobs = []; },
  };
}
