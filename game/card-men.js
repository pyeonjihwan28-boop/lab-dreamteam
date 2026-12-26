// card-men.js - the player himself at the left of his card, head to chest in his lab's shirt (the user: "기존 카드에서 왼쪽에 선수 얼굴하고 상체 조금 보이게", "잘리지말고 옷을 마감잘되게",
// "좀만 더 짧게", "어깨 좀만 넓게", 2026-12-25). art.js draws him in front of the card's figure, which then stands smaller at the right. Who has no picture, or whose picture does not come, is
// drawn as before.
import { personOf } from './faces.js';
import { MEN } from './card-men-list.js';

/** Where the picture stands in the art box of a card (100 units wide): the same for every player. It fades out by itself at the lower end. */
export const MAN_BOX = Object.freeze({ x: -1.2, y: 18.2, w: 76.96, h: 78.83 });

const blobs = new Map();
const kept = new Map();
/** In the one-file game a picture is written out in the script (data:): as an address of its own it does not stand in the page once for every card. */
function short(url) {
  if (!url.startsWith('data:')) return url;
  let u = blobs.get(url);
  if (u === undefined) {
    u = url;
    try {
      const s = atob(url.slice(url.indexOf(',') + 1)), b = new Uint8Array(s.length);
      for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i);
      u = URL.createObjectURL(new Blob([b], { type: 'image/webp' }));
    } catch (err) { u = url; }
    blobs.set(url, u);
  }
  return u;
}
/** The address of the player's picture, kind = 'big' | 'small'; '' without one. */
export function manURL(card, kind = 'small') {
  const id = personOf(card && card.id);
  const e = id ? MEN[id] : null;
  return e && typeof e[kind] === 'string' ? short(e[kind]) : '';
}
/** Fetches the small pictures ahead, so a list of cards has its players at once. */
export function warmMen() {
  if (typeof Image === 'undefined') return;
  for (const [id, e] of Object.entries(MEN)) {
    if (kept.has(id)) continue;
    const i = new Image();
    i.decoding = 'async';
    i.src = short(e.small);
    kept.set(id, i);
  }
}
/** A picture that does not come: its card shows the figure as before. */
export function watchMen(doc) {
  doc.addEventListener('error', (e) => {
    const t = e.target;
    const s = t && t.classList && t.classList.contains('man') ? t.closest('svg') : null;
    if (!s) return;
    t.remove();
    for (const g of s.querySelectorAll('.man-gap')) g.removeAttribute('clip-path');
    for (const g of s.querySelectorAll('.man-fig')) { g.removeAttribute('transform'); g.removeAttribute('display'); }
    if (s.dataset.box) s.setAttribute('viewBox', s.dataset.box);
  }, true);
}
