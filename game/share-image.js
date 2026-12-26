// share-image.js - the 베스트 XI as a picture to save (the user's "이거 대신에 이미지로 저장으로", 2026-12-20).
// bestXIPicture() is plain data (no DOM), drawBestXI() paints it with the Canvas 2D API only (no HTML or SVG
// goes through the canvas, so it never taints), saveBestXIImage() hands the PNG to the platform's `downloads`
// capability on a claude.ai page, to an <a download> elsewhere, and shows the picture in a dialog when neither works.
import { FORMATIONS, TIERS, LAB, buildDB } from './data.js';
import * as L from './logic.js';

export const SHOT_W = 1080;
export const SHOT_H = 1350;

const GREEN = '#1ed760';
const INK = '#121212';
const WHITE = '#ffffff';
const SILVER = '#b3b3b3';
const GOLD = '#ffd23f';
const F_KO = "'Gothic A1', 'Malgun Gothic', 'Apple SD Gothic Neo', system-ui, sans-serif";
const F_NUM = "'Barlow Condensed', 'Arial Narrow', 'Gothic A1', system-ui, sans-serif";

const TIER_BY_ID = Object.fromEntries(TIERS.map((t) => [t.id, t]));
let cardDB = null;
const db = () => cardDB || (cardDB = buildDB());
const two = (n) => String(n).padStart(2, '0');

/**
 * What the picture shows, or null without a 베스트 VII:
 * { rating, avg, chem, chemBonus, formation, title, date, stamp, edges: [[a, b]],
 *   slots: [{ x, y, name, pos, ovr, level, tier, lab, mark, labColor, mom }] } (x, y in % of the pitch).
 */
export function bestXIPicture(save, now = Date.now()) {
  const v = L.bestXIView(save);
  if (!v || !FORMATIONS[v.formation]) return null;
  const F = FORMATIONS[v.formation];
  const ids = v.slots.slice(0, F.slots.length);
  let stars = [];
  try { stars = L.slotStars(save, ids) || []; } catch (err) { stars = []; }
  const slots = [];
  for (let i = 0; i < F.slots.length; i++) {
    const c = db().byId[ids[i]];
    if (!c) return null;
    const level = Math.max(0, Number(stars[i]) || 0);
    const lab = LAB[c.lab] || null;
    slots.push({
      x: F.slots[i].x, y: LINE_Y[F.slots[i].pos] ?? F.slots[i].y, name: c.name, pos: c.pos,
      ovr: level ? L.enhancedOvr(save, c.id) : c.ovr, level,
      tier: TIER_BY_ID[c.tier] ? c.tier : 'rook', lab: c.lab, mark: lab ? lab.mark : '', labColor: lab ? lab.color : SILVER, mom: !!c.mom,
    });
  }
  const d = new Date(now);
  let title = '';
  try { title = L.titleOf(save) || ''; } catch (err) { title = ''; }
  return {
    rating: v.stats.rating, avg: Math.round(v.stats.avg), chem: v.stats.chem, chemBonus: v.stats.chemBonus,
    formation: F.name, title, edges: F.edges.map((e) => [e[0], e[1]]), slots,
    date: `${d.getFullYear()}.${two(d.getMonth() + 1)}.${two(d.getDate())}`,
    stamp: `${d.getFullYear()}${two(d.getMonth() + 1)}${two(d.getDate())}`,
  };
}

function rr(ctx, x, y, w, h, r) {
  const q = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + q, y);
  ctx.arcTo(x + w, y, x + w, y + h, q);
  ctx.arcTo(x + w, y + h, x, y + h, q);
  ctx.arcTo(x, y + h, x, y, q);
  ctx.arcTo(x, y, x + w, y, q);
  ctx.closePath();
}

/** Text that never runs wider than maxW: the size steps down until it fits (never under 60 % of `size`). */
function fitText(ctx, text, x, y, maxW, weight, size, family) {
  let s = size;
  ctx.font = `${weight} ${s}px ${family}`;
  while (s > size * 0.6 && ctx.measureText(text).width > maxW) {
    s -= 1;
    ctx.font = `${weight} ${s}px ${family}`;
  }
  ctx.fillText(text, x, y);
}

