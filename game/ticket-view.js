// ticket-view.js - the 티켓 (tickets.js) as the screens show them: the picture of each kind (the owner's "티켓을 이미지로 표현하면 좋을것 같아", 2026-12-27),
// the line of the four kinds, a hand full of them, their chances. The pictures are drawn here, from the game's own things: its three slashes (one, two or
// three of them full: 쉬움, 보통, 어려움) and its cards (드래프트). Each kind has its colour and its motif; 리롤 and MOM 티켓 keep their plain line icons.
import * as TK from './tickets.js';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const SHORT = { e: '쉬움', n: '보통', h: '어려움', d: '드래프트' };
const LOOK = {
  e: { en: 'EASY', what: '경기 티켓', bg: '#1ed760', hi: '#5ceb8f', ink: '#0c2413', on: 1 },
  n: { en: 'NORMAL', what: '경기 티켓', bg: '#ffffff', hi: '#dfe6e2', ink: '#121212', on: 2 },
  h: { en: 'HARD', what: '경기 티켓', bg: '#f3727f', hi: '#ff9aa4', ink: '#2a070b', on: 3 },
  d: { en: 'DRAFT', what: '팀 뽑기 티켓', bg: '#ffd23f', hi: '#ffe48a', ink: '#2a1f02', on: 0 },
};
/** The outline of a ticket with a bite above and below at its tear line `x`. */
const shape = (w, h, r, x, b) => `M${r} 0H${x - b}A${b} ${b} 0 0 0 ${x + b} 0H${w - r}A${r} ${r} 0 0 1 ${w} ${r}V${h - r}A${r} ${r} 0 0 1 ${w - r} ${h}H${x + b}A${b} ${b} 0 0 0 ${x - b} ${h}H${r}A${r} ${r} 0 0 1 0 ${h - r}V${r}A${r} ${r} 0 0 1 ${r} 0Z`;
const slashes = (c, x, y, h, w, gap) => [0, 1, 2].map((i) => `<path d="M${x + i * gap + h * 0.34} ${y}h${w}l${-h * 0.34} ${h}h${-w}z" fill="${c.ink}"${i < c.on ? '' : ' fill-opacity=".2"'}/>`).join('');
const card = (c, x, y, w, h, a, full) => `<g transform="translate(${x} ${y}) rotate(${a})"><rect x="${-w / 2}" y="${-h / 2}" width="${w}" height="${h}" rx="${w * 0.14}" fill="${full ? c.ink : c.bg}" stroke="${c.ink}" stroke-width="${w * 0.1}"/>${full ? `<circle r="${w * 0.2}" cy="${-h * 0.14}" fill="${c.bg}"/><path d="M${-w * 0.32} ${h * 0.34}a${w * 0.32} ${h * 0.24} 0 0 1 ${w * 0.64} 0z" fill="${c.bg}"/>` : ''}</g>`;

/** A ticket for a row of text, `size` px high. */
export function ticketIcon(k, size = 16) {
  const c = LOOK[k];
  return `<svg class="tk-pic" width="${Math.round(size * 1.55)}" height="${size}" viewBox="-1 -1 36 24" aria-hidden="true"><path d="${shape(34, 22, 3, 9, 2.4)}" fill="${c.bg}" stroke="${c.ink}" stroke-width="1.6" paint-order="stroke"/><path d="M9 5V18" stroke="${c.ink}" stroke-width="1.4" stroke-dasharray="2 2" opacity=".6"/>${k === 'd' ? card(c, 17.4, 11.6, 8, 11, -12) + card(c, 25, 11, 9, 13, 6, true) : slashes(c, 12.2, 4.6, 12.8, 3.8, 5.2)}</svg>`;
}
/** The same ticket large, as it is won; `w` px wide. Under 120 px its small lines could not be read: the name alone. */
export function ticketPic(k, w = 132) {
  const c = LOOK[k], W = 240, H = 112, X = 168, r = 10, long = SHORT[k].length > 3, tiny = w < 120;
  return `<svg class="tk-big" width="${w}" height="${Math.round((w * H) / W)}" viewBox="0 0 ${W} ${H}" aria-hidden="true"><path d="${shape(W, H, r, X, 9)}" fill="${c.bg}"/><path d="M${r} 0H96L58 ${H}H${r}A${r} ${r} 0 0 1 0 ${H - r}V${r}A${r} ${r} 0 0 1 ${r} 0Z" fill="${c.hi}"/><path d="M${X} 9A9 9 0 0 0 ${X + 9} 0H${W - r}A${r} ${r} 0 0 1 ${W} ${r}V${H - r}A${r} ${r} 0 0 1 ${W - r} ${H}H${X + 9}A9 9 0 0 0 ${X} ${H - 9}Z" fill="${c.hi}"/><path d="M${X} 17V${H - 14}" stroke="${c.ink}" stroke-width="2.5" stroke-dasharray="5 6" opacity=".55"/><g fill="${c.ink}">${tiny ? `<text x="${long ? 10 : 16}" y="${long ? 71 : 75}" class="tk-t-ko" font-size="${long ? 39 : SHORT[k].length > 2 ? 48 : 62}">${SHORT[k]}</text>` : `<text x="16" y="27" class="tk-t-en" font-size="18">${c.en}</text><text x="15" y="${long ? 70 : 72}" class="tk-t-ko" font-size="${long ? 38 : 46}">${SHORT[k]}</text><text x="16" y="97" class="tk-t-what" font-size="16">${c.what}</text>`}</g>${k === 'd' ? card(c, 189, 59, 24, 34, -16) + card(c, 219, 59, 24, 34, 16) + card(c, 204, 55, 27, 39, 0, true) : slashes(c, 180, 33, 46, 9, 14)}</svg>`;
}
const has = (what) => TK.KINDS.filter((k) => what && what[k] > 0);

