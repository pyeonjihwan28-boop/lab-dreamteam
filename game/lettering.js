// lettering.js - 대회 글자: the cup's own upright, condensed Hangul for a short list of poster words (플레이, 승리, 골! ...).
// Drawn, not a font: every syllable is built from square-cut strokes on a 100-unit height, in the proportions of the
// Barlow Condensed numerals that stand beside it, so "3:1 승리" is one line of type. No download, any size stays sharp.
// Everything that is not in WORDS (names, labels, sentences) stays in Gothic A1.
const r2 = (n) => Math.round(n * 100) / 100;
const box = (x, y, w, h) => `M${r2(x)} ${r2(y)}h${r2(w)}v${r2(h)}h${r2(-w)}z`;
const poly = (p) => `M${p.map((q) => `${r2(q[0])} ${r2(q[1])}`).join('L')}Z`;
/** A ring with straight sides, like the 0 of the numerals: outer path clockwise, the counter against it. */
function ring(x, y, w, h, v, t) {
  const R = Math.min(w / 2, h / 2, 23), ri = Math.max(2.5, R - Math.min(v, t) * 0.92);
  const rr = (a, b, c, d, r, cw) => (cw
    ? `M${r2(a + r)} ${r2(b)}H${r2(a + c - r)}A${r2(r)} ${r2(r)} 0 0 1 ${r2(a + c)} ${r2(b + r)}V${r2(b + d - r)}A${r2(r)} ${r2(r)} 0 0 1 ${r2(a + c - r)} ${r2(b + d)}H${r2(a + r)}A${r2(r)} ${r2(r)} 0 0 1 ${r2(a)} ${r2(b + d - r)}V${r2(b + r)}A${r2(r)} ${r2(r)} 0 0 1 ${r2(a + r)} ${r2(b)}Z`
    : `M${r2(a + r)} ${r2(b)}A${r2(r)} ${r2(r)} 0 0 0 ${r2(a)} ${r2(b + r)}V${r2(b + d - r)}A${r2(r)} ${r2(r)} 0 0 0 ${r2(a + r)} ${r2(b + d)}H${r2(a + c - r)}A${r2(r)} ${r2(r)} 0 0 0 ${r2(a + c)} ${r2(b + d - r)}V${r2(b + r)}A${r2(r)} ${r2(r)} 0 0 0 ${r2(a + c - r)} ${r2(b)}Z`);
  const iw = w - 2 * v, ih = h - 2 * t, r = Math.min(ri, iw / 2, ih / 2);
  return rr(x, y, w, h, R, true) + (iw > 1 && ih > 1 ? rr(x + v, y + t, iw, ih, r, false) : '');
}
/** Two legs from one top: ㅅ, and the lower part of ㅈ and ㅊ. */
function legs(x, y, w, h, v, flat = 0) {
  const c = x + w / 2, k = Math.min(v * 1.16, w * 0.335), top = Math.min(v * 0.62, w * 0.2);
  const crotch = y + h * (w < 50 ? 0.5 : 0.42) + flat;
  return poly([[c - top, y], [c + top, y], [x + w, y + h], [x + w - k, y + h], [c, crotch], [x + k, y + h], [x, y + h]]);
}
/** A consonant in the box (x, y, w, h): v = weight of its stems, t = weight of its bars. */
function cons(j, x, y, w, h, v, t) {
  const bar = (yy, xx = x, ww = w) => box(xx, yy, ww, t);
  const stem = (xx, yy = y, hh = h) => box(xx, yy, v, hh);
  const mid = y + (h - t) / 2;
  switch (j) {
    case 'ㄱ': return bar(y) + stem(x + w - v);
    case 'ㅋ': return bar(y) + stem(x + w - v) + bar(mid);
    case 'ㄴ': return stem(x) + bar(y + h - t);
    case 'ㄷ': return bar(y) + stem(x) + bar(y + h - t);
    case 'ㅌ': return bar(y) + stem(x) + bar(mid) + bar(y + h - t);
    case 'ㄹ': return bar(y) + stem(x + w - v, y, (h + t) / 2) + bar(mid) + stem(x, mid, (h + t) / 2) + bar(y + h - t);
    case 'ㅁ': return bar(y) + bar(y + h - t) + stem(x) + stem(x + w - v);
    case 'ㅂ': return stem(x) + stem(x + w - v) + bar(y + h * 0.5 - t / 2 - h * 0.05) + bar(y + h - t);
    case 'ㅅ': return legs(x, y, w, h, v);
    case 'ㅈ': return bar(y) + legs(x, y + t * 0.6, w, h - t * 0.6, v, t * 0.2);
    case 'ㅊ': { const q = t * 0.86, g = t * 0.36; return box(x + w / 2 - w * 0.17, y, w * 0.34, q + g + 1) + box(x, y + q, w, t) + legs(x + 1, y + q + t * 0.5, w - 2, h - q - t * 0.5, v, t * 0.24); }
    case 'ㅍ': { const s = Math.min(v, (w - (w < 50 ? 14 : 27)) / 2), a = w < 50 ? 3 : 8; return bar(y) + bar(y + h - t) + box(x + a, y, s, h) + box(x + w - a - s, y, s, h); }
    case 'ㅇ': return ring(x, y, w, h, v, t);
    case 'ㅎ': { const q = t * 0.9, g = t * 0.4, top = 2 * q + 2 * g; return box(x + w * 0.31, y, w * 0.38, q) + box(x, y + q + g, w, q) + ring(x + w * 0.06, y + top, w * 0.88, h - top, v, t * 0.95); }
    default: return '';
  }
}
const JV = { ㅣ: 1, ㅏ: 1.5, ㅓ: 1.4, ㅕ: 1.4, ㅔ: 2.1, ㅐ: 2.0 };
const HORIZ = 'ㅗㅛㅜㅡ';
const L = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ', M = 'ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ', F = ['', 'ㄱ', 'ㄲ', 'ㄳ', 'ㄴ', 'ㄵ', 'ㄶ', 'ㄷ', 'ㄹ', 'ㄺ', 'ㄻ', 'ㄼ', 'ㄽ', 'ㄾ', 'ㄿ', 'ㅀ', 'ㅁ', 'ㅂ', 'ㅄ', 'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ'];
/** How many bars a consonant stacks: more bars, thinner bars. */
const LAYERS = { ㄱ: 1, ㄴ: 1, ㄷ: 2, ㄹ: 3, ㅁ: 2, ㅂ: 2, ㅅ: 1.2, ㅇ: 2, ㅈ: 2, ㅊ: 2.6, ㅋ: 2, ㅌ: 3, ㅍ: 2, ㅎ: 3.6 };
function syllable(ch) {
  if (ch === '!') { return { w: 22, d: poly([[1, 0], [21, 0], [18.5, 66], [3.5, 66]]) + box(1.5, 79, 19, 21) }; }
  if (ch === ' ') return { w: 20, d: '' };
  const c = ch.charCodeAt(0) - 0xac00;
  if (c < 0 || c > 11171) return null;
  const i = L[Math.floor(c / 588)], m = M[Math.floor((c % 588) / 28)], f = F[c % 28];
  let d = '', w;
  if (HORIZ.includes(m)) {
    // stacked: consonant, bar with its tick, closing consonant
    w = i === 'ㅊ' && f ? 76 : 72;
    const n = (LAYERS[i] || 2) + 1 + (f ? LAYERS[f] || 2 : 0) + (m === 'ㅡ' ? 0 : 0.7);
    const t = Math.max(i === 'ㅊ' && f ? 9.4 : 10.6, Math.min(16.5, 74 / n)), v = f || i === 'ㅊ' ? 18 : 19.5, g = f ? (i === 'ㅊ' ? 5 : 6.2) : 8;
    const tick = m === 'ㅡ' ? 0 : f ? 9 : m === 'ㅜ' ? 25 : 17;
    const room = 100 - t - g * (f ? 2 : 1) - (m === 'ㅜ' && !f ? tick : m === 'ㅜ' ? tick : m === 'ㅡ' ? 0 : tick - g * 0.9);
    const a = LAYERS[i] || 2, b = f ? LAYERS[f] || 2 : 0;
    const hi = f ? Math.max(20, room * (a + 0.7) / (a + b + 1.4)) : room, hf = f ? room - hi : 0;
    const inset = 'ㅅㅈㅊ'.includes(i) ? 1 : i === 'ㅇ' ? 8 : i === 'ㄱ' ? 7 : 6;
    let y = 0;
    d += cons(i, inset, y, w - 2 * inset, hi, v, t); y += hi;
    if (m === 'ㅗ' || m === 'ㅛ') { const by = y + tick - (g * 0.9) + g; const tk = (x) => box(x, y + 2, v, by - y); d += m === 'ㅗ' ? tk(w / 2 - v / 2) : tk(w * 0.31 - v / 2) + tk(w * 0.69 - v / 2); y = by; d += box(-1, y, w + 2, t); y += t; }
    else { y += g; d += box(-1, y, w + 2, t); y += t; if (m === 'ㅜ') { d += box(w / 2 - v / 2, y - 1, v, tick + 1); y += tick; } }
    if (f) { y += m === 'ㅜ' ? 0 : g; const yy = m === 'ㅜ' ? y + 0 : y; d += cons(f, inset, yy, w - 2 * inset, 100 - yy, v, t); }
    return { w, d };
  }
  // side by side: consonant left, stems right; a closing consonant takes the lower part
  const two = m === 'ㅔ' || m === 'ㅐ', v = two ? 16.5 : 19.5, gap = 7;
  const n = (LAYERS[i] || 2) + (f ? (LAYERS[f] || 2) + 0.2 : 0);
  const t = Math.max(11.4, Math.min(16.5, 70 / n));
  const cw = two ? ('ㅂㅁㅍ'.includes(i) ? 36 : 34) : i === 'ㅇ' ? 43 : 'ㅅㅈㅊ'.includes(i) ? 47 : 42, tickL = m === 'ㅓ' || m === 'ㅕ' || m === 'ㅔ' ? 13 : 0;
  const hf = f ? Math.max(30, 92 * ((LAYERS[f] || 2) + 0.55) / (n + 1.5)) : 0, gf = f ? 6.5 : 0, h1 = 100 - hf - gf;
  const cv = two ? ('ㅂㅁ'.includes(i) ? 12.4 : 14.5) : 17.5;
  d += cons(i, 0, 0, cw, f ? h1 : 100, cv, t);
  let x = cw + gap;
  const midY = (h1 - t) / 2;
  if (tickL) { const tx = x - (m === 'ㅔ' ? 1.5 : 1); const T = (yy) => box(tx, yy, tickL + 3, t); d += m === 'ㅕ' ? T(h1 * 0.2) + T(h1 * 0.8 - t) : T(midY); x += tickL - 1; }
  d += box(x, 0, v, h1); x += v;
  if (m === 'ㅏ') { d += box(x - 1, midY, 13, t); x += 12; }
  if (m === 'ㅐ') { d += box(x - 1, midY, 9, t); x += 7; d += box(x, 0, v, h1); x += v; }
  if (m === 'ㅔ') { x += 6; d += box(x, 0, v, h1); x += v; }
  w = x;
  if (f) { const ins = f === 'ㅇ' ? 5 : 2; d += cons(f, ins, h1 + gf, (m === 'ㅏ' ? w - 12 : w) - ins, hf, 18, t); }
  return { w, d };
}
const cache = new Map();
/** { d, w }: the path of a word on a 100-unit height. */
export function wordPath(text, space = 8) {
  const key = `${text}|${space}`;
  if (cache.has(key)) return cache.get(key);
  let x = 0; const parts = [];
  for (const ch of text) {
    const s = syllable(ch);
    if (!s) continue;
    if (s.d) parts.push([x, s.d]);
    x += s.w + (ch === ' ' ? 0 : space);
  }
  const out = { parts, w: r2(x - space) };
  cache.set(key, out);
  return out;
}
/** The word as an <svg>, one em high = its cap height. `label` is what a screen reader says ('' = decoration beside real text). */
export function wordSVG(text, { cls = '', label = text } = {}) {
  const { parts, w } = wordPath(text);
  return `<svg class="word ${cls}" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} 100" ${label ? `role="img" aria-label="${label}"` : 'aria-hidden="true"'} focusable="false">${parts.map(([x, d]) => `<path transform="translate(${r2(x)} 0)" d="${d}"/>`).join('')}</svg>`;
}
export const WORDS = ['플레이', '스핀', '출전', '다시 드래프트', '킥오프', '경기 종료', '승리', '무승부', '패배', '골!', '승격', '강등', '우승', '성공', '실패', '연구실 드림팀'];