function star(ctx, cx, cy, ro, ri) {
  ctx.beginPath();
  for (let k = 0; k < 10; k++) {
    const a = -Math.PI / 2 + (k * Math.PI) / 5;
    const r = k % 2 ? ri : ro;
    const px = cx + Math.cos(a) * r, py = cy + Math.sin(a) * r;
    if (k) ctx.lineTo(px, py); else ctx.moveTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
}

const PITCH = { x: 140, y: 286, w: 800, h: 976 };
const CARD = { w: 156, h: 190 };
// The cards are much bigger on this pitch than in the game, so each stands on its line (y in % of the pitch) and not at
// the formation's own y: in 3-2-1 and 3-1-2 the goalkeeper covered the centre defender's name. Every line has room for a
// card with its MOM tab and its star row (cardBox), in all four formations.
const LINE_Y = { FW: 11.7, MF: 36.1, DF: 60.6, GK: 85 };

/** Where a slot's card is painted: its centre and top left corner, and top / bottom with the MOM tab and the star row. */
export function cardBox(s) {
  const cx = PITCH.x + (s.x / 100) * PITCH.w;
  const cy = PITCH.y + (s.y / 100) * PITCH.h;
  const x = Math.round(cx - CARD.w / 2), y = Math.round(cy - CARD.h / 2);
  return { cx, x, y, w: CARD.w, h: CARD.h, top: y - 13, bottom: y + CARD.h + 29 };
}

function drawCard(ctx, s) {
  const t = TIER_BY_ID[s.tier] || TIER_BY_ID.rook;
  const { cx, x, y } = cardBox(s);

  // shadow, body, frame
  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, .5)';
  ctx.shadowBlur = 24;
  ctx.shadowOffsetY = 8;
  let fill = t.bg;
  if (t.bg2) {
    const g = ctx.createLinearGradient(x, y, x + CARD.w, y + CARD.h);
    g.addColorStop(0, t.bg);
    g.addColorStop(1, t.bg2);
    fill = g;
  }
  ctx.fillStyle = fill;
  rr(ctx, x, y, CARD.w, CARD.h, 14);
  ctx.fill();
  ctx.restore();
  if (t.frame) {
    ctx.strokeStyle = t.frame;
    ctx.lineWidth = 3;
    rr(ctx, x + 1.5, y + 1.5, CARD.w - 3, CARD.h - 3, 13);
    ctx.stroke();
  }

  // OVR and position
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  ctx.fillStyle = t.num;
  ctx.font = `900 ${String(s.ovr).length >= 3 ? 50 : 58}px ${F_NUM}`;
  ctx.fillText(String(s.ovr), x + 13, y + 55);
  ctx.textAlign = 'right';
  ctx.fillStyle = t.ink;
  ctx.font = `800 28px ${F_NUM}`;
  ctx.fillText(s.pos, x + CARD.w - 13, y + 38);

  // the lab's emblem
  const ey = y + 96;
  ctx.fillStyle = s.labColor;
  ctx.beginPath();
  ctx.arc(cx, ey, 25, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.fillStyle = INK;
  ctx.textAlign = 'center';
  fitText(ctx, s.mark, cx, ey + 8, 40, 900, 22, F_KO);

  // name band
  const bh = 46;
  ctx.save();
  rr(ctx, x, y, CARD.w, CARD.h, 14);
  ctx.clip();
  ctx.fillStyle = INK;
  ctx.fillRect(x, y + CARD.h - bh, CARD.w, bh);
  ctx.restore();
  if (t.frame) {
    ctx.strokeStyle = t.frame;
    ctx.lineWidth = 3;
    rr(ctx, x + 1.5, y + 1.5, CARD.w - 3, CARD.h - 3, 13);
    ctx.stroke();
  }
  ctx.fillStyle = WHITE;
  ctx.textAlign = 'center';
  fitText(ctx, s.name, cx, y + CARD.h - 14, CARD.w - 16, 800, 28, F_KO);

  // MOM tab and the stars of a 강화 card
  if (s.mom) {
    ctx.fillStyle = INK;
    rr(ctx, cx - 30, y - 13, 60, 26, 13);
    ctx.fill();
    ctx.fillStyle = GREEN;
    ctx.font = `900 19px ${F_NUM}`;
    ctx.fillText('MOM', cx, y + 6);
  }
  if (s.level > 0) {
    const n = Math.min(5, s.level);
    ctx.fillStyle = GOLD;
    for (let k = 0; k < n; k++) star(ctx, cx - (n - 1) * 12 + k * 24, y + CARD.h + 18, 11, 4.8);
  }
}

/** Paints the picture on a 1080 x 1350 2D context. */
export function drawBestXI(ctx, m) {
  const W = SHOT_W, H = SHOT_H;
  ctx.fillStyle = INK;
  ctx.fillRect(0, 0, W, H);

  // head: whose team, the rating
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  ctx.fillStyle = GREEN;
  ctx.font = `900 30px ${F_NUM}`;
  ctx.fillText('LAB FOOTBALL CUP', 60, 78);
  ctx.fillStyle = SILVER;
  ctx.font = `700 32px ${F_KO}`;
  ctx.fillText('연구실 드림팀', 60, 124);
  ctx.fillStyle = WHITE;
  ctx.font = `900 88px ${F_KO}`;
  ctx.fillText('베스트 VII', 56, 214);
  ctx.textAlign = 'right';
  ctx.fillStyle = WHITE;
  ctx.font = `900 170px ${F_NUM}`;
  ctx.fillText(String(m.rating), W - 60, 196);
  ctx.fillStyle = SILVER;
  ctx.font = `700 30px ${F_KO}`;
  ctx.fillText('팀 평점', W - 62, 242);
  ctx.textAlign = 'left';
  ctx.fillStyle = SILVER;
  ctx.font = `700 30px ${F_KO}`;
  ctx.fillText(`${m.formation} · 평균 ${m.avg} · 케미 ${m.chem} (+${m.chemBonus})`, 60, 262);

  // pitch
  const P = PITCH;
  ctx.fillStyle = '#181818';
  rr(ctx, P.x, P.y, P.w, P.h, 26);
  ctx.fill();
  ctx.save();
  rr(ctx, P.x, P.y, P.w, P.h, 26);
  ctx.clip();
  ctx.fillStyle = '#1c1c1c';
  for (let k = 0; k < 8; k += 2) ctx.fillRect(P.x, P.y + (k * P.h) / 8, P.w, P.h / 8);
  ctx.restore();
  ctx.strokeStyle = 'rgba(30, 215, 96, .7)';
  ctx.lineWidth = 3;
  rr(ctx, P.x + 18, P.y + 18, P.w - 36, P.h - 36, 12);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(P.x + 18, P.y + P.h / 2);
  ctx.lineTo(P.x + P.w - 18, P.y + P.h / 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(P.x + P.w / 2, P.y + P.h / 2, 92, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeRect(P.x + P.w / 2 - 190, P.y + 18, 380, 130);
  ctx.strokeRect(P.x + P.w / 2 - 190, P.y + P.h - 148, 380, 130);

  // who plays next to whom
  ctx.strokeStyle = 'rgba(255, 255, 255, .14)';
  ctx.lineWidth = 3;
  for (const [a, b] of m.edges) {
    const A = m.slots[a], B = m.slots[b];
    if (!A || !B) continue;
    ctx.beginPath();
    ctx.moveTo(P.x + (A.x / 100) * P.w, P.y + (A.y / 100) * P.h);
    ctx.lineTo(P.x + (B.x / 100) * P.w, P.y + (B.y / 100) * P.h);
    ctx.stroke();
  }
  for (const s of m.slots) drawCard(ctx, s);

  // foot
  ctx.textAlign = 'left';
  ctx.fillStyle = SILVER;
  ctx.font = `700 26px ${F_KO}`;
  ctx.fillText(m.title ? `칭호 ${m.title}` : '연구실 드림팀', 60, H - 44);
  ctx.textAlign = 'right';
  ctx.font = `800 28px ${F_NUM}`;
  ctx.fillText(m.date, W - 60, H - 44);
}

/** "data:image/png;base64,..." as bytes. */
export function dataUrlBytes(url) {
  const b64 = String(url).slice(String(url).indexOf(',') + 1);
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

let dlReady = null;   // the platform's downloads namespace once it has answered
let dlAsked = null;   // the one promise asking for it

function platform(win) {
  // the Firebase stand-in of the GitHub Pages copy (cloud-firebase.js) is no platform frame: the browser may download there
  try { const c = win && win.claude; return c && typeof c.use === 'function' && c.firebase !== true ? c : null; } catch (err) { return null; }
}
/** Asks the platform for its downloads once, ahead of the press, so the press itself can save. */
export function warmDownloads(win = typeof window !== 'undefined' ? window : null) {
  if (dlAsked) return dlAsked;
  const c = platform(win);
  if (!c) return Promise.resolve(null);
  dlAsked = Promise.resolve().then(() => c.use('downloads')).then((ns) => { dlReady = ns && typeof ns.save === 'function' ? ns : null; return dlReady; }, () => null);
  return dlAsked;
}

/**
 * Makes the picture and saves it. Call it inside the click handler. On a claude.ai page the platform asks the
 * viewer where to save; elsewhere the browser downloads the file; when neither can, the picture opens in a
 * dialog to save by hand. Returns what it did: 'none' | 'error' | 'asked' | 'download' | 'shown'.
 */
export function saveBestXIImage(app, o = {}) {
  const win = o.win || (typeof window !== 'undefined' ? window : null);
  const doc = o.doc || (typeof document !== 'undefined' ? document : null);
  const model = bestXIPicture(app.save, typeof app.now === 'function' ? app.now() : Date.now());
  if (!model) { app.toast('아직 베스트 VII가 없어요', { kind: 'bad' }); return 'none'; }
  let url = '';
  try {
    const canvas = doc.createElement('canvas');
    canvas.width = SHOT_W;
    canvas.height = SHOT_H;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('no 2d context');
    drawBestXI(ctx, model);
    url = canvas.toDataURL('image/png');
    if (!/^data:image\/png/.test(url)) throw new Error('no png');
  } catch (err) {
    console.error(err);
    app.toast('이미지를 만들지 못했어요', { kind: 'bad' });
    return 'error';
  }
  const filename = `lab-dreamteam-best-xi-${model.stamp}.png`;
  const show = () => {
    app.dialog({
      title: '베스트 VII 이미지',
      en: 'BEST VII',
      body: `<img class="bx-shot" src="${url}" alt="베스트 VII 평점 ${model.rating}" width="${SHOT_W}" height="${SHOT_H}"><p class="dlg-text">그림을 길게 누르거나 마우스 오른쪽 버튼으로 눌러 저장해 주세요.</p>`,
      actions: [{ label: '닫기', kind: 'primary', value: 'ok' }],
    });
  };
  const viaPlatform = (ns) => {
    let bytes;
    try { bytes = dataUrlBytes(url); } catch (err) { show(); return; }
    Promise.resolve().then(() => ns.save({ filename, data: bytes })).then(
      () => app.toast('이미지를 저장했어요', { kind: 'good' }),
      (err) => {
        const code = err && err.code;
        if (code === 'declined') app.toast('저장을 취소했어요');
        else if (code === 'rate_limited') app.toast('잠시 뒤에 다시 눌러 주세요');
        else show();
      },
    );
  };
  if (platform(win)) {
    // the frame refuses downloads a page starts itself: only the platform's own save works here
    if (dlReady) { viaPlatform(dlReady); return 'asked'; }
    let done = false;
    const late = setTimeout(() => { if (!done) { done = true; show(); } }, 4000);
    warmDownloads(win).then((ns) => {
      if (done) return;
      done = true;
      clearTimeout(late);
      if (ns) viaPlatform(ns); else show();
    });
    return 'asked';
  }
  try {
    const a = doc.createElement('a');
    a.href = url;
    a.download = filename;
    a.rel = 'noopener';
    a.style.display = 'none';
    doc.body.appendChild(a);
    a.click();
    a.remove();
    app.toast('이미지를 저장했어요', { kind: 'good' });
    return 'download';
  } catch (err) {
    console.error(err);
    show();
    return 'shown';
  }
}
