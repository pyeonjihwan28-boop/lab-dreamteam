// view/closeup.js - a player seen from near, as television shows him (the user's "표정 클로즈업 안좋음 화질이", "화질 좋고 자연스럽게", 2026-12-25): head and chest, sharp at the screen's own points,
// before a soft, darker piece of the ground the match is played on. The man comes from a sheet of pictures (closeups-list.js), his shirt is dyed in the kit he wears in this match. The match's
// little figure is not made larger any more: whoever has no sheet, or whose sheet has not come in time, is not shown from near at all (show.js).
//
// A sheet is fetched only when a close-up may come, unpacked and dyed beside the page (a worker), handed over picture by picture, and let go soon after it was seen.

import { CLOSEUPS } from '../closeups-list.js';
import { GoalHands, goalPlace } from './goal-hands.js';
import { stepper } from './closeup-step.js';

/** How a shot is framed: head = the height of the head in the picture's height, never wider than `wide` of its width; eyes = how far down they stand, `low` at the most (a little lower on a very tall stage, so that his shoulders are seen). */
export const SHOTS = Object.freeze({ face: Object.freeze({ head: 0.6 }), half: Object.freeze({ head: 0.49 }) });
const WIDE = 0.8, EYES = 0.345, LOW = 0.47, LOW_TALL = 0.53;
/** He looks into the room before him: so far beside the middle he stands (part of the width). On an upright screen there is little to give. */
const ROOM = 0.085, ROOM_UP = 0.025;
/** The picture goes nearer (part of it in a second), and he drifts aside against what is behind him. */
const PUSH = 0.03, DRIFT = 0.004, BEHIND = 0.011;
/**
 * He is not there at once at his full size (the owner's "갑자기 보여주지 말고 리플레이처럼 점점 확대하게", 2026-12-25): the shot begins `from` as large, or as far away as the end of his picture
 * allows with his eyes at `low` of the height, and goes nearer for `s` seconds, softly at both ends; what is behind him comes nearer too, `back` as much.
 */
export const NEARER = Object.freeze({ from: 0.56, low: 0.56, s: 1.15, back: 0.09 });
/** How much of that way is behind it, t (s) after the beginning of a shot of `s` seconds: 0..1. (In a short one it is over sooner, so that he is seen from near before the picture changes again.) */
export const nearer = (t, calm = false, s = Infinity) => { const u = calm ? 1 : Math.max(0, Math.min(1, t / Math.min(NEARER.s, s * 0.72))); return u * u * (3 - 2 * u); };
/** Sheets are kept so long (ms) after they were last asked for or seen, `most` of them; the bare files a little longer. */
export const KEEP = Object.freeze({ ms: 12000, seen: 1500, most: 3, file: 45000, files: 14 });
/** A file that did not come is asked for again after so long (ms); until then there is no such sheet. */
export const AGAIN = 15000;
/** The ground behind him: so many metres high, painted `px` points long at the most, and how much darker. */
const BACK = Object.freeze({ h: 15, px: 288, room: 1.14 });

/** Which sheet tells a mood of the director. */
export const MOOD = Object.freeze({ joy: 'joy', hope: 'joy', regret: 'regret', focus: 'focus', '': 'focus' });
export const sheetOf = (person, mood, list = CLOSEUPS) => { const p = person && Object.prototype.hasOwnProperty.call(list, person) ? list[person] : null; return (p && p[MOOD[mood] || 'focus']) || null; };

