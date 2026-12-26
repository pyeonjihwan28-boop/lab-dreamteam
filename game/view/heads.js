// view/heads.js - the heads and the skin of the men of a match, from the pictures of the players (faces.js; the user's "경기 자체에 선수 얼굴 넣어,
// 모든 애니메이션에 얼굴 나오는 선수", 2026-12-23): one sheet for each player, his head seen from all sides, and once more in joy; between them every single degree is
// made ("360방향", between.js). Which of them is drawn follows from where he looks; the head stands on the neck of the drawn body and leans with it (figure.js calls this).
// The skin is measured once by the tool that cuts the sheets, as a colour and a grain of the picture and nothing else; every bare part of
// his body is painted with it. Whoever has no sheet, or whose sheet has not come, keeps the drawn head and the ink of everybody.
//
// A sheet has 71 cells, nine in a row: 0 to 53 calm, once round to the right, 54 to 70 in joy (between.js says which is which). A cell is 192 units wide,
// whatever its size in px: the head is 150 high from hair to chin, its top 12 down, the neck in the middle and cut at 186. Nothing is mirrored: the light
// comes from one side and hair has a parting, and both jumped over whenever somebody looked past the front.

import { faceURL, hasFace, loadFace, personOf, skinFace } from '../faces.js';
import { INK, mix } from '../palette.js';
import { ACT_CELLS, ACT_VIEWS, AXIS, CELL, CELLS, FINE, FROM, GLAD, JOY_TO, LIGHT, MIDDLE, NOD, PART, POINTS, RAYS, ROUND, TO, VIEWS, edgesFrom, fieldsFrom, nearest, neutral, onCard, solidFrom, tilted } from './between.js';
import { BLINK, EFFORT, JOY, KINDS, SHOUT } from './faces-act.js';

/* ------------------------------------------------------------------ which side of the head we see */

const COLS = 9, ROWS = Math.ceil(CELLS / COLS), DEG = 180 / Math.PI;
/** So far (degrees) from the view he has the head must have turned before another one is taken: nobody flickers who looks along a border. */
const KEEP = 0.7;
/** So far (degrees) past the last drawn view in joy he is still glad. */
const PAST = 14;
/**
 * The view (between.js) of a man whose joints are j: hx, hy = where he looks on the picture (hy > 0: towards us), glad = he cheers.
 * j.view remembers the last one: asked again without a move, it says the same. acts = his face moves: then joy is one of its expressions, and no view of its own.
 */
export function viewOf(j, acts = false) {
  const a = Math.atan2(j.hx, j.hy) * DEG; let d = a - j.view; d -= 360 * Math.round(d / 360);
  if (!(j.view >= 0) || Math.abs(d) > KEEP) j.view = (Math.round(a) + 360) % 360;
  // (his joy is seen as long as his face is; from the side and from behind he looks as ever)
  // A little past the last view in joy he keeps that one: his mouth would close while it is still seen.
  const w = j.view > 180 ? j.view - 360 : j.view; return j.glad && !acts && Math.abs(w) <= JOY_TO + PAST ? GLAD + JOY_TO + Math.max(-JOY_TO, Math.min(JOY_TO, w)) : j.view;
}

/* ------------------------------------------------------------------ up and down, and the light */

// The pictures are all level and lit from the front. Tilted heads (and the light of the place, if it is switched on) are made from the same pictures on the graphics card, which takes them as a
// solid (between.js; the user's "기존의 360사용하는데 3D처럼 보이게", "얼굴이 위도 보고 아래도보게", 2026-12-24). On the joints: j.pitch = up (rad),
// j.roll = leaning to the right on the picture (rad), j.sway = loose hair pushed to the right (-1 .. 1). Without them he is drawn as he came.
let lighting = false;
/** The light of the place on the heads, on or off. Off in the game: light and shade are for the faces of the editor (the user, 2026-12-24); there and to try it, it can be switched on. */
export function headLight(on) { if (lighting === !!on) return; lighting = !!on; for (const h of heads.values()) for (const l of h.sizes) l.made = []; for (const o of line) bytes -= o.pic.width * o.pic.width * 4; line.length = 0; }
/** For each kept size and, last, for the large views: how finely he tilts (degrees) and turns, and { how much light and shade, light on the edge of the hair, thrown shade, what counts as neither lit nor shaded }. */
const FINELY = [3, 1, 1, 0.5, 0.25], TURNS = [3, 2, 2, 1, 1], POWER = [[0.42, 0.04, 0.16, 0.6], [0.55, 0.05, 0.2, 0.6], [0.63, 0.06, 0.2, 0.6], [0.72, 0.07, 0.21, 0.6], [0.8, 0.08, 0.22, 0.6]].map((l) => new Float32Array(l)), NONE = new Float32Array(4);
/** So much of the light goes to the shade of hair and jaw, on the mean of his skin. */
const SHADED = 0.17;
/** The furthest he tilts (degrees; he comes near it more and more slowly: the rest is done by his body), and the steps in which the light goes round a man who lies or leans, for the kept views (degrees). */
const MOST_UP = 20, MOST_DOWN = 15, LEANS = 30, TIPS = 192;   // (tilts are told apart by quarters of a degree, so many of them)
/** The step of n that belongs to `a`; the last one is kept as long as a is not clearly out of it. */
const stepOf = (a, last, n) => (last === last && last !== undefined && Math.round(last / n) * n === last && Math.abs(a - last) <= n * 0.62 ? last : Math.round(a / n) * n);
// what the card is told of the head that is being made
const as = { solid: null, sa: null, sb: null, sy: 0, cy: 1, pitch: 0, aside: 0, lx: 0, ly: 0, lz: 0, power: NONE };

/* ------------------------------------------------------------------ the sheets, made ready once */

const TALL = 150, CHIN = 162, END = 188;
/** How high the head is, hair to chin, in metres of his body: as high as the drawn head, and no more (the user's "머리 키우지마", 2026-12-23). */
export const HEAD_H = 0.37;
/** Room round each cell. There is no black round his head (the user's "이제 머리나 몸에 이렇게 테두리 없게", 2026-12-25). */
const PAD = 6, W = CELL + 2 * PAD;
/** The sizes that are kept (a cell is a whole number of px in each: 26, 51, 74, 102) and how much light their faces get: small and among flat inks a face looks dull. */
const SIZES = [[26 / W, 0.3], [0.25, 0.3], [74 / W, 0.26], [0.5, 0.18]];
/**
 * From far away he is taken from a size with more points than are seen (the user's "멀리서도 잘 보이게, 즉 화질", 2026-12-25): laid down turned and between the points of the screen, a picture
 * of the very size is soft a second time. So many times as large at least, but no more than MANY
 * times, or it would glitter; and what makes a face - eyes, brows, mouth - is drawn sharper on the small ones (crisp).
 */
const KEEN = 1.45, MANY = 2.4, CRISP = [0.7, 1.1, 1, 0.7];
/** Which of the kept sizes for k device pixels to a unit; -1: none is large enough. */
const levelOf = (k) => { let n = SIZES.findIndex((z) => k * KEEN <= z[0]); if (n < 0) n = SIZES.length - 1; while (n && SIZES[n][0] > MANY * k && SIZES[n - 1][0] >= k) n -= 1; return SIZES[n][0] >= k ? n : -1; };
/** The place of cell i on a sheet, in cells. */
const colOf = (i) => i % COLS, rowOf = (i) => Math.floor(i / COLS);
/** So many heads are kept: two teams and some more. */
const MOST = 20;

const sheet = (w, h) => { const c = document.createElement('canvas'); c.width = Math.round(w); c.height = Math.round(h); return c; };
const jobs = [], fronts = [], idle = []; let busy = false;
/** Work that may wait: one piece after the other, each in a moment of its own (of the heads themselves as many as fit into 3 ms), so that no picture of the match comes late; last = after all that is not, front = between the two (frontHeads). */
function later(fn, last = false, front = false) {
  (last ? idle : front ? fronts : jobs).push(fn); if (busy) return; busy = true;
  const go = () => { const t = performance.now(); do { const f = jobs.shift() || fronts.shift() || idle.shift(); try { if (f) f(); } catch (err) { console.error('[heads]', err); } } while (jobs.length && performance.now() - t < 3); if (jobs.length || fronts.length || idle.length) setTimeout(go, 4); else busy = false; };
  setTimeout(go, 0);
}
/**
 * Lifts the small things of a picture: each point goes away from the mean of those round it, most in the middle tones, never on the edge against nothing (there it would get a rim).
 * r = how far round (px), much = how strongly. A picture that may not be read stays as it is.
 */
