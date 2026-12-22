// snd/match-sound.js - what a match sounds like: createMatchSound() hears its events and its mood. MATCH_CONTRACT.md "Sound"
// is the agreement. So far it only asks the game's own effects (app.js sfx) for the sounds it always had.

import { N, PASSES, SHOTS } from '../live-sim.js';

/** What scene() is told of a frame: me = my side (-1: nobody's), left = seconds to play, venue = where it is played. */
export function sceneOf(f, { me, left, venue }) {
  const k = f.ball.owner, mine = me >= 0 ? f.players[f.ctl[me]] : null;
  return { phase: f.phase, danger: f.danger, possession: k < 0 ? -1 : Math.floor(k / N), score: f.score, time: f.clock, left, pace: mine ? Math.hypot(mine.vx, mine.vy) : 0, run: !!mine && !!mine.run, venue };
}

/**
 * o = { sfx(name) (one of app.js' effects), me (my side 0 | 1) }. What it can do:
 *   event(ev)       something happened, at the moment it is drawn (an event of a frame, told once)
 *   scene(s)        how the match stands (sceneOf), before every picture: { phase, danger -1..1 (+ the home side attacks),
 *                   possession 0 | 1 | -1, score [home, away], time (s played), left (s to play), pace, run (how fast my man
 *                   runs, m/s, and whether he sprints: his steps), venue }
 *   stop()          the match is over or left: nothing goes on sounding
 */
export function createMatchSound({ sfx, me = 0 }) {
  const mine = (i) => i >= 0 && Math.floor(i / N) === me;
  return {
    event(ev) {
      const k = ev.name;
      // the kick, the net and the whistle are recorded effects (app.js SAMPLES, 2026-12-22); a pass is the same kick, softer
      if (SHOTS.includes(k)) sfx('kick');
      else if (PASSES.includes(k)) { if (k !== 'throw') sfx('kickSoft'); }
      else if (k === 'catch' || k === 'parry') sfx('save');
      else if (k === 'miss' || k === 'post' || k === 'net') sfx(k);
      else if (k === 'whistle' || k === 'end') sfx('whistle');
      else if (k === 'extra' || k === 'pens') sfx('spin');
      else if (k === 'pkin') sfx(mine(ev.actor) ? 'goal' : 'miss');
      else if (k === 'pkno') sfx(mine(ev.actor) ? 'miss' : 'save');
      else if (k === 'goal' || k === 'own') { const ours = ev.extra === me; sfx(ours ? 'goal' : 'miss'); if (ours) sfx('cheer'); }
    },
    scene() { /* nothing goes on sounding yet */ },
    stop() { /* nothing to stop yet */ },
  };
}
