// Transparent forearms rendered from the card player's rig. Six columns, eight stages of
// finger flexion / wrist turn. All motion below is in units of the on-screen head height.
//
// 2026-12-25, the owner's "손동작을 훨씬 자연스럽게": the arms came up as two straight, parallel poles from the lower edge. Now the
// elbows stand out to the sides (the forearms lean in towards the face), the hands come in on a curve and go a little too far before
// they settle, the two fists of a roar are not twins, a clenched fist trembles, they fall away with weight, the arm takes the colour
// of his own face and gets darker towards the elbow, and the face makes room for a single raised hand.
import { skinFace } from '../faces.js';

const COLUMN = { roar: 0, pump: 0, hurry: 1, one: 2, two: 3, three: 4, wave: 5, arms: 5, sky: 2, clap: 5, ear: 5 };
/** These take both arms. */
const BOTH = new Set(['roar', 'arms', 'sky', 'clap']);
/** Every gesture there is a motion for. */
export const GESTURES = Object.freeze(Object.keys(COLUMN));
const unit01 = (v) => Math.max(0, Math.min(1, v));
const ease = (t) => { const u = unit01(t); return u * u * (3 - 2 * u); };
const pulse = (t, rise, peak, end) => ease((t - rise) / (peak - rise)) - ease((t - peak) / (end - peak));
/** 0 .. 1 that goes about 6 % too far before it is there: an arm that is thrown up, not moved by a machine. */
const thrown = (v) => { const u = unit01(v) - 1; return 1 + u * u * (2.4 * u + 1.4); };
const frac = (v) => v - Math.floor(v);

/** The arms (the owner's "손이 너무 긴감이 잇어", 2026-12-25): how large they are drawn, and how far a forearm may be stretched to reach the lower edge. The hands stay at the height of his shoulders, so that little of a forearm is seen. */
export const ARM = Object.freeze({ size: 0.9, most: 1.12 });
/** When the hands set off (s after the photo is there; the replay covers him 0.8 s later, so they cannot wait), and where a wrist waits below the picture. */
export const HANDS = Object.freeze({ from: 0.05, low: 2.3, drop: 1.28, gone: 2 });

/** Use the actual location, scale and lean from the end of the push on the pitch.
 * Keep the same horizontal axis. Give the hands room alongside the face on narrow screens.
 * No two goals end in quite the same frame: the head keeps a little lean of its own, a single raised hand gets room beside the
 * face, and the camera goes on creeping nearer while the picture stands. */
export function goalPlace(frame, W, H, top, t, gesture) {
  const start = frame.h * H, room = Math.min((H - top) * 0.56, W * 0.59);
  const u = ease((t - 0.08) / 0.84), beat = gesture === 'roar' ? pulse(t, 0.26, 0.41, 0.56) + 0.6 * pulse(t, 0.6, 0.74, 0.93) : 0;
  const own = frac(frame.x * 37.7 + frame.y * 91.3) - 0.5, one = gesture && !BOTH.has(gesture) ? 1 : 0, creep = 1 + 0.035 * ease((t - 0.8) / 1.5);
  const size = (start + (Math.max(start, room) - start) * u) * creep + start * 0.025 * beat;
  const y = frame.y * H, up = Math.max(top + size * 0.57, H * 0.37, H - 1.27 * size);
  return { x: frame.x * W - frame.side * one * 0.13 * size * u, y: y + (up - y) * u + size * beat * 0.045, size, side: frame.side,
    tilt: frame.tilt * (1 - ease(t / 0.42)) + u * (0.05 * own + 0.028 * one * frame.side + (gesture === 'ear' ? 0.07 * frame.side : 0)),
    // (wide: how broad the photo is drawn. 1 since the man on the pitch turns to us with his whole body before it: the same view, nothing to open)
    wide: 1 };
}

