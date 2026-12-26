// view/between.js - the views of a head between the drawn ones (the user's "360방향", 2026-12-23): a sheet has a picture of him every 5 or 10
// degrees, and from two neighbours every single degree in between is made.
//
// It is no fading from one picture into the other, which shows two noses. For each pair the tool that draws the heads has measured how far every point
// of the head goes on the picture (faces/<ID>-ways, 16 x 16 points a cell): both pictures are pushed along that way to where their points are
// at this very degree, and only then laid over each other. At the drawn views themselves nothing is made: there the picture is what was drawn.
// The graphics card does it, and nothing is ever read back from it: that held a match up for half a second a head.
//
// The ways say more than that (the user's "기존의 360사용하는데 3D처럼 보이게", 2026-12-24): when a head turns a little, a point goes the further the nearer it
// is to us. So they are how deep every point of the picture lies, front and, from the view of the other side, back: a solid (solidFrom). With it the
// same picture is seen tilted up or down, as that solid would be seen, and gets the light of the place: a lit side and a shaded one that stay where they are when he turns.

/** Calm: 54 views once round to the right, every 5 degrees while the face is seen (to 90 on both sides), every 10 behind. In joy: 17, from 80 left to 80 right. */
export const ROUND = 54, JOY_TO = 80, CELLS = ROUND + (2 * JOY_TO) / 10 + 1;
/** A view is one number: 0 to 359 = degrees to the right, calm; from GLAD on: in joy, GLAD + JOY_TO = to us. */
export const GLAD = 360, VIEWS = GLAD + 2 * JOY_TO + 1;

/** For every view the two cells it lies between, and how far on (0 .. 1) from the first to the second. 0 = the first as it was drawn. */
export const FROM = new Uint8Array(VIEWS), TO = new Uint8Array(VIEWS), PART = new Float32Array(VIEWS);
for (let v = 0; v < VIEWS; v++) {
  const back = v >= 90 && v < 270, step = v >= GLAD || back ? 10 : 5, on = v >= GLAD ? v - GLAD : back ? v - 90 : v >= 270 ? v - 270 : v;
  const i = (v >= GLAD ? ROUND : back ? 18 : v >= 270 ? 36 : 0) + Math.floor(on / step);
  FROM[v] = i; PART[v] = (on % step) / step; TO[v] = PART[v] ? (i === ROUND - 1 ? 0 : i + 1) : i;
}
/** The drawn view nearest to v. */
export const nearest = (v) => (PART[v] < 0.5 ? FROM[v] : TO[v]);

/** Points of a way along a cell, and rays from the middle of a head to its edge. */
export const POINTS = 16, RAYS = 56;
/** How far the edge of each head is from its middle (units), from the pixels (r g b a ...) of the picture of his ways, `cols` cells in a row. */
export const edgesFrom = (d, cols) => Array.from({ length: CELLS }, (_, i) => Array.from({ length: RAYS }, (_2, k) =>
  d[((Math.floor(i / cols) * POINTS + Math.floor(k / POINTS)) * cols * POINTS + (i % cols) * POINTS + (k % POINTS)) * 4 + 2] / 2));

/** A cell in units: how wide, where the axis of the neck and the middle of the head are on it (heads.js says the rest). */
export const CELL = 192, AXIS = 96, MIDDLE = 87;

/* ------------------------------------------------------------------ how deep the pictures are */

/** Points of the solid along a cell. */
export const FINE = 32;
/** The degrees of the drawn views, and which one is seen from behind when cell i is seen from the front (in joy the back of his head is the calm one). */
const DEGS = Array.from({ length: CELLS }, (_, i) => (i < 18 ? i * 5 : i < 36 ? 90 + (i - 18) * 10 : i < ROUND ? 270 + (i - 36) * 5 : ((i - ROUND) * 10 - JOY_TO + 360) % 360));
const BACK = DEGS.map((d) => { const o = (d + 180) % 360; let k = 0; for (let i = 1; i < ROUND; i++) if (Math.abs(DEGS[i] - o) < Math.abs(DEGS[k] - o)) k = i; return k; });
/** Where each point of the solid is, in units from the middle: how far, and on which ray (with parts). */
const OUTW = new Float32Array(FINE * FINE), RAY = new Float32Array(FINE * FINE);
for (let y = 0; y < FINE; y++) for (let x = 0; x < FINE; x++) { const X = ((x + 0.5) * CELL) / FINE - AXIS, Y = ((y + 0.5) * CELL) / FINE - MIDDLE; OUTW[y * FINE + x] = Math.hypot(X, Y); RAY[y * FINE + x] = ((Math.atan2(Y, X) / (2 * Math.PI) + 1) % 1) * RAYS; }
/** From here on (parts of the way to the edge) the ways are not believed: the ground beside him is in them. The solid is rounded off to the edge. */
const SURE = 0.76, ROUND_OFF = Math.sqrt(1 - SURE * SURE);
/**
 * The solid of a head from the pixels of the picture of his ways and his edges (edgesFrom): a job for each row of cells and step, `out` is whole after the last.
 * out = { data, wide, high, cols }: r, a = how far a point is in front of the axis (units + 128, whole and rest), g = the same for the other side of
 * the head behind it, b = how far out it is, 0.5 = on the edge.
 */