/** Where the sheet e stands on a stage of W x H points in a shot of this kind, t (s) after its beginning: { x, y, s } (left, top, points for a px of the sheet). calm: nothing moves but he himself. long = how long the shot is (s); top = so many points of the stage lie under the score: he is framed in what is free below it. */
export function placeOf(e, W, H, kind, t = 0, calm = false, { long = Infinity, top = 0 } = {}) {
  const [hx, hy, size] = e.head, up = H > W, below = e.h - hy, look = e.look || 1, free = H - top;
  let s = Math.min((SHOTS[kind] || SHOTS.face).head * free * (top ? 0.94 : 1), WIDE * W) / size, y = Math.max(top + (top ? EYES + 0.035 : EYES) * free, H - below * s);
  // (the picture of him ends at his chest: its end is never seen)
  const low = LOW + (LOW_TALL - LOW) * Math.max(0, Math.min(1, (H / W - 1.6) / 0.6)); if (y > low * H) { y = low * H; s = (H - y) / below; }
  // (both, his size and the height of his eyes, go in one line from the first to the last: so the end of the picture of him stays below the stage all the way)
  const k = nearer(t, calm, long), s0 = Math.min(s, Math.max(s * NEARER.from, ((1 - NEARER.low) * H) / below)), y0 = Math.max(y, H - below * s0); s = s0 + (s - s0) * k; y = y0 + (y - y0) * k;
  const near = calm ? 1 : 1 + PUSH * t, x = W * (0.5 - look * (up ? ROOM_UP : ROOM) * (0.4 + 0.6 * k)) + (calm ? 0 : look * DRIFT * W * t);
  return { x: x - hx * s * near, y: y - hy * s * near, s: s * near };
}
/** The two pictures of a sheet at the time t (s), and how much of the second lies over the first. The last one stays. */
export function pairOf(e, t) { const at = Math.max(0, Math.min(e.n - 1, t * e.fps)), a = Math.min(e.n - 1, Math.floor(at)), b = Math.min(e.n - 1, a + 1); return { a, b, u: b > a ? at - a : 0 }; }

/**
 * Dyes one picture. px = its points (rgba, changed in place), mk = those of its mask (red cloth, green trim), W x H; kit = { shirt, ink, trim ([r, g, b]), pat }; head = [x, y, size] in this
 * picture; white = how light the grey cloth is where the light falls on it as usual. (It goes to the worker as text: it may use nothing from outside.)
 */
export function dye(px, mk, W, H, kit, head, white) {
  const u = head[2], x0 = head[0], y0 = head[1]; let n = 0, sx = 0, sy = 0;
  // the collar of this very picture carries what is printed: it breathes with him
  for (let y = Math.max(0, Math.floor(y0 + u * 0.35)), y1 = Math.min(H, Math.ceil(y0 + u * 1.15)); y < y1; y += 2) for (let x = Math.max(0, Math.floor(x0 - u * 0.62)), x1 = Math.min(W, Math.ceil(x0 + u * 0.62)); x < x1; x += 2) { const g = mk[(y * W + x) * 4 + 1]; if (g > 128) { n += 1; sx += x; sy += y; } }
  const pale = (z) => Math.max(0, Math.min(1, (Math.min(z[0], z[1], z[2]) / 255 - 0.62) / 0.28)), PA = pale(kit.shirt), PB = pale(kit.ink), PT = pale(kit.trim);
  const cx = n > 20 ? sx / n : x0, cy = n > 20 ? sy / n : y0 + u * 0.7, broad = u * 1.12, soft = 1.6 / u, pat = kit.pat, A = kit.shirt, B = kit.ink, T = kit.trim;
  const edge = (d) => { const q = d / soft + 0.5; return q < 0 ? 0 : q > 1 ? 1 : q; };
  for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i += 4) {
    const a = px[i + 3]; if (!a) continue;
    let c = mk[i] / 255, r = mk[i + 1] / 255; if (c + r < 0.02) continue;
    if (c + r > 1) { const q = 1 / (c + r); c *= q; r *= q; }
    const l = (px[i] * 0.3 + px[i + 1] * 0.59 + px[i + 2] * 0.11) / white; let p = 0;
    if (pat && c > 0.02) {
      // (what is printed goes with the cloth: into a fold and out of it again)
      const f = (Math.max(0.55, Math.min(1.2, l)) - 0.95) * 0.06, s = Math.max(-1, Math.min(1, (x - cx) / broad + f)), v = Math.asin(s), d = (y - cy) / u + f * 0.6;
      if (pat === 'stripes') p = edge(0.13 - Math.abs(Math.abs(v) - 0.5));
      else if (pat === 'hoops') { const q = d + 0.2 * (1 - Math.cos(v)), k = q - 0.62 * Math.round((q - 0.42) / 0.62) - 0.42; p = q < 0.1 ? 0 : edge(0.12 - Math.abs(k)); }
      else if (pat === 'sash') p = edge(0.2 - Math.abs((v * 0.95 + 0.52 - d * 0.8) * 0.8));
      else if (pat === 'halves') p = edge(v);
      else if (pat === 'yoke') p = edge(0.17 + 0.16 * Math.abs(v) - d);
    }
    const k = l < 1 ? l : 1, hi = l > 1 ? Math.min(0.55, (l - 1) * 0.8) : 0, rest = 1 - c - r;
    // (white cloth is not white in the picture: its light parts stand a good deal under it, the folds are deeper, and only what shines comes near it. Else it is one bright patch without any shape)
    const w = PA + (PB - PA) * p, soft1 = 0.87 * l ** 1.5, k1 = k + (Math.min(1, soft1) - k) * w, k2 = k + (Math.min(1, soft1) - k) * PT, h1 = hi * (1 - w), h2 = hi * 0.6 * (1 - PT);
    for (let q = 0; q < 3; q++) {
      const cloth = A[q] + (B[q] - A[q]) * p, one = (cloth + 9 * (1 - w)) * k1, two = (T[q] + 9 * (1 - PT)) * k2;
      px[i + q] = px[i + q] * rest + (one + (255 - one) * h1) * c + (two + (255 - two) * h2) * r;
    }
  }
}
/** How light the grey cloth is in the light: the upper part of it, so that folds are darker than the kit and not all of it. */
export function whiteOf(px, mk) { const h = new Uint32Array(256); let n = 0; for (let i = 0; i < px.length; i += 16) if (mk[i] > 200 && px[i + 3] > 250) { h[Math.round(px[i] * 0.3 + px[i + 1] * 0.59 + px[i + 2] * 0.11)] += 1; n += 1; } if (!n) return 200; let k = 0, v = 0; while (v < 255 && (k += h[v]) < n * 0.72) v += 1; return Math.max(40, v); }

