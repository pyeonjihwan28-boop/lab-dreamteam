// view/scenery.js - the place a match is played in, as the picture of the match (match-view.js) wants it: what lies behind the
// men, and what stands in front of them. How it is made of ground, stands, goals, crowd and dust, and what of it is kept as
// pictures, is known in here only. MATCH_CONTRACT.md "Scenery" is the agreement. Plain so far: the ground and two goals.

import { FIELD } from '../live-sim.js';
import { WORLD, drawGround } from './ground.js';
import { drawGoal } from './goal.js';

/**
 * o = { venue (venues.js), inks [home, away] (the shirts' colours, for the crowd), quality 'auto' | 'high' | 'low', reduced(),
 * canvas(w, h) -> an empty canvas of that many pixels, or null where nothing can be drawn }. What it can do:
 *   fit(k)                          the picture shows k pixels a metre from now on: the still parts are painted anew
 *   cue(ev, frame, now)             something happened, at the moment it is drawn
 *   under(ctx, cam, frame, now)     paints what is behind the men       ctx takes metres of the pitch, cam = { x, y, w, h } is
 *   over(ctx, cam, frame, now)      ... and what is in front of them    the part that shows, now is in ms
 *   destroy()                       lets the pictures go
 */
export function createScenery({ venue = 'night', canvas }) {
  let still = null, k = 1;
  const hit = [{ net: null, frame: null }, { net: null, frame: null }];
  const goal = (ctx, part, cam, now) => {
    for (const side of [0, 1]) {
      const x = side ? FIELD.w : 0;
      if (x < cam.x - 5 || x > cam.x + cam.w + 5) continue;
      const since = (h) => (h ? { ...h, t: Math.max(0, now - h.t0) / 1000 } : null);
      drawGoal(ctx, side, part, { k, net: since(hit[side].net), frame: since(hit[side].frame) });
    }
  };
  return {
    fit(pxPerMetre) {
      k = pxPerMetre;
      still = canvas(Math.ceil(WORLD.w * k), Math.ceil(WORLD.h * k));
      const g = still && still.getContext('2d');
      if (!g) { still = null; return; }
      g.setTransform(k, 0, 0, k, -WORLD.x * k, -WORLD.y * k);
      drawGround(g, { venue, k });
    },
    cue(ev, frame, now) {
      const at = { y: ev.y, z: ev.z, power: ev.power, t0: now }, h = hit[ev.x > FIELD.w / 2 ? 1 : 0];
      if (ev.name === 'net') h.net = at;
      if (ev.name === 'post' || ev.name === 'bar') h.frame = at;
    },
    under(ctx, cam, frame, now) {
      if (still) ctx.drawImage(still, WORLD.x, WORLD.y, WORLD.w, WORLD.h);
      goal(ctx, 'back', cam, now);
    },
    over(ctx, cam, frame, now) { goal(ctx, 'front', cam, now); },
    destroy() { still = null; },
  };
}
