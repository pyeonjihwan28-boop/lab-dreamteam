// view/heads.js - the heads and the skin of the men of a match, from the pictures of the players (faces.js; the user's "경기 자체에 선수 얼굴 넣어,
// 모든 애니메이션에 얼굴 나오는 선수", 2026-12-23): one sheet for each player, his head seen from all sides, every 5 degrees ("72방향"), and once more in joy. Which of them
// is drawn follows from where he looks; the head stands on the neck of the drawn body and leans with it (figure.js calls this).
// The skin is measured once by the tool that cuts the sheets, as a colour and a grain of the picture and nothing else; every bare part of
// his body is painted with it. Whoever has no sheet, or whose sheet has not come, keeps the drawn head and the ink of everybody.
//
// A sheet has 47 cells, eight in a row: 0 to 36 from the front to the back in steps of 5 degrees to the right, 37 to 46 in joy from 0 to 90 degrees in
// steps of 10. A cell is 192 units wide, whatever its size in px: the head is 150 high from hair to chin, its top 12 down, the neck in the middle and cut
// at 186. Looking left = the cell mirrored.

import { faceURL, hasFace, loadFace, personOf, skinFace } from '../faces.js';
import { INK, mix } from '../palette.js';

/* ------------------------------------------------------------------ which side of the head we see */

const BACK = 36, STEP = Math.PI / BACK, JOY = BACK + 1, GLAD = 10, COUNT = JOY + GLAD, COLS = 8, ROWS = Math.ceil(COUNT / COLS);
/** Past the middle between two views the head turns on this much (rad) before the other one is taken: nobody flickers who looks along a border. */
const KEEP = 0.018;
/** So near the middle, front or back, he keeps the side he was mirrored to. */
const SIDE = 0.03;
/**
 * The cell of the sheet for a man whose joints are j: hx, hy = where he looks on the picture (hy > 0: towards us), glad = he cheers.
 * j.view remembers the last one (0 front .. BACK) and j.flip whether it is mirrored: asked again without a move, it says the same.
 */
export function viewOf(j) {
  const a = Math.atan2(j.hx, j.hy), b = Math.abs(a);
  if (!(j.view >= 0) || Math.abs(b - j.view * STEP) > STEP / 2 + KEEP) j.view = Math.round(b / STEP) || 0;
  if (b > SIDE && b < Math.PI - SIDE) j.flip = a < 0;
  // (his joy is seen as long as his face is; from the side and from behind he looks as ever)
  return j.glad && j.view <= BACK / 2 ? JOY + (j.view >> 1) : j.view;
}
/** Whether that cell is drawn mirrored: the front and the back never are. */
export const mirrored = (j, cell) => cell > 0 && cell !== BACK && !!j.flip;

/* ------------------------------------------------------------------ the sheets, made ready once */

const CELL = 192, TALL = 150, AXIS = 96, MIDDLE = 87, CHIN = 162, END = 188;
/** How high the head is, hair to chin, in metres of his body: as high as the drawn head, and no more (the user's "머리 키우지마", 2026-12-23). */
export const HEAD_H = 0.43;
/** Its outline, thinner than that of the body (figure.js EDGE), and its seam, on the sheet (px); room for the seam round each cell. */
const OUT = (0.027 / HEAD_H) * TALL, THIN = (0.011 / HEAD_H) * TALL, PAD = 6, W = CELL + 2 * PAD;
/** The sizes that are kept, each half of the one before, and how much light their faces get: small and among flat inks a face looks dull. */
const SIZES = [[0.125, 0.3], [0.25, 0.26], [0.5, 0.14]];
/** The place of cell i on a sheet, in cells. */
const colOf = (i) => i % COLS, rowOf = (i) => Math.floor(i / COLS);
/** So many heads are kept: two teams and some more. */
const MOST = 20;

