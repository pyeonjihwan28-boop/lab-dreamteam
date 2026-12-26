// live-pad.js - a gamepad as another pair of hands: reading it (the browser's standard mapping), its rumble, and finding one's
// way through every screen of the game with it. The match itself is played with it in live-input.js.
// A pad is never announced by a menu: who presses a button on one is playing with it from then on.

/** The buttons by their place in the standard mapping. */
export const PAD = Object.freeze({ A: 0, B: 1, X: 2, Y: 3, LB: 4, RB: 5, LT: 6, RT: 7, BACK: 8, START: 9, LS: 10, RS: 11, UP: 12, DOWN: 13, LEFT: 14, RIGHT: 15 });
/** A stick: nothing inside DEAD, all of it from FULL on (its springs never reach 1 everywhere). */
const DEAD = 0.18, FULL = 0.92;
/** A trigger pulled this far is a button pressed. */
const PULL = 0.35;

/** Where a stick points: { x, y } with a length 0..1. The dead zone is round and the rest grows from nothing, so slow is possible and no way is favoured. */
export function stickOf(x, y, dead = DEAD, full = FULL) {
  const l = Math.hypot(x || 0, y || 0);
  if (!(l > dead)) return { x: 0, y: 0 };
  const k = Math.min(1, (l - dead) / (full - dead)) / l;
  return { x: x * k, y: y * k };
}

/** The pad that was used last, read now: { pad, down (bits by PAD), stick, right }, or null while there is none. */
export function readPad(win) {
  let list = null;
  try { list = win.navigator && typeof win.navigator.getGamepads === 'function' ? win.navigator.getGamepads() : null; } catch (err) { /* not allowed in this frame */ }
  let g = null;
  for (const p of list || []) if (p && p.connected !== false && p.buttons && p.buttons.length > 9 && p.axes && p.axes.length > 1 && (!g || (p.timestamp || 0) > (g.timestamp || 0))) g = p;
  if (!g) return null;
  let down = 0;
  for (let i = 0; i < Math.min(16, g.buttons.length); i++) { const b = g.buttons[i]; if (b && (b.pressed || b.value > PULL)) down |= 1 << i; }
  return { pad: g, down, stick: stickOf(g.axes[0], g.axes[1]), right: stickOf(g.axes[2], g.axes[3]) };
}

/** What is printed on the buttons of this pad, by PAD: PlayStation, Nintendo, or as on most others. */
export function padNames(id = '') {
  if (/054c|playstation|dualshock|dualsense|ps[345]/i.test(id)) return ['×', '○', '□', '△', 'L1', 'R1', 'L2', 'R2', 'CREATE', 'OPTIONS'];
  if (/057e|nintendo|switch|joy-con/i.test(id)) return ['B', 'A', 'Y', 'X', 'L', 'R', 'ZL', 'ZR', '−', '+'];
  return ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'VIEW', 'MENU'];
}

/** The pad shakes for `ms`, strong (the heavy motor) and weak 0..1. Nothing where it cannot. */
export function rumble(win, ms, strong, weak) {
  const g = readPad(win), v = g && g.pad.vibrationActuator, h = g && g.pad.hapticActuators && g.pad.hapticActuators[0];
  try {
    if (v && typeof v.playEffect === 'function') { const p = v.playEffect('dual-rumble', { startDelay: 0, duration: ms, strongMagnitude: strong, weakMagnitude: weak }); if (p && p.catch) p.catch(() => {}); } else if (h && typeof h.pulse === 'function') h.pulse(Math.max(strong, weak), ms);
  } catch (err) { /* a pad without motors */ }
}

/**
 * What the hands feel of an event of the match, as [ms, strong, weak], or null: my own man's doings and the big moments, each
 * of them different, and nothing for what happens all the time. me = my side, mine = the man I steer.
 */