/** All a player has, in one line: 쉬움 48 · 보통 3 · 어려움 1 · 드래프트 8. */
export function ticketsHTML(save) {
  const long = TK.KINDS.map((k) => TK.shown(TK.count(save, k))).join('').length > 6;   // (on a phone the names of the three levels go then: they stand on the buttons right under it)
  return `<span class="tk-line${long ? ' is-long' : ''}" role="group" aria-label="내 티켓">${TK.KINDS.map((k) => {
    const n = TK.count(save, k);
    return `<span class="tk-one${n ? '' : ' is-out'}" data-k="${k}" title="${TK.NAME[k]}">${ticketIcon(k)}<span aria-hidden="true">${SHORT[k]}</span><b class="num" aria-hidden="true">${TK.shown(n)}</b><span class="sr-only">${TK.NAME[k]} ${n}장</span></span>`;
  }).join('')}</span>`;
}
/** Tickets just won ({ n: 1, d: 2 }): their pictures, `w` px wide, with how many; '' for none. */
export function gotTicketsHTML(what, w = 84) {
  return has(what).map((k, i) => `<span class="tk-got" style="--i:${i}">${ticketPic(k, w)}<b aria-hidden="true">×${esc(what[k])}</b><span class="sr-only">${esc(TK.NAME[k])} ${esc(what[k])}장</span></span>`).join('');
}
const pct = (p) => `${Math.round(p * 1000) / 10}%`;
/** A sentence as HTML with the picture of every 티켓 it names in front of the name. */
export const withTickets = (text, size = 15) => esc(text).replace(/(쉬움|보통|어려움|드래프트) 티켓/g, (m, name) => `<span class="tk-in">${ticketIcon(TK.KINDS.find((k) => SHORT[k] === name), size)}${m}</span>`);
/** What comes on top of the cards and how often, as HTML: "카드와 따로 나오는 티켓 · [picture] 드래프트 3%". '' where the game has none. */
export function ticketChances(table) {
  return TK.ON && table && table.length ? `카드와 따로 나오는 티켓 · ${table.map(([k, n, p]) => `<span class="tk-in">${ticketIcon(k, 15)}${SHORT[k]}${n > 1 ? ` ${n}장` : ''} ${pct(p)}</span>`).join(' · ')}` : '';
}
/** The same as a reward row of the missions writes it (goals.js). */
export const ticketRewardHTML = (what) => has(what).map((k) => `<span class="mt-rw is-tk">${ticketIcon(k, 18)}<span>${TK.NAME[k]} <b>${what[k]}</b>장</span></span>`).join('');
/** One day of 출석 (a narrow cell), the winner's row of a tournament (`had`: taken today, once a day): the ticket and how many. */
export const ticketCellHTML = (what, had = false) => has(what).map((k) => `<small class="mt-day-tk${had ? ' is-had' : ''}" title="${TK.NAME[k]}">${ticketIcon(k, 19)}<span${had ? '' : ' aria-hidden="true"'}>${had ? '받음' : `×${what[k]}`}</span><span class="sr-only">${TK.NAME[k]} ${what[k]}장</span></small>`).join('');
/** A message of tickets: what it is about and the kinds side by side with their numbers. It stands at the top, away from the 플레이 button. */
export function ticketMessage(app, title, what) {
  const row = has(what).map((k, i) => `<span class="tk-say" style="--i:${i}">${ticketIcon(k, 24)}<b class="num" aria-hidden="true">${TK.shown(what[k])}</b><span class="sr-only">${TK.NAME[k]} ${what[k]}장</span></span>`).join('');
  app.toast(title, { kind: 'good', cls: 'is-tickets', more: `<span class="tk-says">${row}</span>` });
}
/** Says what came: one short message, nothing for nothing. */
export function ticketToast(app, what) {
  if (has(what).length) ticketMessage(app, '티켓을 받았어요', what);
}