const sheet = (w, h) => { const c = document.createElement('canvas'); c.width = Math.round(w); c.height = Math.round(h); return c; };
const jobs = []; let busy = false;
/** Work that may wait: one piece after the other, each in a moment of its own, so that no picture of the match comes late. */
function later(fn) {
  jobs.push(fn); if (busy) return; busy = true;
  const go = () => { const f = jobs.shift(); try { if (f) f(); } catch (err) { console.error('[heads]', err); } if (jobs.length) setTimeout(go, 4); else busy = false; };
  setTimeout(go, 0);
}
/** The shape of `src` in black, grown by r px to all sides. What is half seen through (loose hair) has no part in it, or it had a dark cloud. */
function grown(src, r) {
  const w = src.width, h = src.height, one = sheet(w, h), q = one.getContext('2d'); q.drawImage(src, 0, 0); q.globalCompositeOperation = 'destination-in'; for (let i = 0; i < 3; i++) q.drawImage(src, 0, 0); q.globalCompositeOperation = 'source-in'; q.fillStyle = INK; q.fillRect(0, 0, w, h);
  const all = sheet(w, h), g = all.getContext('2d'); g.drawImage(one, 0, 0); for (let i = 0; i < 16; i++) g.drawImage(one, r * Math.cos((i * Math.PI) / 8), r * Math.sin((i * Math.PI) / 8));
  return all;
}
/** The sheet at the size s (all of it, or the one cell `only`), each head with a fine dark seam that ends at the chin: his neck goes into the collar. */
function bake(src, s, lit = 0, only = -1) {
  const one = only >= 0, n = one ? 1 : COLS, m = one ? 1 : ROWS, w = W * s, wide = n * w, h = m * w, cw = src.width / COLS, ch = src.height / ROWS, row = sheet(wide, h), q = row.getContext('2d'); q.imageSmoothingQuality = 'high';
  for (let i = one ? only : 0; i <= (one ? only : COUNT - 1); i++) q.drawImage(src, colOf(i) * cw, rowOf(i) * ch, cw, ch, ((one ? 0 : colOf(i)) * W + PAD) * s, ((one ? 0 : rowOf(i)) * W + PAD) * s, CELL * s, CELL * s);
  if (lit) {
    // light on what is light: the face, hardly the hair, and not the neck, which belongs to the rest of his skin
    const o = sheet(wide, h), l = o.getContext('2d'); l.drawImage(row, 0, 0);
    // (over itself: brows, eyes and mouth darker, cheeks lighter)
    l.globalCompositeOperation = 'overlay'; l.globalAlpha = lit * 1.6; l.drawImage(row, 0, 0); l.globalAlpha = 1;
    for (let y = 0; y < m; y++) {
      const f = l.createLinearGradient(0, (y * W + PAD + CHIN - 50) * s, 0, (y * W + PAD + CHIN) * s);
      f.addColorStop(0, `rgba(190,186,182,${lit})`); f.addColorStop(1, 'rgba(190,186,182,0)'); l.fillStyle = f; l.fillRect(0, y * w, wide, w);
    }
    q.globalCompositeOperation = 'source-atop'; q.drawImage(o, 0, 0);
  }
  // (the seam of a large one is made small: it is a shadow, and seventeen large pictures would hold up the match)
  const t = Math.min(1, s), less = t < s ? sheet(n * W, m * W) : row; if (less !== row) { const z = less.getContext('2d'); z.imageSmoothingQuality = 'high'; z.drawImage(row, 0, 0, n * W, m * W); }
  const pic = sheet(wide, h), g = pic.getContext('2d'), seam = grown(less, THIN * t), f = seam.getContext('2d'); f.globalCompositeOperation = 'destination-out';
  for (let y = 0; y < m; y++) {
    const fade = f.createLinearGradient(0, (y * W + PAD + CHIN - 14) * t, 0, (y * W + PAD + CHIN + 2) * t);
    fade.addColorStop(0, 'rgba(0,0,0,0)'); fade.addColorStop(1, '#000'); f.fillStyle = fade; f.fillRect(0, y * W * t, seam.width, W * t);
  }
  g.imageSmoothingQuality = 'high'; g.drawImage(seam, 0, 0, pic.width, pic.height); g.drawImage(row, 0, 0);
  return { s, pic, one };
}