/** Unpacks a sheet and hands its pictures over one after the other: job = { e, kit, scale }, sheet and mask = pictures, sheetOf(w, h) = an empty canvas, out(i, canvas), rest() = a breath between two. (Goes to the worker as text too.) */
export async function unpack({ e, kit, scale }, pic, mask, empty, out, rest, dyed, light) {
  const w = Math.max(1, Math.round(e.w * scale)), h = Math.max(1, Math.round(e.h * scale)), side = e.mask === 'side', head = e.head.map((v) => v * scale), o = { willReadFrequently: true };
  const mc = empty(w, h), m = mc.getContext('2d', o); m.imageSmoothingQuality = 'high'; let white = 0;
  const kx = side ? 1 : mask ? mask.width / (e.w * e.cols) : 0;
  for (let i = 0; i < e.n; i++) {
    const X = (i % e.cols) * e.w, Y = Math.floor(i / e.cols) * e.h, c = empty(w, h), g = c.getContext('2d', o); g.imageSmoothingQuality = 'high';
    g.drawImage(pic, X, Y, e.w, e.h, 0, 0, w, h);
    if (kx) {
      m.globalCompositeOperation = 'copy'; if (side) m.drawImage(pic, X + e.w * e.cols, Y, e.w, e.h, 0, 0, w, h); else m.drawImage(mask, X * kx, Y * kx, e.w * kx, e.h * kx, 0, 0, w, h);
      const p = g.getImageData(0, 0, w, h), q = m.getImageData(0, 0, w, h).data; white = white || light(p.data, q);
      dyed(p.data, q, w, h, kit, head, white); g.putImageData(p, 0, 0);
    }
    if (await out(i, c) === false) return; await rest();
  }
}
// (each picture goes over a canvas that was never read: so it lies on the graphics card already when it is handed over, and the page does not have to bring it there in the middle of the shot)
const WORK = () => `const dye = ${dye}, whiteOf = ${whiteOf}, unpack = ${unpack}; const off = new Set();
onmessage = async ({ data: d }) => { if (d.warm) { const c = new OffscreenCanvas(300, 300); c.getContext('2d').fillRect(20, 20, 200, 200); const p = c.transferToImageBitmap(); postMessage({ warm: p }, [p]); return; } if (d.off) { off.add(d.off); return; } let a = null, b = null; try {
  a = await createImageBitmap(d.file); b = d.mask ? await createImageBitmap(d.mask) : null;
  await unpack(d, a, b, (w, h) => new OffscreenCanvas(w, h), (i, c) => { if (off.has(d.id)) return false; const g = new OffscreenCanvas(c.width, c.height); g.getContext('2d').drawImage(c, 0, 0); const p = g.transferToImageBitmap(); postMessage({ id: d.id, i, p }, [p]); }, () => new Promise((f) => setTimeout(f, 0)), dye, whiteOf);
  if (!off.has(d.id)) postMessage({ id: d.id, done: 1 }); } catch (err) { postMessage({ id: d.id, bad: String(err) }); } finally { if (a) a.close(); if (b) b.close(); off.delete(d.id); } };`;

