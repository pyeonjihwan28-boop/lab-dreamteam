// view/venues.js - the thirteen places a match can be played in, one table for the match, the scenes and the menus (from
// design/system/src/match.js). No imports but the inks, so that a menu can read it alone.
//   a, b     the two mown stripes          shade  the ground's shadow and its edge        line   the markings
//   back     what stands behind the goal   far    what stands along the far touchline
//   crowd    how full it is, 0..1          light  day | dusk | night | beams | final (indoors, or the evening of a final)

import { FIELD as GREEN, GOLD, TURF } from '../palette.js';

const place = (over) => Object.freeze({ ...TURF, back: 'stand', far: 'stand', crowd: 0.5, light: 'night', ...over });
/** By the venue's key: `art` of a stadium in league-data.js. */
export const VENUES = Object.freeze({
  lawn: place({ a: '#17653a', b: '#125430', shade: '#0a3f22', back: 'lab', far: 'trees', crowd: 0.2, light: 'day' }),
  dirt: place({ a: '#80643f', b: '#765b38', shade: '#4d3a22', back: 'dorm', far: 'fence', crowd: 0.2, light: 'dusk' }),
  cage: place({ back: 'gym', far: 'cage', crowd: 0.25 }),
  turf: place({ back: 'hall', far: 'steps', crowd: 0.35, light: 'dusk' }),
  track: place({ back: 'main', far: 'track', crowd: 0.42 }),
  roof: place({ a: '#125a3a', b: '#0e4d31', shade: '#083a24', back: 'skyline', far: 'fence', crowd: 0.2 }),
  stand: place({}),
  bowl: place({ back: 'bowl', far: 'bowl', crowd: 0.7 }),
  final: place({ back: 'bowl', far: 'bowl', crowd: 0.9, light: 'final' }),
  court: place({ a: '#1d2b33', b: '#19252c', shade: '#0f171c', line: GREEN, back: 'skyline', far: 'fence', crowd: 0.25 }),
  night: place({ a: '#0c4c29', b: '#0a4122', shade: '#062c16', back: 'bowl', far: 'bowl', crowd: 0.6, light: 'beams' }),
  derby: place({ far: 'flags', crowd: 0.9, light: 'dusk' }),
  hall: place({ a: '#33403a', b: '#2c3832', shade: '#1b231f', line: GOLD, back: 'columns', crowd: 0.7, light: 'final' }),
});
/** The venue with this key; a strange key is the evening pitch. */
export const venueOf = (key) => (Object.prototype.hasOwnProperty.call(VENUES, key) ? VENUES[key] : VENUES.night);