export function solidFrom(d, cols, far) {
  const wide = cols * FINE, rows = Math.ceil(CELLS / cols), out = { data: new Uint8Array(wide * rows * FINE * 4), wide, high: rows * FINE, cols, whole: false }, P2 = POINTS * POINTS;
  // the depth at the points of the ways: what lies z in front of the axis goes 2 z sin(half the step) to the right from one view to the next
  const z = new Float32Array(CELLS * P2), one = (i, k) => (d[((Math.floor(i / cols) * POINTS + Math.floor(k / POINTS)) * cols * POINTS + (i % cols) * POINTS + (k % POINTS)) * 4] - 128) / 7 / (2 * Math.sin((((i >= ROUND || (i >= 18 && i < 36)) ? 10 : 5) * Math.PI) / 360));
  const first = (r) => { const l = [];
    for (let i = r * cols; i < Math.min(CELLS, (r + 1) * cols); i++) {
      // (the view lies between two steps; where they are small two more, or the whole numbers of the ways would be seen)
      const joy = i >= ROUND, at = (n) => (joy ? Math.max(ROUND, Math.min(CELLS - 2, n)) : (n + ROUND) % ROUND), wide5 = !joy && (i < 18 || i >= 36);
      l[0] = at(i - 1); l[1] = at(i); l[2] = at(i - 2); l[3] = at(i + 1); const w = wide5 ? [0.32, 0.32, 0.18, 0.18] : [0.5, 0.5, 0, 0], raw = new Float32Array(P2), even = new Float32Array(P2);
      for (let k = 0; k < P2; k++) { let v = 0; for (let q = 0; q < 4; q++) if (w[q]) v += w[q] * one(l[q], k); raw[k] = v; }
      for (let y = 0; y < POINTS; y++) for (let x = 0; x < POINTS; x++) { let v = 0, n = 0; for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const Y = y + b, X = x + a; if (X < 0 || Y < 0 || X >= POINTS || Y >= POINTS) continue; const g = (a ? 1 : 2.4) * (b ? 1 : 2.4); v += g * raw[Y * POINTS + X]; n += g; } even[y * POINTS + x] = v / n; }
      // (evened out, a face is too much of a ball, and tilted it would smile or frown: across, it keeps its breadth, brows and mouth most, the nose less)
      for (let k = 0; k < P2; k++) { const x = k % POINTS, y = (k - x) / POINTS, at2 = (n) => (n < 0 || n >= POINTS ? -99 : even[k - x + n]), m = Math.max(even[k], at2(x - 1), at2(x + 1)), m2 = Math.max(m, at2(x - 2), at2(x + 2)); z[i * P2 + k] = even[k] + (m - even[k]) * 0.55 + (m2 - m) * (y === 8 || y === 9 ? 0.4 : 0.8); }
    } };
  /** The depth of cell i at x, y (units from the middle). */
  const deep = (i, x, y) => { const u = Math.max(0, Math.min(POINTS - 1.001, ((x + AXIS) * POINTS) / CELL - 0.5)), v = Math.max(0, Math.min(POINTS - 1.001, ((y + MIDDLE) * POINTS) / CELL - 0.5)), a = u | 0, b = v | 0, p = u - a, q = v - b, o = i * P2 + b * POINTS + a; return (z[o] * (1 - p) + z[o + 1] * p) * (1 - q) + (z[o + POINTS] * (1 - p) + z[o + POINTS + 1] * p) * q; };
  const row = (r) => { const F = new Float32Array(RAYS + 1), B = new Float32Array(RAYS + 1);
    for (let i = r * cols; i < Math.min(CELLS, (r + 1) * cols); i++) {
      const e = far[i], o = BACK[i];
      for (let k = 0; k <= RAYS; k++) { const w = ((k % RAYS) * 2 * Math.PI) / RAYS, m = e[k % RAYS] * SURE, x = m * Math.cos(w), y = m * Math.sin(w); F[k] = deep(i, x, y); B[k] = Math.min(F[k] - 6, -deep(o, -x, y)); }
      // (one ray that is wrong would be a horn on the tilted head)
      for (const l of [F, B]) for (let n = 0; n < 2; n++) { let was = l[RAYS - 1]; const one0 = l[0]; for (let k = 0; k < RAYS; k++) { const v = (was + 2 * l[k] + (k < RAYS - 1 ? l[k + 1] : one0)) / 4; was = l[k]; l[k] = v; } l[RAYS] = l[0]; }
      for (let y = 0; y < FINE; y++) for (let x = 0; x < FINE; x++) {
        const n = y * FINE + x, k = RAY[n] | 0, p = RAY[n] - k, edge = e[k % RAYS] * (1 - p) + e[(k + 1) % RAYS] * p, s = OUTW[n] / Math.max(20, edge); let f, b;
        if (s < SURE) { const X = ((x + 0.5) * CELL) / FINE - AXIS, Y = ((y + 0.5) * CELL) / FINE - MIDDLE; f = deep(i, X, Y); b = Math.min(f - 6, -deep(o, -X, Y)); }
        else { const F1 = F[k] * (1 - p) + F[k + 1] * p, B1 = B[k] * (1 - p) + B[k + 1] * p, m = (F1 + B1) / 2, g = Math.sqrt(Math.max(0, 1 - s * s)) / ROUND_OFF; f = m + (F1 - m) * g; b = m + (B1 - m) * g; }
        const t = ((r * FINE + y) * wide + (i % cols) * FINE + x) * 4, v = Math.max(0, Math.min(254.99, f + 128)); out.data[t] = v | 0; out.data[t + 3] = Math.round((v - (v | 0)) * 255); out.data[t + 1] = Math.max(0, Math.min(255, Math.round(b + 128))); out.data[t + 2] = Math.min(255, Math.round(s * 127.5));
      }
    } };
  return { out, jobs: [...Array.from({ length: rows }, (_, r) => () => first(r)), ...Array.from({ length: rows }, (_, r) => () => { row(r); if (r === rows - 1) out.whole = true; })] };
}

