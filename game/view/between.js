// view/between.js - the views of a head between the drawn ones (the user's "360방향", 2026-12-23): a sheet has a picture of him every 5 or 10
// degrees, and from two neighbours every single degree in between is made.
//
// It is no fading from one picture into the other, which shows two noses. For each pair the tool that draws the heads has measured how far every point
// of the head goes on the picture (faces/<ID>-ways, 16 x 16 points a cell): both pictures are pushed along that way to where their points are
// at this very degree, and only then laid over each other. At the drawn views themselves nothing is made: there the picture is what was drawn.
// The graphics card does it, and nothing is ever read back from it: that held a match up for half a second a head.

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
/** So many pictures stay on the card: the sheets of two teams, their ways, and the large views of one or two. */
const SLOTS = 40;
/**
 * Returns draw(n, a, b, ways, w, t, pad, cell) -> a canvas with the view in its upper left corner, n x n px, until the next call; null once the
 * card has gone. a, b = { pic, at }: a picture and [x, y, wide, high] of the cell on it (0 .. 1); w = the same on the picture `ways`. Null instead of all this without a card.
 * most = the largest n.
 */
export function onCard(most) {
  const cv = document.createElement('canvas'); cv.width = cv.height = most;
  const gl = cv.getContext('webgl', { alpha: true, antialias: false, depth: false, stencil: false }); if (!gl || typeof gl.createShader !== 'function') return null;
  const part = (kind, text) => { const s = gl.createShader(kind); gl.shaderSource(s, text); gl.compileShader(s); return s; }, prog = gl.createProgram();
  gl.attachShader(prog, part(gl.VERTEX_SHADER, VERTEX)); gl.attachShader(prog, part(gl.FRAGMENT_SHADER, PIXEL)); gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;
  gl.useProgram(prog); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
  const P = gl.getAttribLocation(prog, 'p'); gl.enableVertexAttribArray(P); gl.vertexAttribPointer(P, 2, gl.FLOAT, false, 0, 0);
  const U = Object.fromEntries(['a', 'b', 'w', 'room', 't'].map((n) => [n, gl.getUniformLocation(prog, n)])); ['A', 'B', 'ways'].forEach((n, i) => gl.uniform1i(gl.getUniformLocation(prog, n), i));
  gl.disable(gl.BLEND); gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  const slots = [];
  const bind = (unit, src) => {
    gl.activeTexture(gl.TEXTURE0 + unit); const had = slots.findIndex((s) => s.src === src);
    if (had >= 0) { const s = slots.splice(had, 1)[0]; slots.push(s); gl.bindTexture(gl.TEXTURE_2D, s.tex); return; }
    const s = slots.length < SLOTS ? { tex: gl.createTexture() } : slots.shift(); s.src = src; slots.push(s); gl.bindTexture(gl.TEXTURE_2D, s.tex);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
  };
  const draw = (n, a, b, ways, w, t, pad, cell) => {
    if (gl.isContextLost()) return null;
    bind(0, a.pic); bind(1, b.pic); bind(2, ways); gl.viewport(0, most - n, n, n);
    gl.uniform4fv(U.a, a.at); gl.uniform4fv(U.b, b.at); gl.uniform4fv(U.w, w); gl.uniform2f(U.room, pad / (cell + 2 * pad), cell / (cell + 2 * pad)); gl.uniform1f(U.t, t); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    return cv;
  };
  /** The pictures that are not needed any more leave the card. */
  draw.drop = (src) => { const i = slots.findIndex((s) => s.src === src); if (i >= 0) gl.deleteTexture(slots.splice(i, 1)[0].tex); };
  return draw;
}