function crisp(c, much, r) {
  const w = c.width, h = c.height, g = c.getContext('2d', { willReadFrequently: true }); let img; try { img = g.getImageData(0, 0, w, h); } catch (err) { return; }
  const d = img.data, n = w * h, l = new Float32Array(n), m = new Float32Array(n), o = new Float32Array(n), N = 2 * r + 1;
  for (let i = 0; i < n; i++) l[i] = d[4 * i + 3] > 250 ? 0.3 * d[4 * i] + 0.59 * d[4 * i + 1] + 0.11 * d[4 * i + 2] : -1;
  // (the mean in two goes, along the rows and down; a neighbour that is not there counts as the point itself)
  for (let y = 0; y < h; y++) for (let x = r; x < w - r; x++) { const i = y * w + x; if (l[i] < 0) { m[i] = -1; continue; } let t = 0; for (let k = -r; k <= r; k++) t += l[i + k] < 0 ? l[i] : l[i + k]; m[i] = t / N; }
  for (let y = r; y < h - r; y++) for (let x = r; x < w - r; x++) { const i = y * w + x; if (l[i] < 0) continue; let t = 0; for (let k = -r; k <= r; k++) { const v = m[i + k * w]; t += v < 0 ? l[i] : v; } o[i] = Math.max(-46, Math.min(34, (l[i] - t / N) * much)); }
  for (let i = 0; i < n; i++) if (o[i]) { d[4 * i] += o[i]; d[4 * i + 1] += o[i]; d[4 * i + 2] += o[i]; }
  g.putImageData(img, 0, 0);
}
/** The sheet at the size s (all of it, or the one cell `only`: then src is its row alone), sharp = how much its small things are lifted, rows = so many rows of the sheet src has. */
function bake(src, s, lit = 0, only = -1, sharp = 0, rows = ROWS) {
  const one = only >= 0, n = one ? 1 : COLS, m = one ? 1 : rows, w = W * s, wide = n * w, h = m * w, cw = src.width / COLS, ch = src.height / m, row = sheet(wide, h), q = row.getContext('2d', sharp ? { willReadFrequently: true } : undefined); q.imageSmoothingQuality = 'high';
  for (let i = one ? only : 0; i <= (one ? only : Math.min(CELLS, n * m) - 1); i++) q.drawImage(src, colOf(i) * cw, one ? 0 : rowOf(i) * ch, cw, ch, ((one ? 0 : colOf(i)) * W + PAD) * s, ((one ? 0 : rowOf(i)) * W + PAD) * s, CELL * s, CELL * s);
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
  if (sharp) crisp(row, sharp, s < 0.3 ? 1 : 2);
  // (what is read back stays in the memory of the page: the picture that is drawn from belongs to the card)
  let pic = row; if (sharp) { pic = sheet(wide, h); pic.getContext('2d').drawImage(row, 0, 0); }
  return { s, pic, made: [], at: one ? WHOLE : null, cells: [] };
}

/** The sheet brought down in halves to no less than the size s: at one go only a few of its points would be looked at. */
function half(src, s) { let one = src; for (let w = src.width / 2; w >= COLS * CELL * s - 1; w /= 2) { const c = sheet(w, (w * src.height) / src.width); c.getContext('2d').drawImage(one, 0, 0, c.width, c.height); one = c; } return one; }

/** A head whose edge is not known (yet): a plain egg. */
const EGG = Array.from({ length: RAYS }, (_, k) => Math.hypot(58 * Math.cos((k * 2 * Math.PI) / RAYS), 76 * Math.sin((k * 2 * Math.PI) / RAYS)));
/**
 * The edge of the head h in the view v: { x0, x1, y0 = where something is in its cell (the empty rest costs time too) }.
 */
function edgeOf(h, v, up = 0) {
  if (up && h.solid) return edgeUp(h, v, up);
  if (h.edges[v]) return h.edges[v];
  const A = h.far ? h.far[FROM[v]] : EGG, B = h.far ? h.far[TO[v]] : EGG, t = PART[v]; let x0 = 0, x1 = 0, y0 = 0;
  for (let k = 0; k < RAYS; k++) { const r = (FAR[k] = A[k] + (B[k] - A[k]) * t), x = r * COS[k], y = r * SIN[k]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; }
  const all = !h.far;   // (nothing of him is cut off when his edge is not known)
  return (h.edges[v] = { x0: all ? 0 : Math.max(0, PAD + AXIS + x0 - 9), x1: all ? W : Math.min(W, PAD + AXIS + x1 + 9), y0: all ? 0 : Math.max(0, PAD + MIDDLE + y0 - 9), far: Float32Array.from(FAR) });
}
/** Rings of the solid: how far out, which side (0: the edge itself, 1: the front, 2: the back), and every how many rays there is a point. */
const RINGS = [[1, 0, 1], [0.9, 1, 2], [0.9, 2, 2], [0.68, 1, 4], [0.68, 2, 4]];
/** So many tilted edges of a head are kept. */
const EDGES = 700, edgeKey = (v, up) => v + VIEWS * (Math.round(up * 4) + TIPS / 2);
/** The same for a head that is tilted by `up` degrees: the edge of the solid as it is seen then. */
function edgeUp(h, v, up) {
  const key = edgeKey(v, up); if (h.edges[key]) return h.edges[key];
  if ((h.edged += 1) > EDGES) { h.edges = []; h.edged = 0; }
  const A = h.far[FROM[v]], B = h.far[TO[v]], t = PART[v], i = nearest(v), d = h.solid.data, wide = h.solid.wide, ox = (i % h.solid.cols) * FINE, oy = Math.floor(i / h.solid.cols) * FINE, sy = Math.sin(degOf(v) / DEG), cy = Math.cos(degOf(v) / DEG), p = up / DEG, step = CELL / FINE;
  // rings on the solid, front and back, and its edge: each is tilted, and the outermost of them is the edge on every ray. (Lines and not points: it goes on without a jump)
  // (above the jaw all tilts alike: that is most of it, and there no sine is asked for)
  FAR.fill(20); const CP = Math.cos(p), SP = Math.sin(p);
  for (const [part, half, each] of RINGS) {
    let px = 0, py = 0, pk = 0;
    for (let n = 0; n <= RAYS; n += each) {
      const k = n % RAYS, r = (A[k] + (B[k] - A[k]) * t) * part, x = r * COS[k], y = r * SIN[k], c = ((oy + Math.max(0, Math.min(FINE - 1, Math.floor((y + MIDDLE) / step)))) * wide + ox + Math.max(0, Math.min(FINE - 1, Math.floor((x + AXIS) / step)))) * 4;
      const z = half ? d[c + half - 1] - 128 : (d[c] + d[c + 1]) / 2 - 128, f = x * sy + z * cy; let qx, qy;
      if (-y - NOD.jaw + NOD.falls * f >= 0) { const F = f - NOD.before, U = -y - NOD.above; qx = (F * CP - U * SP + NOD.before) * sy + (x * cy - z * sy) * cy; qy = -(U * CP + F * SP + NOD.above); } else { tilted(AT, x, y, z, sy, cy, p); qx = AT[0]; qy = AT[1]; }
      const qk = (Math.atan2(qy, qx) * RAYS) / (2 * Math.PI);
      if (n) {
        let by = qk - pk; by -= RAYS * Math.round(by / RAYS); const a = by < 0 ? pk + by : pk, b = by < 0 ? pk : pk + by, dx = qx - px, dy = qy - py, over = px * dy - py * dx;
        for (let m = Math.ceil(a); m <= b; m++) { const o = ((m % RAYS) + RAYS) % RAYS, den = COS[o] * dy - SIN[o] * dx, far = Math.abs(den) > 1e-6 ? over / den : 0; if (far > FAR[o] && far < 130) FAR[o] = far; }
      }
      px = qx; py = qy; pk = qk;
    }
  }
  let x0 = 0, x1 = 0, y0 = 0; for (let k = 0; k < RAYS; k++) { const x = FAR[k] * COS[k], y = FAR[k] * SIN[k]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; }
  const by = asideOf(v, p); return (h.edges[key] = { x0: Math.max(-by, PAD + AXIS + x0 - 9), x1: Math.min(W - by, PAD + AXIS + x1 + 9), y0: Math.max(0, PAD + MIDDLE + y0 - 9), far: Float32Array.from(FAR) });
}
/** How many degrees to the right the view v is. */
const degOf = (v) => (v >= GLAD ? v - GLAD - JOY_TO : v);
/** Where the chin of a tilted head is (units from the top of its cell); as ever for who has his back to us. */
const chinOf = (v, up) => { const a = degOf(v) / DEG; if (Math.cos(a) < -0.3) return CHIN; tilted(AT, 48 * Math.sin(a), CHIN - MIDDLE, 48 * Math.cos(a), Math.sin(a), Math.cos(a), up / DEG); return Math.min(END, AT[1] + MIDDLE); };
const AT = new Float64Array(3);
/** Who tilts his head seen from the side would lean out of his cell: so far (units) the other way he is put in it. */
const asideOf = (v, pitch) => (pitch ? 60 * Math.sin(degOf(v) / DEG) * Math.sin(pitch) : 0);
// (plain loops: when two teams turn, fourteen of these are made in one picture)
const COS = Float64Array.from({ length: RAYS }, (_, k) => Math.cos((k * 2 * Math.PI) / RAYS)), SIN = Float64Array.from({ length: RAYS }, (_, k) => Math.sin((k * 2 * Math.PI) / RAYS)), FAR = new Float64Array(RAYS);
const heads = new Map();
const isSheet = (img) => img.naturalWidth > 0 && img.naturalWidth * ROWS === img.naturalHeight * COLS;
/** The head of a player ('KH1'): { ready, sizes } - drawn as soon as it is ready -, or null when he has none. Asking fetches it. */
export function headOf(person) {
  if (!hasFace(person) || !faceURL(person, 'turn') || typeof document === 'undefined') return null;
  let h = heads.get(person);
  if (h && !h.lost) { heads.delete(person); heads.set(person, h); if (h.told && !h.ways) askWays(h); return h; }
  const it = loadFace(person, 'turn', (ok) => {
    if (!ok || !isSheet(it.img)) { h.lost = true; nextActs(); return; }
    // (one size at a time: together they would hold up a phone)
    const sizes = []; for (const [s, lit] of SIZES) { let less = null; later(() => { less = half(it.img, s); }); later(() => { sizes.push(bake(less, s, lit, -1, CRISP[sizes.length])); less = null; }); }
    later(() => { h.sizes = sizes; h.done(); if (!h.solid) { h.sheet = it.img; later(() => solidify(h), true); } wantActs(h); });
  });
  if (!it) return null;
  heads.set(person, (h = { person, ready: false, lost: false, sizes: [], far: null, solid: null, body: null, sheet: null, mean: null, edges: [], edged: 0, ways: null, at: [], told: false, asks: false, big: null, mid: null, px: null, act: null, done() { h.ready = h.told && h.sizes.length > 0; } }));
  askWays(h);
  if (heads.size > MOST) heads.delete(heads.keys().next().value);
  return h;
}
/** Fetches his ways and his edge, a small picture of its own. Without it he has the drawn views alone; it is asked for again in the next match. */
function askWays(h) {
  if (h.asks) return; h.asks = true;
  const it = loadFace(h.person, 'ways', (ok) => later(() => {
    const w = COLS * POINTS, t = ROWS * POINTS; h.asks = false;
    if (ok && it.img.naturalWidth === w && it.img.naturalHeight === t) try {
      const c = document.createElement('canvas'); c.width = w; c.height = t; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(it.img, 0, 0);
      const d = g.getImageData(0, 0, w, t).data; h.far = edgesFrom(d, COLS); h.edges = []; h.ways = it.img; h.px = d; askCard();
      const s = solidFrom(d, COLS, h.far); for (const job of s.jobs) later(job, true); later(() => { h.body = s.out; solidify(h); }, true);
    } catch (err) { /* a picture from a file on the disk may be shown and not read */ }
    h.told = true; h.done(); wantActs(h);
  }));
  if (!it) { h.asks = false; h.told = true; }
}
/** As soon as both his depth and his sheet are here: the light is set by his skin, and from now on he is a solid. */
function solidify(h) {
  if (h.solid || !h.body || !h.sheet) return;
  try {
    const w = COLS * POINTS, t = ROWS * POINTS, c = sheet(w, t), g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(half(h.sheet, POINTS / CELL), 0, 0, w, t);
    h.mean = neutral(g.getImageData(0, 0, w, t).data, h.body); h.solid = h.body;
  } catch (err) { /* as above */ }
  h.sheet = h.body = null;
  // (a first one of each size for nothing, away from the match: the card is slow with what it has never seen)
  if (h.solid) for (const l of h.sizes.slice(0, 3)) later(() => { const c = cellAt(l, 0); if (card && card.deep && !card.soft) between(h, 0, Math.round(W * l.s), c, c, lay3(0, 5, 0)); }, true);
}
/** Whether his head is still on its way: he has one, and it is neither here nor lost. */
export const headComing = (person) => { const h = headOf(person); return !!h && !h.ready && !h.lost; };
/** Fetches the heads and skins of these players ({ id: 'KH01-3' }) ahead of their match. Nobody waits for them. */
export function warmHeads(players) { for (const p of players || []) { const who = personOf(p && p.id); headOf(who); skinOf(who); } }

