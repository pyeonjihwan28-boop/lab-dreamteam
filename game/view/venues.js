// view/venues.js - the thirteen places a match can be played in, one table for the match, the scenes and the menus (from
// design/system/src/match.js). No imports but the inks, so that a menu can read it alone.
//   a, b     the ground's two inks (mown stripes, rolls, plates)      shade  its shadow and its edge      line   the markings
//   two      a third ink of the ground (a court's areas)
//   back     what stands behind the goal in the menus' picture, along the far touchline in a match        far    what stands before it
//   crowd    how full it is, 0..1          light  day | dusk | night | beams | final (indoors, or the evening of a final)
//   sky      behind everything, from the top down
//   ground   grass | dirt | turf | paint | court | floor        mow  how grass is cut: bands | check | rings | park
//   flat     clean grass as the published game drew it: no blades, no earth, no planes of light, and no feet wear it
//   wear     how trodden, 0..1             bench  dugout | tent          seed   the chance its ground is made with
// The brightest ink of the other grounds stays under a tenth of white's light: then every kit reads on it at 3:1 and the ball at
// 6:1. The flat green is brighter; there the black outline of men and ball does it (4:1).

import { GOLD, INK, TURF } from '../palette.js';

const place = (seed, over) => Object.freeze({ ...TURF, back: 'stand', far: 'stand', crowd: 0.5, light: 'night', sky: [INK], ground: 'grass', mow: 'bands', wear: 0.5, bench: 'dugout', seed, ...over });
/** Every pitch of grass wears the green of the published game: its two stripes, its edge, clean white lines, nothing trodden (the owner, 2026-12-23). */
const CLEAN = { line: '#f4fff6', flat: true, wear: 0 }, GRASS = { ...CLEAN, a: '#2b8e45', b: '#25803d', shade: '#1b6a31' };
const lawnAt = (seed, over) => place(seed, { ...GRASS, ...over });
/** By the venue's key: `art` of a stadium in league-data.js. */
export const VENUES = Object.freeze({
  lawn: lawnAt(3, { back: 'lab', far: 'trees', crowd: 0.2, light: 'day', sky: ['#4d7d8c', '#6b98a0', '#8fb3b0'], bench: 'tent' }),
  dirt: place(5, { ...CLEAN, a: '#a5764a', b: '#996b41', shade: '#7a5333', back: 'dorm', far: 'fence', crowd: 0.2, light: 'dusk', sky: ['#33304a', '#6a4552', '#b0654a'], ground: 'dirt', bench: 'tent' }),
  cage: lawnAt(7, { back: 'gym', far: 'cage', crowd: 0.25, ground: 'turf' }),
  turf: lawnAt(11, { back: 'hall', far: 'steps', crowd: 0.35, light: 'dusk', sky: ['#2c3150', '#5a4a66', '#a8694f'], ground: 'turf' }),
  track: lawnAt(13, { back: 'main', far: 'track', crowd: 0.42, bench: 'tent' }),
  roof: place(17, { ...CLEAN, a: '#1f7f86', b: '#1b747b', shade: '#14565c', two: '#1a6d74', back: 'skyline', far: 'fence', crowd: 0.2, ground: 'paint', bench: 'tent' }),
  stand: lawnAt(19, {}),
  bowl: lawnAt(23, { back: 'bowl', far: 'bowl', crowd: 0.7 }),
  final: lawnAt(29, { back: 'bowl', far: 'bowl', crowd: 0.9, light: 'final' }),
  court: place(31, { ...CLEAN, a: '#2f6dbd', b: '#2a64b0', shade: '#1a4079', two: '#1f4f90', back: 'skyline', far: 'fence', crowd: 0.25, ground: 'court', bench: 'tent' }),
  night: lawnAt(37, { back: 'bowl', far: 'bowl', crowd: 0.6, light: 'beams' }),
  derby: lawnAt(41, { far: 'flags', crowd: 0.9, light: 'dusk', sky: ['#33304a', '#7a4452', '#c06a48'] }),
  hall: place(43, { ...CLEAN, a: '#454a6d', b: '#3e4363', shade: '#282b42', line: GOLD, two: '#363a57', back: 'columns', crowd: 0.7, light: 'final', ground: 'floor' }),
});
/** The venue with this key; a strange key is the evening pitch. */
export const venueOf = (key) => (Object.prototype.hasOwnProperty.call(VENUES, key) ? VENUES[key] : VENUES.night);
