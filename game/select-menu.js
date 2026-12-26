// select-menu.js - the game's own list for every <select> (the user's request of 2026-12-20: "요거 밑에 선택하는
// 항목 박스 재디자인", with a screenshot of the browser's plain white-and-blue list under the 도감's 에디션 filter).
// The <select> elements stay as they are - the value, the label, the change event the screens listen to - and
// only the list that opens under them is ours: a dark panel with a green edge, 44 px rows, the chosen row green
// with a check. One listener set on the document: no screen has to know about it.
// - Opens on a mouse press or on Enter / Space / ArrowDown / ArrowUp / F4 on a focused select, instead of the
//   browser's list (the default of those events is prevented).
// - Not on finger-only devices (phones, tablets): they keep their own picker, which is made for
//   a finger. A select with `multiple` or `size` is left alone.
// - Keys in the list: ArrowUp / ArrowDown / Home / End move, a letter jumps to the next row that starts with it,
//   Enter / Space choose, Escape and Tab close. A click outside, a scroll of the page or a resize close it.
// - Choosing sets select.value and fires `input` and `change` (bubbling) on the select, exactly like the
//   browser's list; the focus goes back to the select.
// - Inside an open <dialog> the list is put into that dialog, so it is not hidden under the modal layer.

const MENU_ID = 'sel-menu';
let open = null; // { sel, menu, items, active, off() }

function finePointer(win) {
  try {
    if (!win || typeof win.matchMedia !== 'function') return true;
    // a finger-only device (a phone, a tablet) keeps its own picker; everything else gets the game's list
    return !(win.matchMedia('(pointer: coarse)').matches && !win.matchMedia('(any-pointer: fine)').matches);
  } catch {
    return true;
  }
}

function usable(sel) {
  return !!sel && sel.tagName === 'SELECT' && !sel.disabled && !sel.multiple && !(Number(sel.size) > 1) && sel.options.length > 0;
}

/** Closes the list if one is open. focus = give the keyboard focus back to its select. */
export function closeSelectMenu(focus = false) {
  if (!open) return;
  const cur = open;
  open = null;
  try { cur.off(); } catch { /* ignore */ }
  try { cur.menu.remove(); } catch { /* ignore */ }
  try { cur.sel.removeAttribute('aria-expanded'); } catch { /* ignore */ }
  if (focus) { try { cur.sel.focus({ preventScroll: true }); } catch { /* ignore */ } }
}

function setActive(i, scroll = true) {
  if (!open || !open.items.length) return;
  const n = open.items.length;
  const k = Math.max(0, Math.min(n - 1, i));
  open.active = k;
  open.items.forEach((el, j) => el.classList.toggle('is-active', j === k));
  try { open.menu.setAttribute('aria-activedescendant', open.items[k].id); } catch { /* ignore */ }
  if (scroll) { try { open.items[k].scrollIntoView({ block: 'nearest' }); } catch { /* ignore */ } }
}

function choose(i) {
  if (!open) return;
  const { sel, items } = open;
  const el = items[i];
  if (!el || el.getAttribute('aria-disabled') === 'true') return;
  const index = Number(el.dataset.index);
  const changed = sel.selectedIndex !== index;
  closeSelectMenu(true);
  if (!changed) return;
  sel.selectedIndex = index;
  const Ev = sel.ownerDocument.defaultView.Event;
  sel.dispatchEvent(new Ev('input', { bubbles: true }));
  sel.dispatchEvent(new Ev('change', { bubbles: true }));
}

function place(menu, sel, win) {
  const r = sel.getBoundingClientRect();
  const vw = win.innerWidth || 0;
  const vh = win.innerHeight || 0;
  const gap = 6;
  const below = vh - r.bottom - gap - 8;
  const above = r.top - gap - 8;
  const want = Math.min(menu.scrollHeight || 0, 360);
  const up = below < Math.min(want, 180) && above > below;
  const maxH = Math.max(120, Math.min(360, up ? above : below));
  const width = Math.max(r.width, 168);
  let left = r.left;
  if (vw && left + width > vw - 8) left = Math.max(8, vw - 8 - width);
  menu.style.minWidth = `${Math.round(width)}px`;
  menu.style.maxHeight = `${Math.round(maxH)}px`;
  menu.style.left = `${Math.round(left)}px`;
  if (up) {
    menu.style.top = 'auto';
    menu.style.bottom = `${Math.round(vh - r.top + gap)}px`;
    menu.classList.add('is-up');
  } else {
    menu.style.bottom = 'auto';
    menu.style.top = `${Math.round(r.bottom + gap)}px`;
  }
}