/* ------------------------------------------------------------------ his face in motion */

// (the user's "슈팅할떄나 이럴때 얼굴 애니메이션 퀄리티 높게 만들어", 2026-12-25.) j.mien = the parts of the expressions on his face now (faces-act.js). For whom there is a sheet of them (`act`: four
// expressions in 17 views each) and the ways from the calm face to each (`actMove`), the card pushes the points of his face to where they are now (between.js FLAT_FACE): that way he
// purses, opens, shuts, and turns meanwhile. Without them he is as before: calm, and in joy while he cheers. h.act = { ready, lost, sizes (as h.sizes), far (edges), fields, fall }.
/**
 * So far round (degrees) his face is seen to move: from the first on it goes back to the calm one, at the second it is calm. (Most who shoot are seen from the side.) Past the last view of an
 * expression, 80, that one goes on along the ways of the calm head: from the side a face hardly changes with the angle. PLAIN: the same without a graphics card, which has nothing past 80.
 */
const SEEN = [86, 100], PLAIN = [68, 80];
/** The calm way beside the last view on the right and on the left (80 -> 85, 275 -> 280), and what s[0] of a part is more than 2 for: BEYOND + so many steps of 5 degrees along it. */
const LAST = [16, 37], BEYOND = 10;
/** Smaller than this (px to a unit) nobody sees his face move, or his lids. */
const MOVES_FROM = 0.07, LIDS_FROM = 0.13;
const waiting = []; let asking = false;
/** His expressions are asked for when all the calm heads are here, those of one man after the other. */
function wantActs(h) {
  if (h.act || !h.ready || !h.ways || !['act', 'actWays', 'actMove'].every((k) => faceURL(h.person, k))) { nextActs(); return; }
  h.act = { ready: false, lost: false, sizes: [], far: null, fields: null, fall: null, at: [] }; waiting.push(h); nextActs();
}
function nextActs() {
  if (asking || !waiting.length) return; for (const h of heads.values()) if (!h.ready && !h.lost) return;
  asking = true; const h = waiting.shift(); if (card && card.faces) later(() => { if (card) card.faces(); }, true);
  bringActs(h).catch(() => { h.act.lost = true; }).then(() => { asking = false; nextActs(); });
}
const pictureOf = (person, kind) => new Promise((ok, no) => { const it = loadFace(person, kind, (good) => (good ? ok(it.img) : no(new Error(kind)))); if (!it) no(new Error(kind)); });
const inTurn = (fn, last = true) => new Promise((ok, no) => later(() => { try { ok(fn()); } catch (err) { no(err); } }, last));
const pixelsOf = (img) => { const w = img.naturalWidth, h = img.naturalHeight, c = sheet(w, h), g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0); return g.getImageData(0, 0, w, h).data; };
async function bringActs(h) {
  const A = h.act, [ways, move] = await Promise.all([pictureOf(h.person, 'actWays'), pictureOf(h.person, 'actMove')]), P = move.naturalWidth / COLS, rows = move.naturalHeight / P;
  if (ways.naturalWidth !== COLS * POINTS || ways.naturalHeight !== ROWS * POINTS || P !== Math.round(P) || P < 16 || rows !== Math.round(rows) || rows < ROWS) throw new Error('act');
  await inTurn(() => { const d = pixelsOf(ways), m = pixelsOf(move); A.far = edgesFrom(d, COLS); A.fields = fieldsFrom(h.px, d, m, COLS, P, rows); A.fall = fallsOf(m, P, rows); });
  // the sheet, row by row: each piece a moment of its own beside the match
  const url = faceURL(h.person, 'act'), file = fetches() ? await fetch(url).then((r) => { if (!r.ok) throw new Error(`${r.status}`); return r.blob(); }) : null, img = file ? null : await pictureOf(h.person, 'act');
  if (img && !isSheet(img)) throw new Error('act');
  const sizes = SIZES.map(([s]) => ({ s, pic: sheet(COLS * W * s, ROWS * W * s), made: [], at: null, cells: [] }));
  for (let y = 0; y < ROWS; y++) {
    const w = img ? img.naturalWidth : COLS * CELL_ACT, high = w / COLS;
    const row = file ? await createImageBitmap(file, 0, y * high, w, high) : await inTurn(() => { const c = sheet(w, high); c.getContext('2d').drawImage(img, 0, -y * high); return c; });
    for (let k = 0; k < SIZES.length; k++) await inTurn(() => { const [s, lit] = SIZES[k]; sizes[k].pic.getContext('2d').drawImage(bake(half(row, s), s, lit, -1, CRISP[k], 1).pic, 0, Math.round(y * W * s)); });
    if (row.close) row.close();
  }
  // (his face begins to move only when the card can do it: until then its programs are being got ready, and he is as before)
  for (let i = 0; i < 200 && card && !card.soft && !tooSlow && card.faces && card.faces() === false && card.facesComing(); i++) await new Promise((ok) => setTimeout(ok, 60));
  A.sizes = sizes; A.ready = true;
  // (and on the card once, for nothing: it is slow with what it has never seen)
  for (let k = 1; k < SIZES.length; k++) await inTurn(() => { if (!moving(h)) return; const l = h.sizes[k], q = PARTS[0]; Object.assign(q, { e: SHOUT, k: 8 }); q.s[0] = 0; q.s[1] = 0.5; q.s[2] = 1; placed(h, q, l, null); const c = cellAt(l, 0); between(h, 0, Math.round(W * l.s), c, c, h.solid && card.deep ? lay3(k, 6, 0) : null, acting(h, 0, [q, null, null])); });
}
/** px: a cell of the sheet of his expressions. */
const CELL_ACT = 128;
/** How far (units) his chin goes down in each expression and view, from the pixels of `actMove`: the last 17 of joy. */
const fallsOf = (d, P, rows) => Float32Array.from({ length: 5 * ACT_VIEWS }, (_, i) => { if (i >= rows * COLS) return 0; const w = (((i % ACT_VIEWS) * 10 - JOY_TO) * Math.PI) / 180, x = Math.floor(((AXIS + 44 * Math.sin(w)) * P) / CELL), y = Math.floor(((CHIN - 6) * P) / CELL); return Math.max(0, Math.min(18, (d[((Math.floor(i / COLS) * P + y) * COLS * P + (i % COLS) * P + x) * 4 + 1] - 128) / 7)); });
/** The place of cell i on his fields: which = 0 the ways of the calm and the joy, 1 those of his expressions, 2 the ways from the calm face to them. */
function fieldAt(A, which, i) {
  const key = which * 128 + i; if (A.at[key]) return A.at[key];
  const f = A.fields, n = which === 2 ? f.P : POINTS, x = (which === 1 ? COLS * POINTS : 0) + (i % COLS) * n, y = (which === 2 ? ROWS * POINTS : 0) + Math.floor(i / COLS) * n;
  return (A.at[key] = new Float32Array([x / f.wide, y / f.high, n / f.wide, n / f.high]));
}
/** Whether the card can move his face now. */
const moving = (h) => !!card && !card.soft && !tooSlow && !!h.ways && !!card.faces && card.faces();
/** The parts of his face now, two expressions and the lids: { e, k = the view before, s = [how far on to the next one, how much, how late its picture comes in], and where they are for the card }. */
const PARTS = [0, 1, 2].map(() => ({ e: 0, k: 0, over: 0, s: new Float32Array(3), a: null, b: null, v: null, m: null, n: null })), shown = [null, null, null], told = { fields: null, w: null, parts: shown };
/** How late each picture comes in on the way (1 = as actMove says). */
const LATE = [1, 0.3, 0.8, 1, 0.45];
/** moves = his face is not calm; fall = so far (units) his chin is down for it. */
let who = null, moves = false, fall = 0;
const soft = (t) => { const k = Math.max(0, Math.min(1, t)); return k * k * (3 - 2 * k); };
/** Looks what is on the face of j, whose view and size are known. */
function express(j, h) {
  shown[0] = shown[1] = shown[2] = null; moves = false; fall = 0;
  const m = j.mien; if (j.acts !== h || !m || near < MOVES_FROM) return;
  const d = view > 180 ? view - 360 : view, far = Math.abs(d); if (far >= SEEN[1]) return;
  const g = 1 - soft((far - SEEN[0]) / (SEEN[1] - SEEN[0])), over = far > JOY_TO ? (d > 0 ? 1 : -1) * (far - JOY_TO) / 5 : 0, at = over ? (d > 0 ? ACT_VIEWS - 1 : 0) : (d + JOY_TO) / 10, k = over ? at : Math.min(ACT_VIEWS - 2, Math.floor(at)); let n = 0;
  for (let e = 0; e < KINDS; e++) {
    const v = m[e] * g, lids = e === BLINK; if (v < 0.02 || (lids ? near < LIDS_FROM : n > 1)) continue;
    const q = PARTS[lids ? 2 : n]; q.e = e; q.k = k; q.over = over; q.s[0] = over ? BEYOND + over : at - k; q.s[1] = Math.min(1, v); q.s[2] = LATE[e]; shown[lids ? 2 : n++] = q; moves = true;
    if (!lids) { const i = (e === JOY ? 4 : e) * ACT_VIEWS + k, f = h.act.fall; fall += v * (over ? f[i] : f[i + 1] * (at - k) + f[i] * (1 - at + k)); }
  }
}
/** The number of its first cell: on the sheet of the expressions, or of the calm ones (joy). */
const cellOfPart = (q) => (q.e === JOY ? ROUND : q.e * ACT_VIEWS) + q.k;
/** Says where the pictures of the part q are: at the kept size l, or (big) among the large ones as far as they are here. */
function placed(h, q, l, big) {
  const A = h.act, joy = q.e === JOY, i = cellOfPart(q), from = (joy ? h : A).sizes[rankOf(h, l)], set = big ? (joy ? big.cells : big.acts.has(q.e) ? big.acts.get(q.e).cells : null) : null;
  q.a = (set && set.get(i)) || cellAt(from, i); q.b = q.s[0] > 0 && !q.over ? (set && set.get(i + 1)) || cellAt(from, i + 1) : q.a; q.v = q.over ? fieldAt(A, 0, LAST[q.over > 0 ? 0 : 1]) : fieldAt(A, joy ? 0 : 1, i);
  const there = !joy || A.fields.rows > ROWS + 1, m = joy ? ACT_CELLS + q.k : i; q.m = fieldAt(A, 2, there ? m : STILL); q.n = q.over ? q.m : fieldAt(A, 2, there ? m + 1 : STILL);
}
/** A cell of the ways in which nothing goes anywhere. */
const STILL = COLS * ROWS - 1;
/** What the card is told of it, for the view v. */
function acting(h, v, parts = shown) { told.fields = h.act.fields; told.w = fieldAt(h.act, 0, FROM[v]); told.parts = parts; return told; }

