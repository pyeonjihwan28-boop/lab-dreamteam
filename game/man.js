// man.js - the head of a player as a picture, drawn by what draws them in a match (view/figure.js): the round picture of an account
// (avatar.js; the user's "프로필 대표 선수 얼굴로 설정되게", 2026-12-23). Same hair and skin as on the pitch.

import { JOINT, drawMan, inksOf, joints, lookOf, poseOf, solve } from './view/figure.js';

const DOWN = Math.PI / 2;   // facing us
const EDGE = 0.6;           // the outline, finer than on the small men of the match
const brushOf = (cv) => { try { return cv && cv.getContext && typeof Path2D !== 'undefined' ? cv.getContext('2d') : null; } catch { return null; } };

const heads = new Map();
/** Head and shoulders of a player as a picture address for <img>, '' where nothing can be drawn. */
export function headPicture(who, px = 144) {
  if (!who || typeof document === 'undefined') return '';
  const key = `${who.id}|${who.slot || 0}|${who.pos}|${px}`;
  if (heads.has(key)) return heads.get(key);
  let url = '';
  try {
    const cv = document.createElement('canvas'), c = brushOf(cv);
    if (c) {
      cv.width = cv.height = px;
      const gk = who.pos === 'GK', look = lookOf(who.id, who.slot || 0, gk), j = joints(), K = px / 2.7;
      solve(poseOf({ lo: 0.2, ro: 0.2 }), 0, 0, DOWN, j, { tall: look.tall, wide: look.wide });
      c.setTransform(K, 0, 0, K, px / 2 - j.x[JOINT.HEAD] * K, px * 0.45 - j.y[JOINT.HEAD] * K);
      drawMan(c, j, inksOf(gk ? 'GKme' : 'DT'), look, 0, K, true, EDGE);
      url = cv.toDataURL('image/png');
    }
  } catch { url = ''; }
  heads.set(key, url);
  return url;
}
