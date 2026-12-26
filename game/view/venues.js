// view/venues.js - the thirteen places a match can be played in, one table for the match, the scenes, the sound and the menus. No
// imports but the inks, so that a menu can read it alone.
//   a, b     the two inks of the ground's stripes     shade  the ground round the pitch, and the shadows on it     line   the markings
//   two      a third ink of the ground (a court's areas and its circle), if it has one
//   back     what stands behind the goal in the menus' picture, along the far touchline in a match        far    what stands before it
//   crowd    how full it is, 0..1          light  day | night (at night the lamps answer a goal)
//   sky      behind everything, from the top down
//   ground   grass | dirt | paint | court | floor: what comes loose under a boot, and the mark a body leaves (fx.js)
//   bench    dugout | tent
// Every ground is painted alike: two clean stripes and clear lines (the owner, 2026-12-23). The ball reads on its inks at 3.5:1 and
// more. On the dark ones every kit does at 3:1; on the brighter ones, the green above all, the black outline of the men does it.

import { GOLD, INK } from '../palette.js';

const place = (over) => Object.freeze({ line: '#f4fff6', back: 'stand', far: 'stand', crowd: 0.5, light: 'night', sky: [INK], ground: 'grass', bench: 'dugout', ...over });
/** Every pitch of grass wears the green of the published game. */
const lawnAt = (over) => place({ a: '#2b8e45', b: '#25803d', shade: '#1b6a31', ...over });
/** By the venue's key: `art` of a stadium in league-data.js. */
export const VENUES = Object.freeze({
  lawn: lawnAt({ back: 'lab', far: 'trees', crowd: 0.2, light: 'day', sky: ['#4d7d8c', '#6b98a0', '#8fb3b0'], bench: 'tent' }),
  dirt: place({ a: '#a5764a', b: '#996b41', shade: '#7a5333', back: 'dorm', far: 'fence', crowd: 0.2, sky: ['#33304a', '#6a4552', '#b0654a'], ground: 'dirt', bench: 'tent' }),
  cage: lawnAt({ back: 'gym', far: 'cage', crowd: 0.25 }),
  turf: lawnAt({ back: 'hall', far: 'steps', crowd: 0.35, sky: ['#2c3150', '#5a4a66', '#a8694f'] }),
  track: lawnAt({ back: 'main', far: 'track', crowd: 0.42, bench: 'tent' }),
  roof: place({ a: '#1f7f86', b: '#1b747b', shade: '#14565c', two: '#1a6d74', back: 'skyline', far: 'fence', crowd: 0.2, ground: 'paint', bench: 'tent' }),
  stand: lawnAt({}),
  bowl: lawnAt({ back: 'bowl', far: 'bowl', crowd: 0.7 }),
  final: lawnAt({ back: 'bowl', far: 'bowl', crowd: 0.9 }),
  court: place({ a: '#2f6dbd', b: '#2a64b0', shade: '#1a4079', two: '#1f4f90', back: 'skyline', far: 'fence', crowd: 0.25, ground: 'court', bench: 'tent' }),
  night: lawnAt({ back: 'bowl', far: 'bowl', crowd: 0.6 }),
  derby: lawnAt({ far: 'flags', crowd: 0.9, sky: ['#33304a', '#7a4452', '#c06a48'] }),
  hall: place({ a: '#454a6d', b: '#3e4363', shade: '#282b42', line: GOLD, two: '#363a57', back: 'columns', crowd: 0.7, ground: 'floor' }),
});
/** The venue with this key; a strange key is the evening pitch. */
export const venueOf = (key) => (Object.prototype.hasOwnProperty.call(VENUES, key) ? VENUES[key] : VENUES.night);
