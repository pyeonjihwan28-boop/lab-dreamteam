// Transparent forearms rendered from the card player's rig. Six columns, eight stages of
// finger flexion / wrist turn. All motion below is in units of the on-screen head height.
import { skinFace } from '../faces.js';

const COLUMN = { roar: 0, pump: 0, hurry: 1, one: 2, two: 3, three: 4, wave: 5 };
const ease = (t) => { const u = Math.max(0, Math.min(1, t)); return u * u * (3 - 2 * u); };
const pulse = (t, rise, peak, end) => ease((t - rise) / (peak - rise)) - ease((t - peak) / (end - peak));

/** Use the actual location, scale and lean from the end of the push on the pitch.
 * Keep the same horizontal axis. Give the hands room alongside the face on narrow screens. */
export function goalPlace(frame, W, H, top, t, gesture) {
  const start = frame.h * H, room = Math.min((H - top) * 0.56, W * 0.59);
  const u = ease((t - 0.08) / 0.84), beat = gesture === 'roar' ? pulse(t, 0.26, 0.41, 0.56) + 0.6 * pulse(t, 0.6, 0.74, 0.93) : 0;
  const size = start + (Math.max(start, room) - start) * u + start * 0.025 * beat;
  const y = frame.y * H, up = Math.max(top + size * 0.57, H * 0.37, H - 1.27 * size);
  return { x: frame.x * W, y: y + (up - y) * u + size * beat * 0.045, size, side: frame.side, tilt: frame.tilt * (1 - ease(t / 0.42)) };
}

/** Wrist centre (x away from the face, y down), angle, finger phase and foreshortening.
 * The two pulls of the hands finish before the replay covers the scorer. */
export function wrist(gesture, sec) {
  const t = Math.max(0, sec), rest = ease((t - 1.28) / 0.52);
  const lift = ease((t - 0.05) / (gesture === 'hurry' ? 0.21 : 0.28)) - rest;
  if (gesture === 'hurry') {
    const curl = pulse(t, 0.26, 0.4, 0.54) + pulse(t, 0.55, 0.69, 0.88);
    return { x: 0.84 - 0.02 * lift - 0.09 * curl, y: 1.98 - 1.49 * lift + 0.18 * curl, angle: -0.08 - 0.19 * curl, flex: curl, scale: 1.14 - 0.15 * curl };
  }
  if (gesture === 'roar' || gesture === 'pump') {
    const pull = pulse(t, 0.28, 0.43, 0.61) + (gesture === 'roar' ? 0.85 * pulse(t, 0.6, 0.75, 0.98) : 0);
    return { x: 0.74 + 0.045 * lift - 0.1 * pull, y: 1.89 - 1.77 * lift + 0.41 * pull, angle: -0.14 - 0.19 * pull, flex: ease(t / 0.3) - 0.22 * rest, scale: 1.03 };
  }
  const wave = gesture === 'wave' ? Math.sin((t - 0.36) * 13) * lift : 0;
  return { x: 0.76 + 0.06 * wave, y: 2.1 - 1.63 * lift + 0.045 * Math.sin(t * 9), angle: 0.07 + 0.23 * wave, flex: lift, scale: 1 };
}

export class GoalHands {
  constructor() { this.id = 0; }
  prepare(c, person, gesture) {
    const id = ++this.id, col = COLUMN[gesture];
    this.strip = null;
    if (!c.has(person, gesture === 'hurry' ? 'focus' : 'joy') || col === undefined) return;
    // Decode only on goals. Keep one tinted strip and share the compressed sheet between goals.
    c.file('view/goal-hands-e46a1761.webp').then((blob) => c.win.createImageBitmap(blob, col * 180, 0, 180, 4032)).then((pic) => {
      try {
        if (c.dead || id !== this.id) return;
        const strip = c.sheet(180, 4032), g = strip.getContext('2d');
        g.drawImage(pic, 0, 0);
        const skin = skinFace(person);
        if (skin) {
          g.globalCompositeOperation = 'source-atop';
          g.fillStyle = skin.shade;
          g.globalAlpha = 0.12;
          g.fillRect(0, 0, 180, 4032);
        }
        this.strip = strip;
      } finally { pic.close(); }
    }).catch(() => {}); // A missing hand sheet must never hold up a goal.
  }

  draw(c, place, W, H, gesture, t) {
    if (!this.strip || t > 1.9) return;
    const { x, y, size, side } = place, col = COLUMN[gesture];
    const arm = (dir, sec) => {
      const p = wrist(gesture, sec), room = (dir > 0 ? W - x : x) / size;
      const fit = Math.max(0, Math.min(1, room / 0.98)), unit = size * p.scale * fit / (24 * 9);
      const wx = x + dir * size * Math.min(p.x, room - 0.22 * fit);
      const wy = y + size * (p.y - (1 - fit) * 0.24);
      c.save(); c.translate(wx, wy); c.scale(dir, 1); c.rotate(p.angle);
      // Leave the elbow below the crop, even when the fist is high.
      const length = Math.max(unit, (H - wy + 0.12 * size) / 222);
      const row = Math.round(7 * p.flex), left = (col >= 3 ? 117 : 90) * unit;
      c.drawImage(this.strip, 0, row * 504, 180, 198, -left, -198 * unit, 180 * unit, 198 * unit);
      c.drawImage(this.strip, 0, row * 504 + 198, 180, 300, -left, -0.5, 180 * unit, 300 * length + 0.5);
      c.restore();
    };
    if (gesture === 'roar') arm(-side, t - 0.035);
    arm(side, t);
  }
}
