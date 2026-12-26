// faces.js - the 3D faces of the players (the user's "경기 자체에 선수 얼굴 넣어 / 모든 애니메이션에 얼굴 나오는 선수", 2026-12-23). Whoever has one
// shows it in the round picture of an account (avatar.js) and wears it on his drawn body wherever he is drawn: in a match, at a goal, in a
// replay, when he comes in (view/heads.js); who has none is drawn as before. The user's "얼굴 자체를 대치 해야지": no large face by itself.
//
//   small  the round picture; turn  his head from all sides; turnBig  the same, larger, for a camera that comes near
//   ways   how its points go from one of those views to the next (view/between.js makes every degree in between)
//   act    his expressions: effort, a shout, regret, shut lids; actBig, actWays as above, actMove how his points go from the calm face to each (view/faces-act.js)
//   skin   the colours of his skin and a tile of it, for the rest of his body

import { FACES } from './faces-list.js';

const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
/** Whether the player ('KH1') has a 3D face. */
export const hasFace = (person) => typeof person === 'string' && own(FACES, person);
/** His skin as it was measured: { base, light, shade ('#rrggbb'), tex (a tile's address) }, or null. */
export const skinFace = (person) => (hasFace(person) && FACES[person].skin) || null;
/** The address of his picture: kind = 'small' | 'turn' | 'turnBig' | 'ways' | 'act' | 'actBig' | 'actWays' | 'actMove' | 'tex'; '' without one. */
export const faceURL = (person, kind = 'small') => { const f = hasFace(person) ? FACES[person] : null, u = !f ? '' : kind === 'tex' ? f.skin && f.skin.tex : f[kind]; return typeof u === 'string' ? u : ''; };
/**
 * Whose card this is, by its id alone ('KH01-3' -> 'KH3'), '' for anything else: a match knows its men by their cards. A man of the computer
 * wears the head of one of the players ('cpu2:KH3', cpuFaces()).
 */
export const personOf = (cardId) => { const s = String(cardId || ''), m = /^([A-Z]{2})[A-Z0-9]*-(\d)$/.exec(s) || /^cpu\d+:([A-Z]{2})(\d)$/.exec(s); return m ? m[1] + m[2] : ''; };
/** Who else plays there when nobody of a line is left. */
const NEAR = { GK: ['GK'], DF: ['DF', 'MF', 'FW'], MF: ['MF', 'DF', 'FW'], FW: ['FW', 'MF', 'DF'] };
/**
 * The computer's men: players who are not among `mine` (persons), others every time (rnd = 0 .. 1). want = how many, or the positions of the
 * places; pool = who may play for him, with or without a face; then posOf(person) says where he plays, and a keeper stands in goal and nobody else does (the user's "키퍼아닌 애가 키퍼하는 듯", 2026-12-25).
 */
export function cpuFaces(mine, want = 7, rnd = Math.random, posOf = null, pool = Object.keys(FACES)) {
  const l = pool.filter((p) => !mine.includes(p));
  for (let i = l.length - 1; i > 0; i--) { const k = Math.floor(rnd() * (i + 1)); [l[i], l[k]] = [l[k], l[i]]; }
  if (!Array.isArray(want)) return l.slice(0, want);
  const out = want.map(() => ''), take = (i, k) => { if (k >= 0) [out[i]] = l.splice(k, 1); };
  // first everybody in his own position, then the nearest line, a keeper outside his goal (or a man in it) only when there is nobody else
  want.forEach((pos, i) => take(i, l.findIndex((p) => posOf(p) === pos)));
  want.forEach((pos, i) => { for (const near of NEAR[pos] || []) if (!out[i]) take(i, l.findIndex((p) => posOf(p) === near)); });
  want.forEach((pos, i) => { if (!out[i]) take(i, 0); });
  return out;
}

const got = new Map();
/**
 * Fetches a picture ahead of its moment. Returns { img, ready }: ready turns true once it can be drawn without a wait; null without one.
 * then(ok) is called once, later: it can be drawn, or it did not come.
 */
export function loadFace(person, kind = 'small', then = null) {
  const url = faceURL(person, kind);
  if (!url || typeof Image === 'undefined') return null;
  const had = got.get(url);
  if (had) { if (then) { if (had.over) Promise.resolve().then(() => then(had.ready)); else had.then.push(then); } return had; }
  const it = { img: new Image(), ready: false, over: false, then: then ? [then] : [] };
  got.set(url, it);
  const tell = () => { it.over = true; for (const f of it.then.splice(0)) f(it.ready); }, done = () => { it.ready = it.img.naturalWidth > 0; tell(); };
  it.img.decoding = 'async';
  it.img.onload = () => { if (typeof it.img.decode === 'function') it.img.decode().then(done, done); else done(); };
  it.img.onerror = () => { got.delete(url); tell(); };   // asked for again the next time
  it.img.src = url;
  return it;
}
