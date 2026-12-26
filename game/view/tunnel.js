// view/tunnel.js - the tunnel the teams come out of before a match (lineup.js): a dark tent at the middle of the far touchline, between the two benches, the same on every ground. It stands there only while they walk out.
// Three layers: what is behind the men in it (back), the dark that lies between those who are still inside (shade), its frame (front).

import { FIELD as GREEN, INK } from '../palette.js';
import { GATE } from './lineup.js';

const T = 1, TOP = 1.5;
/** The opening: as a path. */
function mouth(c, grow = 0) {
  const { x, y, w, h } = GATE, l = x - w / 2 - grow, r = x + w / 2 + grow, t = y - h - grow, q = TOP + grow;
  c.beginPath(); c.moveTo(l, y); c.lineTo(l, t + q); c.quadraticCurveTo(l, t, l + q, t); c.lineTo(r - q, t); c.quadraticCurveTo(r, t, r, t + q); c.lineTo(r, y); c.closePath();
}
/** Its roof as it goes back (no further up than the big board of a great ground begins, places.js screen: the score stays free), and the dark in it with a floor that is lit from outside. */
export function tunnelBack(c) {
  const { x, y, w, h } = GATE, back = 1.5;
  c.fillStyle = '#1c1c1c'; c.beginPath(); c.moveTo(x - w / 2 - T, y - 1); c.lineTo(x - w / 2 - T + 0.7, y - h - back); c.lineTo(x + w / 2 + T - 0.7, y - h - back); c.lineTo(x + w / 2 + T, y - 1); c.closePath(); c.fill();
  mouth(c); const g = c.createLinearGradient(0, y - h, 0, y); g.addColorStop(0, '#0b0b0b'); g.addColorStop(0.62, '#101211'); g.addColorStop(1, '#24332a'); c.fillStyle = g; c.fill();
}
/** From here on what is drawn is in the tunnel: nothing of it is seen beside the opening. */
export function inTunnel(c) { mouth(c); c.clip(); }
/** The dark between two men who are `deep` m of the pitch behind each other: laid over all that is drawn already, so that each of them comes out of the dark the nearer he is to the opening, and whose head its top would cut off is hardly seen. */
export function tunnelShade(c, deep) { if (!(deep > 0.02)) return; const { x, y, w, h } = GATE; c.fillStyle = `rgba(8,8,8,${(1 - Math.exp(-deep / 1.1)).toFixed(3)})`; c.fillRect(x - w / 2, y - h, w, h); }
/** Its frame; inks = the shirts of the two sides, a stripe of each on its leg. */
export function tunnelFront(c, inks) {
  const { x, y, w, h } = GATE;
  mouth(c, T); mouthHole(c); c.fillStyle = INK; c.fill('evenodd');
  c.lineWidth = 0.22; c.strokeStyle = GREEN; mouth(c, 0.12); c.stroke();
  inks.forEach((ink, s) => { c.fillStyle = ink; c.fillRect(s ? x + w / 2 + 0.36 : x - w / 2 - 0.36 - 0.34, y - h * 0.72, 0.34, h * 0.72 - 0.35); });
}
function mouthHole(c) {
  const { x, y, w, h } = GATE, l = x - w / 2, r = x + w / 2, t = y - h, q = TOP;
  c.moveTo(l, y); c.lineTo(l, t + q); c.quadraticCurveTo(l, t, l + q, t); c.lineTo(r - q, t); c.quadraticCurveTo(r, t, r, t + q); c.lineTo(r, y); c.closePath();
}