/** The sheet brought down in halves to no less than the size s: at one go only a few of its points would be looked at. */
function half(src, s) { let one = src; for (let w = src.width / 2; w >= COLS * CELL * s - 1; w /= 2) { const c = sheet(w, (w * ROWS) / COLS); c.getContext('2d').drawImage(one, 0, 0, c.width, c.height); one = c; } return one; }

/** So many rays go out from the middle of a head to find its edge. */
const RAYS = 56;
/**
 * The edge of each head as it is on a baked size: { x0, x1, y0 = where something is in its cell (the empty rest costs time too), tall, cut = the
 * black shape behind it, a little larger than it, with its neck and without }. A shape is filled in a fifth of the time a turned picture takes.
 */
function edgesOf(l) {
  const n = l.pic.width, w = W * l.s; let d = null; try { d = l.pic.getContext('2d').getImageData(0, 0, n, l.pic.height).data; } catch { /* a picture from a file may not be read: a plain egg */ }
  const at = (i, x, y) => (d && x >= 0 && y >= 0 && x < w - 1 && y < w - 1 ? d[(Math.floor(rowOf(i) * w + y) * n + Math.floor(colOf(i) * w + x)) * 4 + 3] : 0);
  return Array.from({ length: COUNT }, (_, i) => {
    const far = Array.from({ length: RAYS }, (_, k) => {
      const a = (k * 2 * Math.PI) / RAYS, c = Math.cos(a), z = Math.sin(a); if (!d) return Math.hypot(58 * c, 76 * z);
      let r = 125; while (r > 20 && at(i, (PAD + AXIS + r * c) * l.s, (PAD + MIDDLE + r * z) * l.s) < 120) r -= 2; return r;
    });
    // (loose hair makes it restless: evened out, but never into the head)
    for (let n2 = 0; n2 < 3; n2++) { const o = far.slice(); o.forEach((r, k) => { far[k] = Math.max(r, (o[(k + RAYS - 1) % RAYS] + 2 * r + o[(k + 1) % RAYS]) / 4); }); }
    const shape = (low) => {
      const p = new Path2D(), pt = far.map((r, k) => { const a = (k * 2 * Math.PI) / RAYS, z = Math.sin(a), m = Math.min(r + OUT, z > 0.05 ? (low - MIDDLE) / z : 999); return [m * Math.cos(a), m * z]; });
      const mid = (k) => [0, 1].map((q2) => (pt[k % RAYS][q2] + pt[(k + 1) % RAYS][q2]) / 2);
      p.moveTo(...mid(RAYS - 1)); pt.forEach((q2, k) => p.quadraticCurveTo(...q2, ...mid(k))); p.closePath(); return p;
    };
    const xs = far.map((r, k) => r * Math.cos((k * 2 * Math.PI) / RAYS)), up = Math.max(...far.map((r, k) => -r * Math.sin((k * 2 * Math.PI) / RAYS)));
    return { x0: Math.max(0, PAD + AXIS + Math.min(...xs) - 9), x1: Math.min(W, PAD + AXIS + Math.max(...xs) + 9), y0: Math.max(0, PAD + MIDDLE - up - 9), tall: shape(END), cut: shape(CHIN + OUT) };
  });
}