/** Wrist centre (x away from the face, y down), angle (< 0: the elbow stands out, the hand leans in), finger phase and foreshortening.
 * other = the second arm of a roar: a little lower, later and looser. The two pulls of the hands finish before the replay covers the scorer. */
export function wrist(gesture, sec, other = false) {
  const t = Math.max(0, sec), fall = unit01((t - HANDS.drop) / 0.46), rest = fall * fall;
  const up = thrown((t - HANDS.from) / (gesture === 'hurry' ? 0.26 : 0.34)), lift = up - 1.06 * rest, come = 1 - ease((t - HANDS.from) / 0.4);
  if (gesture === 'hurry') {
    const curl = pulse(t, 0.26, 0.4, 0.54) + pulse(t, 0.55, 0.69, 0.88);
    return { x: 1.06 + 0.16 * come - 0.07 * curl, y: HANDS.low - 1.36 * lift + 0.18 * curl, angle: -0.2 - 0.13 * curl - 0.2 * come - 0.3 * rest, flex: unit01(curl), scale: 1.14 - 0.15 * curl };
  }
  if (gesture === 'roar' || gesture === 'pump') {
    const pull = pulse(t, 0.28, 0.43, 0.61) + (gesture === 'roar' ? 0.85 * pulse(t, 0.6, 0.75, 0.98) : 0);
    const held = ease((t - 0.38) / 0.2) * (1 - rest), shake = held * Math.sin(t * 34 + (other ? 1.9 : 0));
    return { x: 1.02 + 0.2 * come - 0.07 * pull - (other ? 0.05 : 0), y: HANDS.low - 1.44 * lift + 0.3 * pull + 0.011 * shake + (other ? 0.14 : 0),
      angle: -0.38 - 0.13 * pull - 0.22 * come - 0.34 * rest + 0.012 * shake + (other ? 0.11 : 0), flex: unit01(ease((t - HANDS.from) / 0.3) - 0.22 * rest), scale: other ? 0.99 : 1.05 };
  }
  if (gesture === 'arms') {   // both open hands thrown wide and high, and they shake
    const held = unit01(lift), shake = held * Math.sin(t * 17 + (other ? 2.1 : 0));
    return { x: 1.2 + 0.18 * come + 0.03 * shake - (other ? 0.04 : 0), y: HANDS.low - 1.56 * lift + 0.03 * shake + (other ? 0.1 : 0), angle: -0.5 - 0.2 * come - 0.3 * rest + 0.07 * shake, flex: held, scale: other ? 1 : 1.05 };
  }
  if (gesture === 'sky') {   // both forefingers to the sky, one after the other
    const held = unit01(lift), beat = held * Math.sin(t * 10.5 + (other ? Math.PI : 0));
    return { x: 1 + 0.16 * come - (other ? 0.04 : 0), y: HANDS.low - 1.5 * lift + 0.09 * beat + (other ? 0.08 : 0), angle: -0.22 - 0.2 * come - 0.3 * rest + 0.03 * beat, flex: held, scale: other ? 0.98 : 1.03 };
  }
  if (gesture === 'clap') {   // he claps before his chest, at the lower edge: three times
    const held = unit01(lift), meet = held * (0.5 + 0.5 * Math.cos((t - 0.3) * 19));
    return { x: 0.74 + 0.3 * come - 0.25 * meet, y: HANDS.low - 1.08 * lift - 0.05 * meet + (other ? 0.03 : 0), angle: -0.78 + 0.16 * meet - 0.2 * rest, flex: held, scale: 1.08 };
  }
  if (gesture === 'ear') {   // a hand behind his ear: let them be heard
    const held = unit01(lift), ask = held * Math.sin(t * 7.5);
    return { x: 0.88 + 0.2 * come + 0.02 * ask, y: HANDS.low - 1.64 * lift + 0.02 * ask, angle: -0.12 - 0.2 * come - 0.3 * rest + 0.05 * ask, flex: held, scale: 0.94 };
  }
  const wave = gesture === 'wave' ? Math.sin((t - 0.36) * 11.5) * unit01(lift) : 0, breath = Math.sin(t * 6.3) * unit01(lift);
  return { x: (gesture === 'wave' ? 1.08 : 0.98) + 0.16 * come + 0.07 * wave, y: HANDS.low - 1.46 * lift + 0.028 * breath, angle: -0.2 + 0.24 * wave - 0.2 * come - 0.3 * rest + 0.02 * breath, flex: unit01(lift), scale: 1.02 };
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
          // (the hue of his own face, with the light and shade of the rendered arm; where the browser has no such mixing it stays as it was)
          g.globalCompositeOperation = 'color';
          if (skin.base && g.globalCompositeOperation === 'color') { g.fillStyle = skin.base; g.globalAlpha = 0.62; g.fillRect(0, 0, 180, 4032); g.globalAlpha = 1; g.globalCompositeOperation = 'destination-in'; g.drawImage(pic, 0, 0); }
          g.globalCompositeOperation = 'source-atop';
          g.fillStyle = skin.shade;
          g.globalAlpha = 0.12;
          g.fillRect(0, 0, 180, 4032);
        }
        // (towards the elbow the arm leaves the light: it is nearer to us than the face and below the lamp)
        g.globalCompositeOperation = 'source-atop'; g.globalAlpha = 1;
        for (let row = 0; row < 8; row++) {
          const y = row * 504 + 198, dark = g.createLinearGradient(0, y + 30, 0, y + 300);
          dark.addColorStop(0, 'rgba(46,26,18,0)'); dark.addColorStop(1, 'rgba(46,26,18,0.4)');
          g.fillStyle = dark; g.fillRect(0, y, 180, 300);
        }
        // (where a forearm does not reach the lower edge it ends softly, not with a cut)
        g.globalCompositeOperation = 'destination-out';
        for (let row = 0; row < 8; row++) { const y = row * 504 + 198, end = g.createLinearGradient(0, y + 210, 0, y + 300); end.addColorStop(0, 'rgba(0,0,0,0)'); end.addColorStop(1, 'rgba(0,0,0,1)'); g.fillStyle = end; g.fillRect(0, y + 210, 180, 96); }
        g.globalCompositeOperation = 'source-over';
        this.strip = strip;
      } finally { pic.close(); }
    }).catch(() => {}); // A missing hand sheet must never hold up a goal.
  }

  draw(c, place, W, H, gesture, t) {
    if (!this.strip || t > HANDS.gone) return;
    const { x, y, size, side } = place, col = COLUMN[gesture];
    const arm = (dir, sec, other) => {
      const p = wrist(gesture, sec, other), room = (dir > 0 ? W - x : x) / size;
      const fit = unit01(room / (p.x + 0.28)), unit = size * p.scale * ARM.size * fit / (24 * 9);
      const wx = x + dir * size * Math.min(p.x, room - 0.24 * fit);
      const wy = y + size * (p.y - (1 - fit) * 0.24);
      c.save(); c.translate(wx, wy); c.scale(dir, 1); c.rotate(p.angle);
      // Leave the elbow below the crop, even when the fist is high: the forearm keeps its own length wherever that is enough.
      const length = Math.max(unit, Math.min(unit * ARM.most, (H - wy + 0.12 * size) / (222 * Math.max(0.6, Math.cos(p.angle)))));
      const row = Math.round(7 * unit01(p.flex)), left = (col >= 3 ? 117 : 90) * unit;
      c.drawImage(this.strip, 0, row * 504, 180, 198, -left, -198 * unit, 180 * unit, 198 * unit);
      c.drawImage(this.strip, 0, row * 504 + 198, 180, 300, -left, -0.5, 180 * unit, 300 * length + 0.5);
      c.restore();
    };
    if (BOTH.has(gesture)) arm(-side, t - 0.06, true);
    arm(side, t, false);
  }
}