/**
 * How a head nods: about a point low in the neck (units before the axis, above the middle), so that it goes forward when he looks down and back when he looks up.
 * All that is above the line of his jaw (its height at the axis, and how much it falls to the front) tilts, and below it less and less over so many units:
 * the neck bends, and its root stays where it is.
 */
export const NOD = Object.freeze({ before: -12, above: -70, jaw: -62, falls: 0.24, soft: 40 });
/** Where the point (x to the right, y down, z towards us, units from the middle) of a head seen from `yaw` lies when it is tilted: writes x, y, z into o. */
export function tilted(o, x, y, z, sy, cy, pitch) {
  const f = x * sy + z * cy, side = x * cy - z * sy, d = -y - NOD.jaw + NOD.falls * f, q = Math.max(0, Math.min(1, 1 + d / NOD.soft)), a = pitch * q * q * (3 - 2 * q), c = Math.cos(a), s = Math.sin(a), F = f - NOD.before, U = -y - NOD.above;
  const f1 = F * c - U * s + NOD.before; o[0] = f1 * sy + side * cy; o[1] = -(U * c + F * s + NOD.above); o[2] = f1 * cy - side * sy; return o;
}

/**
 * What counts as neither lit nor shaded in each cell: the mean of the light on his skin (so its tone stays what it is, whichever way he looks). px = the
 * sheet, POINTS px a cell (r g b a ...), solid = solidFrom's.
 */
export function neutral(px, solid) {
  const cols = solid.cols, d = solid.data, o = new Float32Array(CELLS), q = FINE / POINTS, dep = (i, x, y) => { const c = ((Math.floor(i / cols) * FINE + Math.max(0, Math.min(FINE - 1, y))) * solid.wide + (i % cols) * FINE + Math.max(0, Math.min(FINE - 1, x))) * 4; return d[c] + d[c + 3] / 255; }, e = (2 * CELL) / FINE;
  for (let i = 0; i < CELLS; i++) { let v = 0, n = 0;
    for (let y = 0; y < POINTS; y++) for (let x = 0; x < POINTS; x++) {
      const t = ((Math.floor(i / cols) * POINTS + y) * cols * POINTS + (i % cols) * POINTS + x) * 4; if (px[t + 3] < 200 || 0.3 * px[t] + 0.59 * px[t + 1] + 0.11 * px[t + 2] < 85 || px[t] < px[t + 2] * 1.15) continue;
      const X = x * q + (q >> 1), Y = y * q + (q >> 1), a = dep(i, X - 1, Y) - dep(i, X + 1, Y), b = dep(i, X, Y + 1) - dep(i, X, Y - 1), l = (a * LIGHT[0] + b * LIGHT[1] + e * LIGHT[2]) / Math.hypot(a, b, e), m = Math.max(0, Math.min(1, (l + 0.35) / 1.35)); v += m * m * (3 - 2 * m); n += 1;
    }
    o[i] = n > 6 ? v / n : 0.6; }
  return o;
}

/** To the light: right, up, towards us. The one of the whole game: the shadows on the grass (pen.js SUN) fall away from it. */
export const LIGHT = Object.freeze([0.6, 0.62, 0.5]);

/* ------------------------------------------------------------------ what a face does */

/** An `act` sheet: four expressions (faces-act.js), each in the 17 views of the joy, so 68 cells. */
export const ACT_VIEWS = (2 * JOY_TO) / 10 + 1, ACT_CELLS = 4 * ACT_VIEWS;
/**
 * All that is known of how the points of a face go, on one picture: { data, wide, high, P, rows }. ways, actWays = the pixels of the pictures `ways` and `actWays`, side
 * by side at the top; move = those of `actMove`, P points a cell and `rows` rows of cells, below them.
 */
export function fieldsFrom(ways, actWays, move, cols, P, rows) {
  const w0 = cols * POINTS, h0 = Math.ceil(CELLS / cols) * POINTS, w1 = cols * P, h1 = rows * P, wide = Math.max(2 * w0, w1), high = h0 + h1, data = new Uint8Array(wide * high * 4).fill(128);
  const lay = (d, w, h, x, y) => { for (let r = 0; r < h; r++) data.set(d.subarray(r * w * 4, (r + 1) * w * 4), ((y + r) * wide + x) * 4); };
  lay(ways, w0, h0, 0, 0); lay(actWays, w0, h0, w0, 0); lay(move, w1, h1, 0, h0); return { data, wide, high, P, rows };
}

/* ------------------------------------------------------------------ on the graphics card */

