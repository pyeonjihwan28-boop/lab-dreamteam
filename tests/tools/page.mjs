// A page for tests in plain node: just enough of a document for the game's screens to be built, to run and to be pressed. It draws nothing and lays nothing out.
// An element is made the first time a screen asks for its selector and stays the same one, so what the screen writes into it can be read (page.$('#lv-end-text').textContent);
// what a screen wrote as a whole stands in root.innerHTML. import it before the game's screens: they look for `window` and `document` when they are loaded.
import fs from 'node:fs';
const noop = () => {};
class Classes { constructor() { this.s = new Set(); } add(...a) { a.forEach((x) => this.s.add(x)); } remove(...a) { a.forEach((x) => this.s.delete(x)); } contains(x) { return this.s.has(x); } toggle(x, on = !this.s.has(x)) { if (on) this.s.add(x); else this.s.delete(x); return on; } }
export class El {
  constructor(page, sel = '') {
    Object.assign(this, { page, sel, id: /^#([\w-]+)$/.test(sel) ? sel.slice(1) : '', hidden: false, disabled: false, textContent: '', innerHTML: '', className: '', value: '', isConnected: true, style: new Proxy({}, { get: (t, k) => t[k] ?? (k === 'setProperty' ? (a, b) => { t[a] = b; } : k === 'removeProperty' ? noop : ''), set: (t, k, v) => { t[k] = v; return true; } }), dataset: {}, classList: new Classes(), attrs: {}, kids: new Map(), on: {}, ownerDocument: page.document, clientWidth: 0, clientHeight: 0, offsetWidth: 0, scrollTop: 0, parentNode: null, children: [], childNodes: [] });
  }
  get firstChild() { return this.querySelector('>first'); }
  querySelector(q) { if (!this.kids.has(q)) this.kids.set(q, new El(this.page, q)); return this.kids.get(q); }
  querySelectorAll() { return []; }
  closest(q) { return this.is && !this.is.includes(q) ? null : this; }
  contains() { return false; } matches() { return false; }
  setAttribute(k, v) { this.attrs[k] = String(v); } getAttribute(k) { return this.attrs[k] ?? null; } removeAttribute(k) { delete this.attrs[k]; } hasAttribute(k) { return k in this.attrs; } toggleAttribute(k, on) { if (on) this.attrs[k] = ''; else delete this.attrs[k]; }
  addEventListener(k, f) { (this.on[k] ||= new Set()).add(f); } removeEventListener(k, f) { this.on[k]?.delete(f); }
  dispatchEvent(e) { for (const f of this.on[e.type] || []) f(e); return true; }
  append(...a) { for (const x of a) if (x instanceof El) { x.parentNode = this; if (x.id) this.kids.set(`#${x.id}`, x); } } appendChild(x) { this.append(x); return x; } prepend(...a) { this.append(...a); } before() {} after() {} insertAdjacentHTML(_, h) { this.innerHTML += h; } insertAdjacentElement() {} remove() { this.isConnected = false; } replaceChildren() {} replaceWith() {} insertBefore(x) { this.append(x); return x; }
  focus() { this.page.document.activeElement = this; } blur() {} scrollIntoView() {} setPointerCapture() {} releasePointerCapture() {}
  click() { if (this.disabled) return; this.page.press(this); }
  getBoundingClientRect() { return { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0, x: 0, y: 0 }; }
}
/** A page: { window, document, root, box (localStorage as a Map), $(sel), press(act | element), html(sel) }. It becomes globalThis.window and document. */
export function makePage() {
  const box = new Map(), page = { box };
  const on = {}, listen = { addEventListener: (k, f) => { (on[k] ||= new Set()).add(f); }, removeEventListener: (k, f) => { on[k]?.delete(f); } };
  const localStorage = { getItem: (k) => (box.has(k) ? box.get(k) : null), setItem: (k, v) => { box.set(k, String(v)); }, removeItem: (k) => { box.delete(k); } };
  const document = page.document = { activeElement: null, hidden: false, visibilityState: 'visible', addEventListener: noop, removeEventListener: noop, createElement: (t) => new El(page, t), createElementNS: (_, t) => new El(page, t), createTextNode: () => new El(page), getElementById: () => null, querySelector: () => null, querySelectorAll: () => [], fonts: { load: async () => [], ready: Promise.resolve() } };
  document.body = new El(page, 'body'); document.documentElement = new El(page, 'html'); document.head = new El(page, 'head');
  const window = page.window = { document, localStorage, ...listen, fire: (k, e = {}) => { for (const f of on[k] || []) f({ type: k, ...e }); }, getComputedStyle: () => ({ display: 'none', getPropertyValue: () => '' }), requestAnimationFrame: () => 0, cancelAnimationFrame: noop, matchMedia: () => ({ matches: false, addEventListener: noop, removeEventListener: noop }), navigator: {}, setTimeout, clearTimeout, setInterval, clearInterval, performance, innerWidth: 390, innerHeight: 844, devicePixelRatio: 1 };
  document.defaultView = window;
  page.root = new El(page, 'root'); page.root.contains = () => true;
  page.$ = (q) => page.root.querySelector(q);
  /** A press on what carries data-act (as the screens hear it: one listener on the root). */
  page.press = (x, data = {}) => { const el = x instanceof El ? x : new El(page); if (!(x instanceof El)) el.dataset = { act: x, ...data }; if (typeof page.root.onclick === 'function') return page.root.onclick({ type: 'click', target: el, isTrusted: false, detail: 0, preventDefault: noop, stopPropagation: noop }); return undefined; };
  globalThis.window = window; globalThis.document = document; globalThis.localStorage = localStorage;
  return page;
}
/** The clock the matches run by goes `times` as fast, and chance is the same in every run. */
export function hurry(times = 12, seed = 7) {
  const real = globalThis.performance, t0 = real.now(), now = () => t0 + (real.now() - t0) * times;
  Object.defineProperty(globalThis, 'performance', { value: { now, timeOrigin: real.timeOrigin, mark: noop, measure: noop, getEntriesByType: () => [] }, configurable: true, writable: true });
  let a = seed; Math.random = () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export const until = async (fn, ms = 15000, what = '') => { const t = Date.now(); while (!fn()) { if (Date.now() - t > ms) throw new Error(`waited ${ms} ms${what ? `: ${what}` : ''}`); await new Promise((r) => { setTimeout(r, 20); }); } };
export const saveOf = (name) => { const raw = JSON.parse(fs.readFileSync(new URL(`../saves/${name}.json`, import.meta.url), 'utf8')); return raw.save || raw; };