/**
 * The kept sizes: each man has a small picture of his own for as long as his face moves, made again when it has changed. (Kept by view, expression and strength there would
 * be thousands.) So many are made in one picture of the match; the others show the one of a moment ago, but not for longer than two pictures.
 */
const FACES_AT_ONCE = 4, FINE_PARTS = [6, 12, 16, 20]; let facesMade = 0, facesAt = -1e9;
function faceView(h, l, v) {
  const k = rankOf(h, l), w = tip ? turnOf(v, k) : v, n = Math.round(W * l.s), j = who, o = j.own || (j.own = { pic: null, h: null, n: 0, key: -1, w: 0, tip: 0, at: 0, late: 0, aside: 0 }), t = performance.now();
  let key = 0; for (let i = 0; i < 3; i++) { const q = shown[i]; key = key * 128 + (q ? 1 + q.e * 21 + Math.round(q.s[1] * FINE_PARTS[k]) : 0); } key = key * VIEWS * TIPS * 13 + deepKey(w, tip, leans);
  const same = o.h === h && o.n === n && t - o.at < 120, show = () => { o.at = t; take(o.pic, l.s, o.aside, 0); return true; };
  if (same && o.key === key) return show();
  if (t - facesAt > PAUSE_MS) facesMade = 0; facesAt = t;
  const turnedBy = Math.abs(((w - o.w + 540) % 360) - 180); if (facesMade >= Math.max(1, Math.min(FACES_AT_ONCE, Math.floor(3 / cost))) && same && o.late < 2 && turnedBy <= 5 && Math.abs(tip - o.tip) <= 4) { o.late += 1; return show(); }
  for (const q of shown) if (q) placed(h, q, l, null);
  const deep = isDeep(h), pic = between(h, w, n, cellAt(l, FROM[w]), cellAt(l, TO[w]), deep ? lay3(k, tip, (leans * LEANS) / DEG) : null, acting(h, w)); if (!pic) return false;
  if (!o.pic || o.pic.width !== n) o.pic = sheet(n, n); const c = o.pic.getContext('2d'); c.clearRect(0, 0, n, n); c.drawImage(pic, 0, 0, n, n, 0, 0, n, n);
  facesMade += 1; o.h = h; o.n = n; o.key = key; o.w = w; o.tip = tip; o.late = 0; o.aside = deep ? as.aside : 0; took(performance.now() - t); return show();
}
/** Without a graphics card: the drawn view of the expression that is strongest laid over the calm one. Small as he is there it does. */
function plainFace(c) {
  let q = null; for (const p of shown) if (p && (!q || p.s[1] > q.s[1])) q = p;
  const l = head.sizes[levelOf(near)] || head.sizes[head.sizes.length - 1], far = Math.abs(view > 180 ? view - 360 : view), a = soft((q.s[1] - 0.25) / 0.45) * (1 - soft((far - PLAIN[0]) / (PLAIN[1] - PLAIN[0]))), k = q.k + (q.s[0] >= 0.5 && !q.over ? 1 : 0), v = (k * 10 - JOY_TO + 360) % 360;
  if (!a) { choose(head, view, near, true); print(c); return; }
  const i = FROM[v], o = cellOfPart(q) - q.k + k; take(l.pic, l.s, colOf(i) * W, rowOf(i) * W); print(c);
  const was = c.globalAlpha; c.globalAlpha = was * a; take((q.e === JOY ? l : head.act.sizes[head.sizes.indexOf(l)]).pic, l.s, colOf(o) * W, rowOf(o) * W); print(c); c.globalAlpha = was;
}
/** The edge e of a head whose face moves: the cheeks go out. */
function edgeMoved(j, h, e) {
  let sum = 0; for (let i = 0; i < 2; i++) if (shown[i]) sum += shown[i].s[1]; if (sum < 0.1 || !h.act.far) return e;
  const o = j.rimM; if (o && o.of === e && Math.abs(o.sum - sum) < 0.04 && Math.abs(o.fall - fall) < 0.3) return o.edge;
  const A = h.far[FROM[view]], B = h.far[TO[view]], t = PART[view], by = tip ? asideOf(view, tip / DEG) : 0; let x0 = 0, x1 = 0, y0 = 0;
  for (let k = 0; k < RAYS; k++) {
    const calm = A[k] + (B[k] - A[k]) * t; let r = e.far[k];
    for (let i = 0; i < 2; i++) { const q = shown[i]; if (!q) continue; const F = q.e === JOY ? h.far : h.act.far, c = cellOfPart(q); r += q.s[1] * (q.over ? F[c][k] - h.far[LAST[q.over > 0 ? 0 : 1] + (q.over > 0 ? 0 : 1)][k] : F[c][k] + (F[c + 1][k] - F[c][k]) * q.s[0] - calm); }
    FAR[k] = r; const x = r * COS[k], y = r * SIN[k]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y;
  }
  const edge = { x0: Math.max(-by, PAD + AXIS + x0 - 9), x1: Math.min(W - by, PAD + AXIS + x1 + 9), y0: Math.max(0, PAD + MIDDLE + y0 - 9), far: e.far };
  j.rimM = { of: e, sum, fall, edge }; return edge;
}