const heads = new Map();
const isSheet = (img) => img.naturalWidth > 0 && img.naturalWidth * ROWS === img.naturalHeight * COLS;
/** The head of a player ('KH1'): { ready, sizes } - drawn as soon as it is ready -, or null when he has none. Asking fetches it. */
export function headOf(person) {
  if (!hasFace(person) || !faceURL(person, 'turn') || typeof document === 'undefined') return null;
  let h = heads.get(person);
  if (h && !h.lost) { heads.delete(person); heads.set(person, h); return h; }
  const it = loadFace(person, 'turn', (ok) => {
    if (!ok || !isSheet(it.img)) { h.lost = true; return; }
    // (one size at a time: together they would hold up a phone)
    const sizes = []; for (const [s, lit] of SIZES) later(() => { sizes.push(bake(half(it.img, s), s, lit)); });
    later(() => { h.edges = edgesOf(sizes[2]); h.sizes = sizes; h.ready = true; });
  });
  if (!it) return null;
  heads.set(person, (h = { person, ready: false, lost: false, sizes: [], edges: null, big: null }));
  if (heads.size > MOST) heads.delete(heads.keys().next().value);
  return h;
}
/** Whether his head is still on its way: he has one, and it is neither here nor lost. */
export const headComing = (person) => { const h = headOf(person); return !!h && !h.ready && !h.lost; };
/** Fetches the heads and skins of these players ({ id: 'KH01-3' }) ahead of their match. Nobody waits for them. */
export function warmHeads(players) { for (const p of players || []) { const who = personOf(p && p.id); headOf(who); skinOf(who); } }
/** The large sheet of a player, for whom the camera comes near (a goal, an entrance): asked for a little ahead. Only the last three are kept. */
const NEAR_MOST = 3, large = [];
export function sharpHead(person) {
  const h = headOf(person); if (!h || h.big || !faceURL(person, 'turnBig')) return;
  h.big = { src: null, cells: new Map() };
  const big = h.big, it = loadFace(person, 'turnBig', (ok) => { if (!ok || !isSheet(it.img)) return;
    // (unpacked beforehand, away from the match: the first look at so large a picture would hold it up)
    if (typeof createImageBitmap !== 'function') { big.src = it.img; return; }
    createImageBitmap(it.img).then((b) => { if (h.big === big) big.src = b; else b.close(); }, () => { big.src = it.img; });
  });
  large.push(h);
  if (large.length > NEAR_MOST) { const o = large.shift(), b = o.big; o.big = null; if (b && b.src && b.src.close) b.src.close(); }
}
/** So many large views of a head are kept, and so long (ms) nothing may go by before one more is made in the middle of a picture. */
const KEPT = 14, PAUSE_MS = 6; let madeAt = -1e9;
/**
 * A view from the large sheet, made as large as it is needed now and no larger than it came. It is made at once, or he would be blurred for a moment
 * at every step of a turn; but only one in a picture: who comes second is drawn from the small sheet until the next.
 */
function largeCell(h, i, k) {
  if (!h.big) sharpHead(h.person);
  const b = h.big; if (!b || !b.src) return null;
  const most = (b.src.naturalHeight || b.src.height) / ROWS / CELL, had = b.cells.get(i), want = Math.min(most, k * 1.15);
  if (had && had.s >= want * 0.86) { b.cells.delete(i); b.cells.set(i, had); return had; }
  if (performance.now() - madeAt < PAUSE_MS) return had || null;
  const l = bake(b.src, Math.min(most, k * 1.5), 0.12, i); madeAt = performance.now();
  b.cells.delete(i); b.cells.set(i, l); if (b.cells.size > KEPT) b.cells.delete(b.cells.keys().next().value);
  return l;
}
/** The size to draw from at k device pixels to a unit of the sheet: never shrunk to less than half and, when his large sheet is here, not blown up. */
function sizeFor(h, k) {
  for (const l of h.sizes) if (k <= l.s) return l;
  return largeCell(h, cell, k) || h.sizes[h.sizes.length - 1];
}

/* ------------------------------------------------------------------ the head on its neck */

