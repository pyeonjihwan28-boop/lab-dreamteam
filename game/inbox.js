// inbox.js - 우편함: what other accounts send to an account (the user's "친추 요청 보낼수 있게" and "친구랑 채팅도 되게
// 하고 그 채팅 알림이나 공지등을 여기 옆에 이메일 버튼 만들어서 전달되게", 2026-12-20).
//
// Every account has a box in the shared store, `inbox/<account id>/items/<item id>`. Anyone may drop an item
// into a box; only its owner reads it (and deletes it). Items:
//   { k: 'req', from, name, t }                friend request (name = the sender's name when it was sent)
//   { k: 'acc', from, name, t }                "your request was accepted" (the sender then adds `from` too)
//   { k: 'can', from, name, t }                "I take my request back": the receiver's game drops that sender's
//                                              requests up to then (only the box's owner may delete from it)
//   { k: 'msg', from, peer, text, t }          a chat message; in the receiver's box peer = from, and the sender
//                                              keeps a copy in their OWN box with peer = the receiver
// A chat is therefore read from one's own box alone: the messages whose peer is that friend.
//
// - GitHub Pages: the Firestore Rules let a signed-in browser create an item only with `from` = its own id, and
//   only the box's owner read, change or delete it (docs/02-systems/firebase.md): a chat is closed to the other
//   players; the project's owner can read the store in the Firebase console.
// - claude.ai: the platform's db rules cannot make a box others write to and only its owner reads ("read must
//   not require a higher level than write"), so `inbox` is read interact / write interact: people with
//   contributor access to the page could read a box with their own code, and `from` cannot be proved. The chat
//   screen says who can see the messages on each host (social.js chatNote).
// - Shared data is untrusted: readItem keeps what the game could have written (a known kind, clean ids, a
//   cleaned name, one line of at most TEXT_MAX letters) and decides `mine` from the box's owner.
// - The box is watched live (onSnapshot on the newest ITEMS_MAX); when it is full its owner's game deletes the
//   oldest items.
// No DOM. Nothing here throws to the caller.

import { cleanName } from './logic.js';

export const INBOX_COLLECTION = 'inbox';
export const ITEMS = 'items';
export const TEXT_MAX = 200;
export const ITEMS_MAX = 150;
export const KINDS = Object.freeze(['req', 'acc', 'can', 'msg']);
const ID_RE = /^[A-Za-z0-9_\-.~:@+]{1,128}$/;
const ITEM_ID_RE = /^[a-z0-9]{8,40}$/;
const isObj = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);

/** One line of chat as the game keeps it: no control or invisible characters, at most TEXT_MAX letters. */
export function cleanText(x) {
  if (typeof x !== 'string') return '';
  let t = x;
  try { t = t.normalize('NFC'); } catch { /* as typed */ }
  // U+200D stays: it joins the parts of one emoticon (the user's "채팅에 이모티콘도 되게", 2026-12-20)
  t = t.replace(/[\u200b\u200c\u200e\u200f\u202a-\u202e\u2060-\u206f\ufeff]/g, '').replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, ' ').replace(/\s+/g, ' ').trim();
  return Array.from(t).slice(0, TEXT_MAX).join('').trim();
}

export function newItemId(rng = Math.random) {
  let s = '';
  while (s.length < 20) s += Math.floor(rng() * 36 ** 6).toString(36).padStart(6, '0');
  return s.slice(0, 20);
}

/** An item's body, or null when it would not be a valid one. */
export function buildItem(kind, { from, name = '', peer = '', text = '', t = Date.now() } = {}) {
  if (!KINDS.includes(kind) || typeof from !== 'string' || !ID_RE.test(from)) return null;
  const at = Math.floor(Number(t) || 0);
  if (kind === 'msg') {
    const body = cleanText(text);
    if (!body || typeof peer !== 'string' || !ID_RE.test(peer)) return null;
    return { k: 'msg', from, peer, text: body, t: at };
  }
  return { k: kind, from, name: cleanName(name), t: at };
}

/**
 * An item of `owner`'s box as the game shows it, or null:
 * { id, k, from, name, peer, text, t, mine }. mine = the owner's own copy of a message they sent.
 */
export function readItem(raw, id, owner) {
  try {
    if (!isObj(raw) || typeof id !== 'string' || !ITEM_ID_RE.test(id) || !KINDS.includes(raw.k)) return null;
    if (typeof raw.from !== 'string' || !ID_RE.test(raw.from)) return null;
    const t = Math.floor(Number(raw.t));
    if (!Number.isFinite(t) || t <= 0) return null;
    if (raw.k === 'msg') {
      const text = cleanText(raw.text);
      if (!text) return null;
      const mine = raw.from === owner;
      // somebody else's message is a message FROM them, whatever its peer field claims
      const peer = mine ? raw.peer : raw.from;
      if (typeof peer !== 'string' || !ID_RE.test(peer) || peer === owner) return null;
      return { id, k: 'msg', from: raw.from, name: '', peer, text, t, mine };
    }
    if (raw.from === owner) return null;
    return { id, k: raw.k, from: raw.from, name: cleanName(raw.name), peer: raw.from, text: '', t, mine: false };
  } catch {
    return null;
  }
}

