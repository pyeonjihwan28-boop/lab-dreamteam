// view/figure.js - a player from above, and the colours of his shirt. Used by the hand-played match (match-view.js) and by
// the scenes of the other matches (highlight.js). It draws one man in one attitude and knows nothing of a match.

import { esc } from '../components.js';

const GRASS = '#27853f';
const AWAY_KIT = '#ff5a36';

function rgbOf(hex) {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(hex ?? '').trim());
  if (!m) return null;
  const h = m[1].length === 3 ? m[1].split('').map((ch) => ch + ch).join('') : m[1];
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}
function lumOf(rgb) {
  const f = (v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * f(rgb[0]) + 0.7152 * f(rgb[1]) + 0.0722 * f(rgb[2]);
}
const contrast = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);

/** The away kit: the team's own colour when it stands out from the grass and from the white home kit, else a strong default. */
export function kitColor(color) {
  const rgb = rgbOf(color);
  if (!rgb) return AWAY_KIT;
  const lum = lumOf(rgb);
  if (lum > 0.8) return AWAY_KIT;                                  // too close to the white kit
  if (contrast(lum, lumOf(rgbOf(GRASS))) < 1.9) return AWAY_KIT;   // lost on the grass
  return `#${rgb.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}
/** Dark or light trim for a kit colour. */
export const trimOf = (color) => (lumOf(rgbOf(color) || [0, 0, 0]) > 0.45 ? '#121212' : '#ffffff');

/** A diving keeper's gloves: this far in towards each other and this far ahead of him (in the drawing's units). */
export const GK_REACH_X = 1.15;
export const GK_REACH_Y = 1.25;
/**
 * One player from above: a shadow, then a body that turns the way he runs (drawn facing up): two boots that swing,
 * the shoulders in the kit's colour with a hand at each side, and the head, whose face shows at the front.
 * The goalkeeper wears black with his team's trim and big white gloves held forward.
 */
export function playerSVG(a, kit, trim) {
  const gk = a.key === 'gk';
  const SKIN = '#e9bd95';
  const hands = gk
    ? `<circle class="hl-p-h1" cx="-2.2" cy="-1.15" r=".85" fill="#fff" stroke="#121212" stroke-width=".2"/><circle class="hl-p-h2" cx="2.2" cy="-1.15" r=".85" fill="#fff" stroke="#121212" stroke-width=".2"/>`
    : `<circle class="hl-p-h1" cx="-2.3" cy="0" r=".6" fill="${SKIN}" stroke="#121212" stroke-width=".14"/><circle class="hl-p-h2" cx="2.3" cy="0" r=".6" fill="${SKIN}" stroke="#121212" stroke-width=".14"/>`;
  const torso = gk
    ? `<ellipse class="hl-p-kit" rx="2.3" ry="1.45" fill="#141416" stroke="${kit}" stroke-width=".62"/>`
    : `<ellipse class="hl-p-kit" rx="2.3" ry="1.45" fill="${kit}" stroke="${trim}" stroke-width=".42"/><path d="M-1.15 -1.22V1.22M1.15 -1.22V1.22" stroke="${trim}" stroke-opacity=".25" stroke-width=".38"/>`;
  return `<g class="hl-p hl-${a.team}${gk ? ' hl-gk' : ''}${a.role ? ` is-${a.role}` : ''}" data-key="${esc(a.key)}">
    <ellipse class="hl-p-sh" cx=".55" cy="1" rx="2.6" ry="1.9" fill="#000" opacity=".3"/>
    ${a.role === 'shooter' || a.role === 'passer' ? `<circle class="hl-p-ring" r="3.7" fill="none" stroke="${a.role === 'shooter' ? '#ffd23f' : '#ffffff'}" stroke-opacity=".95" stroke-width=".36" stroke-dasharray="1.5 1.05"/>` : ''}
    <g class="hl-p-body">
      <ellipse class="hl-p-f1" cx="-.85" cy="0" rx=".55" ry=".85" fill="#121212"/><ellipse class="hl-p-f2" cx=".85" cy="0" rx=".55" ry=".85" fill="#121212"/>
      ${gk ? torso + hands : hands + torso}
      <circle cx="0" cy="-.3" r="1.02" fill="${SKIN}" stroke="#121212" stroke-width=".14"/>
      <path class="hl-p-head" d="M-.98 -.12A.98 .98 0 0 0 .98 -.12A1.5 1.1 0 0 0 -.98 -.12Z" fill="#2a1b12"/>
    </g>
  </g>`;
}
