// The two teams walk out before the first whistle (STOPS.start, view/lineup.js), 8.5 s in which nothing happens in the match. A test of the play does not wait for that:
//   short(st)   the match `st`, fresh from createMatch, with 1.6 s to the whistle as until 2026-12-26; everything in it comes as it does after the whole way in
import { TICK_HZ } from '../../game/live-sim.js';

export const short = (st) => { const left = Math.round(1.6 * TICK_HZ); st.tick += st.phaseT - left; st.phaseT = left; return st; };