function withTimeout(make, ms) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('timeout')), ms);
    Promise.resolve().then(make).then((v) => { clearTimeout(t); resolve(v); }, (e) => { clearTimeout(t); reject(e); });
  });
}

/**
 * The boxes of the shared store. o = { cloud: () => Promise<{ db, uid, canWrite } | null>, now?, rng?, timeoutMs? }.
 *   watch(cb)                      cb({ ok, uid, items (oldest first), full }) on every change; returns stop()
 *   send(to, kind, { name, text }) -> { ok: true, item } | { ok: false, reason: 'none' | 'readonly' | 'bad' | 'error' }
 *                                  a 'msg' also leaves the sender's own copy (item = that copy)
 *   remove(ids)                    deletes items of my own box; resolves how many went
 *   myId()
 */
export function createInbox(o = {}) {
  const now = typeof o.now === 'function' ? o.now : () => Date.now();
  const rng = typeof o.rng === 'function' ? o.rng : Math.random;
  const timeoutMs = Number(o.timeoutMs) > 0 ? Number(o.timeoutMs) : 8000;

  async function handle() {
    try {
      const c = await o.cloud();
      return c && c.db && typeof c.db.doc === 'function' && typeof c.db.collection === 'function' && typeof c.uid === 'string' && ID_RE.test(c.uid) ? c : null;
    } catch {
      return null;
    }
  }
  const path = (uid, id) => `${INBOX_COLLECTION}/${uid}/${ITEMS}/${id}`;

  function watch(cb) {
    let stopped = false;
    let off = null;
    const tell = (x) => { if (!stopped) { try { cb(x); } catch (e) { console.error('[inbox]', e); } } };
    (async () => {
      const c = await handle();
      if (stopped) return;
      if (!c) { tell({ ok: false, uid: null, items: [], full: false }); return; }
      try {
        const q = c.db.collection(`${INBOX_COLLECTION}/${c.uid}/${ITEMS}`).orderBy('t', 'desc').limit(ITEMS_MAX);
        const un = q.onSnapshot((snap) => {
          const docs = snap && Array.isArray(snap.docs) ? snap.docs : [];
          const items = [];
          for (const d of docs) {
            let it = null;
            try { it = readItem(d.data(), String(d.id), c.uid); } catch { it = null; }
            if (it) items.push(it);
          }
          items.sort((a, b) => a.t - b.t || (a.id < b.id ? -1 : 1));
          tell({ ok: true, uid: c.uid, items, full: docs.length >= ITEMS_MAX });
        }, () => tell({ ok: false, uid: c.uid, items: [], full: false }));
        if (stopped) { try { if (typeof un === 'function') un(); } catch { /* ignore */ } } else off = un;
      } catch {
        tell({ ok: false, uid: c.uid, items: [], full: false });
      }
    })();
    return () => {
      stopped = true;
      try { if (typeof off === 'function') off(); } catch { /* ignore */ }
    };
  }

  async function send(to, kind, { name = '', text = '' } = {}) {
    const c = await handle();
    if (!c) return { ok: false, reason: 'none' };
    if (c.canWrite === false) return { ok: false, reason: 'readonly' };
    if (typeof to !== 'string' || !ID_RE.test(to) || to === c.uid) return { ok: false, reason: 'bad' };
    const t = now();
    const theirs = buildItem(kind, { from: c.uid, name, peer: c.uid, text, t });
    if (!theirs) return { ok: false, reason: 'bad' };
    const id = newItemId(rng);
    try {
      await withTimeout(() => c.db.doc(path(to, id)).set(theirs), timeoutMs);
    } catch {
      return { ok: false, reason: 'error' };
    }
    if (kind !== 'msg') return { ok: true, item: readItem(theirs, id, to) };
    // my own copy (the chat is read from my own box); a copy that fails does not unsend the message
    const mineBody = buildItem('msg', { from: c.uid, peer: to, text, t });
    const mineId = newItemId(rng);
    try { await withTimeout(() => c.db.doc(path(c.uid, mineId)).set(mineBody), timeoutMs); } catch { /* shown from memory by the caller */ }
    return { ok: true, item: readItem(mineBody, mineId, c.uid) };
  }

  async function remove(ids) {
    const c = await handle();
    if (!c || c.canWrite === false) return 0;
    let n = 0;
    for (const id of (Array.isArray(ids) ? ids : [ids]).slice(0, 60)) {
      if (typeof id !== 'string' || !ITEM_ID_RE.test(id)) continue;
      try { await withTimeout(() => c.db.doc(path(c.uid, id)).delete(), timeoutMs); n += 1; } catch { /* stays */ }
    }
    return n;
  }

  async function myId() {
    const c = await handle();
    return c ? c.uid : null;
  }

  return { watch, send, remove, myId };
}
