// icons.js - the one set of signs: a grid of 24, one stroke of 2.2 with square ends and mitred corners, one ink (the text's). No
// fills and no tint; what is solid is solid because it always is: play, pause, next, a star, the pip of a die, the coin.
// Drawn for 18, 22, 24 and 30 px. The Tabler signs of the match controls (tabler.js) are cut to the same corners.

import { INK, GOLD } from './palette.js';
import { shared } from './sprites.js';

const SOLID = 'fill="currentColor" stroke="none"', r1 = (v) => Math.round(v * 10) / 10;
const starD = (x, y, r, k = 0.42) => `M${Array.from({ length: 10 }, (_, i) => { const a = -Math.PI / 2 + (i * Math.PI) / 5, q = i % 2 ? r * k : r; return `${r1(x + Math.cos(a) * q)} ${r1(y + Math.sin(a) * q)}`; }).join('L')}z`;
const gear = () => { let d = ''; for (let i = 0; i < 8; i++) for (const [a, r] of [[-0.36, 7], [-0.21, 9.7], [0.21, 9.7], [0.36, 7]]) d += `${d ? 'L' : 'M'}${r1(12 + Math.cos((i * Math.PI) / 4 + a) * r)} ${r1(12 + Math.sin((i * Math.PI) / 4 + a) * r)}`; return `${d}z`; };
const p = (d, more = '') => `<path d="${d}"${more ? ` ${more}` : ''}/>`, o = (x, y, r, more = '') => `<circle cx="${x}" cy="${y}" r="${r}"${more ? ` ${more}` : ''}/>`;
const SPEAKER = 'M3.3 9H7.3L12.3 4.7V19.3L7.3 15H3.3Z';