/** The large views of the expression e at the size s, asked for a little ahead: only its own rows are unpacked, one after the other, its views made beside the match, and the rows thrown away. */
function largeActs(h, e, s) {
  const b = h.big, had = b && b.acts.get(e); if (!b || e === JOY || !h.act || !h.act.ready || !faceURL(h.person, 'actBig') || !fetches() || (had && had.s >= s)) return;
  const o = { s, cells: had ? had.cells : new Map() }, still = () => h.big === b && b.acts.get(e) === o, first = e * ACT_VIEWS, front = first + (ACT_VIEWS >> 1), rows = [];
  b.acts.set(e, o);
  for (let y = rowOf(first); y <= rowOf(first + ACT_VIEWS - 1); y++) rows.push(y); rows.sort((p, q) => Math.abs(p - rowOf(front)) - Math.abs(q - rowOf(front)));
  if (!b.file) b.file = fetch(faceURL(h.person, 'actBig')).then((r) => { if (!r.ok) throw new Error(`${r.status}`); return r.blob(); });
  b.file.then(async (file) => {
    for (const y of rows) {
      if (!still()) return; const row = await createImageBitmap(file, 0, y * CELL_BIG, COLS * CELL_BIG, CELL_BIG);
      for (let i = Math.max(first, y * COLS); i < Math.min(first + ACT_VIEWS, (y + 1) * COLS); i++) await inTurn(() => { if (!still()) return; const old = o.cells.get(i); if (old && card) card.drop(old.pic); o.cells.set(i, bake(row, s, 0.12, i)); }, false);
      if (row.close) row.close();
    }
  }).catch(() => { b.file = null; });
}
const gone = (cells) => { if (card) for (const l of cells.values()) card.drop(l.pic); cells.clear(); };

/** The large sheet of a player, for whom the camera comes near (a goal, an entrance): asked for a little ahead. Only three are kept, two on a small device. */
const NEAR_MOST = (globalThis.navigator && navigator.deviceMemory <= 4) ? 2 : 3, NEAR_MS = 700, HOLD_MS = 10000, large = [];
/** px: a cell of the large sheet. */
const CELL_BIG = 384;
/** When it was last wanted: whom the camera is on its way to is wanted until it has been there. The men who came to him took his sheet away in the very moment the picture was near (the user's "득점시 얼굴 클로즈업시 화질 깨짐", 2026-12-25). */
const wanted = (h) => Math.max(h.big.seen, h.big.hold);
const oldest = (n) => { let k = 0; for (let i = 1; i < n; i++) if (wanted(large[i]) < wanted(large[k])) k = i; return k; };
/** How high a row of his large sheet is (px). */
const highOf = (b) => { const r = b.src.find(Boolean); return r ? r.height : CELL_BIG; };
/** Whether there is room for one more: a sheet somebody was drawn from a moment ago is not taken away, or three men close by would take it from each other in every picture. */
const nearRoom = () => large.length < NEAR_MOST || performance.now() - wanted(large[oldest(large.length)]) > NEAR_MS;
/**
 * The rows of a large sheet, unpacked beside the match and not in it. Cut out of the picture on the page, each of them unpacked all of it anew in the middle of the match,
 * and it stood still for up to a second and a half when the camera went near a scorer (the owner's "얼굴 확대할때 렉", 2026-12-24). still() = he is still wanted, come(rows) = one more is there.
 * The rows in joy come first, then those from behind: with them he turns round to us.
 */
const FIRST = [6, 7, 2, 3, 0, 1, 4, 5];
async function rowsOf(url, still, come) {
  const got = await fetch(url); if (!got.ok) throw new Error(`${got.status}`);
  // (each row straight from the file, one after the other: cut out of the whole unpacked picture, all 42 MB of that go to the graphics card first, and that is a stop of its own)
  const file = await got.blob(), w = COLS * CELL_BIG, l = [];
  try { for (const y of FIRST) { const b = await createImageBitmap(file, 0, y * CELL_BIG, w, CELL_BIG); l[y] = b; if (!still()) break; come(l); } } catch (err) { l.forEach((b) => b.close()); throw err; }
  return l;
}
/** Whether a picture can be fetched as a file here: not from a page that was opened from the disk. */
const fetches = () => typeof fetch === 'function' && typeof createImageBitmap === 'function' && /^https?:/.test(String(document.baseURI));
/** The views of a man who turns round to us in joy: behind on both sides, then all in joy from the front outwards. They are made while the camera is still on its way. */
const TURN = [62, 61, 63, 60, 64, 59, 65, 58, 66, 57, 67, 56, 68, 55, 69, 54, 70, ...Array.from({ length: 18 }, (_, k) => 18 + k)];
/** px (more than 0) = so many device px his body's unit will have when the camera is there: his views are made at once in that size, and not in each one on the way to it. */
export function sharpHead(person, px = 0) {
  const h = headOf(person); if (!h || !faceURL(person, 'turnBig')) return;
  const k = (HEAD_H * px) / TALL, want = px > 0 ? LEVELS.find((l) => l >= k) || LEVELS[LEVELS.length - 1] : 0, ready = (b) => { if (b.want && b.src) { const s = Math.min(b.want, highOf(b) / CELL); for (const i of TURN) if (b.src[rowOf(i)]) ahead(b, i, s); largeActs(h, SHOUT, s); largeActs(h, BLINK, s); } };
  if (h.big) { h.big.seen = performance.now(); if (px > 0) h.big.hold = h.big.seen + HOLD_MS; if (want > h.big.want) { h.big.want = want; ready(h.big); } return; }
  h.big = { src: null, want, cells: new Map(), asked: new Set(), acts: new Map(), file: null, seen: performance.now(), hold: px > 0 ? performance.now() + HOLD_MS : 0 };
  const big = h.big, plainly = () => { const it = loadFace(person, 'turnBig', (ok) => { if (!ok || !isSheet(it.img) || h.big !== big) return;
    // (unpacked beforehand, away from the match: the first look at so large a picture would hold it up)
    const high = it.img.naturalHeight / ROWS, rows = Array.from({ length: ROWS }, (_, y) => y * high), plain = () => { big.src = rows.map((y) => { const c = sheet(it.img.naturalWidth, high); c.getContext('2d').drawImage(it.img, 0, -y); return c; }); };
    if (typeof createImageBitmap !== 'function') { later(plain); return; }
    // (row by row: the whole of it is forty million bytes, and only the rows he is seen from go to the graphics card)
    Promise.all(rows.map((y) => createImageBitmap(it.img, 0, y, it.img.naturalWidth, high))).then((l) => { if (h.big === big) big.src = l; else l.forEach((b) => b.close()); }, () => later(plain));
  }); };
  if (fetches()) rowsOf(faceURL(person, 'turnBig'), () => h.big === big, (l) => { big.src = l; ready(big); }).then((l) => { if (h.big !== big) l.forEach((b) => b.close()); }, () => { if (h.big === big) { big.src = null; plainly(); } }); else plainly();
  large.push(h);
  if (large.length > NEAR_MOST) { const o = large.splice(oldest(large.length - 1), 1)[0], b = o.big; o.big = null; if (b) { gone(b.cells); for (const l of b.acts.values()) gone(l.cells); b.acts.clear(); b.file = null; for (const l of b.src || []) if (l && l.close) l.close(); b.src = null; } }   // (null: a view of it that was still to be made ahead is not made any more)
}
/**
 * Both teams in one row before a match (lineup.js): fourteen faces from near, one after the other, all from the front. Their large sheets would be fourteen megabytes to fetch and six hundred in the memory; the front of the
 * sheet everybody has already, as large as it came, is as sharp as they are seen there. people = who is wanted from the front now, the first ones first; nobody: all of it is let go again.
 */