const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
/** A kit of figure.js (inksOf) as it is dyed here. */
export const kitOf = (ink) => ({ shirt: rgb(ink.shirt[0]), ink: rgb(ink.ink[0]), trim: rgb(ink.trim[0]), pat: ink.pat || '' });

/**
 * o = { doc, list (closeups-list.js), sheet(w, h) (an empty canvas), now() }. What it can do (person 'KH1', mood of the director, kit of kitOf):
 *   has(person, mood)              there is such a sheet at all
 *   bring(person, mood)            fetches its file only, long before
 *   soon(person, mood, kit, px)    ... and makes it ready; px = points of the stage's height
 *   ready(person, mood, kit)       it can be shown now, all of it
 *   behind(shot, W, H, paint, near) makes the shot ready a step at a time, a step in a picture, while the blade comes in: what is behind him (paint(ctx, cam) draws the ground of the match into a
 *                                  small picture), its softening, his first pictures on the graphics card. Without `near`: all that is still missing of what is behind him, at once
 *   draw(c, W, H, near, calm)      draws the shot near = { shot, person, mood, kit, kind, t } over the whole stage. False: it is not here
 *   warm()                         once, before the match: the graphics card and the worker learn what they will have to do
 *   tidy()                         lets go what nobody has asked for lately (called in every picture)      destroy()
 */
export class Closeups {
  constructor({ doc = globalThis.document, list = CLOSEUPS, sheet, now = () => performance.now() } = {}) {
    this.hands = new GoalHands();
    const win = (doc && doc.defaultView) || globalThis; Object.assign(this, { doc, win, list, sheet, now }); this.files = new Map(); this.sets = new Map(); this.missed = new Map(); this.step = undefined; this.back = null; this.id = 0; this.worker = undefined; this.dead = false;
    // (a page opened from the disk may not read a file beside it, the one-file game has none: nobody is shown from near there)
    this.can = typeof win.fetch === 'function' && typeof win.createImageBitmap === 'function' && /^https?:/.test(String(doc && doc.baseURI));
  }
  has(person, mood) { if (!this.can || this.dead) return false; const e = sheetOf(person, mood, this.list); return !!e && !(this.missed.size && this.parts(e).some((u) => this.now() - this.missed.get(u) < AGAIN)); }
  /** The files of a sheet: his pictures, the mask of the shirt, the ways between the pictures. */
  parts(e) { return [e.src, e.mask === 'side' ? '' : e.mask, e.move].filter(Boolean); }
  key(person, mood, kit) { return `${person}|${MOOD[mood] || 'focus'}|${kit.shirt}|${kit.ink}|${kit.trim}|${kit.pat}`; }

  file(url) {
    let f = this.files.get(url);
    if (!f) {
      f = { at: 0, blob: this.win.fetch(url).then((r) => { if (!r.ok) throw new Error(`${r.status}`); return r.blob(); }) };
      f.blob.then(() => { this.missed.delete(url); }, () => { this.missed.set(url, this.now()); if (this.files.get(url) === f) this.files.delete(url); });     // (asked for again after a while)
      this.files.set(url, f);
    }
    f.at = this.now(); return f.blob;
  }
  bring(person, mood) { const e = this.has(person, mood) ? sheetOf(person, mood, this.list) : null; if (e) for (const u of this.parts(e)) this.file(u); }