const VERTEX = 'attribute vec2 p; varying highp vec2 at; void main() { at = vec2(p.x, 1.0 - p.y); gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }';
// at = where in the cell (0 .. 1). a, b = where the two cells begin on their pictures and how large they are there; w = the square of the ways, which are read
// between the middles of its outermost points; room = the empty edge round a cell and the cell in it, in parts of both together; go = in the same parts
const PIXEL = `precision highp float; varying highp vec2 at; uniform sampler2D A, B, ways; uniform vec4 a, b, w; uniform vec2 room; uniform float t;
vec4 from(sampler2D s, vec4 c, vec2 q) { return q.x < 0.0 || q.y < 0.0 || q.x > 1.0 || q.y > 1.0 ? vec4(0.0) : texture2D(s, c.xy + q * c.zw); }
void main() {
  vec2 go = (texture2D(ways, w.xy + clamp((at - room.x) / room.y, 0.5 / 16.0, 15.5 / 16.0) * w.zw).rg * 255.0 - 128.0) / 7.0 / 192.0 * room.y;
  gl_FragColor = from(A, a, at - go * t) * (1.0 - t) + from(B, b, at + go * (1.0 - t)) * t;
}`;
// The same view as a solid in the light. All in units from the middle of the head: x to the right, y up, z towards us. sa, sb = the cells of the solid; yaw = sin, cos of
// the view; tip = sin, cos of the tilt and itself; light = to the light, seen from the picture; power = how much of it, how much edge light, how dark the thrown shade is
const f1 = (v) => (Number.isInteger(v) ? `${v}.0` : `${v}`);
const DEEP = `precision highp float; varying highp vec2 at; uniform sampler2D A, B, ways, solid; uniform vec4 a, b, w, sa, sb; uniform vec2 room, yaw; uniform float t, tip, aside; uniform vec3 light; uniform vec4 power;
const vec2 MID = vec2(${f1(AXIS)}, ${f1(MIDDLE)}); const float CELL = ${f1(CELL)};
vec4 from(sampler2D s, vec4 c, vec2 q) { return q.x < 0.0 || q.y < 0.0 || q.x > 1.0 || q.y > 1.0 ? vec4(0.0) : texture2D(s, c.xy + q * c.zw); }
vec4 color(vec2 p) {
  vec2 q = (vec2(p.x, -p.y) + MID) / CELL, o = room.x + q * room.y;
  vec2 go = (texture2D(ways, w.xy + clamp(q, 0.5 / 16.0, 15.5 / 16.0) * w.zw).rg * 255.0 - 128.0) / 7.0 / 192.0 * room.y;
  return from(A, a, o - go * t) * (1.0 - t) + from(B, b, o + go * (1.0 - t)) * t;
}
// front, back, how far out (1 = the edge)
vec3 body(vec2 p) {
  vec2 q = clamp((vec2(p.x, -p.y) + MID) / CELL, 0.5 / ${f1(FINE)}, 1.0 - 0.5 / ${f1(FINE)}); vec4 v = mix(texture2D(solid, sa.xy + q * sa.zw), texture2D(solid, sb.xy + q * sb.zw), t);
  // (outside the cell it goes on as at its border, further and further out)
  return vec3(v.r * 255.0 + v.a - 128.0, v.g * 255.0 - 128.0, v.b * 2.0 * max(1.0, length(p) / max(length(q * CELL - MID), 1.0)));
}
float under; float turn;
// the point of the level head that the tilted one has at p; under = how far above the line of the jaw, turn = how much of the tilt it has
vec3 level(vec3 p) {
  float f = p.x * yaw.x + p.z * yaw.y - ${f1(NOD.before)}, s = p.x * yaw.y - p.z * yaw.x, u = p.y - ${f1(NOD.above)}, c = cos(tip), n = sin(tip);
  under = u * c - f * n + ${f1(NOD.above)} - ${f1(NOD.jaw)} + ${f1(NOD.falls)} * (f * c + u * n + ${f1(NOD.before)});
  turn = tip * smoothstep(-${f1(NOD.soft)}, 0.0, under); c = cos(turn); n = sin(turn);
  float g = f * c + u * n + ${f1(NOD.before)}; return vec3(g * yaw.x + s * yaw.y, u * c - f * n + ${f1(NOD.above)}, g * yaw.y - s * yaw.x);
}
// how far outside the solid
float off(vec3 p) { vec3 b = body(p.xy); return max(max(p.z - b.x, b.y - p.z), (b.z - 1.0) * length(p.xy) / max(b.z, 0.2)); }
float light1(vec3 c) { return dot(c, vec3(0.3, 0.59, 0.11)); }
// The colour of the top of him at q, a point of the level head: up = how much of it is new to us. Past his level edge there is no picture. There the hair beside it goes on
// over the crown, laid back on itself and a little aside, as large as it is; far = how far round he is there (rad, 1.57 = the level edge)
vec4 crown(vec3 q, vec4 c, float up) {
  vec3 v = vec3(q.xy, q.z + 8.0 * yaw.y), b = body(q.xy); float r = length(v.xy), l = length(v), far = atan(r, v.z), e = max(0.0, far - 1.0973);
  // (it begins where his hair grows thin before the edge, and is taken from where it is thick: else there was air between his hair and his crown, and that stood round him like a drawn line)
  float in1 = max(smoothstep(0.0, 0.14, e), smoothstep(0.84, 0.95, b.z));
  if (in1 > 0.0 && r > 1.0) {
    vec2 d = v.xy / r; float to = min(min(r, l * 0.89), 0.88 * r / max(b.z, 0.2)); vec4 near = color(d * mix(r, to, up)); near /= max(near.a, 0.2);
    float a = e * 0.3; vec2 g = vec2(d.x * cos(a) - d.y * sin(a), d.x * sin(a) + d.y * cos(a)); vec4 m = color(g * l * (0.89 - 0.5 * min(e, 0.9)));
    // (its strands are taken from there and not its colour: whose hair is short has his brow there)
    near.rgb *= mix(1.0, clamp(light1(m.rgb) / max(light1(near.rgb), 0.02), 0.45, 1.3), smoothstep(0.0, 0.12, e)); c = mix(c, near, up * in1);
  }
  // where the hair meets his edge there is skin, and none behind it: his temple is hair. It is looked for further up along the edge
  float side = max(smoothstep(0.88, 0.97, b.z), smoothstep(2.0, -4.0, q.z - (b.x + b.y) * 0.5)) * smoothstep(12.0, 30.0, q.y) * smoothstep(0.02, 0.2, abs(tip)) * smoothstep(0.17, 0.26, light1(c.rgb) / max(c.a, 0.05));
  if (side > 0.0 && r > 1.0) {
    vec2 d = v.xy / r; float n = d.x > 0.0 ? 1.0 : -1.0, had = 0.0, skin = max(light1(c.rgb) / max(c.a, 0.05), 0.1); vec4 o = vec4(0.0);
    for (int i = 1; i <= 7; i++) { float a = n * float(i) * 0.11; vec4 h = color(vec2(d.x * cos(a) - d.y * sin(a), d.x * sin(a) + d.y * cos(a)) * min(r, l * 0.89) * 0.97); float g = smoothstep(0.55, 0.35, light1(h.rgb) / skin) * step(0.97, h.a) * max(0.0, 1.0 - had / 2.0); o += h * g; had += g; }
    if (had > 0.0) c = mix(c, o / had, side * min(1.0, had));
  }
  return c;
}
// He ends all round as he does on the level picture: as thick as his hair is there as far from the edge as this point is from the edge of the tilted head (deep = how far outside, was = how thick he was there before his crown came)
vec4 rim(vec4 c, float was, vec3 q, float deep, float up) {
  if (up <= 0.0) return c;
  float r = max(length(q.xy), 1.0); return c / max(c.a, 0.1) * mix(was, color(q.xy / r * (r / max(body(q.xy).z, 0.2) + deep)).a, up);
}
void main() {
  vec2 p = ((at - room.x) / room.y) * CELL - MID; p = vec2(p.x - aside, -p.y); vec3 q; vec4 c; float back = 0.0;
  if (tip == 0.0) { q = level(vec3(p, body(p).x)); c = color(p); }
  else {
    if (length(p) > 132.0) { gl_FragColor = vec4(0.0); return; }
    float z = 104.0, was = 104.0, best = 1e3, zb = 0.0; bool hit = false;
    float zz = z; for (int i = 0; i < 18; i++) { float o = off(level(vec3(p, zz))); if (o < best) { best = o; zb = zz; } if (!hit) { if (o < 0.0) hit = true; else was = zz; z = zz; } zz -= 11.5; }
    // (a thin edge lies between two of these steps: looked for between them, or single points of it are left standing in the air round his hair)
    if (best < 14.0 && best > -18.0) { float h = 5.75; for (int i = 0; i < 6; i++) { float o1 = off(level(vec3(p, zb + h))), o2 = off(level(vec3(p, zb - h))); if (o1 < best && o1 <= o2) { best = o1; zb += h; } else if (o2 < best) { best = o2; zb -= h; } h *= 0.5; } if (!hit && best < 0.0) { hit = true; z = zb; was = zb + 11.5; } }
    if (hit) { for (int i = 0; i < 6; i++) { float m = (was + z) * 0.5; if (off(level(vec3(p, m))) < 0.0) z = m; else was = m; } q = level(vec3(p, z));
      vec3 bs = body(q.xy); float s = bs.z, up = smoothstep(0.02, 0.1, abs(tip)) * smoothstep(0.15, 0.5, q.y / max(length(q.xy), 1.0));
      // (what comes round from behind his edge goes on outwards, thinner and thinner as the loose hair does: taken from the front it was a dark line round the hair, with air between)
      float behind = smoothstep(1.0, -1.0, q.z - (bs.x + bs.y) * 0.5) * (1.0 - up) * smoothstep(0.8, 0.92, s) * smoothstep(-6.0, 10.0, q.y);
      c = color(q.xy * mix(1.0, (2.0 - s) / max(s, 0.5), behind)); c = rim(crown(q, c, up), c.a, q, best, up);
      // (at the back of his neck the folds of the picture are evened out across)
      up = step(yaw.y, -0.5) * smoothstep(-26.0, -16.0, under) * smoothstep(8.0, -2.0, under) * smoothstep(0.02, 0.2, abs(tip)) * smoothstep(30.0, 20.0, abs(q.x)); if (up > 0.0) { vec4 o = c; for (int i = 1; i <= 3; i++) { vec2 w = vec2(float(i) * 3.4, 0.0); o += color(q.xy - w) + color(q.xy + w); } c = mix(c, o / 7.0, up * 0.85); }
      // (and under the jaw the skin goes on where on the level picture there was nothing between chin and neck)
      float f = dot(q.xz, yaw), low = smoothstep(-40.0, 6.0, under), gap = smoothstep(6.0, 16.0, f) * smoothstep(0.34, 0.5, abs(yaw.x)) * smoothstep(16.0, 4.0, under) * smoothstep(0.02, 0.2, abs(tip)) * smoothstep(1.0, 0.95, s);
      if (gap > 0.0) {
        // from before him back into the neck: what lies behind the bright edge of the neck is his throat, and goes on to the front; the edge itself goes under in it.
        // (The same few points for a whole row, or there would be stripes)
        float n = sign(q.x), had = 0.0, none = 0.0, k1 = 0.0, k2 = 0.0, k3 = 0.0; vec4 o = vec4(0.0);
        for (int i = 0; i < 16; i++) { vec4 h = color(vec2(n * (46.0 - 4.0 * float(i)), q.y)); float k = smoothstep(0.10, 0.2, light1(h.rgb)) * smoothstep(0.8, 0.97, h.a), g = k * k1 * k2 * k3 * max(0.0, 1.0 - had / 4.0); o += h * g; had += g; k3 = k2; k2 = k1; k1 = k; }
        for (int i = 0; i < 6; i++) { vec4 h = color(q.xy + vec2(n * float(i) * 2.4, 0.0)); none += (1.0 - smoothstep(0.10, 0.2, light1(h.rgb)) * smoothstep(0.8, 0.97, h.a)) / 5.0; }
        if (had > 0.05) c = mix(c, vec4(o.rgb / had * 0.95, 1.0), gap * min(1.0, had) * mix(min(1.0, none) * smoothstep(2.0, -6.0, under), 1.0, smoothstep(0.97, 0.6, min(c.a, light1(c.rgb) * 6.0))));
        c *= 1.0 - gap * smoothstep(-1.5, 1.5, f - mix(36.0, 80.0, low));
      } }
    // (past the edge: what the picture has as far past its own edge, the loose hair and the seam)
    else { q = level(vec3(p, zb)); float r = length(q.xy); vec3 b = body(q.xy); vec3 on = q; if (b.z < 1.0) q.xy *= (r / max(b.z, 0.2) + best) / max(r, 1.0); c = color(q.xy);
      float up = smoothstep(0.02, 0.1, abs(tip)) * smoothstep(0.15, 0.5, q.y / max(r, 1.0)) * smoothstep(3.0, 0.0, best); c = rim(crown(on, c, up), c.a, on, best, up); }
    vec3 b = body(q.xy); back = step(q.z, (b.x + b.y) * 0.5);
  }
  if (c.a < 0.004) { gl_FragColor = vec4(0.0); return; }
  if (power.x == 0.0) { gl_FragColor = c; return; }
  // which way the solid faces there, turned with it into the light of the place
  float e = 7.0; vec3 l = body(q.xy - vec2(e, 0.0)), r = body(q.xy + vec2(e, 0.0)), d = body(q.xy - vec2(0.0, e)), u = body(q.xy + vec2(0.0, e));
  vec3 n = back > 0.5 ? vec3(r.y - l.y, u.y - d.y, -2.0 * e) : vec3(l.x - r.x, d.x - u.x, 2.0 * e); n = normalize(n);
  float f = n.x * yaw.x + n.z * yaw.y, s = n.x * yaw.y - n.z * yaw.x, g = f * cos(turn) - n.y * sin(turn); n = vec3(g * yaw.x + s * yaw.y, n.y * cos(turn) + f * sin(turn), g * yaw.y - s * yaw.x);
  vec3 k = c.rgb / c.a; float hair = 1.0 - smoothstep(0.16, 0.34, light1(k)), lam = dot(n, light);
  float lit = smoothstep(-0.35, 1.0, lam);
  // hair throws its shade on the skin that lies behind it, away from the light
  vec2 to = normalize(light.xy); float over = 0.0;
  for (int i = 1; i <= 4; i++) { vec4 h = color(q.xy + to * float(i) * 4.0); over += h.a * (1.0 - smoothstep(0.10, 0.26, light1(h.rgb))) * 0.25; }
  // and the jaw on the neck
  float neck = smoothstep(3.0, -9.0, under) * (1.0 - 0.55 * smoothstep(-14.0, -50.0, under)) * (0.65 + 0.35 * yaw.y);
  float m = 1.0 + power.x * (lit - power.w) - (1.0 - hair) * power.z * (0.8 * over * over + neck);
  // (shade is warm on skin; and light never burns out: what is bright already gains less)
  k = m < 1.0 ? k * pow(vec3(max(m, 0.25)), vec3(0.88, 1.04, 1.12)) : 1.0 - pow(1.0 - min(k, 1.0), vec3(m));
  k += hair * power.y * (0.55 * smoothstep(0.35, 1.0, lam) + smoothstep(0.55, 0.05, n.z) * smoothstep(0.1, 0.8, lam)) * vec3(0.95, 1.0, 1.08) * smoothstep(0.03, 0.10, light1(k));
  gl_FragColor = vec4(min(k, 1.0) * c.a, c.a);
}`;
/**
 * His face between the calm one and up to three others (the user's "얼굴 애니메이션 퀄리티 높게", 2026-12-25). No fading of one mouth into another: for each expression the
 * tool has measured how far every point goes from the calm face to it (`actMove`). All of these ways together, each as far as the expression has a part, are where the
 * points of his face are now; each picture is pushed to there, and only then they are laid over each other. Where a point changes from one picture to the next (blue
 * of the ways) is a matter of its own: a lid comes down as an edge and not as a mist. The third is for the lids alone: it goes over whatever the rest does.
 * a?, b? = its two views on their pictures, v? = the way between them; m?, n? = its ways from the calm face at both; s? = how far from the first view to the second, its part,
 * and how late its picture comes in (s.x more than 2: only the first view, s.x - 10 ways v further round than it was drawn: heads.js BEYOND): a mouth that opens is a slit of the open one from the beginning, no closed one that goes grey.
 */
