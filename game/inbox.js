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
//   { k: 'msg', ..., re: { f, t, x } }         a 답글: the message it answers (its sender f and its time t) and the
//                                              start of that message (x, at most REPLY_MAX letters)
//   { k: 'rx', from, peer, mf, mt, e, on, t }  an 이모티콘 on a message (the user's "디스코드 처럼 그 채팅 자체에 이모티콘
//                                              달수 있게", 2026-12-20): the message is named by its sender mf and its
//                                              time mt, e is one of REACTIONS, on = put on (true) or taken off;
//                                              stored like a message, in the receiver's box and as my own copy
//   { k: 'duel', from, d: { y, m, ... }, t }   a line of the handshake of a hand-played 온라인 대전 (live-net.js
//                                              cleanCall: the invitation, its answer, the WebRTC descriptions);
//                                              read once by the receiver's game and deleted at once
// A chat is therefore read from one's own box alone: the messages whose peer is that friend.
// A message has a different item id in each of the two boxes, so a 답글 and an 이모티콘 name it by what both
// copies share: who sent it and when (messageKey).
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
// - The box is watched live (onSnapshot on the newest ITEMS_MAX). The times in it are the senders' own: what is dated
//   more than a day ahead is not asked for (it would hold the newest places for good; watchDays). Documents that are
//   no items at all are named to the owner's game (`junk`), which makes room in a box that is filling up (hub.js).
// - Items are stamped with the store's clock where it has one, so a device whose clock is off is not refused by the
//   Firestore Rules, and its messages stand where they belong.
// No DOM. Nothing here throws to the caller.

import { cleanName } from './logic.js';
import { cleanCall } from './live-net.js';

export const INBOX_COLLECTION = 'inbox';
export const ITEMS = 'items';
export const TEXT_MAX = 200;
export const ITEMS_MAX = 150;
export const KINDS = Object.freeze(['req', 'acc', 'can', 'msg', 'rx', 'duel']);
/** The 이모티콘 that can be put on a message, in the order the tray and the chips show them. */
export const REACTIONS = Object.freeze(['👍', '❤️', '😂', '😮', '😢', '🔥', '👏', '🎉']);
/** How much of the answered message a 답글 carries. */
export const REPLY_MAX = 60;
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

/** What both copies of a message share: its sender and its time. */
export function messageKey(from, t) {
  return `${from}:${Math.floor(Number(t) || 0)}`;
}

const timeOf = (x) => {
  const t = Math.floor(Number(x));
  return Number.isFinite(t) && t > 0 && t <= Number.MAX_SAFE_INTEGER ? t : 0;
};
/** The quote of a 답글 as it is stored: { f, t, x } or null. who = the ids the answered message may be from (null = any id). */
function cleanReply(re, who = null) {
  if (!isObj(re) || typeof re.f !== 'string' || !ID_RE.test(re.f)) return null;
  if (who && !who.includes(re.f)) return null;
  const t = timeOf(re.t);
  if (!t) return null;
  return { f: re.f, t, x: Array.from(cleanText(re.x)).slice(0, REPLY_MAX).join('').trim() };
}

export function newItemId(rng = Math.random) {
  let s = '';
  while (s.length < 20) s += Math.floor(rng() * 36 ** 6).toString(36).padStart(6, '0');
  return s.slice(0, 20);
}

/** An item's body, or null when it would not be a valid one. */
export function buildItem(kind, { from, name = '', peer = '', text = '', t = Date.now(), re = null, rx = null, duel = null } = {}) {
  if (!KINDS.includes(kind) || typeof from !== 'string' || !ID_RE.test(from)) return null;
  const at = Math.floor(Number(t) || 0);
  if (kind === 'duel') {
    const d = cleanCall(duel);
    return d ? { k: 'duel', from, d, t: at } : null;
  }
  if (kind === 'msg') {
    const body = cleanText(text);
    if (!body || typeof peer !== 'string' || !ID_RE.test(peer)) return null;
    const out = { k: 'msg', from, peer, text: body, t: at };
    const quote = cleanReply(re);
    if (quote) out.re = quote;   // a 답글; a broken quote is left out, the message still goes
    return out;
  }
  if (kind === 'rx') {
    // rx = { mf, mt, e, on }: the message (its sender and time), the 이모티콘, put on or taken off
    if (typeof peer !== 'string' || !ID_RE.test(peer) || !isObj(rx)) return null;
    if (typeof rx.mf !== 'string' || !ID_RE.test(rx.mf) || !timeOf(rx.mt) || !REACTIONS.includes(rx.e)) return null;
    return { k: 'rx', from, peer, mf: rx.mf, mt: timeOf(rx.mt), e: rx.e, on: rx.on !== false, t: at };
  }
  return { k: kind, from, name: cleanName(name), t: at };
}