  soon(person, mood, kit, px) {
    if (!this.has(person, mood)) return;
    const key = this.key(person, mood, kit), had = this.sets.get(key), t = this.now();
    if (had && !had.bad) { had.at = Math.max(had.at, t); return; }
    const e = sheetOf(person, mood, this.list), scale = Math.min(1, (SHOTS.face.head * px * 1.06) / e.head[2]), set = { key, e, id: (this.id += 1), pics: [], ready: false, bad: false, at: t };
    this.sets.set(key, set);
    if (this.sets.size > KEEP.most) { const old = [...this.sets.values()].filter((s) => s !== set).sort((a, b) => a.at - b.at)[0]; this.drop(old); }
    const lost = () => { set.bad = true; this.drop(set); };
    const move = e.move ? this.file(e.move).then((b) => this.win.createImageBitmap(b, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' })) : null;
    Promise.all([this.file(e.src), e.mask && e.mask !== 'side' ? this.file(e.mask) : null, move]).then(([file, mask, ways]) => { if (this.sets.get(key) !== set) { if (ways) ways.close(); return null; } set.move = ways; return this.make(set, { id: set.id, e: { ...e, head: [...e.head] }, kit, scale, file, mask }, lost); }).catch(lost);
  }
  /** The worker, or null where there is none: then the pictures are made here, one at a time. */
  hand() {
    if (this.worker !== undefined) return this.worker; this.worker = null;
    try {
      if (this.win.Worker && this.win.OffscreenCanvas) {
        const url = this.win.URL.createObjectURL(new this.win.Blob([WORK()], { type: 'text/javascript' })), w = this.worker = new this.win.Worker(url); this.win.URL.revokeObjectURL(url);
        w.onmessage = ({ data: d }) => { if (d.warm) { this.warmed(d.warm); return; } const s = [...this.sets.values()].find((q) => q.id === d.id); if (!s) { if (d.p) d.p.close(); return; } if (d.p) s.pics[d.i] = d.p; else if (d.done) s.ready = true; else s.lost(); };
        // (a worker that may not start: from now on without it)
        w.onerror = () => { this.worker = null; for (const s of [...this.sets.values()]) if (!s.ready && s.job) this.here(s, s.job, s.lost); };
      }
    } catch (err) { this.worker = null; }
    return this.worker;
  }
  make(set, job, lost) {
    set.lost = lost; const w = this.hand(); if (!w) return this.here(set, job, lost);
    set.job = job; w.postMessage(job); return null;
  }
  async here(set, job, lost) {
    const pics = [job.file, job.mask].map((f) => (f ? this.win.createImageBitmap(f) : null)); let a = null, b = null;
    try {
      [a, b] = await Promise.all(pics); const live = () => this.sets.get(set.key) === set;
      await unpack(job, a, b, this.sheet, async (i, c) => { if (!live()) return false; const p = await this.win.createImageBitmap(c); if (!live()) { p.close(); return false; } set.pics[i] = p; return true; }, () => new Promise((f) => { this.win.setTimeout(f, 20); }), dye, whiteOf);
      if (live() && set.pics.length === set.e.n) set.ready = true;
    } catch (err) { lost(); } finally { if (a) a.close(); if (b) b.close(); }
  }
  drop(s) { if (!s) return; if (this.sets.get(s.key) === s) this.sets.delete(s.key); if (!s.ready && this.worker) this.worker.postMessage({ off: s.id }); for (const p of s.pics) if (p) p.close(); if (s.move) s.move.close(); s.move = null; if (this.step && s.pics.length) this.step.forget(); s.pics = []; s.job = null; s.ready = false; }

  ready(person, mood, kit) { const s = this.sets.get(this.key(person, mood, kit)); if (s && s.ready) s.at = Math.max(s.at, this.now()); return !!s && s.ready; }

  /** The ground of the match, small and softened once: afterwards it is one picture that is drawn larger. The softening is done by the canvas itself, nothing is read back. */
  behind(shot, W, H, paint, near = null) {
    const shape = W / H, B = this.back;
    if (!B || B.shot !== shot || Math.abs(B.shape - shape) > 0.01) { this.ground(shot, W, H, paint); if (near) return; }
    if (this.back && !this.back.soft) { this.soften(); return; }
    if (near && B && B.warm < 2) { const s = this.sets.get(this.key(near.person, near.mood, near.kit)), p = s && s.ready && s.pics[B.warm]; B.warm += 1; if (p && this.spare) this.spare.getContext('2d').drawImage(p, 0, 0, 4, 4); }
  }
  ground(shot, W, H, paint) {
    const k = BACK.px / Math.max(W, H), w = Math.max(8, Math.round(W * k * BACK.room)), h = Math.max(8, Math.round(H * k * BACK.room));
    let a = this.back && this.back.pic, b = this.spare; if (!a || a.width !== w || a.height !== h) { a = this.sheet(w, h); b = this.spare = this.sheet(w, h); } if (!a || !b) return;
    const K = h / BACK.h, cam = { w: w / K, h: BACK.h }; let g = a.getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; paint(g, cam, K); this.spare = b; this.back = { shot, shape: W / H, pic: a, soft: false, warm: 0 };
  }
  soften() {
    let a = this.back.pic, b = this.spare, g; const w = a.width, h = a.height;
    for (const d of [1, 2, 4, 1.5]) for (const [dx, dy] of [[d, 0], [0, d]]) {
      g = b.getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.drawImage(a, 0, 0);
      [-2, -1, 1, 2].forEach((q, i) => { g.globalAlpha = 1 / (i + 2); g.drawImage(a, q * dx, q * dy); }); [a, b] = [b, a];
    }
    // (darker, and darkest at the foot and in the corners: the light is on him)
    g = a.getContext('2d'); g.globalAlpha = 1; g.fillStyle = 'rgba(7,12,14,.4)'; g.fillRect(0, 0, w, h);
    const r = g.createRadialGradient(w / 2, h * 0.4, h * 0.2, w / 2, h * 0.45, Math.hypot(w, h) * 0.56); r.addColorStop(0, 'rgba(4,8,10,0)'); r.addColorStop(1, 'rgba(4,8,10,.62)'); g.fillStyle = r; g.fillRect(0, 0, w, h);
    this.spare = b; this.back.pic = a; this.back.soft = true;
  }

  /**
   * Before the first whistle: everything a close-up is painted with once, small. The graphics card makes its programs when they are first used, up to
   * two tenths of a second each (measured 2026-12-25): that belongs here and not into the first shot. The worker is started with it, and the picture comes from there as his pictures do.
   */
  warm() {
    if (!this.can || !Object.keys(this.list).length) return; const w = this.hand(); if (w) w.postMessage({ warm: 1 }); else this.warmed(this.sheet(300, 300));
  }
  /** (On a canvas of its own like the stage's: on the stage it would be thrown away unpainted, for the next picture covers it. And it is asked for as a picture, or nobody would ever paint it.) */
  warmed(p) {
    const a = this.dead || this.back || !p ? null : this.sheet(500, 400), c = a && a.getContext('2d', { alpha: false }), go = () => { if (p && p.close) p.close(); }; if (!c) { go(); return; }
    this.ground(-1, 300, 200, (g) => { g.fillStyle = '#123'; g.fillRect(0, 0, 400, 400); }); if (this.back) { this.soften(); c.drawImage(this.back.pic, -4, -4, 500, 400); }
    c.imageSmoothingQuality = 'high'; for (const [x, s] of [[3.3, 1.37], [3.3, 0.83], [40.3, 1.37], [-70.7, 2.2]]) for (const q of [1, 0.5]) { c.globalAlpha = q; c.drawImage(p, x, x, 300 * s, 300 * s); }   // (inside, over the foot, over all sides: each has a program of its own)
    const ways = this.sheet(4, 4), m = ways && ways.getContext('2d') && this.between(p, p, 0.5, 0, 1, ways, [0, 0]); if (m) { c.globalAlpha = 1; c.drawImage(m, 3, 3, 200, 200); this.step.forget(); }
    this.lost(); if (this.win.createImageBitmap) this.win.createImageBitmap(a).then((b) => { b.close(); go(); }, go); else go();
  }

  /** What stands between two of his pictures (closeup-step.js), made on the graphics card; null where it does not do that. */
  between(a, b, t, step, steps, move, reach) {
    if (this.step === undefined) { try { this.step = stepper(this.sheet(8, 8)); } catch (err) { this.step = null; } }
    const pic = this.step && this.step.draw(a, b, t, step, steps, move, reach); if (this.step && !pic) this.step = undefined; return pic || null;
  }

  draw(c, W, H, near, calm = false) {
    const s = this.sets.get(this.key(near.person, near.mood, near.kit)); if (!s || !s.ready) return false;
    // (seen: it goes soon after this shot)
    s.at = this.now() - KEEP.ms + KEEP.seen; const e = s.e;
    // (after a goal only his face is changed: the pitch, his body and everybody round him stay as they are, so the photo lies exactly where his head is drawn, as large as it is there, and has no ground
    //  of its own. match-view.js cuts his head out of it and raises his hands. The owner, 2026-12-25: "배경하고 이런거 다 유지하고 얼굴만", "손 올리는 건 유지")
    const only = !!near.anchor && !calm, goal = only && goalPlace(near.anchor, W, H, near.top || 0, 0, near.gesture);
    this.place = goal || null;
    const look = goal ? goal.side : e.look || 1, scale = goal && goal.size / e.head[2];
    const at = goal ? { x: -e.head[0] * scale, y: -e.head[1] * scale, s: scale } : placeOf(e, W, H, near.kind, near.t, calm, { long: near.s, top: near.top });
    const pace = near.gesture === 'roar' ? 1.17 : near.gesture === 'hurry' ? 1.12 : 1;
    const q = pairOf(e, near.t * pace);
    c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1; c.imageSmoothingEnabled = true;
    if (only) c.clearRect(0, 0, W, H); else if (goal && this.back) {
      const k = 1 + 0.11 * nearer(near.t, false, near.s);
      c.drawImage(this.back.pic, goal.x * (1 - k), goal.y * (1 - k), W * k, H * k);
    } else if (this.back) { const m = 1 - 1 / BACK.room, go = calm ? 0 : BEHIND * near.t, big = BACK.room * (1 + go * 0.5 + NEARER.back * nearer(near.t, calm, near.s)), bw = W * big, bh = H * big; c.drawImage(this.back.pic, (W - bw) / 2 - Math.min(m / 2, go) * W * look, (H - bh) / 2, bw, bh); } else { c.fillStyle = '#101614'; c.fillRect(0, 0, W, H); }
    const was = c.imageSmoothingQuality, w = e.w * at.s, h = e.h * at.s; c.imageSmoothingQuality = 'high';
    if (goal) {
      c.save(); c.translate(goal.x, goal.y); c.rotate(goal.tilt); c.scale(goal.side * (e.look || 1) * (goal.wide || 1), 1);
    }
    const one = s.pics[q.a], two = s.pics[q.b], u = q.u < 0.02 ? 0 : q.u, mid = u && s.move ? this.between(one, two, u, q.a, e.n - 1, s.move, [e.reach / e.w, e.reach / e.h]) : null;
    // (without the graphics card: one picture after the other, laid over each other for a moment only, for two at once show everything double)
    if (mid) c.drawImage(mid, at.x, at.y, w, h); else { const v = Math.max(0, Math.min(1, (u - 0.35) / 0.3)); c.drawImage(v < 1 ? one : two, at.x, at.y, w, h); if (v > 0 && v < 1) { c.globalAlpha = v; c.drawImage(two, at.x, at.y, w, h); c.globalAlpha = 1; } }
    if (goal) c.restore();
    c.imageSmoothingQuality = was; return true;
  }
  tidy() {
    if (!this.sets.size && !this.files.size) return; const t = this.now();
    for (const s of [...this.sets.values()]) if (t - s.at > KEEP.ms) this.drop(s);
    for (const [url, f] of this.files) if (t - f.at > KEEP.file || this.files.size > KEEP.files) { this.files.delete(url); break; }
    if (!this.sets.size && this.back) { this.back.pic.width = 0; if (this.spare) this.spare.width = 0; this.back = this.spare = null; }
  }
  /** The graphics card has lost its pictures: what is behind him is made anew. */
  lost() { this.back = this.spare = null; }
  destroy() { this.dead = true; for (const s of [...this.sets.values()]) this.drop(s); this.files.clear(); this.lost(); if (this.step) this.step.destroy(); this.step = null; if (this.worker) this.worker.terminate(); this.worker = null; }
}