const FLAT_FACE = `precision highp float; varying highp vec2 at; uniform sampler2D A, B, ways; uniform vec4 a, b, w; uniform vec2 room; uniform float t;
vec4 from(sampler2D s, vec4 c, vec2 q) { return q.x < 0.0 || q.y < 0.0 || q.x > 1.0 || q.y > 1.0 ? vec4(0.0) : texture2D(s, c.xy + q * c.zw); }
uniform sampler2D C1, D1, C2, D2, C3, D3; uniform vec4 a1, b1, v1, m1, n1, a2, b2, v2, m2, n2, a3, b3, v3, m3, n3; uniform vec3 s1, s2, s3; uniform float fine;
vec4 at2(vec4 r, vec2 q, float n) { return texture2D(ways, r.xy + clamp(q, 0.5 / n, 1.0 - 0.5 / n) * r.zw); }
vec2 far2(vec4 v) { return (v.rg * 255.0 - 128.0) / 7.0 / 192.0; }
vec4 two(sampler2D A2, sampler2D B2, vec4 ra, vec4 rb, vec4 r, float k, vec2 q) { vec2 go = far2(at2(r, q, 16.0)); if (k > 2.0) return from(A2, ra, room.x + (q - go * (k - 10.0)) * room.y); return from(A2, ra, room.x + (q - go * k) * room.y) * (1.0 - k) + from(B2, rb, room.x + (q + go * (1.0 - k)) * room.y) * k; }
// the way of an expression at q, and when that point changes: read where the point is in the middle of its way
vec3 way2(vec4 m, vec4 n, vec4 r, vec3 s, vec2 q) { if (s.x > 2.0) { q -= far2(at2(r, q, 16.0)) * (s.x - 10.0); s.x = 0.0; } vec4 v = mix(at2(m, q, fine), at2(n, q, fine), s.x); v = mix(at2(m, q - far2(v) * (s.y - 0.5), fine), at2(n, q - far2(v) * (s.y - 0.5), fine), s.x); return vec3(far2(v), v.b * s.z); }
float turned(float part, float when) { return smoothstep(0.0, 1.0, (part - when * 0.55) / 0.45); }
vec4 face(vec2 q) {
  vec3 g1 = s1.y > 0.0 ? way2(m1, n1, v1, s1, q) : vec3(0.0), g2 = s2.y > 0.0 ? way2(m2, n2, v2, s2, q) : vec3(0.0), g3 = s3.y > 0.0 ? way2(m3, n3, v3, s3, q) : vec3(0.0);
  float eyes = smoothstep(0.375, 0.415, q.y) * smoothstep(0.56, 0.515, q.y); g3.xy *= eyes;
  vec2 p = q - g1.xy * s1.y - g2.xy * s2.y - g3.xy * s3.y; float k1 = s1.y > 0.0 ? turned(s1.y, g1.z) : 0.0, k2 = s2.y > 0.0 ? turned(s2.y, g2.z) : 0.0, k = max(1.0, k1 + k2); k1 /= k; k2 /= k;
  vec4 c = two(A, B, a, b, w, t, p) * (1.0 - k1 - k2);
  if (k1 > 0.0) c += two(C1, D1, a1, b1, v1, s1.x, p + g1.xy) * k1;
  if (k2 > 0.0) c += two(C2, D2, a2, b2, v2, s2.x, p + g2.xy) * k2;
  if (s3.y > 0.0) c = mix(c, two(C3, D3, a3, b3, v3, s3.x, p + g3.xy), turned(s3.y, g3.z) * eyes);
  return c;
}
void main() { gl_FragColor = face((at - room.x) / room.y); }`;
const FACE_NAMES = ['fine', 's1', 's2', 's3', ...['a', 'b', 'v', 'm', 'n'].flatMap((n) => [1, 2, 3].map((k) => n + k))], FACE_PICS = ['C1', 'D1', 'C2', 'D2', 'C3', 'D3'];
/** Ways on which nothing goes anywhere, and all of a picture. */
const NOWHERE = { data: new Uint8Array([128, 128, 128, 255]), wide: 1, high: 1 }, ALL = new Float32Array([0, 0, 1, 1]);
/** So many pictures stay on the card: the sheets of two teams, their ways and solids, their faces in motion, and the large views of one or two. */
const SLOTS = 100;
/**
 * Returns draw(n, a, b, ways, w, t, pad, cell) -> a canvas with the view in its upper left corner, n x n px, until the next call; null once the
 * card has gone. a, b = { pic, at }: a picture and [x, y, wide, high] of the cell on it (0 .. 1); w = the same on the picture `ways`. Null instead of all this without a card.
 * most = the largest n. as = the view as a solid in the light, or null for the picture as it is: { solid (solidFrom), sa, sb = the places of its two cells, sy, cy = sine
 * and cosine of the view, pitch, aside = how far to the right in the cell he is put (units), lx, ly, lz = to the light, power }; draw.deep = whether the card can do that;
 * draw.soft = there is no card but the processor does its work.
 * act = how his face moves, or null: { fields (fieldsFrom), w (the place of the way of a and b on it), parts [{ a, b ({ pic, at }), v, m, n (places on
 * the fields), s: [between the views, part, how late: 1 = as the ways say it] }]; the first two are expressions, the third the lids (null: not now) }; draw.faces() = whether the card can do that (not while it is still being got ready).
 */