const ICONS = {
  // what one has
  ticket: p('M3.1 6.1H20.9V9.5A2.5 2.5 0 0 0 20.9 14.5V17.9H3.1V14.5A2.5 2.5 0 0 0 3.1 9.5Z') + p('M14.8 7.2V9.4M14.8 10.9V13.1M14.8 14.6V16.8', 'stroke-width="2" stroke-linecap="butt"'),
  charm: p('M12 12C8 12 3.7 11.2 3.7 7.6C3.7 5.2 7.2 4.3 8 7.2C5.6 4.3 9.6 2 11 4C12.2 5.7 12 9 12 12C12 9 11.8 5.7 13 4C14.4 2 18.4 4.3 16 7.2C16.8 4.3 20.3 5.2 20.3 7.6C20.3 11.2 16 12 12 12C16 12 20 13 19.7 16C19.4 18.5 16 18.6 15.3 16.3C13.6 15 12.6 13.6 12 12C11.4 13.6 10.4 15 8.7 16.3C8 18.6 4.6 18.5 4.3 16C4 13 8 12 12 12Z', `${SOLID}`) + p('M12 13C12 17 13.4 19.8 16.6 21.2'),
  mom: p('M7.2 2.8L10.2 8.8M16.8 2.8L13.8 8.8') + o(12, 15, 6.2) + p(starD(12, 15.2, 3.5), SOLID),
  pack: p('M4.9 5.7L7.3 3.5L9.6 5.7L12 3.5L14.4 5.7L16.7 3.5L19.1 5.7V18.3L16.7 20.5L14.4 18.3L12 20.5L9.6 18.3L7.3 20.5L4.9 18.3Z') + p('M9 15L11.2 9M12.9 15L15.1 9', 'stroke-width="2"'),
  pick: p('M4.1 16.4V3.5H14.6') + p('M8.1 7.4H20V20.6H8.1Z') + p('M11 14.1L13.2 16.3L17 11.8', 'stroke-width="2"'),
  crown: p('M3.2 7.7L8 11.9L12 4.9L16 11.9L20.8 7.7L19 17.2H5ZM5 21H19'),
  // places
  home: p('M2.9 11.6L12 3.9L21.1 11.6') + p('M5.7 9.4V20.3H18.3V9.4M12 20.3V14.8'),
  album: p('M12 6.2L3.1 4.2V17.8L12 19.9L20.9 17.8V4.2ZM12 6.2V19.9'),
  shop: p('M4.7 8.3H19.3L18.3 20.7H5.7Z') + p('M8.6 11.2V6.7A3.4 3.4 0 0 1 15.4 6.7V11.2'),
  records: p('M3.2 20.4V13.1H8.9V7.6H15.1V15.5H20.8V20.4ZM8.9 13.1V20.4M15.1 15.5V20.4') + p('M12 3.1V3.2', 'stroke-width="3"'),
  stadium: p('M2.9 8.9L7 5H17L21.1 8.9V15.1L17 19H7L2.9 15.1Z') + p('M8.4 9.9H15.6V14.1H8.4Z', 'stroke-width="2"'),
  bracket: p('M3.2 4.7H8V10.3H3.2M3.2 13.7H8V19.3H3.2M8 7.5H13V16.5H8M13 12H20.8'),
  trophy: p('M7.1 3.7H16.9V9.5L14.4 13.3H9.6L7.1 9.5ZM7.1 5.8H3.3V7.9L7.2 10.9M16.9 5.8H20.7V7.9L16.8 10.9M12 13.3V17.3M7.6 20.3H16.4V17.3H7.6Z'),
  gift: p('M3.5 8.3H20.5V12.5H3.5ZM5.3 12.5V20.5H18.7V12.5M12 8.3V20.5M7.8 3.5L12 8L16.2 3.5'),
  mission: p('M5.5 21.2V3.7H19L15.6 8.3L19 12.9H5.5'),
  calendar: p('M3.5 5.7H20.5V20.4H3.5ZM3.5 10.3H20.5M8 2.9V6.4M16 2.9V6.4') + p('M8.7 15.2L11 17.4L15.4 12.9', 'stroke-width="2"'),
  code: p('M3.5 3.5H12.7L20.9 11.7L11.7 20.9L3.5 12.7Z') + p('M8.2 8.1V8.2', 'stroke-width="2.8"'),
  odds: p('M3.5 3.5H20.5V20.5H3.5Z') + p('M8.3 8.3h.01M15.7 8.3h.01M12 12h.01M8.3 15.7h.01M15.7 15.7h.01', 'stroke-width="2.7"'),
  mail: p('M3 5.5H21V18.5H3ZM3.7 6.4L12 13L20.3 6.4'),
  chat: p('M3 4.5H21V16.6H12.7L7.7 20.8V16.6H3ZM7.5 8.8H16.5M7.5 12.3H12.7'),
  music: p('M9.1 17.8V5.5L19.5 3.5V15.5') + o(6.6, 17.8, 2.5) + o(17, 15.5, 2.5),
  formation: p('M3.4 3.4H20.6V20.6H3.4Z') + p('M12 7.6h.01M8.7 12h.01M15.3 12h.01M7.4 16.4h.01M12 16.4h.01M16.6 16.4h.01', 'stroke-width="2.5"'),
  shirt: p('M8.5 3.7L2.7 6.7L4.9 11.7L7.2 10.6V20.4H16.8V10.6L19.1 11.7L21.3 6.7L15.5 3.7C15 6.7 9 6.7 8.5 3.7Z'),
  ball: o(12, 12, 9) + p('M12 8.4L15.4 10.9L14.1 14.9H9.9L8.6 10.9Z', SOLID) + p('M12 7.6V4M16.2 10.7L19.6 9.6M14.6 15.7L16.7 18.6M9.4 15.7L7.3 18.6M7.8 10.7L4.4 9.6', 'stroke-width="1.9" stroke-linecap="butt"'),
  cup: p('M2.9 20.5H7.7V15.8H12.5V11.1H17.3') + p(starD(18.8, 5.8, 4.2), SOLID),
  user: o(12, 7.9, 4.2) + p('M4.3 20.5V18.3L8.2 15.2H15.8L19.7 18.3V20.5'),
  friends: o(8.8, 8.4, 3.8) + p('M2.6 20V17.8L5.7 15.2H11.9L15 17.8V20M15.2 4.7A3.8 3.8 0 0 1 15.2 12.1M18.3 15.5L21.4 17.8V20'),
  shield: p('M12 2.9L19.7 5.7V11.7C19.7 16 16.8 19.3 12 21.2C7.2 19.3 4.3 16 4.3 11.7V5.7Z') + p('M8.7 12L11.1 14.3L15.4 9.7', 'stroke-width="2"'),
  // what one does
  settings: p(gear()) + o(12, 12, 2.9),
  sound: p(SPEAKER) + p('M15.9 9A4.3 4.3 0 0 1 15.9 15M18.5 6A8.5 8.5 0 0 1 18.5 18'),
  mute: p(SPEAKER) + p('M16.2 9.5L21 14.5M21 9.5L16.2 14.5'),
  spin: o(12, 13.2, 7.8) + p('M12 13.2L17.2 8.1M12 13.2H4.4M12 13.2L15 20.3', 'stroke-width="1.9"') + p('M8.6 1.6H15.4L12 6.4Z', SOLID),
  reroll: p('M20 12.3A8 8 0 1 1 17.3 6M20.2 3.3V8.5H15'),
  trade: p('M3.4 8.6H19.9L15.9 4.6M20.6 15.4H4.1L8.1 19.4'),
  check: p('M4.5 12.5L9.6 17.6L19.7 6.7'),
  close: p('M5.7 5.7L18.3 18.3M18.3 5.7L5.7 18.3'),
  plus: p('M12 4.6V19.4M4.6 12H19.4'),
  minus: p('M4.6 12H19.4'),
  lock: p('M4.7 10.9H19.3V20.7H4.7ZM8 10.9V7.5A4 4 0 0 1 16 7.5V10.9M12 14.9V16.7'),
  copy: p('M8.7 8.7H20.5V20.5H8.7ZM15.3 8.7V3.5H3.5V15.3H8.7'),
  image: p('M3.5 4.7H20.5V19.3H3.5ZM4.4 16L9 11.3L12.8 14.9L15.6 12.5L19.7 16.2') + p('M15.9 8.6h.01', 'stroke-width="2.7"'),
  share: p('M12 14.7V3.8M7.3 8.3L12 3.6L16.7 8.3M4.7 12.3V20.5H19.3V12.3'),
  search: o(10.4, 10.4, 6.7) + p('M15.5 15.5L20.4 20.4'),
  filter: p('M3.5 6H20.5M6.8 12H17.2M10.1 18H13.9'),
  more: p('M4 6.6H20M4 12H20M4 17.4H20'),
  mic: p('M9 3.1H15V13.5H9ZM5.2 11.5V17.5H18.8V11.5M12 17.5V21'),
  'mic-off': p('M9 3.1H15V13.5H9ZM5.2 11.5V17.5H18.8V11.5M12 17.5V21M3.4 3.4L20.6 20.6'),
  info: o(12, 12, 9) + p('M12 11.7V16.3') + p('M12 7.7V7.8', 'stroke-width="2.6"'),
  clock: o(12, 12, 8.9) + p('M12 7V12.3L15.5 14.7'),
  back: p('M20.2 12H4.6M11.1 5L4.1 12L11.1 19'),
  'chev-left': p('M15.2 4.8L8 12L15.2 19.2'), 'chev-right': p('M8.8 4.8L16 12L8.8 19.2'), 'chev-up': p('M4.8 15.2L12 8L19.2 15.2'), 'chev-down': p('M4.8 8.8L12 16L19.2 8.8'),
  play: p('M6.8 3.8V20.2L20.2 12Z', SOLID), pause: p('M5.8 4.2H10V19.8H5.8ZM14 4.2H18.2V19.8H14Z', SOLID), next: p('M4.6 4.2V19.8L15.4 12ZM16.2 4.2H19.6V19.8H16.2Z', SOLID),
  star: p(starD(12, 12.7, 10.6), SOLID),
  flash: p('M13.7 2.9L4.9 13.5H11.2L10.3 21.1L19.1 10.5H12.8Z', 'stroke-width="2"'),
};
const COIN = `<g stroke="none"><circle cx="12" cy="12" r="11" fill="${INK}"/><circle cx="12" cy="12" r="10" fill="#b98a16"/><circle cx="12" cy="12" r="7.9" fill="${GOLD}"/><path d="M17.2 6A7.9 7.9 0 0 1 14 19.6L9.3 19.4A7.9 7.9 0 0 1 6 17.2L11.2 4.2A7.9 7.9 0 0 1 17.2 6z" fill="#ffd95e"/><path d="M7.3 15.6l2.7-7.2h2.3l-2.7 7.2zM11.6 15.6l2.7-7.2h2.3l-2.7 7.2z" fill="#7a5a0c"/></g>`;

export const ICON_NAMES = Object.freeze(['coin', ...Object.keys(ICONS)]);
/** A sign in the ink of the text round it. An unknown name is a dot, never a gap. */
export function icon(name, { size = 24 } = {}) {
  const s = Number(size) > 0 ? Number(size) : 24, coin = name === 'coin', known = coin || Object.prototype.hasOwnProperty.call(ICONS, name), k = known ? name : 'unknown';
  return `<svg class="icon icon-${k}" xmlns="http://www.w3.org/20/svg" width="${s}" height="${s}" viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="square" stroke-linejoin="miter">${shared(`ic-${k}`, () => (coin ? COIN : known ? ICONS[k] : p('M12 12h.01', 'stroke-width="6"')))}</svg>`;
}