/** How far the middle of the head is from the root of the neck, in parts of the way from the chest to the drawn head; that way, stretched (m of his body). */
const NECK_LEN = 0.265, OUTWARD = ((END - 2 - MIDDLE) * HEAD_H) / TALL / (NECK_LEN * 0.92);
// where the head of the man that is being printed lies (one man at a time)
let head = null, cell = 0, ca = 1, sa = 0, q = 1, flip = 1, mx = 0, my = 0, foot = END, near = 1;
/** Looks once where his head is: j his joints, h the head, px device pixels a metre of the pitch. */
export function aimHead(j, h, px) {
  const u = j.u, vx = (j.x[3] - j.x[1]) / u, vy = (j.y[3] - j.y[1]) / u, wide = Math.min(1, Math.abs(vx) / NECK_LEN), len = Math.hypot(vx, vy) / NECK_LEN;
  // the angle from the neck to the head. Whoever bends down towards us has a short neck on the picture that points nowhere: then his head stays upright
  const a = Math.atan2(vx, -vy + 0.6 * NECK_LEN * (1 - wide));
  head = h; cell = viewOf(j); flip = mirrored(j, cell) ? -1 : 1; ca = Math.cos(a); sa = Math.sin(a); q = (HEAD_H * u) / TALL; near = q * px;
  mx = j.x[1] + vx * u * OUTWARD; my = j.y[1] + vy * u * OUTWARD;
  // a short neck goes in behind the chin
  foot = CHIN + 3 + (END - CHIN - 3) * Math.max(0, Math.min(1, (len - 0.5) / 0.32));
}
const lay = (c) => { c.save(); c.transform(ca * q * flip, sa * q * flip, -sa * q, ca * q, mx, my); };
/** The black behind him, a little larger than his head: with it he stands off the grass as the rest of him does. */
export function headEdge(c) { const e = head.edges[cell]; lay(c); c.fillStyle = INK; c.fill(foot > (CHIN + END) / 2 ? e.tall : e.cut); c.restore(); }
/** Whether his neck is seen: then skin is in the opening of his shirt and a collar round it. */
export const neckSeen = () => foot > CHIN + 14;
/** The head itself. */
export function headFace(c) {
  const l = sizeFor(head, near), s = l.s, e = head.edges[cell], w = e.x1 - e.x0, h = PAD + foot - e.y0;
  lay(c); c.drawImage(l.pic, ((l.one ? 0 : colOf(cell) * W) + e.x0) * s, ((l.one ? 0 : rowOf(cell) * W) + e.y0) * s, w * s, h * s, e.x0 - AXIS - PAD, e.y0 - MIDDLE - PAD, w, h); c.restore();
}

/* ------------------------------------------------------------------ the skin */

const TONES = 4, hexOf = (r, g, b) => `#${[r, g, b].map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('')}`;
const HEX = /^#[0-9a-f]{6}$/i, tones = (c) => Array.from({ length: TONES + 1 }, (_, i) => mix(c, INK, (0.2 * i) / TONES));
/** Three inks as they are painted: each from near to far, as every ink of a kit (figure.js inksOf). */
const inked = ({ base, light, shade }) => ({ base: tones(base), light: tones(light), shade: tones(shade), strips: null, asked: false });
/** The three inks from the pixels (r g b a ...) of a cheek: the middle one, a lit and a shaded one; null where there is no skin to see. */
export function inksFrom(d) {
  const l = []; for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 250 && d[i] > 60 && d[i] > d[i + 2]) l.push([d[i], d[i + 1], d[i + 2], d[i] + d[i + 1] + d[i + 2]]);
  if (l.length < 40) return null;
  l.sort((a, b) => a[3] - b[3]);
  const at = (from, to) => { const p = l.slice(Math.floor(from * l.length), Math.ceil(to * l.length)); return hexOf(...[0, 1, 2].map((k) => p.reduce((s, v) => s + v[k], 0) / p.length)); };
  return { base: at(0.4, 0.6), light: at(0.85, 0.97), shade: at(0.03, 0.15) };
}
/** The cheeks and the nose on the sheet, seen from the front: x, y, width, height in parts of a cell. */
const CHEEK = [0.36, 0.5, 0.28, 0.16];

const skins = new Map();
/** The skin of a player as it is painted: { base, light, shade } in five tones each, strips once somebody came near; { wait } = not known yet; null: the ink of everybody. */
export function skinOf(person) {
  if (!hasFace(person)) return null;
  if (skins.has(person)) return skins.get(person);
  const s = skinFace(person), good = s && [s.base, s.light, s.shade].every((c) => HEX.test(c));
  if (good || typeof document === 'undefined') { skins.set(person, good ? { ...inked(s), person } : null); return skins.get(person); }
  // a face without a measurement: his front view is looked at once
  skins.set(person, { wait: true });
  const it = loadFace(person, 'turn', (ok) => later(() => {
    let m = null;
    // (a picture from a file on the disk may be shown and not read)
    if (ok) try { const c = sheet(48, 48), g = c.getContext('2d'), n = it.img.naturalHeight / ROWS; g.drawImage(it.img, CHEEK[0] * n, CHEEK[1] * n, CHEEK[2] * n, CHEEK[3] * n, 0, 0, 48, 48); m = inksFrom(g.getImageData(0, 0, 48, 48).data); } catch { m = null; }
    skins.set(person, m ? { ...inked(m), person } : null);
  }));
  if (!it) skins.set(person, null);
  return skins.get(person);
}