export function feltOf(ev, me, mine) {
  const side = (i) => (i < 0 ? -1 : i < 7 ? 0 : 1), hit = ev.power || 0;
  switch (ev.name) {
    case 'goal': case 'own': return ev.extra === me ? [520, 1, 0.8] : [260, 0.6, 0.1];
    case 'post': case 'bar': return [170, 0.9, 0.5];
    case 'shot': case 'finesse': case 'power': case 'chip': case 'volley': case 'header': return ev.actor === mine ? [60, 0.15 + hit * 0.35, 0.4] : null;
    case 'catch': case 'parry': return ev.extra ? [110, 0.45, 0.6] : null;
    case 'steal': case 'slide': return ev.actor === mine ? [90, 0.5, 0.5] : ev.other === mine || (ev.other >= 0 && side(ev.other) === me && ev.extra) ? [130, 0.75, 0.15] : null;
    case 'clash': return ev.actor === mine || ev.other === mine ? [80, 0.2 + hit * 0.5, 0.2] : null;
    case 'dribble': return ev.actor === mine ? [70, 0, 0.45] : null;
    case 'pkin': case 'pkno': return [300, 0.8, 0.4];
    case 'end': return [320, 0.4, 0.4];
    default: return null;
  }
}

/* ------------------------------------------------------------------ the screens */

/** A direction held: the focus moves on after the first and then after every further one of these (ms). */
const AGAIN = [360, 115];
const STEPS = [[PAD.UP, 0, -1], [PAD.DOWN, 0, 1], [PAD.LEFT, -1, 0], [PAD.RIGHT, 1, 0]];
const FOCUS = 'button, a[href], input:not([type="hidden"]), select, textarea, summary, [role="button"], [tabindex]:not([tabindex="-1"])';

/** What can be pressed now: on the topmost dialog when one is open, else on the page. */
function choices(doc) {
  const open = [...doc.querySelectorAll('dialog[open]')], scope = open.length ? open[open.length - 1] : doc.body;
  return [...scope.querySelectorAll(FOCUS)].filter((e) => {
    if (e.disabled || e.getAttribute('aria-disabled') === 'true' || e.closest('[hidden], [inert]')) return false;
    const r = e.getBoundingClientRect();
    return r.width > 1 && r.height > 1 && (typeof e.checkVisibility !== 'function' || e.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }));
  });
}
/**
 * From the box `a` in the direction (dx, dy): how far away the box `b` is, or Infinity when it does not lie there. What lies
 * straight ahead comes before what is a little nearer and off to the side.
 */
export function wayTo(a, b, dx, dy) {
  const gap = dx > 0 ? b.left - a.right : dx < 0 ? a.left - b.right : dy > 0 ? b.top - a.bottom : a.top - b.bottom;
  const mid = dx ? (b.left + b.right - a.left - a.right) / 2 * dx : (b.top + b.bottom - a.top - a.bottom) / 2 * dy;
  if (gap < -4 && mid < 6) return Infinity;
  if (mid <= 0) return Infinity;
  const off = dx ? Math.max(0, b.top - a.bottom, a.top - b.bottom) : Math.max(0, b.left - a.right, a.left - b.right);
  const aside = dx ? Math.abs(b.top + b.bottom - a.top - a.bottom) / 2 : Math.abs(b.left + b.right - a.left - a.right) / 2;
  return Math.max(0, gap) + off * 3 + aside * 0.35;
}

/**
 * The d-pad and the left stick move the focus over whatever screen is open, A presses, B goes back, the right stick scrolls.
 * match = what the match on the screen says to it: { taken() (it has the pad for itself now), back() and start() (true: B or
 * Start was for it) }. Runs only while a pad is there. Returns a function that ends it.
 */