export function onCard(most) {
  const cv = document.createElement('canvas'); cv.width = cv.height = most;
  const gl = cv.getContext('webgl', { alpha: true, antialias: false, depth: false, stencil: false }); if (!gl || typeof gl.createShader !== 'function') return null;
  const part = (kind, text) => { const s = gl.createShader(kind); gl.shaderSource(s, text); gl.compileShader(s); return s; };
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  const begun = (pixel) => { const prog = gl.createProgram(); gl.attachShader(prog, part(gl.VERTEX_SHADER, VERTEX)); gl.attachShader(prog, part(gl.FRAGMENT_SHADER, pixel)); gl.bindAttribLocation(prog, 0, 'p'); gl.linkProgram(prog); return prog; };
  /** One way of drawing: its uniforms by name. */
  const way = (pixel, names, pics, had = null) => {
    const prog = had || begun(pixel);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { console.warn('[heads]', gl.getProgramInfoLog(prog)); return null; }
    gl.useProgram(prog); const U = Object.fromEntries(names.map((n) => [n, gl.getUniformLocation(prog, n)])); pics.forEach((n, k) => gl.uniform1i(gl.getUniformLocation(prog, n), k)); return { prog, U };
  };
  const flat = way(PIXEL, ['a', 'b', 'w', 'room', 't'], ['A', 'B', 'ways']); if (!flat) return null;
  // (no solid on a card that cannot do it: then the heads are as flat as they came)
  const deep = way(DEEP, ['a', 'b', 'w', 'sa', 'sb', 'room', 't', 'yaw', 'tip', 'aside', 'light', 'power'], ['A', 'B', 'ways', 'solid']); let used = null;
  gl.disable(gl.BLEND); gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  const slots = [];
  const bind = (unit, src) => {
    gl.activeTexture(gl.TEXTURE0 + unit); if (src.tex) { gl.bindTexture(gl.TEXTURE_2D, src.tex); return; } const had = slots.findIndex((s) => s.src === src);
    if (had >= 0) { const s = slots.splice(had, 1)[0]; slots.push(s); gl.bindTexture(gl.TEXTURE_2D, s.tex); return; }
    const s = slots.length < SLOTS ? { tex: gl.createTexture() } : slots.shift(); s.src = src; slots.push(s); gl.bindTexture(gl.TEXTURE_2D, s.tex);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    if (src.data) { gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, src.wide, src.high, 0, gl.RGBA, gl.UNSIGNED_BYTE, src.data); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); return; }
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
  };
  // the faces: asked for once somebody has one, and made ready beside the match where the browser can (else the picture would stand still for it)
  const units = Number(gl.getParameter(gl.MAX_TEXTURE_IMAGE_UNITS)) || 16, enough = units >= 10, later = gl.getExtension('KHR_parallel_shader_compile'); let faces = null;
  const facesReady = () => {
    if (!enough || faces === false) return false; if (faces && faces.flat) return true;
    if (!faces) { faces = { prog: begun(FLAT_FACE), flat: null }; if (later) return false; }
    if (later && !gl.getProgramParameter(faces.prog, later.COMPLETION_STATUS_KHR)) return false;
    used = null; const f = way('', ['a', 'b', 'w', 'room', 't', ...FACE_NAMES], ['A', 'B', 'ways', 'solid', ...FACE_PICS], faces.prog); if (!f) { faces = false; return false; } faces.flat = f; return true;
  };
  /** A face in motion that is tilted besides: first it is drawn level, a little finer, on a picture that stays on the card, and that one is then tilted as any other. */
  const FINER = 1.35, side = Math.ceil(most * FINER), whole = { pic: null, at: new Float32Array(4) }; let level = null;
  const levelled = (n, a, b, w, t, pad, cell, act) => {
    if (!level) {
      level = { tex: gl.createTexture(), to: gl.createFramebuffer() }; gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, level.tex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, side, side, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
      gl.bindFramebuffer(gl.FRAMEBUFFER, level.to); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, level.tex, 0);
    }
    const m = Math.min(side, Math.ceil(n * FINER)); gl.bindFramebuffer(gl.FRAMEBUFFER, level.to); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); faced(a, b, w, t, pad, cell, act); gl.viewport(0, 0, m, m); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    whole.pic = level; whole.at.set([0, m / side, m / side, -m / side]); return whole;
  };
  /** All that the program of the faces has to know. */
  const faced = (a, b, w, t, pad, cell, act) => {
    const { prog, U } = faces.flat; if (used !== prog) gl.useProgram((used = prog)); gl.uniform1f(U.fine, act.fields.P);
    for (let k = 0; k < 3; k++) { const q = act.parts[k], i = k + 1; if (!q) { bind(4 + 2 * k, a.pic); bind(5 + 2 * k, a.pic); gl.uniform3f(U[`s${i}`], 0, 0, 0); continue; } bind(4 + 2 * k, q.a.pic); bind(5 + 2 * k, q.b.pic); gl.uniform4fv(U[`a${i}`], q.a.at); gl.uniform4fv(U[`b${i}`], q.b.at); gl.uniform4fv(U[`v${i}`], q.v); gl.uniform4fv(U[`m${i}`], q.m); gl.uniform4fv(U[`n${i}`], q.n); gl.uniform3f(U[`s${i}`], q.s[0], q.s[1], q.s[2]); }
    bind(0, a.pic); bind(1, b.pic); bind(2, act.fields); gl.uniform4fv(U.a, a.at); gl.uniform4fv(U.b, b.at); gl.uniform4fv(U.w, act.w); gl.uniform2f(U.room, pad / (cell + 2 * pad), cell / (cell + 2 * pad)); gl.uniform1f(U.t, t);
  };
  const draw = (n, a, b, ways, w, t, pad, cell, as = null, act = null) => {
    if (gl.isContextLost()) return null;
    const solid = !!(as && deep), { prog, U } = solid ? deep : flat;
    if (act && !solid) { faced(a, b, w, t, pad, cell, act); gl.viewport(0, most - n, n, n); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); return cv; }
    if (act) { a = b = levelled(n, a, b, w, t, pad, cell, act); ways = NOWHERE; w = ALL; }
    if (used !== prog) gl.useProgram((used = prog));
    if (solid) { bind(3, as.solid); gl.uniform4fv(U.sa, as.sa); gl.uniform4fv(U.sb, as.sb); gl.uniform2f(U.yaw, as.sy, as.cy); gl.uniform1f(U.tip, as.pitch); gl.uniform1f(U.aside, as.aside); gl.uniform3f(U.light, as.lx, as.ly, as.lz); gl.uniform4fv(U.power, as.power); }
    bind(0, a.pic); bind(1, b.pic); bind(2, ways); gl.viewport(0, most - n, n, n);
    gl.uniform4fv(U.a, a.at); gl.uniform4fv(U.b, b.at); gl.uniform4fv(U.w, w); gl.uniform2f(U.room, pad / (cell + 2 * pad), cell / (cell + 2 * pad)); gl.uniform1f(U.t, t); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    return cv;
  };
  draw.deep = !!deep; draw.faces = facesReady; draw.facesComing = () => enough && !!faces && !faces.flat; const info = gl.getExtension('WEBGL_debug_renderer_info'); draw.soft = !!info && /swiftshader|llvmpipe|softpipe|software|basic render/i.test(String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)));
  /** The pictures that are not needed any more leave the card. */
  draw.drop = (src) => { const i = slots.findIndex((s) => s.src === src); if (i >= 0) gl.deleteTexture(slots.splice(i, 1)[0].tex); };
  return draw;
}