/**
 * An item of `owner`'s box as the game shows it, or null:
 * { id, k, from, name, peer, text, t, mine }. mine = the owner's own copy of a message they sent.
 * A 답글 also has re: { from, t, text } (the answered message, which must be one of the two in that chat); an
 * 이모티콘 (k 'rx') has mf, mt (the message), e and on.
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
      const out = { id, k: 'msg', from: raw.from, name: '', peer, text, t, mine };
      const quote = cleanReply(raw.re, [owner, peer]);
      if (quote) out.re = { from: quote.f, t: quote.t, text: quote.x };
      return out;
    }
    if (raw.k === 'rx') {
      const mine = raw.from === owner;
      const peer = mine ? raw.peer : raw.from;
      if (typeof peer !== 'string' || !ID_RE.test(peer) || peer === owner) return null;
      // the message is one of this chat: mine or theirs
      if (raw.mf !== owner && raw.mf !== peer) return null;
      const mt = timeOf(raw.mt);
      if (!mt || !REACTIONS.includes(raw.e) || typeof raw.on !== 'boolean') return null;
      return { id, k: 'rx', from: raw.from, name: '', peer, text: '', t, mine, mf: raw.mf, mt, e: raw.e, on: raw.on };
    }
    if (raw.from === owner) return null;
    if (raw.k === 'duel') {
      const d = cleanCall(raw.d);
      return d ? { id, k: 'duel', from: raw.from, name: '', peer: raw.from, text: '', t, mine: false, d } : null;
    }
    return { id, k: raw.k, from: raw.from, name: cleanName(raw.name), peer: raw.from, text: '', t, mine: false };
  } catch {
    return null;
  }
}

const DAY_MS = 86400000;
/**
 * A live query over documents that carry their writer's time `t`, up to a day from now. A listener's bound stays where
 * it was when it was asked, so after half a day the query is asked anew (the old one ends once the new one is there).
 * clock() = the time now; ask(until) starts the listener with `t <= until` and returns its stop. Returns stop().
 */
export function watchDays(clock, ask) {
  let at = clock();
  let off = ask(at + DAY_MS);
  const stop = (fn) => { try { if (typeof fn === 'function') fn(); } catch { /* ignore */ } };
  const timer = setInterval(() => {
    if (Math.abs(clock() - at) < DAY_MS / 2) return;
    const old = off;
    try { at = clock(); off = ask(at + DAY_MS); stop(old); } catch { off = old; }
  }, 600000);
  if (timer && typeof timer.unref === 'function') timer.unref();   // node (tests): never holds the process
  return () => { clearInterval(timer); stop(off); off = null; };
}

function withTimeout(make, ms) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('timeout')), ms);
    Promise.resolve().then(make).then((v) => { clearTimeout(t); resolve(v); }, (e) => { clearTimeout(t); reject(e); });
  });
}

/**
 * The boxes of the shared store. o = { cloud: () => Promise<{ db, uid, canWrite } | null>, now?, rng?, timeoutMs? }.
 *   watch(cb)                      cb({ ok, uid, items (oldest first), full, junk? }) on every change; returns stop().
 *                                  junk = the ids of documents that are no items (only there when there are any)
 *   send(to, kind, { name, text, re, rx, duel }) -> { ok: true, item } | { ok: false, reason: 'none' | 'readonly' | 'bad' | 'error' }
 *                                  a 'msg' and an 'rx' also leave the sender's own copy (item = that copy);
 *                                  re = { f, t, x } makes the message a 답글, rx = { mf, mt, e, on } is the 이모티콘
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
  /** The store's time where it has a clock of its own, else this device's. */
  const storeTime = (db) => {
    let t = NaN;
    try { t = typeof db.now === 'function' ? Number(db.now()) : NaN; } catch { t = NaN; }
    return Math.floor(Number.isFinite(t) ? t : now());
  };

  function watch(cb) {
    let stopped = false;
    let off = null;
    const tell = (x) => { if (!stopped) { try { cb(x); } catch (e) { console.error('[inbox]', e); } } };
    (async () => {
      const c = await handle();
      if (stopped) return;
      if (!c) { tell({ ok: false, uid: null, items: [], full: false }); return; }
      try {
        const box = c.db.collection(`${INBOX_COLLECTION}/${c.uid}/${ITEMS}`);
        const un = watchDays(() => storeTime(c.db), (until) => box.where('t', '<=', until).orderBy('t', 'desc').limit(ITEMS_MAX).onSnapshot((snap) => {
          const docs = snap && Array.isArray(snap.docs) ? snap.docs : [];
          const items = [];
          const junk = [];
          for (const d of docs) {
            let it = null;
            try { it = readItem(d.data(), String(d.id), c.uid); } catch { it = null; }
            if (it) items.push(it); else junk.push(String(d.id));
          }
          items.sort((a, b) => a.t - b.t || (a.id < b.id ? -1 : 1));
          tell({ ok: true, uid: c.uid, items, full: docs.length >= ITEMS_MAX, ...(junk.length ? { junk } : {}) });
        }, () => tell({ ok: false, uid: c.uid, items: [], full: false })));
        if (stopped) un(); else off = un;
      } catch {
        tell({ ok: false, uid: c.uid, items: [], full: false });
      }
    })();
    return () => {
      stopped = true;
      try { if (typeof off === 'function') off(); } catch { /* ignore */ }
    };
  }

  async function send(to, kind, { name = '', text = '', re = null, rx = null, duel = null } = {}) {
    const c = await handle();
    if (!c) return { ok: false, reason: 'none' };
    if (c.canWrite === false) return { ok: false, reason: 'readonly' };
    if (typeof to !== 'string' || !ID_RE.test(to) || to === c.uid) return { ok: false, reason: 'bad' };
    const t = storeTime(c.db);
    const theirs = buildItem(kind, { from: c.uid, name, peer: c.uid, text, t, re, rx, duel });
    if (!theirs) return { ok: false, reason: 'bad' };
    const id = newItemId(rng);
    try {
      await withTimeout(() => c.db.doc(path(to, id)).set(theirs), timeoutMs);
    } catch {
      return { ok: false, reason: 'error' };
    }
    if (kind !== 'msg' && kind !== 'rx') return { ok: true, item: readItem(theirs, id, to) };
    // my own copy (the chat is read from my own box); a copy that fails does not unsend the message
    const mineBody = buildItem(kind, { from: c.uid, peer: to, text, t, re, rx });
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
