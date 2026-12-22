// live-words.js - the vocabulary of the hand-played match: what a body does (ACTS), what happens (EVENTS), how the match
// stands (PHASES). The engine writes these words, the picture carries their places in the lists (live-snap.js), the view,
// the sound and the words on the screen read them.
//
// Every list only grows at its end: a place, once given, keeps its word. A page that does not know a word yet draws
// nothing and plays nothing for it. MATCH_CONTRACT.md says what each word means and who writes it. No imports.

/**
 * The acts of a body: how long each takes and when it meets the ball, in seconds (hit -1: it never does). These are the
 * ordinary lengths; the engine may give an act its own. The place in this list is what travels: at most 36 of them.
 * An act has one number of its own, v (0 .. 35): where "height" stands, the ball's at the contact in tenths of a metre.
 */
export const ACTS = Object.freeze({
  charge: { len: 0.9, hit: -1 },        // the leg goes back while the kick key is held; stays so until it is let go
  pass: { len: 0.33, hit: 0.067 },
  long: { len: 0.45, hit: 0.083 },
  shot: { len: 0.45, hit: 0.083 },
  finesse: { len: 0.45, hit: 0.083 },
  volley: { len: 0.45, hit: 0.1 },      // v = height of the ball
  header: { len: 0.5, hit: 0.12 },      // v = height
  trap: { len: 0.25, hit: 0 },          // v = height
  skill: { len: 0.6, hit: -1 },         // v = which trick
  tackle: { len: 0.35, hit: 0 },
  slide: { len: 0.7, hit: 0.12 },
  block: { len: 0.35, hit: 0 },         // v = height
  stumble: { len: 0.55, hit: -1 },
  fall: { len: 0.4, hit: -1 },
  getup: { len: 0.45, hit: -1 },
  dive: { len: 0.8, hit: 0.25 },        // v = height
  catch: { len: 0.4, hit: 0 },          // v = height
  parry: { len: 0.4, hit: 0 },          // v = height
  punch: { len: 0.45, hit: 0.1 },       // v = height
  throw: { len: 0.5, hit: 0.2 },
  punt: { len: 0.55, hit: 0.2 },
  cheer: { len: 2.4, hit: -1 },         // v = 0 the scorer, 1.. the others
  sad: { len: 2.4, hit: -1 },
});
export const ACT_KINDS = Object.freeze(Object.keys(ACTS));

/** What happens. An event says what the ball is meant to do (a pass, a shot); the act beside it, how the body does it. */
export const EVENTS = Object.freeze([
  'pass', 'through', 'lob', 'long', 'throw', 'punt',                 // to a team-mate (PASSES)
  'shot', 'finesse', 'power', 'chip', 'volley', 'header',            // at the goal (SHOTS)
  'touch', 'bounce', 'board', 'post', 'bar', 'net',                  // the ball meets something
  'catch', 'parry', 'steal', 'slide', 'clash', 'dribble', 'style',   // the players
  'miss', 'whistle', 'danger', 'goal', 'own', 'late', 'end', 'extra', 'pens', 'pkin', 'pkno',   // the match
]);
export const PASSES = Object.freeze(EVENTS.slice(0, 6));
export const SHOTS = Object.freeze(EVENTS.slice(6, 12));

/** How the match stands: before a kick-off, in play, after a goal, over, in the 승부차기. */
export const PHASES = Object.freeze(['ready', 'play', 'goal', 'over', 'pens']);
