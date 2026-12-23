// palette.js - the inks, once, for everything that is drawn in code (art.js, match view, share picture, intro, tutorial).
export const INK = '#0e100f';        // black: the ground every screen is printed on
export const COAL = '#191d1a';       // a plate on the ground
export const COAL2 = '#262c27';      // a plate that can be pressed; an empty meter
export const RULE = '#3b423c';       // rules and quiet outlines, never text
export const PAPER = '#fbf8ee';      // what the floodlight hits: type, the next move, the chosen thing
export const PAPER2 = '#e4dfcf';     // paper pressed down
export const ASH = '#abb0a6';        // second text on black
export const FIELD = '#1ed760';      // the cup's green: the field, my team, progress
export const FIELD2 = '#18b850';     // a stripe on the field
export const FIELD_LIT = '#47e27c';  // the beam on the field
export const GOLD = '#ffc82e';       // earned: coins, a waiting reward
export const RED = '#ff5a5f';        // lost, danger
export const LAB = { KH: '#1bbd8a', SY: '#ffe23d', KL: '#ff7a3d', PP: '#5cc8ff', DT: PAPER };
export const KEEPER = '#ff9ecb';     // the rival's goalkeeper (mine wears the field's green)
export const SKIN = '#e3c19c';       // one tone for all 28 people: a print ink, nobody's likeness
export const SLASH = 0.3667;         // the ///: 20.1 degrees off upright. The light falls along it, from the upper right
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
/** Ink b printed over ink a, t = how much of it. */
export const mix = (a, b, t) => { const A = rgb(a), B = rgb(b); return `#${A.map((v, i) => Math.round(v + (B[i] - v) * t).toString(16).padStart(2, '0')).join('')}`; };