const FRONT = [0, 1, 53, 2, 52, 3, 51, 4, 50, 5, 49, 6, 48, 7, 47, 8, 46];
export function frontHeads(people) {
  const on = new Set(people); for (const h of heads.values()) if (h.mid && !on.has(h.person)) { for (const c of h.mid.cells) if (c && card) card.drop(c.pic); h.mid = null; }
  for (const person of on) {
    const h = headOf(person); if (!h || h.mid) continue;
    const mid = h.mid = { s: 1, pic: null, made: [], at: null, cells: [] }, rows = [], it = loadFace(person, 'turn', (ok) => {
      if (!ok || !isSheet(it.img)) return; const w = it.img.naturalWidth, high = it.img.naturalHeight / ROWS;
      for (const i of FRONT) later(() => { if (h.mid !== mid) return; const y = rowOf(i); if (!rows[y]) { rows[y] = sheet(w, high); rows[y].getContext('2d').drawImage(it.img, 0, -y * high); } mid.cells[i] = bake(rows[y], 1, 0.12, i); }, false, true);
      later(() => { rows.length = 0; }, false, true);
    });
  }
}
/** The front of h as large as it came, if there is all that the view v is made of. */
const frontOf = (h, v) => (h.mid && !(h.big && h.big.src) && h.mid.cells[FROM[v]] && h.mid.cells[TO[v]] ? h.mid : null);
/** Which of the kept sizes l is; the front counts as the largest. */
const rankOf = (h, l) => (l === h.mid ? h.sizes.length - 1 : h.sizes.indexOf(l));
/** Whether nobody would see him blurred from near: his large sheet is here, or he has none that could come. */
export const isSharp = (person) => { const h = headOf(person); return !h || h.lost || !faceURL(person, 'turnBig') || !!(h.big && h.big.src); };
/** The graphics card, which makes the views in between (between.js onCard); null: there is none; undefined: not asked yet, or it has gone (a phone takes it away from a page in the background). */
let card;
let tries = 0;
function askCard() {
  if (card !== undefined) return; card = null; card = onCard(MOST_PX);
  // (right after it was taken away there may be none yet: asked again a few times)
  if (card) { tries = 0; if (card.soft) { tooSlow = true; tilts = 0; } } else if (tries < 4) { tries += 1; setTimeout(() => { if (!card) { card = undefined; askCard(); } }, 1500 * tries); }
}
/** The sizes at which large views are made (px to a unit), and the px of the largest. */
const LEVELS = [0.75, 1, 1.4, 2], MOST_PX = W * 2;
/** So many large views of a head are kept, and so long (ms) nothing may go by before one more is made in the middle of a picture. */
const KEPT = 40, PAUSE_MS = 6; let bakedAt = -1e9;
const keep = (map, key, l) => { map.delete(key); map.set(key, l); if (map.size > KEPT) { const [k, o] = map.entries().next().value; map.delete(k); if (card) card.drop(o.pic); } return l; };
/**
 * A drawn view from the large sheet, made at the size s. It is made at once, or he would be blurred for a moment at every step of a turn; but
 * only one in a picture: who comes second is drawn from what there is until the next. The views beside it are made in the pauses.
 */
function largeCell(b, i, s, now = true) {
  const had = b.cells.get(i); if (had && had.s >= s) return now ? keep(b.cells, i, had) : had;
  if (!b.src[rowOf(i)]) return had || null;   // (its row is still on its way)
  if (now && performance.now() - bakedAt < PAUSE_MS) return had || null;
  if (now) bakedAt = performance.now();
  if (had && card) card.drop(had.pic);
  return keep(b.cells, i, bake(b.src[rowOf(i)], s, 0.12, i));
}
const ahead = (b, i, s) => { const key = i + s / 10; if (b.asked.has(key)) return; b.asked.add(key); later(() => { b.asked.delete(key); if (b.src) largeCell(b, i, s, false); }); };

const ahead2 = (b, i, s) => { const c = b.cells.get(i); if (!c || c.s < s) ahead(b, i, s); };

/** The view v of h from the pictures a and b of its two neighbours, n x n px, on the canvas of the card; null without one. */
function between(h, v, n, a, b, deep = null, act = null) {
  if (!card || !h.ways) return null;
  const at = (i) => (h.at[i] = h.at[i] || partOf(i));
  if (deep) { const w = degOf(v) / DEG; deep.solid = h.solid; deep.sa = at(FROM[v]); deep.sb = at(TO[v]); deep.sy = Math.sin(w); deep.cy = Math.cos(w); deep.aside = asideOf(v, deep.pitch); deep.power[3] = h.mean[FROM[v]] + (h.mean[TO[v]] - h.mean[FROM[v]]) * PART[v] - SHADED; }
  const pic = card(n, a, b, h.ways, at(FROM[v]), PART[v], PAD, CELL, deep, act); if (!pic) { card = undefined; later(askCard); } return pic || null;
}
/** Where cell i lies on a whole sheet, and a picture that is one cell. */
const partOf = (i) => new Float32Array([colOf(i) / COLS, rowOf(i) / ROWS, 1 / COLS, 1 / ROWS]), WHOLE = new Float32Array([0, 0, 1, 1]);
const cellAt = (l, i) => l.cells[i] || (l.cells[i] = { pic: l.pic, at: partOf(i) });

/** Small views in between are kept, so many bytes of them; the canvas of the oldest one is used again. */
const MADE_MOST = 32e6, line = []; let bytes = 0;
/** So many of them are made in one picture of the match; when more men turn at once, the others wait at the nearest degree there is. */
const AT_ONCE = 3; let made = 0, madeAt = -1e9;
function room() { const t = performance.now(); if (t - madeAt > PAUSE_MS) made = 0; if (made >= AT_ONCE) return false; made += 1; madeAt = t; return true; }
/** The view next to v that is there already, no further off than the nearest drawn one; null when that one is as good. */
function nextTo(l, v) {
  const far = Math.min(PART[v], 1 - PART[v]) * (v >= GLAD || (v > 90 && v < 270) ? 10 : 5), on = (n) => (v >= GLAD ? n : (n + GLAD) % GLAD);
  for (let d = 1; d < far - 0.01; d++) { const p = l.made[on(v - d)] || l.made[on(v + d)]; if (p) return p; }
  return null;
}
/** Whether his head can be drawn as a solid, and has to be: he looks up or down, or there is light. */
const isDeep = (h) => (tip !== 0 || (lighting && !tooSlow)) && !!h.solid && !!card && card.deep && !!h.ways;
/** Tells the card how he is tilted, and where the light is for a head that leans by a (rad). */
function lay3(n, up, a) {
  const c = Math.cos(a), s = Math.sin(a); as.pitch = up / DEG; as.lx = LIGHT[0] * c - LIGHT[1] * s; as.ly = LIGHT[0] * s + LIGHT[1] * c; as.lz = LIGHT[2]; as.power = lighting ? POWER[n] : NONE; return as;
}
/** So many solid views are made in one picture; whoever has nothing like it yet gets his at once. */
const DEEP_AT_ONCE = 5; let deepMade = 0, deepAt = -1e9;
function deepRoom(need) { const t = performance.now(), most = Math.max(1, Math.min(DEEP_AT_ONCE, Math.floor(4 / cost))); if (t - deepAt > PAUSE_MS) deepMade = 0; if (deepMade >= (need && cost < 1 ? 14 : most)) return false; deepMade += 1; deepAt = t; return true; }
/**
 * What one of them costs (ms, evened out), the kept ones and the large ones each by themselves. Where the processor has to do the work of a graphics card it is too much for a match:
 * then nobody tilts, and all is as it was. Often its name says so at once (askCard). Else it may only have been a bad moment: it is tried again after a while (s), each time after a longer one.
 */
