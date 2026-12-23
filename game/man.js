// man.js - one of my players outside a match, drawn by what draws them in it (view/figure.js): the 대표 선수 who stands beside
// the 베스트 VII in the lobby, and the head in the round picture of an account (the user's "그 옆에 서있는 대표선수 넣기" and
// "프로필 대표 선수 얼굴로 설정되게", 2026-12-23). Same kit, number, hair and build as when they walk out onto the pitch.

import { JOINT, KZ, SHADE_W, ballTurn, drawBall, drawMan, inksOf, joints, lookOf, poseOf, shadeMan, solve } from './view/figure.js';

const DOWN = Math.PI / 2;   // facing us
const lerp = (a, b, t) => a + (b - a) * t, soft = (t) => { const x = Math.max(0, Math.min(1, t)); return x * x * (3 - 2 * x); };
// 0 the arms hang, a foot on the ball; 1 hands on the hips; a keeper holds the ball at the side
const FOOT_ON = { hz: 0.905, hr: -0.045, tilt: -0.03, lf: 0, lr: -0.15, ly: 0.3, rf: 0.27, rr: 0.16, rz: 0.235, rh: -0.12, ry: 0.2, la: 0.02, lo: 0.2, le: 0.34, ra: 0.02, ro: 0.2, re: 0.34, lean: 0.02 };
const HIPS = { ...FOOT_ON, la: -0.5, ra: -0.5, lo: 0.72, ro: 0.72, le: 1.75, re: 1.75 };
const KEEPS = { hz: 0.91, lf: 0.02, lr: -0.17, ly: 0.28, rf: 0.02, rr: 0.17, ry: 0.28, la: 0.02, lo: 0.24, le: 0.4, ra: 0.12, ro: 0.42, re: 0.95 };
const EDGE = 0.6;           // the outline, finer than on the small men of the match
const BALL = 0.56;         // smaller than in the match, where it must be seen from afar

/** The attitude at t (s): breathing, a look to the side now and then, hands to the hips and down again. */
function stand(gk, t) {
  const breath = Math.sin(t * 1.9), turn = t % 17, look = Math.sin(Math.min(1, Math.max(0, (turn - 9) / 3.4)) * Math.PI) * 0.55, hips = gk ? 0 : soft((turn - 2.5) / 0.7) * (1 - soft((turn - 8) / 0.7));
  const p = poseOf(gk ? KEEPS : FOOT_ON);
  if (hips > 0) { const q = poseOf(HIPS); for (let i = 0; i < p.length; i++) p[i] = lerp(p[i], q[i], hips); }
  p[0] += 0.004 * breath - 0.004; p[3] += 0.012 * breath; p[8] = look; p[5] += look * 0.12;
  p[20] += 0.02 * breath; p[23] += 0.02 * breath;
  return p;
}

/** Draws { id, pos, no, slot } on the brush c, W x H px: whole, feet near the bottom. */
function paint(c, w, h, who, t) {
  const gk = who.pos === 'GK', look = lookOf(who.id, who.slot || 0, gk), j = joints(), K = h / 8.5, x = w / 2 / K + 0.25, y = 7.2;
  solve(stand(gk, t), x, y, DOWN, j, { tall: look.tall, wide: look.wide });
  c.setTransform(K, 0, 0, K, 0, 0);
  c.lineCap = 'round'; c.lineJoin = 'round'; c.strokeStyle = 'rgba(0, 0, 0, .34)'; c.lineWidth = SHADE_W; c.beginPath(); shadeMan(c, j); c.stroke();
  const ball = (bx, by) => drawBall(c, bx, by, BALL, ballTurn());
  if (gk) { drawMan(c, j, inksOf('GKme'), look, who.no, K, true, EDGE); ball(j.x[JOINT.RH] - 0.1, j.y[JOINT.RH] - 0.05); return; }
  // the foot rests on the ball: behind it, in front of the far leg
  ball(j.x[JOINT.RT], j.y[JOINT.RT] + BALL * KZ + 0.12);
  drawMan(c, j, inksOf('DT'), look, who.no, K, true, EDGE);
}

const brushOf = (cv) => { try { return cv && cv.getContext && typeof Path2D !== 'undefined' ? cv.getContext('2d') : null; } catch { return null; } };

/**
 * Lets a player stand in the canvas: { show(who | null), stop() }. who = { id, pos, no, slot }. It moves only while it can be seen, and
 * stands still where reduced() says so. It stops by itself when the canvas has left the page.
 */
export function standIn(cv, reduced = () => false) {
  const c = brushOf(cv);
  let who = null, raf = 0, last = 0, t0 = 0;
  const draw = (t) => {
    const r = cv.getBoundingClientRect(), d = Math.min(2, globalThis.devicePixelRatio || 1), w = Math.round(r.width * d), h = Math.round(r.height * d);
    if (!w || !h) return;
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, w, h);
    if (who) paint(c, w, h, who, t);
  };
  const loop = (now) => {
    if (!cv.isConnected) { raf = 0; return; }
    raf = requestAnimationFrame(loop);
    if (now - last < 30) return;            // thirty pictures a second are plenty for a man who stands
    last = now; if (!t0) t0 = now;
    draw(reduced() ? 0 : (now - t0) / 1000);
  };
  return {
    show(next) { who = next; if (c && !raf && who) raf = requestAnimationFrame(loop); else if (c && !who) draw(0); },
    stop() { cancelAnimationFrame(raf); raf = 0; },
  };
}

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
