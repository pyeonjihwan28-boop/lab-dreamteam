// select-menu.js - the game's own list for every choice out of many (the user's request of 2026-12-20: "요거 밑에 선택하는
// 항목 박스 재디자인"). One wiring for the whole document, no screen has to know about it. It serves two controls, and both keep
// .value and fire `input` and `change` like the browser's own:
// - pickHTML() (ui.js), a button with its options in data-pick. On phones the list is a sheet from below.
// - a <select>. Only its list is ours, and a device with nothing but a finger keeps its own picker, which is made for one.
//
// Opens on a press, or with Enter, Space, an arrow or F4. In the list: arrows, Home, End, a letter jumps to the next row that
// starts with it, Enter and Space choose, Escape and Tab close; so do a press outside, scrolling and a resize. The focus stays
// on the control all the time. The list stands in the top layer (popover), so no dialog and no edge can cut it off.

const MENU_ID = 'sel-menu';
let open = null; // { at, menu, items, active, off() }

const mq = (win, q) => { try { return typeof win.matchMedia === 'function' && win.matchMedia(q).matches; } catch { return false; } };
const fingerOnly = (win) => mq(win, '(pointer: coarse)') && !mq(win, '(any-pointer: fine)');
const isPick = (el) => !!(el && el.dataset && el.dataset.pick !== undefined);
const isSelect = (el) => !!el && el.tagName === 'SELECT' && !el.multiple && !(Number(el.size) > 1) && el.options.length > 0;
const controlOf = (t) => { const el = t && t.closest ? t.closest('select, [data-pick]') : null; return el && !el.disabled && (isPick(el) || isSelect(el)) ? el : null; };

/** [{ index, text, off }] and the index of the chosen one. */
function choices(el) {
  if (!isPick(el)) return [Array.from(el.options).map((o, index) => ({ index, text: o.label || o.textContent || '', off: o.disabled, hidden: o.hidden })).filter((o) => !o.hidden), el.selectedIndex];
  let list = [];
  try { list = JSON.parse(el.dataset.pick); } catch { list = []; }
  return [list.map(([value, text], index) => ({ index, value: String(value), text: String(text) })), list.findIndex(([value]) => String(value) === el.value)];
}

/** Closes the list if one is open. focus = give the keyboard focus back to its control. */
export function closeSelectMenu(focus = false) {
  if (!open) return;
  const { at, menu, off } = open;
  open = null;
  off();
  menu.remove();
  at.classList.remove('is-open');
  if (isPick(at)) at.setAttribute('aria-expanded', 'false'); else at.removeAttribute('aria-expanded');
  at.removeAttribute('aria-controls');
  at.removeAttribute('aria-activedescendant');
  if (focus) { try { at.focus({ preventScroll: true }); } catch { /* ignore */ } }
}

function setActive(i, scroll = true) {
  if (!open) return;
  const k = Math.max(0, Math.min(open.items.length - 1, i));
  open.active = k;
  open.items.forEach((el, j) => el.classList.toggle('is-active', j === k));
  open.at.setAttribute('aria-activedescendant', open.items[k].id);
  if (scroll) { try { open.items[k].scrollIntoView({ block: 'nearest' }); } catch { /* ignore */ } }
}

function choose(i) {
  const el = open && open.items[i];
  if (!el || el.getAttribute('aria-disabled') === 'true') return;
  const at = open.at, [list, was] = choices(at), index = Number(el.dataset.index);
  closeSelectMenu(true);
  if (was === index) return;
  if (isPick(at)) {
    const now = list[index];
    at.value = now.value;
    const line = at.querySelector('.k-l');
    if (line) line.textContent = now.text;
    if (at.dataset.say) at.setAttribute('aria-label', `${at.dataset.say}: ${now.text}`);
  } else at.selectedIndex = index;
  const Ev = at.ownerDocument.defaultView.Event;
  at.dispatchEvent(new Ev('input', { bubbles: true }));
  at.dispatchEvent(new Ev('change', { bubbles: true }));
}

function place(menu, at, win) {
  const r = at.getBoundingClientRect(), vw = win.innerWidth, vh = win.innerHeight, gap = 6, edge = 8;
  const below = vh - r.bottom - gap - edge, above = r.top - gap - edge;
  const up = below < Math.min(menu.scrollHeight, 220) && above > below;
  menu.style.minWidth = `${Math.round(Math.max(r.width, 168))}px`;
  menu.style.maxHeight = `${Math.round(Math.max(120, Math.min(446, up ? above : below)))}px`;
  menu.style.left = `${Math.round(Math.max(edge, Math.min(r.left, vw - edge - Math.max(menu.offsetWidth, r.width))))}px`;
  if (up) menu.style.bottom = `${Math.round(vh - r.top + gap)}px`;
  else menu.style.top = `${Math.round(r.bottom + gap)}px`;
}

