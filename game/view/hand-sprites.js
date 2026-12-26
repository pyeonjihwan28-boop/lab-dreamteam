// view/hand-sprites.js - the rendered hands of the goal close-up (goal-hands-....webp), small, on every body that figure.js draws: the men of the match, of the entrance and of a pack
// (the owner, 2026-12-25: "만든 손을 팩이랑 이런 모든 기존 인체에 추가", "경기에도 붙여"). The last stage of each column of the sheet is kept at a third of its size and dyed once per skin colour.
// Where the sheet does not come (the one file that is sent around has none, a test has no window) the arms end round, as before.

const FILE = 'view/goal-hands-e46a1761.webp', CW = 180, CH = 198, ROW = 7 * 504, K = 1 / 3, W = Math.round(CW * K), H = Math.round(CH * K), MOST = 64;
/** The columns of the sheet. */
export const HAND = Object.freeze({ fist: 0, beckon: 1, one: 2, two: 3, three: 4, open: 5 });
/** A hand is drawn from this length on (px): below it the round end of the arm says enough. Its length in the units of figure.js (m). */
// (HAND_LEAST was 5 until 2026-12-26: the owner's "평범한 경기장면에서도 손 적용되게" - the men of an ordinary match scene have hands too, not only the large ones of a close-up)
export const HAND_LEAST = 2.2, HAND_LEN = 0.23;
/** The palm opens while the hand rises from `from` to `to` above the shoulder (m); below that the hand is loosely closed. */
export const HAND_OPENS = Object.freeze({ from: 0.12, to: 0.32 });

let base = null, asked = false;
const dyed = new Map();

/** Fetches the sheet, once; nothing happens where that cannot be done. */
export function askHands(win = typeof window === 'undefined' ? null : window) {
  if (asked) return; asked = true;
  if (!win || typeof win.fetch !== 'function' || typeof win.createImageBitmap !== 'function' || !win.document) return;
  win.fetch(FILE).then((r) => { if (!r.ok) throw new Error(`${r.status}`); return r.blob(); }).then((b) => win.createImageBitmap(b, 0, ROW, 6 * CW, CH)).then((pic) => {
    const c = win.document.createElement('canvas'); c.width = 6 * W; c.height = H;
    const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(pic, 0, 0, 6 * W, H); pic.close(); base = { c, doc: win.document }; dyed.clear();
  }).catch(() => {});
}

/** The six hands in the colour `skin` ('#rrggbb'; none: as they were rendered), or null while they are not here. */
export function handsOf(skin) {
  if (!base) return null;
  const key = skin || ''; let c = dyed.get(key); if (c) return c;
  c = base.doc.createElement('canvas'); c.width = 6 * W; c.height = H;
  const g = c.getContext('2d'); g.drawImage(base.c, 0, 0);
  if (skin) {
    g.globalCompositeOperation = 'color';
    if (g.globalCompositeOperation === 'color') { g.fillStyle = skin; g.globalAlpha = 0.8; g.fillRect(0, 0, c.width, H); g.globalAlpha = 1; g.globalCompositeOperation = 'destination-in'; g.drawImage(base.c, 0, 0); }
    g.globalCompositeOperation = 'source-over';
  }
  if (dyed.size >= MOST) dyed.delete(dyed.keys().next().value);
  dyed.set(key, c); return c;
}

/** Draws one: (x, y) the middle of the hand, a = the way the forearm points (rad), len = its length in px, kind = HAND.*, flip = the other hand. */
export function drawHand(c, sheet, x, y, a, len, kind, flip) {
  const s = len / H, mid = (kind >= 3 ? 117 : 90) * K;
  c.save(); c.translate(x, y); c.rotate(a + Math.PI / 2); if (flip) c.scale(-1, 1);
  c.drawImage(sheet, kind * W, 0, W, H, -mid * s, -H * s * 0.56, W * s, H * s); c.restore();
}