let cost = 0.5, known = 0, costBig = 1, knownBig = 0, tooSlow = false, slowAt = 0, rest = 10; const TOO_MUCH = 6, SURE_AFTER = 40, TOO_MUCH_BIG = 14, SURE_BIG = 16;
function took(ms) { if ((known += 1) < 7) return; cost += (Math.min(ms, 30) - cost) * 0.08; if (known > SURE_AFTER && cost > TOO_MUCH) giveUp(); }   // (the first ones say nothing: the card is still being filled)
function tookBig(ms) { if ((knownBig += 1) < 5) return; costBig += (Math.min(ms, 60) - costBig) * 0.12; if (knownBig > SURE_BIG && costBig > TOO_MUCH_BIG) giveUp(); }
function giveUp() { if (!tooSlow) { tooSlow = true; slowAt = performance.now(); } }
/** How much of his tilt a head has now, 0 .. 1: it goes softly when it is given up, and comes softly when it is tried again. */
let tilts = 1, tiltAt = 0;
function tilting() {
  if (!tooSlow && tilts === 1) return 1;
  const t = performance.now(), dt = Math.max(0, Math.min(0.1, (t - tiltAt) / 1000)); tiltAt = t;
  if (tooSlow && !(card && card.soft) && t - slowAt > rest * 1000) { tooSlow = false; rest = Math.min(120, rest * 2); cost = costBig = 1; known = SURE_AFTER - 14; knownBig = SURE_BIG - 6; }
  return (tilts = Math.max(0, Math.min(1, tilts + (tooSlow ? -dt / 0.2 : dt / 0.8))));
}
/** The solid view that is nearest to v, up, lean of those that are there, not far off; null without one. */
function deepNext(l, v, up, lean, n) {
  const on = (d) => (v >= GLAD ? (v + d < GLAD || v + d >= VIEWS ? v : v + d) : (v + d + GLAD) % GLAD);
  for (let r = 0; r < 4; r++) for (let d = 0; d <= 9; d++) for (const s of [d, -d]) for (const q of r ? [r * FINELY[n], -r * FINELY[n]] : [0]) { const p = l.made[deepKey(on(s), up + q, lean)]; if (p) return p; }
  return null;
}
/** The view v as finely as it is made at the size k. */
const turnOf = (v, k) => { const f = TURNS[k]; return v >= GLAD ? GLAD + Math.min(VIEWS - GLAD - 1, Math.round((v - GLAD) / f) * f) : (Math.round(v / f) * f) % GLAD; };
const deepKey = (v, up, lean) => v + VIEWS * ((Math.round(up * 4) + TIPS) % TIPS + TIPS * lean);
/** The view v as a solid at the kept size l: made once, and then there. */
function deepView(h, l, v) {
  const k = rankOf(h, l), w = turnOf(v, k), key = deepKey(w, tip, leans);
  if (l.made[key]) return l.made[key];
  const next = deepNext(l, w, tip, leans, k); if (!deepRoom(!next)) return next;
  const t = performance.now(), n = Math.round(W * l.s), pic = between(h, w, n, cellAt(l, FROM[w]), cellAt(l, TO[w]), lay3(k, tip, (leans * LEANS) / DEG)); if (!pic) return null; const o = kept(l, key, n, pic); o.aside = as.aside; took(performance.now() - t); return o;
}
/** Keeps what the card has just made, n x n px. */
function kept(l, v, n, pic) {
  let on = null; while (line.length && bytes + n * n * 4 > MADE_MOST) { const o = line.shift(); bytes -= o.pic.width * o.pic.width * 4; o.l.made[o.v] = null; if (o.pic.width === n) on = o.pic; }
  if (!on) on = sheet(n, n); on.aside = 0; const g = on.getContext('2d'); g.clearRect(0, 0, n, n); g.drawImage(pic, 0, 0, n, n, 0, 0, n, n); line.push({ l, v, pic: on }); bytes += n * n * 4;
  return (l.made[v] = on);
}
/** The view v at the kept size l: made from its neighbours once, and then there. */
function smallView(h, l, v) {
  if (l.made[v]) return l.made[v];
  if (!card || !h.ways) return null;
  if (!room()) return nextTo(l, v);
  const n = Math.round(W * l.s), pic = between(h, v, n, cellAt(l, FROM[v]), cellAt(l, TO[v])); return pic ? kept(l, v, n, pic) : null;
}
// what the head that is being printed is taken from: a picture, its px to a unit, and where the cell begins on it (units)
let from = null, size = 1, offX = 0, offY = 0, since = 0;
const take = (pic, s, x, y) => { from = pic; size = s; offX = x; offY = y; since = 0; };
/** Takes the view v from his large sheet at k device pixels to a unit; false while there is nothing of it. */
function takeLarge(h, v, k) {
  if (!h.big && !h.mid && nearRoom()) sharpHead(h.person);
  const b = h.big; if (b) b.seen = performance.now(); if (!b || !b.src) return false;
  const most = highOf(b) / CELL, s = Math.min(most, Math.max(b.want, LEVELS.find((l) => l >= k) || most)), i = FROM[v], o = TO[v];
  let A = null, B = null; const deep = isDeep(h), can = !!h.act && h.act.ready && moving(h), face = moves && can; if (can) { largeActs(h, BLINK, s); for (const q of shown) if (q) { if (q.e === JOY) { ahead2(b, ROUND + q.k, s); if (!q.over) ahead2(b, ROUND + q.k + 1, s); } else largeActs(h, q.e, s); } }
  if ((PART[v] || deep || face) && card && h.ways) {
    const beside = (n) => (i >= ROUND ? Math.max(ROUND, Math.min(CELLS - 1, n)) : (n + ROUND) % ROUND);
    // (when nothing of the calm face is left, he cheers, its large views are not needed: what is there does)
    const less = h.sizes[h.sizes.length - 1], full = face && (shown[0] ? shown[0].s[1] : 0) + (shown[1] ? shown[1].s[1] : 0) > 0.93; let most = null;
    if (full) { A = b.cells.get(i) || null; B = b.cells.get(o) || null; } else { for (const n of [beside(o + 1), beside(i - 1)]) ahead2(b, n, s); A = largeCell(b, i, s); B = o === i ? A : largeCell(b, o, s); }
    for (const c of [A, B]) if (c && (!most || c.s > most)) most = c.s;
    if (face) for (const q of shown) if (q) { placed(h, q, less, b); for (const c of [q.a, q.b]) if (c.s && (!most || c.s > most)) most = c.s; }
    // (one of them is still to be made: for this one picture its place is taken by the largest of the kept ones. They need not be of one size)
    if (most) { const t = performance.now(), pic = between(h, v, Math.round(W * most), A || cellAt(less, i), B || cellAt(less, o), deep ? lay3(FINELY.length - 1, tip, lean) : null, face ? acting(h, v) : null); if (pic) { take(pic, most, deep ? as.aside : 0, 0); if (deep) since = t; return true; } }
    return false;
  }
  A = B = largeCell(b, nearest(v), s);
  const l = PART[v] < 0.5 ? A || B : B || A; if (l) take(l.pic, l.s, 0, 0); return !!l;
}
/** Chooses it for k device pixels to a unit of the sheet: never shrunk to less than half and, when his large sheet is here, not blown up. */
function choose(h, v, k, calm = false) {
  let l = h.sizes[levelOf(k)] || frontOf(h, v); if (!l) { if (takeLarge(h, v, k)) return; l = h.sizes[h.sizes.length - 1]; }
  if (moves && !calm && faceView(h, l, v)) return;
  const p = isDeep(h) ? deepView(h, l, v) : PART[v] ? smallView(h, l, v) : null; if (p) { take(p, l.s, p.aside || 0, 0); return; }
  const i = nearest(v); if (l === h.mid) take(l.cells[i].pic, l.s, 0, 0); else take(l.pic, l.s, colOf(i) * W, rowOf(i) * W);
}

/* ------------------------------------------------------------------ the head on its neck */

