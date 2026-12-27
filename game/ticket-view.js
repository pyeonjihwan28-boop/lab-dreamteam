// ticket-view.js - the 티켓 (tickets.js) as the screens show them: the line of the four kinds, a hand full of them, their chances.
import * as TK from './tickets.js';
import { icon } from './art.js';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const SHORT = { e: '쉬움', n: '보통', h: '어려움', d: '드래프트' };
export const ticketIcon = (k, size = 16) => icon(`tk-${k}`, { size });

/** All a player has, in one line: 쉬움 48 · 보통 3 · 어려움 1 · 드래프트 8. */
export function ticketsHTML(save) {
  return `<span class="tk-line" role="group" aria-label="내 티켓">${TK.KINDS.map((k) => {
    const n = TK.count(save, k);
    return `<span class="tk-one${n ? '' : ' is-out'}" data-k="${k}" title="${TK.NAME[k]}">${ticketIcon(k)}<span aria-hidden="true">${SHORT[k]}</span><b class="num" aria-hidden="true">${TK.shown(n)}</b><span class="sr-only">${TK.NAME[k]} ${n}장</span></span>`;
  }).join('')}</span>`;
}
/** A hand full of tickets ({ n: 1, d: 2 }) with their pictures and names, '' for none. */
export function gotTicketsHTML(what) {
  return TK.KINDS.filter((k) => what && what[k] > 0).map((k) => `<span class="tk-got">${ticketIcon(k, 18)}<b>${esc(TK.NAME[k])} ${esc(what[k])}장</b></span>`).join('');
}
const pct = (p) => `${Math.round(p * 1000) / 10}%`;
/** What comes on top of the cards and how often: "카드와 따로 나오는 티켓 · 드래프트 3%". '' where the game has none. */
export function ticketChances(table) {
  return TK.ON && table && table.length ? `카드와 따로 나오는 티켓 · ${table.map(([k, n, p]) => `${SHORT[k]}${n > 1 ? ` ${n}장` : ''} ${pct(p)}`).join(' · ')}` : '';
}
/** The same as a reward row of the missions writes it (goals.js). */
export const ticketRewardHTML = (what) => TK.KINDS.filter((k) => what && what[k] > 0).map((k) => `<span class="mt-rw is-tk">${ticketIcon(k)}<span>${TK.NAME[k]} <b>${what[k]}</b>장</span></span>`).join('');
/** One day of 출석 (a narrow cell): "보통 1", "드래프트" over "2". */
export const ticketCellHTML = (what) => TK.KINDS.filter((k) => what && what[k] > 0).map((k) => `<small class="mt-day-tk is-cell">${SHORT[k]} ${what[k]}</small>`).join('');
/** The ticket of a tournament's winner: "보통 1" with its picture. */
export const ticketDayHTML = (what) => TK.KINDS.filter((k) => what && what[k] > 0).map((k) => `<small class="mt-day-tk">${ticketIcon(k, 14)}<span>${SHORT[k]} ${what[k]}</span></small>`).join('');
/** "오늘의 티켓 · 쉬움 50 · 보통 2 · 어려움 1 · 드래프트 3" */
export const dayText = (what) => `오늘의 티켓 · ${TK.KINDS.filter((k) => what[k] > 0).map((k) => `${SHORT[k]} ${what[k]}`).join(' · ')}`;
/** Says what came: one short message, nothing for nothing. */
export function ticketToast(app, what) {
  const text = TK.words(what);
  if (text) app.toast(`${text}을 받았어요`, { kind: 'good', icon: ticketIcon(TK.KINDS.find((k) => what[k] > 0), 20) });
}
