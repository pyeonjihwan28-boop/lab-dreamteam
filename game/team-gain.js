// team-gain.js - what a card did, or would do, to my team: who came in for whom, and the team's 평점 before and after. No DOM, nothing is changed.
//
// The 베스트 VII sets itself to the strongest cards (logic.syncBestXI), so a new card can make the team stronger without anybody noticing
// (2026-12-27: a newcomer's team went from 86 to 87 and the pack said "카드 3장이 도감에 들어갔어요"). The places that bring a card say it: the pack,
// the end of a draft, the 거래소. Only what is true: the 평점 is named only when it rises, and a line-up set by hand is left alone and says nothing.

import * as L from './logic.js';
import { buildDB } from './data.js';
import { esc } from './components.js';

const cardOf = (id) => buildDB().byId[id] || null;

/** The 베스트 VII as it stands: { formation, men: [{ id, name, pos, ovr (with its stars) }], rating }, or null before the first draft. */
export function lineup(save) {
  const v = L.bestXIView(save);
  if (!v) return null;
  const stars = L.slotStars(save, v.slots) || [];
  const men = v.slots.map((id, i) => { const c = cardOf(id); return c && { id, name: c.name, pos: c.pos, ovr: stars[i] ? L.enhancedOvr(save, id) : c.ovr }; });
  return men.every(Boolean) ? { formation: v.formation, men, rating: v.stats.rating } : null;
}

/** A lineup() in few words for save.current.was (logic.js migrateCurrent cleans it), so that a draft that is loaded again in the middle still knows the team before it; and back. */
export const pack = (v) => (v ? { formation: v.formation, rating: v.rating, men: v.men.map((m) => [m.id, m.ovr]) } : null);
export function unpack(w) {
  const men = w ? w.men.map(([id, ovr]) => { const c = cardOf(id); return c && { id, name: c.name, pos: c.pos, ovr }; }) : [];
  return men.length && men.every(Boolean) ? { formation: w.formation, men, rating: w.rating } : null;
}

/** Those of `a` that `b` does not have, a card counted as often as it stands there; the strongest first. */
function without(a, b) {
  const left = b.map((m) => m.id);
  return a.filter((m) => { const i = left.indexOf(m.id); if (i >= 0) left.splice(i, 1); return i < 0; }).sort((x, y) => y.ovr - x.ovr);
}

/**
 * How `b` is stronger than `a` (two lineup()s), or null: { out, in (two men of the same position), more (further changes), from, to (평점; to > from only when it rose) }.
 * The change named is the greatest one.
 */
export function gain(a, b) {
  if (!a || !b || a.formation !== b.formation || b.rating < a.rating) return null;
  const outs = without(a.men, b.men), pairs = without(b.men, a.men).map((m) => { const i = outs.findIndex((o) => o.pos === m.pos); return i < 0 ? null : { out: outs.splice(i, 1)[0], in: m }; }).filter(Boolean);
  const best = pairs.reduce((p, q) => (!p || q.in.ovr - q.out.ovr > p.in.ovr - p.out.ovr ? q : p), null);
  if (!best || (b.rating === a.rating && best.in.ovr <= best.out.ovr)) return null;
  return { ...best, more: pairs.length - 1, from: a.rating, to: b.rating };
}

let known = new Map(), knownOf = '';   // what gainWith has found for the cards and the team as they are (a list of the 거래소 is drawn again and again)
/** What one more card (with `stars`) would do for this team: gain(), or null when he would not play. The save stays as it is. */
export function gainWith(save, id, stars = 0) {
  const sig = JSON.stringify([save.bestXI, save.owned, save.copies, save.enh]), key = `${id} ${stars}`;
  if (sig !== knownOf) { known = new Map(); knownOf = sig; }
  if (!known.has(key)) known.set(key, find(save, id, stars));
  return known.get(key);
}
function find(save, id, stars) {
  const a = lineup(save), c = cardOf(id);
  if (!a || !c || save.bestXI.manual === true) return null;
  const q = { ...save, owned: { ...save.owned }, copies: { ...save.copies }, enh: { ...save.enh }, newIds: [] };
  L.addCopy(q, id);
  if (stars > L.enhLevel(q, id)) q.enh[id] = stars;
  L.syncBestXI(q);
  const g = gain(a, lineup(q));
  return g && g.in.id === id ? g : null;
}

/** "김태경 77 → 이백호 80" (and "외 1명"), and "팀 86 → 87" or '' when the 평점 is the same. */
export function gainWords(g) {
  return { men: `${g.out.name} ${g.out.ovr} → ${g.in.name} ${g.in.ovr}${g.more > 0 ? ` 외 ${g.more}명` : ''}`, team: g.to > g.from ? `팀 ${g.from} → ${g.to}` : '' };
}

/** The same for a dialog that shows the new cards. */
export function gainHTML(g) {
  const w = gainWords(g);
  return `<p class="tg" role="status"><small>내 베스트 VII가 세졌어요</small><span>${esc(w.men)}</span>${w.team ? `<span>${esc(w.team)}</span>` : ''}</p>`;
}