/** Opens the game's list for `sel` (closing another one). Returns the list element, or null when it cannot. */
export function openSelectMenu(sel) {
  if (!usable(sel)) return null;
  closeSelectMenu(false);
  const doc = sel.ownerDocument;
  const win = doc.defaultView;
  const menu = doc.createElement('div');
  menu.id = MENU_ID;
  menu.className = 'sel-menu';
  menu.setAttribute('role', 'listbox');
  menu.tabIndex = -1;
  const label = sel.getAttribute('aria-label') || (sel.labels && sel.labels[0] ? sel.labels[0].textContent.trim() : '');
  if (label) menu.setAttribute('aria-label', label);
  const items = [];
  Array.from(sel.options).forEach((opt, index) => {
    if (opt.hidden) return;
    const el = doc.createElement('div');
    el.className = 'sel-opt';
    el.id = `${MENU_ID}-${index}`;
    el.setAttribute('role', 'option');
    el.dataset.index = String(index);
    const on = index === sel.selectedIndex;
    el.setAttribute('aria-selected', on ? 'true' : 'false');
    if (on) el.classList.add('is-on');
    if (opt.disabled) el.setAttribute('aria-disabled', 'true');
    const tx = doc.createElement('span');
    tx.className = 'sel-opt-tx';
    tx.textContent = opt.label || opt.textContent || '';
    const mark = doc.createElement('i');
    mark.className = 'sel-opt-mark';
    mark.setAttribute('aria-hidden', 'true');
    el.append(tx, mark);
    menu.appendChild(el);
    items.push(el);
  });
  if (!items.length) return null;
  const host = sel.closest('dialog[open]') || doc.body;
  host.appendChild(menu);
  place(menu, sel, win);
  sel.setAttribute('aria-expanded', 'true');

  let typed = '';
  let typedAt = 0;
  const onKey = (e) => {
    if (!open) return;
    const k = e.key;
    if (k === 'Escape') { e.preventDefault(); e.stopPropagation(); closeSelectMenu(true); return; }
    if (k === 'Tab') { closeSelectMenu(true); return; }
    if (k === 'ArrowDown') { e.preventDefault(); setActive(open.active + 1); return; }
    if (k === 'ArrowUp') { e.preventDefault(); setActive(open.active - 1); return; }
    if (k === 'Home' || k === 'PageUp') { e.preventDefault(); setActive(0); return; }
    if (k === 'End' || k === 'PageDown') { e.preventDefault(); setActive(open.items.length - 1); return; }
    if (k === 'Enter' || k === ' ') { e.preventDefault(); e.stopPropagation(); choose(open.active); return; }
    if (k && k.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const now = Date.now();
      typed = now - typedAt > 700 ? k : typed + k;
      typedAt = now;
      const q = typed.toLowerCase();
      const n = open.items.length;
      for (let step = 1; step <= n; step++) {
        const j = (open.active + (typed.length > 1 ? step - 1 : step)) % n;
        if (open.items[j].textContent.trim().toLowerCase().startsWith(q)) { setActive(j); break; }
      }
      e.preventDefault();
    }
  };
  const onDown = (e) => {
    if (!open) return;
    const t = e.target;
    if (t instanceof win.Element && (t.closest(`#${MENU_ID}`) || t === sel)) return;
    closeSelectMenu(false);
  };
  const onClick = (e) => {
    const el = e.target instanceof win.Element ? e.target.closest('.sel-opt') : null;
    if (!el || !open) return;
    e.preventDefault();
    choose(open.items.indexOf(el));
  };
  const onMove = (e) => {
    const el = e.target instanceof win.Element ? e.target.closest('.sel-opt') : null;
    if (el && open) setActive(open.items.indexOf(el), false);
  };
  const onScroll = (e) => {
    if (!open) return;
    if (e.target instanceof win.Node && menu.contains(e.target)) return;
    closeSelectMenu(false);
  };
  const onResize = () => closeSelectMenu(false);
  doc.addEventListener('keydown', onKey, true);
  doc.addEventListener('mousedown', onDown, true);
  doc.addEventListener('scroll', onScroll, true);
  win.addEventListener('resize', onResize);
  win.addEventListener('blur', onResize);
  menu.addEventListener('click', onClick);
  menu.addEventListener('mousemove', onMove);
  open = {
    sel, menu, items, active: 0,
    off() {
      doc.removeEventListener('keydown', onKey, true);
      doc.removeEventListener('mousedown', onDown, true);
      doc.removeEventListener('scroll', onScroll, true);
      win.removeEventListener('resize', onResize);
      win.removeEventListener('blur', onResize);
    },
  };
  const start = items.findIndex((el) => el.classList.contains('is-on'));
  setActive(start >= 0 ? start : 0);
  return menu;
}

/** One-time wiring for a document: every select opens the game's list. Returns a function that removes it. */
export function installSelectMenus(doc) {
  if (!doc || !doc.defaultView) return () => {};
  const win = doc.defaultView;
  const onMouseDown = (e) => {
    if (e.button !== 0 || !finePointer(win)) return;
    const sel = e.target instanceof win.Element ? e.target.closest('select') : null;
    if (!usable(sel)) return;
    e.preventDefault();
    try { sel.focus({ preventScroll: true }); } catch { /* ignore */ }
    if (open && open.sel === sel) closeSelectMenu(true);
    else openSelectMenu(sel);
  };
  const onKeyDown = (e) => {
    if (open || !finePointer(win)) return;
    const sel = e.target;
    if (!(sel instanceof win.Element) || !usable(sel)) return;
    const k = e.key;
    if (k === 'Enter' || k === ' ' || k === 'ArrowDown' || k === 'ArrowUp' || k === 'F4') {
      e.preventDefault();
      openSelectMenu(sel);
    }
  };
  doc.addEventListener('mousedown', onMouseDown);
  doc.addEventListener('keydown', onKeyDown);
  return () => {
    doc.removeEventListener('mousedown', onMouseDown);
    doc.removeEventListener('keydown', onKeyDown);
    closeSelectMenu(false);
  };
}
