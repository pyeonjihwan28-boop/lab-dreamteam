// ui.js - builders of the shared pieces (reference). Pure strings, esc() on every dynamic text, no app import.
import { iconHTML, esc, fmt } from './components.js';
import { tabler } from './tabler.js';
import { wordSVG } from './lettering.js';
import { SLASH } from './palette.js';
export { esc, fmt, tabler, wordSVG };
export const ic = (name, size = 22) => iconHTML(name, { size });
const r2 = (n) => Math.round(n * 100) / 100;
/** n slashes, `on` of them in the current colour, the rest in --k-off: the mark (3), picks (7), missions (3), dribble (5). */
export function steps(n = 3, on = n, { cls = '', label = '', w = 0.3, gap = 0.17, now = -1 } = {}) {
  const h = 100, W = h * w, G = h * gap, dx = h * SLASH, tot = n * W + (n - 1) * G + dx; let d = '';
  for (let i = 0; i < n; i++) { const x = i * (W + G); d += `<path d="M${r2(x + dx)} 0h${r2(W)}l${r2(-dx)} ${h}h${r2(-W)}z" fill="${i === now ? 'var(--k-field)' : i < on ? 'currentColor' : 'var(--k-off)'}"/>`; }
  return `<svg class="k-steps ${cls}" viewBox="0 0 ${r2(tot)} ${h}" ${label ? `role="img" aria-label="${esc(label)}"` : 'aria-hidden="true"'} focusable="false">${d}</svg>`;
}
export const n = (v, cls = '', size = '') => `<span class="k-n ${cls}"${size ? ` style="font-size:${size}"` : ''}>${v}</span>`;
/** "1억 8,412만", "+80,000", "38분": digits in the numeral face at 1.25 x, units in Hangul, one line. */
export const amt = (t) => String(t).replace(/[+−±]?[\d][\d,.:]*/g, (m) => `<span class="k-in">${m}</span>`);
export const nin = (v) => `<span class="k-in">${v}</span>`;
export const l = (t, cls = '') => `<span class="k-l ${cls}">${t}</span>`;
export const meter = (v, { from = null, label = '', cls = '' } = {}) => `<span class="k-meter ${cls}" role="img" aria-label="${esc(label)}"><i style="--v:${from === null ? v : Math.min(v, from)}"></i>${from === null ? '' : `<i class="${v >= from ? 'is-new' : 'is-lost'}" style="--from:${from};--v:${v}"></i>`}</span>`;
export const badge = (v, say) => `<span class="badge" aria-hidden="true">${esc(v)}</span><span class="sr-only">${esc(say)}</span>`;
export const song = (t = 'Drift - Bonobo') => `<span class="k-song" id="bgm-now">${ic('music', 20)}${l(esc(t))}</span>`;
export const home = () => `<button type="button" class="k-home" id="btn-home" aria-label="로비로">${steps(3)}</button>`;
/** The top strap: home, title, a middle that may shrink to nothing, the wallet. It cannot overflow: only the middle and the title give way. */
export const bar = (title, { mid = '', coins = '', cls = '' } = {}) => `<header class="k-bar ${cls}">${home()}<h1>${l(esc(title))}</h1><div class="k-bar-mid">${mid}</div><div class="k-wallet">${coins ? `<span>${ic('coin', 24)}${n(coins)}</span>` : ''}</div></header>`;
/** 마이크 and 상대 소리 of a match between two people: two plates with a sign and three slashes for the level. No words here, the words are their names (aria-label). */
export const voice = ({ mic = false, spk = true, lv = [0, 0] } = {}) => `<div class="k-voice" id="lv-voice" role="group" aria-label="음성">${[['lv-mic', 'mic', mic, 'mic', 'mic-off', ['마이크 켜기', '마이크 켜짐'], lv[0]], ['lv-spk', 'spk', spk, 'sound', 'mute', ['상대 소리 꺼짐', '상대 소리 켜짐'], lv[1]]].map(([id, act, on, a, b, t, v]) => `<button type="button" id="${id}" data-act="${act}" aria-pressed="${on}" aria-label="${t[+on]}">${ic(on ? a : b, 22)}${steps(3, on ? v : 0)}</button>`).join('')}</div>`;
export const foot = (extra = '', cls = 'folds') => `<footer class="k-foot ${cls}">${song()}<span style="flex:1"></span>${extra}<button type="button" class="k-link" id="lab-fab">${l('랩')}</button></footer>`;
export const ready = (extra = []) => Promise.all([...['500 16px', '700 16px', '900 20px'].map((f) => document.fonts.load(`${f} "Gothic A1"`, '편지환')), ...['500 20px', '800 20px', '900 40px'].map((f) => document.fonts.load(`${f} "Barlow Condensed"`, '0123')), ...extra]).then(() => document.fonts.ready).then(() => Promise.all([...document.images].map((i) => (i.complete ? null : new Promise((r) => { i.onload = i.onerror = r; }))))).then(() => { window.__ready = true; });
