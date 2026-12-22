// view/show.js - the stories round the play of a hand-played match: the way onto the pitch before the first whistle, a goal
// with its celebration and replay, the last picture. MATCH_CONTRACT.md "Show" is the agreement. So far there is none: what
// is drawn is always the match itself.

/**
 * o = { box (the stage's element), view (createMatchView), sound (createMatchSound), me (0 | 1), reduced() }. What it can do:
 *   setTeams(teams, names)   who plays (live-sim liveTeam), and the two players' names
 *   frame(f, now)            the match stands at the frame f, `now` (ms) is this picture: the frame to draw - f itself, or one
 *                            of a story (it sees every frame that is drawn, so it can keep the last seconds for a replay)
 *   skippable                a story is on that any key or touch may cut short. The match waits for it only as long as
 *                            live-sim.js STOPS says, and in a match of two people both must ask (readInput x)
 *   destroy()                takes away what it put on the stage
 */
export function createShow() {
  return { setTeams() { /* nobody is named yet */ }, frame: (f) => f, skippable: false, destroy() { /* nothing to take away */ } };
}
