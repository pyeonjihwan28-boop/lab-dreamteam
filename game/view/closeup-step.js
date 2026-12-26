// view/closeup-step.js - what stands between two pictures of a close-up (closeup.js). A sheet has 15 a second, the screen shows 60. Laid over each other two neighbours show two rows of teeth and two
// pairs of brows as soon as the head moves; so both are first pushed to where every point of him is at this very moment, and only then mixed, as between.js does it for the heads of the match.
//
// Where everything goes from each picture to the next is measured beforehand (closeups-list.js `move`: WAY x WAY places a step, one step under the other; red = right, green = down, 128 = it stays,
// 127 more = `reach` px of the sheet). The graphics card does it, on a canvas of the size of one picture; nothing is read back.

export const WAY = 32;
const CORNERS = 'attribute vec2 p; varying highp vec2 at; void main() { at = vec2(p.x, 1.0 - p.y); gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }';
// `far` = the way of this point in one step, part of the picture. It is written down where the point stands in the first picture: so we look twice. `sharp` = four by four points through a curve
// that does not blur (Catmull-Rom, nine looks). What the mixing of two takes away in the finest things is given back (`around`), or his skin would go soft and clear again 15 times a second.
const PIXEL = `precision highp float; varying highp vec2 at; uniform sampler2D A, B, ways; uniform vec2 room, reach; uniform float t, nth, all;
vec2 far(vec2 q) { vec2 g = clamp(q * ${WAY}.0, 0.5, ${WAY}.0 - 0.5); return (texture2D(ways, vec2(g.x / ${WAY}.0, (nth * ${WAY}.0 + g.y) / (all * ${WAY}.0))).rg * 255.0 - 128.0) / 127.0 * reach; }
vec4 sharp(sampler2D s, vec2 q) {
  vec2 p = q * room, c = floor(p - 0.5) + 0.5, f = p - c, w0 = f * (-0.5 + f * (1.0 - 0.5 * f)), w1 = 1.0 + f * f * (-2.5 + 1.5 * f), w2 = f * (0.5 + f * (2.0 - 1.5 * f)), w3 = f * f * (-0.5 + 0.5 * f), w = w1 + w2;
  vec2 a = (c - 1.0) / room, m = (c + w2 / w) / room, z = (c + 2.0) / room;
  vec4 v = (texture2D(s, vec2(a.x, a.y)) * w0.x + texture2D(s, vec2(m.x, a.y)) * w.x + texture2D(s, vec2(z.x, a.y)) * w3.x) * w0.y
    + (texture2D(s, vec2(a.x, m.y)) * w0.x + texture2D(s, vec2(m.x, m.y)) * w.x + texture2D(s, vec2(z.x, m.y)) * w3.x) * w.y
    + (texture2D(s, vec2(a.x, z.y)) * w0.x + texture2D(s, vec2(m.x, z.y)) * w.x + texture2D(s, vec2(z.x, z.y)) * w3.x) * w3.y;
  v.a = clamp(v.a, 0.0, 1.0); v.rgb = clamp(v.rgb, 0.0, v.a); return v;
}
vec4 around(sampler2D s, vec2 q) { vec2 o = 1.0 / room; return (texture2D(s, q + o) + texture2D(s, q - o) + texture2D(s, q + vec2(o.x, -o.y)) + texture2D(s, q + vec2(-o.x, o.y))) * 0.25; }
void main() {
  vec2 d = far(at - t * far(at)), a = at - t * d, b = at + (1.0 - t) * d; vec4 v = mix(sharp(A, a), sharp(B, b), t), w = mix(around(A, a), around(B, b), t);
  v.rgb = clamp(v.rgb + (v.rgb - w.rgb * (v.a / max(w.a, 0.004))) * 0.8 * t * (1.0 - t) * step(0.99, w.a), 0.0, v.a); gl_FragColor = v;
}`;

/** cv = a canvas of its own; gives { draw(...), destroy() }, or null where the graphics card does not do it (or only the processor would, too slowly). */
export function stepper(cv) {
  const gl = cv && cv.getContext ? cv.getContext('webgl', { alpha: true, antialias: false, depth: false, stencil: false, failIfMajorPerformanceCaveat: true }) : null; if (!gl || typeof gl.createShader !== 'function') return null;
  const part = (kind, text) => { const s = gl.createShader(kind); gl.shaderSource(s, text); gl.compileShader(s); return s; }, prog = gl.createProgram();
  gl.attachShader(prog, part(gl.VERTEX_SHADER, CORNERS)); gl.attachShader(prog, part(gl.FRAGMENT_SHADER, PIXEL)); gl.linkProgram(prog); if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;
  gl.useProgram(prog); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
  const p = gl.getAttribLocation(prog, 'p'); gl.enableVertexAttribArray(p); gl.vertexAttribPointer(p, 2, gl.FLOAT, false, 0, 0);
  const u = {}; for (const k of ['A', 'B', 'ways', 'room', 'reach', 't', 'nth', 'all']) u[k] = gl.getUniformLocation(prog, k); gl.uniform1i(u.ways, 2);
  // (three places on the card: two pictures, which change by turns, and the ways)
  const tex = [0, 1, 2].map((i) => { const x = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, x); for (const [k, v] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, k, v); return x; }), has = [null, null, null];
  const put = (i, pic) => { if (has[i] === pic) return; gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, tex[i]); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, i < 2); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, pic); has[i] = pic; };
  const seat = (pic, not) => { let i = has.indexOf(pic); if (i < 0 || i > 1) { i = not === 0 ? 1 : not === 1 ? 0 : has[0] ? 1 : 0; put(i, pic); } return i; };
  return {
    /** The picture between a and b (t = how far on, 0 .. 1), the step number `step` of `steps`; move = its ways, reach = [x, y] part of the picture at 127. Gives the canvas, to be drawn at once. Null: the card has lost everything. */
    draw(a, b, t, step, steps, move, reach) {
      if (gl.isContextLost()) return null; if (cv.width !== a.width || cv.height !== a.height) { cv.width = a.width; cv.height = a.height; }
      const j = has.indexOf(b), i = seat(a, j === 0 || j === 1 ? j : -1), k = seat(b, i); put(2, move); gl.viewport(0, 0, cv.width, cv.height);
      gl.uniform1i(u.A, i); gl.uniform1i(u.B, k); gl.uniform2f(u.room, a.width, a.height); gl.uniform2f(u.reach, reach[0], reach[1]); gl.uniform1f(u.t, t); gl.uniform1f(u.nth, step); gl.uniform1f(u.all, steps); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); return cv;
    },
    /** What it holds of the pictures goes (they were let go). */
    forget() { for (const i of [0, 1, 2]) if (has[i]) { has[i] = null; if (!gl.isContextLost()) { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, tex[i]); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, null); } } },
    destroy() { const x = gl.getExtension('WEBGL_lose_context'); if (x) x.loseContext(); cv.width = cv.height = 0; },
  };
}