/** Opens the game's list for a control (closing another one). Returns the list, or null when it cannot. */
export function openSelectMenu(at) {
  closeSelectMenu(false);
  const [list, chosen] = choices(at);
  if (!list.length) return null;
  const doc = at.ownerDocument, win = doc.defaultView;
  const sheet = isPick(at) && mq(win, '(max-width: 560px), (max-height: 500px)');
  const label = at.dataset.say || at.getAttribute('aria-label') || (at.labels && at.labels[0] ? at.labels[0].textContent.trim() : '');
  const make = (tag, cls, text) => { const el = doc.createElement(tag); el.className = cls; if (text !== undefined) el.textContent = text; return el; };
  const menu = make('div', `sel-menu${sheet ? ' is-sheet' : ''}`);
  menu.id = MENU_ID;
  menu.setAttribute('role', 'listbox');
  if (label) menu.setAttribute('aria-label', label);
  if (sheet && label) { const h = make('div', 'sel-h', label); h.setAttribute('role', 'presentation'); menu.append(h); }
  const items = list.map((o) => {
    const el = make('div', `sel-opt${o.index === chosen ? ' is-on' : ''}`, o.text);
    el.id = `${MENU_ID}-${o.index}`;
    el.dataset.index = o.index;
    el.setAttribute('role', 'option');
    el.setAttribute('aria-selected', String(o.index === chosen));
    if (o.off) el.setAttribute('aria-disabled', 'true');
    menu.append(el);
    return el;
  });
  (at.closest('dialog[open]') || doc.body).append(menu);
  if (typeof menu.showPopover === 'function') { menu.setAttribute('popover', 'manual'); try { menu.showPopover(); } catch { /* the fixed layer will do */ } }
  if (!sheet) place(menu, at, win);
  at.classList.add('is-open');
  at.setAttribute('aria-expanded', 'true');
  at.setAttribute('aria-controls', MENU_ID);

  let typed = '', typedAt = 0;
  const onKey = (e) => {
    const k = e.key, go = { ArrowDown: open.active + 1, ArrowUp: open.active - 1, Home: 0, PageUp: 0, End: items.length - 1, PageDown: items.length - 1 }[k];
    if (k === 'Tab') { closeSelectMenu(true); return; }
    if (go !== undefined) setActive(go);
    else if (k === 'Escape') closeSelectMenu(true);
    else if (k === 'Enter' || k === ' ') choose(open.active);
    else if (k && k.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const now = Date.now();
      typed = (now - typedAt > 700 ? k : typed + k).toLowerCase();
      typedAt = now;
      for (let step = typed.length > 1 ? 0 : 1; step <= items.length; step++) {
        const j = (open.active + step) % items.length;
        if (items[j].textContent.trim().toLowerCase().startsWith(typed)) { setActive(j); break; }
      }
    } else return;
    e.preventDefault();
    e.stopPropagation();
  };
  const onDown = (e) => {
    if (menu.contains(e.target) || at.contains(e.target)) return;
    closeSelectMenu(false);
    if (!sheet) return;
    // the picture under a sheet is not meant by the tap that puts the sheet away
    const stop = (ev) => { ev.preventDefault(); ev.stopPropagation(); };
    doc.addEventListener('click', stop, { capture: true, once: true });
    setTimeout(() => doc.removeEventListener('click', stop, true), 400);
  };
  const row = (e) => items.indexOf(e.target.closest('.sel-opt'));
  const onScroll = (e) => { if (!menu.contains(e.target)) closeSelectMenu(false); };
  const gone = () => closeSelectMenu(false);
  const on = [[doc, 'keydown', onKey, true], [doc, 'mousedown', onDown, true], [doc, 'scroll', onScroll, true], [win, 'resize', gone], [win, 'blur', gone]];
  for (const [el, type, fn, cap] of on) el.addEventListener(type, fn, cap);
  menu.addEventListener('mousedown', (e) => e.preventDefault()); // the focus stays on the control
  menu.addEventListener('click', (e) => { if (row(e) >= 0) choose(row(e)); });
  menu.addEventListener('mousemove', (e) => { if (row(e) >= 0) setActive(row(e), false); });
  open = { at, menu, items, active: 0, off() { for (const [el, type, fn, cap] of on) el.removeEventListener(type, fn, cap); } };
  setActive(Math.max(0, items.findIndex((el) => el.classList.contains('is-on'))));
  return menu;
}

/** One-time wiring for a document. Returns a function that removes it. */
export function installSelectMenus(doc) {
  if (!doc || !doc.defaultView) return () => {};
  const win = doc.defaultView;
  const toggle = (at) => { if (open && open.at === at) closeSelectMenu(true); else openSelectMenu(at); };
  // the browser opens the list of a <select> on mousedown, so that is where it is stopped; a button of ours takes the click
  const onDown = (e) => {
    const at = controlOf(e.target);
    if (!at || isPick(at) || e.button !== 0 || fingerOnly(win)) return;
    e.preventDefault();
    try { at.focus({ preventScroll: true }); } catch { /* ignore */ }
    toggle(at);
  };
  const onClick = (e) => { const at = controlOf(e.target); if (at && isPick(at)) toggle(at); };
  const onKey = (e) => {
    const at = open ? null : controlOf(e.target);
    if (!at || (!isPick(at) && fingerOnly(win))) return;
    if (!(isPick(at) ? ['ArrowDown', 'ArrowUp'] : ['Enter', ' ', 'ArrowDown', 'ArrowUp', 'F4']).includes(e.key)) return;
    e.preventDefault();
    openSelectMenu(at);
  };
  const on = [['mousedown', onDown], ['click', onClick], ['keydown', onKey]];
  for (const [type, fn] of on) doc.addEventListener(type, fn);
  return () => { for (const [type, fn] of on) doc.removeEventListener(type, fn); closeSelectMenu(false); };
}
