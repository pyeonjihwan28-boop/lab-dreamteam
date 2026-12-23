// Tabler Icons (outline), MIT licence, (c) Pawel Kuna: see TABLER-LICENSE.txt in this folder.
// The 24 icons of the pack the owner sent on 2026-12-22 ("아이콘도"): path numbers only, written by tools (make-tabler.py), not by hand.
// The lobby tiles, logos and playstyle marks stay the game's own drawings (art.js, playstyle.js).
const PATHS = Object.freeze({
  'adjustments-horizontal': ['M12 6a2 2 0 1 0 4 0a2 2 0 1 0 -4 0', 'M4 6l8 0', 'M16 6l4 0', 'M6 12a2 2 0 1 0 4 0a2 2 0 1 0 -4 0', 'M4 12l2 0', 'M10 12l10 0', 'M15 18a2 2 0 1 0 4 0a2 2 0 1 0 -4 0', 'M4 18l11 0', 'M19 18l1 0'],
  'arrows-exchange': ['M7 10h14l-4 -4', 'M17 14h-14l4 4'],
  'ball-football': ['M3 12a9 9 0 1 0 18 0a9 9 0 1 0 -18 0', 'M12 7l4.76 3.45l-1.76 5.55h-6l-1.76 -5.55l4.76 -3.45', 'M12 7v-4m3 13l2.5 3m-.74 -8.55l3.74 -1.45m-11.44 7.05l-2.56 2.95m.74 -8.55l-3.74 -1.45'],
  'cards': ['M3.604 7.197l7.138 -3.109a.96 .96 0 0 1 1.27 .527l4.924 11.902a1 1 0 0 1 -.514 1.304l-7.137 3.109a.96 .96 0 0 1 -1.271 -.527l-4.924 -11.903a1 1 0 0 1 .514 -1.304l0 .001', 'M15 4h1a1 1 0 0 1 1 1v3.5', 'M20 6c.264 .112 .52 .217 .768 .315a1 1 0 0 1 .53 1.311l-2.298 5.374'],
  'clock': ['M3 12a9 9 0 1 0 18 0a9 9 0 0 0 -18 0', 'M12 7v5l3 3'],
  'device-gamepad-2': ['M12 5h3.5a5 5 0 0 1 0 10h-5.5l-4.015 4.227a2.3 2.3 0 0 1 -3.923 -2.035l1.634 -8.173a5 5 0 0 1 4.904 -4.019h3.4', 'M14 15l4.07 4.284a2.3 2.3 0 0 0 3.925 -2.023l-1.6 -8.232', 'M8 9v2', 'M7 10h2', 'M14 10h2'],
  'flag-3': ['M5 14h14l-4.5 -4.5l4.5 -4.5h-14v16'],
  'medal': ['M12 4v3m-4 -3v6m8 -6v6', 'M12 18.5l-3 1.5l.5 -3.5l-2 -2l3 -.5l1.5 -3l1.5 3l3 .5l-2 2l.5 3.5l-3 -1.5'],
  'play-football': ['M3 17l5 1l.75 -1.5', 'M14 21v-4l-4 -3l1 -6', 'M6 12v-3l5 -1l3 3l3 1', 'M18.007 19.5a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0 -3 0', 'M10.007 5a2 2 0 1 0 4 0a2 2 0 1 0 -4 0'],
  'player-pause': ['M6 6a1 1 0 0 1 1 -1h2a1 1 0 0 1 1 1v12a1 1 0 0 1 -1 1h-2a1 1 0 0 1 -1 -1l0 -12', 'M14 6a1 1 0 0 1 1 -1h2a1 1 0 0 1 1 1v12a1 1 0 0 1 -1 1h-2a1 1 0 0 1 -1 -1l0 -12'],
  'player-play': ['M7 4v16l13 -8l-13 -8'],
  'rotate-clockwise': ['M4.05 11a8 8 0 1 1 .5 4m-.5 5v-5h5'],
  'run': ['M11.007 5a2 2 0 1 0 4 0a2 2 0 1 0 -4 0', 'M4 17l5 1l.75 -1.5', 'M15 21v-4l-4 -3l1 -6', 'M7 12v-3l5 -1l3 3l3 1'],
  'scoreboard': ['M3 7a2 2 0 0 1 2 -2h14a2 2 0 0 1 2 2v10a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2v-10', 'M12 5v2', 'M12 10v1', 'M12 14v1', 'M12 18v1', 'M7 3v2', 'M17 3v2', 'M15 10.5v3a1.5 1.5 0 0 0 3 0v-3a1.5 1.5 0 0 0 -3 0', 'M6 9h1.5a1.5 1.5 0 0 1 0 3h-.5h.5a1.5 1.5 0 0 1 0 3h-1.5'],
  'shield': ['M12 3a12 12 0 0 0 8.5 3a12 12 0 0 1 -8.5 15a12 12 0 0 1 -8.5 -15a12 12 0 0 0 8.5 -3'],
  'shirt-sport': ['M15 4l6 2v5h-3v8a1 1 0 0 1 -1 1h-10a1 1 0 0 1 -1 -1v-8h-3v-5l6 -2a3 3 0 0 0 6 0', 'M10.5 11h2.5l-1.5 5'],
  'shoe': ['M4 6h5.426a1 1 0 0 1 .863 .496l1.064 1.823a3 3 0 0 0 1.896 1.407l4.677 1.114a4 4 0 0 1 3.074 3.89v2.27a1 1 0 0 1 -1 1h-16a1 1 0 0 1 -1 -1v-10a1 1 0 0 1 1 -1', 'M14 13l1 -2', 'M8 18v-1a4 4 0 0 0 -4 -4h-1', 'M10 12l1.5 -3'],
  'soccer-field': ['M9 12a3 3 0 1 0 6 0a3 3 0 1 0 -6 0', 'M3 9h3v6h-3l0 -6', 'M18 9h3v6h-3l0 -6', 'M3 7a2 2 0 0 1 2 -2h14a2 2 0 0 1 2 2v10a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2v-10', 'M12 5l0 14'],
  'stopwatch': ['M5 13a7 7 0 1 0 14 0a7 7 0 0 0 -14 0', 'M14.5 10.5l-2.5 2.5', 'M17 8l1 -1', 'M14 3h-4'],
  'tournament': ['M2 4a2 2 0 1 0 4 0a2 2 0 1 0 -4 0', 'M18 10a2 2 0 1 0 4 0a2 2 0 1 0 -4 0', 'M2 12a2 2 0 1 0 4 0a2 2 0 1 0 -4 0', 'M2 20a2 2 0 1 0 4 0a2 2 0 1 0 -4 0', 'M6 12h3a1 1 0 0 1 1 1v6a1 1 0 0 1 -1 1h-3', 'M6 4h7a1 1 0 0 1 1 1v10a1 1 0 0 1 -1 1h-2', 'M14 10h4'],
  'trophy': ['M8 21l8 0', 'M12 17l0 4', 'M7 4l10 0', 'M17 4v8a5 5 0 0 1 -10 0v-8', 'M3 9a2 2 0 1 0 4 0a2 2 0 1 0 -4 0', 'M17 9a2 2 0 1 0 4 0a2 2 0 1 0 -4 0'],
  'users-group': ['M10 13a2 2 0 1 0 4 0a2 2 0 0 0 -4 0', 'M8 21v-1a2 2 0 0 1 2 -2h4a2 2 0 0 1 2 2v1', 'M15 5a2 2 0 1 0 4 0a2 2 0 0 0 -4 0', 'M17 10h2a2 2 0 0 1 2 2v1', 'M5 5a2 2 0 1 0 4 0a2 2 0 0 0 -4 0', 'M3 13v-1a2 2 0 0 1 2 -2h2'],
  'volume-3': ['M6 15h-2a1 1 0 0 1 -1 -1v-4a1 1 0 0 1 1 -1h2l3.5 -4.5a.8 .8 0 0 1 1.5 .5v14a.8 .8 0 0 1 -1.5 .5l-3.5 -4.5', 'M16 10l4 4m0 -4l-4 4'],
  'volume': ['M15 8a5 5 0 0 1 0 8', 'M17.7 5a9 9 0 0 1 0 14', 'M6 15h-2a1 1 0 0 1 -1 -1v-4a1 1 0 0 1 1 -1h2l3.5 -4.5a.8 .8 0 0 1 1.5 .5v14a.8 .8 0 0 1 -1.5 .5l-3.5 -4.5'],
});

export const TABLER_NAMES = Object.freeze(Object.keys(PATHS));

/** One icon as an inline <svg> (drawn in the text colour); '' for a name that is not in the set. */
export function tabler(name, size = 20, cls = '') {
  const ds = Object.prototype.hasOwnProperty.call(PATHS, name) ? PATHS[name] : null;
  if (!ds) return '';
  const s = Math.max(8, Math.min(96, Math.round(Number(size) || 20)));
  const c = /^[a-z0-9 -]*$/.test(cls) && cls ? ` ${cls}` : '';
  return `<svg class="tb tb-${name}${c}" viewBox="0 0 24 24" width="${s}" height="${s}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${ds.map((d) => `<path d="${d}"/>`).join('')}</svg>`;
}
