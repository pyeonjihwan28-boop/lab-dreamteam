// view/venues.js - the thirteen places a match can be played in, one table for the match, the scenes and the menus (from
// design/system/src/match.js). No imports but the inks, so that a menu can read it alone.
//   a, b     the ground's two inks (mown stripes, rolls, plates)      shade  its shadow and its edge      line   the markings
//   two      a third ink of the ground (a court's areas)
//   back     what stands behind the goal in the menus' picture, along the far touchline in a match        far    what stands before it
//   crowd    how full it is, 0..1          light  day | dusk | night | beams | final (indoors, or the evening of a final)
//   sky      behind everything, from the top down
//   ground   grass | dirt | turf | paint | court | floor        mow  how grass is cut: bands | check | rings | park
//   wear     how trodden, 0..1             bench  dugout | tent          seed   the chance its ground is made with
// The brightest ink of a ground stays under a tenth of white's light: then every kit reads on it at 3:1 and the ball at 6:1.

import { FIELD as GREEN, GOLD, INK, TURF } from '../palette.js';

const place = (seed, over) => Object.freeze({ ...TURF, back: 'stand', far: 'stand', crowd: 0.5, light: 'night', sky: [INK], ground: 'grass', mow: 'bands', wear: 0.5, bench: 'dugout', seed, ...over });
/** By the venue's key: `art` of a stadium in league-data.js. */
export const VENUES = Object.freeze({
  lawn: place(3, { a: '#285c22', b: '#1f4d1c', shade: '#103318', back: 'lab', far: 'trees', crowd: 0.2, light: 'day', sky: ['#4d7d8c', '#6b98a0', '#8fb3b0'], mow: 'park', wear: 0.45, bench: 'tent' }),
  dirt: place(5, { a: '#5b462c', b: '#523f27', shade: '#3d2e1b', back: 'dorm', far: 'fence', crowd: 0.2, light: 'dusk', sky: ['#33304a', '#6a4552', '#b0654a'], ground: 'dirt', bench: 'tent' }),
  cage: place(7, { a: '#0c5337', b: '#0a4930', shade: '#063522', back: 'gym', far: 'cage', crowd: 0.25, ground: 'turf' }),
  turf: place(11, { a: '#105529', b: '#0c4a23', shade: '#083a1d', back: 'hall', far: 'steps', crowd: 0.35, light: 'dusk', sky: ['#2c3150', '#5a4a66', '#a8694f'], ground: 'turf' }),
  track: place(13, { a: '#195228', b: '#144721', shade: '#0b381a', back: 'main', far: 'track', crowd: 0.42, wear: 0.6, bench: 'tent' }),
  roof: place(17, { a: '#115335', b: '#0d472e', shade: '#083a24', back: 'skyline', far: 'fence', crowd: 0.2, ground: 'paint', bench: 'tent' }),
  stand: place(19, { a: '#265125', b: '#20461e', shade: '#143717', wear: 1 }),
  bowl: place(23, { a: '#0e572e', b: '#0b4b26', back: 'bowl', far: 'bowl', crowd: 0.7, mow: 'check', wear: 0.4 }),
  final: place(29, { a: '#0a5634', b: '#08482a', shade: '#05371f', back: 'bowl', far: 'bowl', crowd: 0.9, light: 'final', mow: 'rings', wear: 0.18 }),
  court: place(31, { a: '#1d2b33', b: '#19252c', shade: '#0f171c', line: GREEN, two: '#1b3a3a', back: 'skyline', far: 'fence', crowd: 0.25, ground: 'court', bench: 'tent' }),
  night: place(37, { a: '#0c4c29', b: '#0a4122', shade: '#062c16', back: 'bowl', far: 'bowl', crowd: 0.6, light: 'beams', wear: 0.6 }),
  derby: place(41, { a: '#1e5628', b: '#194920', shade: '#0f381a', far: 'flags', crowd: 0.9, light: 'dusk', sky: ['#33304a', '#7a4452', '#c06a48'], wear: 0.9 }),
  hall: place(43, { a: '#33403a', b: '#2c3832', shade: '#1b231f', line: GOLD, back: 'columns', crowd: 0.7, light: 'final', ground: 'floor' }),
});
/** The venue with this key; a strange key is the evening pitch. */
export const venueOf = (key) => (Object.prototype.hasOwnProperty.call(VENUES, key) ? VENUES[key] : VENUES.night);