/** A strip of skin: so long along the limb, so high across it (px), and as many of them as ways the light can fall on a limb. */
const LONG = 128, HIGH = 48, WAYS = 9;
/** The part of a strip that a limb covers: a little less than all, or the light of one edge would show at the other. */
const COVER = 0.92;
/**
 * For the close pictures: his own skin wrapped round a limb, soft light on the side towards the upper right and shadow on the other. The strips
 * lie along the limb and go with it. Made once for a player, from the tile faces.js names.
 */
export function nearSkin(skin) {
  if (!skin || skin.asked || !skin.person || typeof document === 'undefined') return;
  skin.asked = true;
  const it = loadFace(skin.person, 'tex', (ok) => { if (ok) later(() => { try { skin.strips = strips(it.img, skin); } catch { /* the three inks do */ } }); });
}
function strips(img, skin) {
  const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)), [base, light, shade] = [skin.base[0], skin.light[0], skin.shade[0]].map(rgb), n = img.naturalWidth;
  const tile = sheet(LONG, HIGH), t = tile.getContext('2d'); t.imageSmoothingQuality = 'high'; t.drawImage(img, 0, 0, n, Math.round((n * HIGH) / LONG), 0, 0, LONG, HIGH);
  const src = t.getImageData(0, 0, LONG, HIGH).data, out = [];
  for (let w = 0; w < WAYS; w++) {
    const c = sheet(LONG, HIGH), g = c.getContext('2d'), d = g.createImageData(LONG, HIGH), way = (2 * w) / (WAYS - 1) - 1;
    for (let y = 0; y < HIGH; y++) {
      const v = Math.max(-1, Math.min(1, ((y + 0.5) / HIGH) * 2 - 1) / COVER), up = Math.sqrt(Math.max(0, 1 - v * v)), l = v * way * 0.75 + up * 0.66, k = l < 0.5 ? Math.min(1.15, (0.5 - l) * 1.7) : Math.min(1, (l - 0.5) * 1.9), to = l < 0.5 ? shade : light;
      for (let x = 0; x < LONG; x++) { const i = (y * LONG + x) * 4; for (let q2 = 0; q2 < 3; q2++) d.data[i + q2] = src[i + q2] + (to[q2] - base[q2]) * k; d.data[i + 3] = 255; }
    }
    g.putImageData(d, 0, 0); out.push(g.createPattern(c, 'repeat'));
  }
  return out;
}
/** A piece of a limb `wide` m wide from (x0, y0) to (x1, y1) in his own skin; dark 0..1 = how far off it is. Its ends are as round as the brush says. */
export function strap(c, skin, x0, y0, x1, y1, wide, dark) {
  const dx = x1 - x0, dy = y1 - y0, l = Math.hypot(dx, dy) || 1e-6, ux = dx / l, uy = dy / l, s = wide / (HIGH * COVER);
  const way = Math.round(((1 - (ux + uy) * 0.7071) / 2) * (WAYS - 1));
  c.save(); c.transform(ux * s, uy * s, -uy * s, ux * s, x0 + (uy * wide) / COVER / 2, y0 - (ux * wide) / COVER / 2);
  c.strokeStyle = skin.strips[way]; c.lineWidth = HIGH * COVER; c.beginPath(); c.moveTo(0, HIGH / 2); c.lineTo(l / s, HIGH / 2); c.stroke();
  if (dark > 0) { c.globalAlpha *= dark; c.strokeStyle = INK; c.stroke(); }
  c.restore();
}
