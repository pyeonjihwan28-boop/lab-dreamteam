// avatar.js - the round picture of an account, wherever an account is shown (the user's "순위표나 이런거 같은 계정 프로필을 볼수 있는
// 곳도 다 선수 사진으로", 2026-12-23): the head of the player its owner chose, else of their 대표 선수 (profile.js `face`).
//
// accountHTML(uid, name) draws what is known at once: the head, or the first letter of the name while that account's profile has not
// been read. watchFaces(app) then reads the missing profiles together (each account once) and puts the heads in where the letters stand.

import { esc } from './components.js';
import { faceURL } from './faces.js';
import { headPicture } from './man.js';
import * as L from './logic.js';

const AGAIN_MS = 60000;      // an account whose profile could not be read is asked for again after this
let host = null;             // the app, once watchFaces has it
const asked = new Map();     // uid -> when its profile was asked for

const inner = (name, face) => {
  let url = '';
  try { url = face ? faceURL(face.person, 'small') || headPicture(face, 160) : ''; } catch { url = ''; }
  return url ? `<img src="${esc(url)}" alt="" draggable="false">` : esc(Array.from(String(name || '').trim())[0] || '?');
};

/** The round badge: the head of `face` (a card) where one is given, else the first letter of the name ('?' without one). */
export function avatarHTML(name, { size = 'md', friend = false, face = null, uid = '' } = {}) {
  const body = inner(name, face), pic = body.startsWith('<img');
  return `<span class="so-av so-av--${size}${friend ? ' is-friend' : ''}${pic ? ' is-face' : ''}"${uid && !pic ? ` data-av="${esc(uid)}"` : ''} aria-hidden="true">${body}</span>`;
}

/** The card whose player stands for this account: null = it has none; undefined = its profile has not been read yet. */
function faceOf(uid) {
  try {
    if (!host || !uid) return undefined;
    const ps = host.profiles;
    if (ps && typeof ps.mine === 'function' && ps.mine() === uid) return L.faceCard(host.save);
    const p = ps && typeof ps.peek === 'function' ? ps.peek(uid) : undefined;
    return p === undefined ? undefined : (p && host.db.byId[p.face]) || null;
  } catch { return undefined; }
}

/** The round badge of an account of the shared store. */
export const accountHTML = (uid, name, o = {}) => avatarHTML(name, { ...o, uid: String(uid || ''), face: faceOf(uid) || null });

/** My own round badge. */
export function myHTML(app, name = L.profileName(app.save), o = {}) {
  let face = null;
  try { face = L.faceCard(app.save); } catch { face = null; }
  return avatarHTML(name, { ...o, face });
}

/** Puts the heads in for the letters under `root` whose accounts are known by now; returns the accounts still to be read. */
function fill(root) {
  const want = new Set(), t = Date.now();
  for (const el of root.querySelectorAll('.so-av[data-av]')) {
    const uid = el.getAttribute('data-av'), face = faceOf(uid);
    if (face === undefined) { if (t - (asked.get(uid) ?? -Infinity) >= AGAIN_MS) want.add(uid); continue; }
    const body = inner('', face);
    if (body.startsWith('<img')) { el.innerHTML = body; el.classList.add('is-face'); }
    el.removeAttribute('data-av');
  }
  return [...want];
}

/** Looks after every round badge of the page from now on. */
export function watchFaces(app, doc = globalThis.document) {
  host = app;
  if (!doc || !doc.body || typeof MutationObserver === 'undefined') return;
  let due = 0;
  const look = async () => {
    due = 0;
    try {
      const want = fill(doc);
      if (!want.length || !app.profiles || doc.visibilityState === 'hidden') return;
      const t = Date.now();
      want.forEach((u) => asked.set(u, t));
      await app.profiles.getMany(want);
      fill(doc);
    } catch { /* the letters stay */ }
  };
  // a list is drawn in one go: one look a moment after it, not one per row
  new MutationObserver((ms) => { if (!due && ms.some((m) => m.addedNodes.length)) due = setTimeout(look, 30); }).observe(doc.body, { childList: true, subtree: true });
}