/** How far the middle of the head is from the root of the neck, in parts of the way from the chest to the drawn head; that way, stretched (m of his body). */
const NECK_LEN = 0.265, OUTWARD = ((END - 2 - MIDDLE) * HEAD_H) / TALL / (NECK_LEN * 0.92);
// where the head of the man that is being printed lies (one man at a time)
let head = null, view = 0, edge = null, tip = 0, lean = 0, leans = 0, sway = 0, ca = 1, sa = 0, q = 1, mx = 0, my = 0, foot = END, bare = END, near = 1;
// Same pivot as the printed head, also available before painting for the goal camera.
export function headFrame(j) {
  const dx = j.x[3] - j.x[1], dy = j.y[3] - j.y[1], roll = j.roll || 0;
  const x = j.x[1] + (dx * Math.cos(roll) - dy * Math.sin(roll)) * OUTWARD;
  const y = j.y[1] + (dy * Math.cos(roll) + dx * Math.sin(roll)) * OUTWARD;
  return { x, y, h: HEAD_H * j.u, side: (Math.abs(j.hx) > 0.05 ? j.hx : j.fx) < 0 ? -1 : 1, tilt: (j.lean || 0) / DEG };
}
/** Looks once where his head is: j his joints, h the head, px device pixels a metre of the pitch. */
export function aimHead(j, h, px) {
  const u = j.u, vx = (j.x[3] - j.x[1]) / u, vy = (j.y[3] - j.y[1]) / u, wide = Math.min(1, Math.abs(vx) / NECK_LEN), len = Math.hypot(vx, vy) / NECK_LEN;
  // the angle from the neck to the head. Whoever bends down towards us has a short neck on the picture that points nowhere: then his head stays upright
  const roll = j.roll || 0, a0 = Math.atan2(vx, -vy + 0.6 * NECK_LEN * (1 - wide)) + roll;
  // (a man who turns over, head down: his head goes round with him, figure.js upside())
  const t = j.turned || 0, a = t ? a0 + Math.atan2(Math.sin(j.lies - a0), Math.cos(j.lies - a0)) * t : a0;
  head = h; who = j;
  // (his face begins to move when he is seen for the first time, or else out of a calm moment: nobody changes before our eyes)
  const m = j.mien, acts = !!h.act && h.act.ready && !!m; if (!acts) j.acts = null; else if (j.acts !== h && (j.acts === undefined || (!j.glad && m[EFFORT] + m[SHOUT] + m[2] + m[JOY] < 0.15))) j.acts = h;
  view = viewOf(j, j.acts === h); ca = Math.cos(a); sa = Math.sin(a); const less = j.less || 1; q = (HEAD_H * u * less) / TALL; near = q * px;   // (less: seen from the grass his head is as large as a head is, pov-men.js)
  // (leaning sideways he turns about the root of his neck)
  const wx = roll ? vx * Math.cos(roll) - vy * Math.sin(roll) : vx, wy = roll ? vx * Math.sin(roll) + vy * Math.cos(roll) : vy;
  mx = j.x[1] + wx * u * OUTWARD * less; my = j.y[1] + wy * u * OUTWARD * less;
  // a short neck goes in behind the chin
  foot = CHIN + 3 + (END - CHIN - 3) * Math.max(0, Math.min(1, (len - 0.5) / 0.32));
  // up or down, in steps as fine as can be seen from here; the light stays where it is however he leans
  let n = levelOf(near); if (n < 0) n = SIZES.length;
  const chin = t ? j.pitch + (j.tips - j.pitch) * t : j.pitch, p = !chin || !h.solid || !card || !card.deep ? 0 : tilting() * (chin > 0 ? MOST_UP * Math.tanh((chin * DEG) / 24) : -MOST_DOWN * Math.tanh((-chin * DEG) / 22));
  tip = j.tip = p ? stepOf(p, j.tip, FINELY[n]) : 0;
  if (tip < 0) foot = Math.max(foot, Math.min(END, chinOf(view, tip) + 4));
  lean = a; j.lean = stepOf(a * DEG, j.lean, LEANS); leans = lighting ? ((Math.round(j.lean / LEANS) % 12) + 12) % 12 : 0;
  express(j, h); bare = foot; if (fall > 0) foot = Math.min(END, foot + fall);
  edge = edgeNow(j, tip ? turnOf(view, n) : view); if (moves) edge = edgeMoved(j, h, edge);
  sway = n > 2 && j.sway ? Math.max(-1, Math.min(1, j.sway)) * LOOSE : 0;
}
/** His edge now. So many new tilted ones are made in one picture; the others keep theirs until the next, as long as it is not further off than this (degrees). */
const RIMS_AT_ONCE = 5, RIM_OFF = 5; let rims = 0, rimAt = -1e9;
function edgeNow(j, v) {
  if (tip && j.rim && j.rimOf === head && !head.edges[edgeKey(v, tip)]) { const t = performance.now(); if (t - rimAt > PAUSE_MS) rims = 0; if (rims >= RIMS_AT_ONCE && rimOff(j, v) <= RIM_OFF) return j.rim; rims += 1; rimAt = t; }
  j.rimOf = head; j.rimV = v; j.rimTip = tip; return (j.rim = edgeOf(head, v, tip));
}
/** How far (degrees) the edge he has is from the one he needs. */
const rimOff = (j, v) => ((v >= GLAD) !== (j.rimV >= GLAD) ? 999 : Math.max(Math.abs(tip - j.rimTip), v >= GLAD ? Math.abs(v - j.rimV) : Math.abs(((v - j.rimV + 540) % 360) - 180)));
/** Loose hair: so far (units) its top is behind at most; it begins to move at this height, and bends a little on the way up. */
const LOOSE = 6, HANGS = [74, 44];
const lay = (c) => { c.save(); c.transform(ca * q, sa * q, -sa * q, ca * q, mx, my); };
/** A place [x, y] on the edge of his shirt: where that would be above his chin it goes down to just below it. */
export function underChin(p) { const v = (-sa * (p[0] - mx) + ca * (p[1] - my)) / q + MIDDLE, more = CHIN + 6 - v; if (more > 0) { p[0] -= sa * more * q; p[1] += ca * more * q; } }
/** Whether his neck is seen: then the edge of his shirt cuts it off (figure.js neckline). */
export const neckSeen = () => bare > CHIN + 14;
/** The head itself. */
export function headFace(c) {
  if (moves && !moving(head)) { plainFace(c); return; }
  choose(head, view, near); print(c);
  // (what a large one costs is known when it has been laid down)
  if (since) { tookBig(performance.now() - since); since = 0; }
}
/** For him who looks down from close by, after his collar has been drawn: his chin lies before it. */
export function headChin(c) {
  const a = degOf(view) / DEG, sy = Math.sin(a), cy = Math.cos(a); if (tip > -1 || near < CHIN_FROM || cy < 0.1 || !from) return;
  c.save(); lay(c); c.beginPath(); let first = 0, last = 0;
  for (let k = -8; k <= 8; k++) { const t = (k * Math.PI) / 16, f = 46 * Math.cos(t), s = 43 * Math.sin(t); tilted(AT, f * sy + s * cy, -NOD.jaw + NOD.falls * f - 1 + fall, f * cy - s * sy, sy, cy, tip / DEG); if (k === -8) { first = AT[0]; c.moveTo(AT[0], AT[1]); } else c.lineTo((last = AT[0]), AT[1]); }
  c.lineTo(last, 0); c.lineTo(first, 0); c.closePath(); c.restore(); c.clip(); print(c); c.restore();
}
/** From this size on (px to a unit) it is seen. */
const CHIN_FROM = 0.2;
/** Lays down the picture that was chosen. */
function print(c) {
  const s = size, e = edge, w = e.x1 - e.x0, h = PAD + foot - e.y0;
  lay(c);
  if (!sway) c.drawImage(from, (offX + e.x0) * s, (offY + e.y0) * s, w * s, h * s, e.x0 - AXIS - PAD, e.y0 - MIDDLE - PAD, w, h);
  else {
    // the upper part in two pieces, each pushed a little more than the one below it; they lie one unit over each other
    const lines = [e.y0 + h, PAD + HANGS[0], PAD + HANGS[1], e.y0], push = [0, sway * 0.3 / (HANGS[0] - HANGS[1]), sway * 0.7 / Math.max(20, PAD + HANGS[1] - e.y0)]; let moved = 0;
    for (let i = 0; i < 3; i++) {
      const low = lines[i], top = Math.min(low, lines[i + 1]), y = Math.min(e.y0 + h, low + (i ? 1 : 0)), t = low - MIDDLE - PAD; if (y - top < 0.5) continue;
      c.save(); c.transform(1, 0, -push[i], 1, moved + push[i] * t, 0); c.drawImage(from, (offX + e.x0) * s, (offY + top) * s, w * s, (y - top) * s, e.x0 - AXIS - PAD, top - MIDDLE - PAD, w, y - top); c.restore(); moved += push[i] * (low - top);
    }
  }
  c.restore();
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
