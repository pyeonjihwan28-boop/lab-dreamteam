// sprites.js - a drawing that many things show at once (the player of a card, a lab's badge, an icon) lies in the page a single
// time; what shows it is a <use>. 84 cards cost three nodes each instead of forty, and the browser parses every path once.

const NS = 'http://www.w3.org/2000/svg';
let host = null;
const have = new Set();

/** Puts a drawing into the page once. False where there is no page (tests in node). */
function put(id, make) {
  if (typeof document === 'undefined' || !document.body) return false;
  if (!host || !host.isConnected) {
    host = document.createElementNS(NS, 'svg');
    for (const [k, v] of [['id', 'ldt-art'], ['width', '0'], ['height', '0'], ['aria-hidden', 'true'], ['focusable', 'false'], ['style', 'position:absolute;width:0;height:0;overflow:hidden']]) host.setAttribute(k, v);
    document.body.appendChild(host);
    have.clear();
  }
  if (!have.has(id)) { host.insertAdjacentHTML('beforeend', `<g id="${id}">${make()}</g>`); have.add(id); }
  return true;
}

/** What to write where the drawing is shown: a <use> of it, or the drawing itself without a page. */
export const shared = (id, make) => (put(id, make) ? `<use href="#${id}"/>` : make());
