// view/goal.js - a goal on a canvas: the part behind the men and the ball, and the part in front of them. Plain so far.

import { FIELD } from '../live-sim.js';
import { INK, PAPER } from '../palette.js';
import { raised } from './camera.js';

/**
 * Paints the goal of `side` (0 at x = 0, 1 at x = FIELD.w); ctx takes metres. part 'back' = the floor and the net, 'front' =
 * posts and bar. o = { k (pixels a metre), net, frame }: the last ball in this net, and the last one off its posts or bar, as
 * { y, z, power 0..1, t (s ago) }, or null.
 */
export function drawGoal(ctx, side, part, { k, net = null }) {
  const x = side ? FIELD.w : 0, out = side ? 1 : -1, far = x + out * FIELD.net, y0 = FIELD.gy0, y1 = FIELD.gy1, bar = FIELD.bar, low = bar * 0.6;
  const path = (...pts) => { ctx.beginPath(); pts.forEach((p) => ctx.lineTo(p[0], p[1])); };
  if (part === 'front') {
    path(raised(x, y0, 0), raised(x, y0, bar), raised(x, y1, bar), raised(x, y1, 0));
    ctx.lineJoin = ctx.lineCap = 'round';
    for (const [ink, w] of [[INK, 1.3], [PAPER, 0.75]]) { ctx.strokeStyle = ink; ctx.lineWidth = Math.max(w, (w * 3) / k); ctx.stroke(); }
    return;
  }
  ctx.fillStyle = INK; ctx.globalAlpha = 0.5;
  path([x, y0], [far, y0], [far, y1], [x, y1]); ctx.fill();
  // the net: its cords from the bar over the back to the ground, pushed out where the ball went in, swinging back
  const push = (y) => (net ? out * 2.2 * net.power * Math.exp(-net.t * 2.6) * Math.cos(net.t * 13) * Math.exp(-(((y - net.y) / 2.2) ** 2)) : 0);
  ctx.strokeStyle = PAPER; ctx.globalAlpha = 0.45; ctx.lineWidth = Math.max(0.12, 0.8 / k);
  for (let y = y0; y <= y1 + 0.01; y += 0.9) { const p = push(y), top = raised(far + p, y, low); path(raised(x, y, bar), top, [far + p, y]); ctx.stroke(); }
  for (const h of [0, 0.5, 1]) { const pts = []; for (let y = y0; y <= y1 + 0.01; y += 0.9) pts.push(raised(far + push(y), y, low * h)); path(...pts); ctx.stroke(); }
  ctx.globalAlpha = 1;
}