export function padMenus(win, match = {}) {
  if (typeof win.addEventListener !== 'function') return () => {};   // (a page that is only pretended)
  const doc = win.document, ask = (what) => (typeof match[what] === 'function' ? !!match[what]() : false);
  let raf = 0, was = -1, dir = -1, next = 0, away = false;
  const show = (e) => {
    for (const x of doc.querySelectorAll('[data-pad]')) x.removeAttribute('data-pad');
    if (!e) return;
    e.setAttribute('data-pad', '');   // (the ring round it: :focus-visible is not sure to show after a mouse was used)
    try { e.focus({ preventScroll: true, focusVisible: true }); } catch (err) { /* ignore */ }
    try { e.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch (err) { /* ignore */ }
  };
  const onScreen = (e) => { const r = e.getBoundingClientRect(); return r.bottom > 0 && r.top < win.innerHeight && r.right > 0 && r.left < win.innerWidth; };
  /** Where one begins: the main button that can be seen, else the first there is. */
  const first = (all) => all.find((e) => e.classList.contains('btn-primary') && onScreen(e)) || all.find(onScreen) || all[0];
  const step = (dx, dy) => {
    const all = choices(doc), cur = doc.activeElement;
    if (!all.length) return;
    if (!cur || !all.includes(cur)) { show(first(all)); return; }
    if (dx && cur.matches('input[type="range"]')) {
      const s = Number(cur.step) || 1, v = Math.max(Number(cur.min) || 0, Math.min(cur.max === '' ? 100 : Number(cur.max), Number(cur.value) + dx * Math.max(s, ((Number(cur.max) || 100) - (Number(cur.min) || 0)) / 20)));
      cur.value = String(v);
      for (const t of ['input', 'change']) cur.dispatchEvent(new win.Event(t, { bubbles: true }));
      return;
    }
    const a = cur.getBoundingClientRect();
    let best = null, bd = Infinity;
    for (const e of all) { if (e === cur || cur.contains(e)) continue; const d = wayTo(a, e.getBoundingClientRect(), dx, dy); if (d < bd) { bd = d; best = e; } }
    if (best) show(best);
  };
  const press = () => {
    const calm = doc.querySelector('[data-calm]');   // the match has just ended and A was still the pass (ui.js calmHands)
    if (calm) { calm.dispatchEvent(new win.Event('calm')); return; }
    const all = choices(doc), cur = doc.activeElement;
    if (cur && all.includes(cur)) { cur.click(); return; }
    // nothing chosen yet: where there is just one main button it is meant, else the choice begins
    const main = all.filter((e) => e.classList.contains('btn-primary') && onScreen(e));
    if (main.length === 1) main[0].click(); else if (all.length) show(first(all));
  };
  const back = () => {
    const open = [...doc.querySelectorAll('dialog[open]')], d = open[open.length - 1];
    if (d) { const e = new win.Event('cancel', { cancelable: true }); if (d.dispatchEvent(e) && d.open) d.close(); return; }
    if (ask('back')) return;
    const b = doc.querySelector('.view-head [data-act="home"], .view-head [data-act="quit"], [data-act="back"]');
    if (b) b.click();
  };
  const look = () => {
    raf = 0;
    const g = readPad(win);
    if (!g) { was = -1; show(null); return; }   // (gone: gamepadconnected starts it again)
    raf = win.requestAnimationFrame(look);
    // (a button that ended the match's turn, Start for the pause, is not pressed once more here)
    const now = win.performance.now(), went = was < 0 || away ? 0 : g.down & ~was;
    was = g.down;
    away = doc.hidden || ask('taken');
    if (away) { dir = -1; return; }
    if ((went >> PAD.A) & 1) press();
    if ((went >> PAD.B) & 1) back();
    if ((went >> PAD.START) & 1) ask('start');
    let to = STEPS.findIndex(([n]) => (g.down >> n) & 1);
    if (to < 0 && Math.hypot(g.stick.x, g.stick.y) > 0.5) to = Math.abs(g.stick.x) > Math.abs(g.stick.y) ? (g.stick.x < 0 ? 2 : 3) : g.stick.y < 0 ? 0 : 1;
    if (to !== dir) { dir = to; next = now + AGAIN[0]; if (to >= 0) step(STEPS[to][1], STEPS[to][2]); } else if (to >= 0 && now >= next) { next = now + AGAIN[1]; step(STEPS[to][1], STEPS[to][2]); }
    if (g.right.y) { const e = doc.querySelector('dialog[open] .dlg-body') || doc.scrollingElement; if (e) e.scrollTop += g.right.y * 16; }
  };
  const on = () => { if (!raf) raf = win.requestAnimationFrame(look); };
  win.addEventListener('gamepadconnected', on);
  if (readPad(win)) on();
  return () => { win.removeEventListener('gamepadconnected', on); if (raf) win.cancelAnimationFrame(raf); raf = 0; };
}
