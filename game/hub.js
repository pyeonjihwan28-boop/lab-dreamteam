// hub.js - the live state of the 우편함 for the whole game: friend requests, chats with friends, 공지, and what is
// unread (the user's "친추 요청 보낼수 있게", "친구랑 채팅도 되게 하고 그 채팅 알림이나 공지등을 ... 이메일 버튼 만들어서
// 전달되게", 2026-12-20). app.js starts it once; the lobby's mail button, the 우편함, the chat and the profile read it.
//
// - It watches my own box (inbox.js) and keeps the newest snapshot. Everything shown is derived from it and the
//   save: requests (from accounts that are not friends yet, one per sender), threads (messages whose peer is a
//   friend), 공지 (notices.js, read marks in the save).
// - A friendship is made by a request and its answer:
//     A sends 'req' to B (and notes it: logic.noteRequestSent) -> B accepts: B adds A and sends 'acc' to A ->
//     A's game sees the 'acc' for a request it sent and adds B. An 'acc' nobody asked for is dropped.
//     Two requests that cross (each asked the other) make both friends at once.
//     A takes the request back (the user's "친구 요청 취소도 되게", 2026-12-20): A forgets it and sends 'can';
//     B's game hides and drops A's requests up to that moment. An answer that was already on its way to A is
//     dropped there (nobody asked any more).
//   Removing a friend is local: the other keeps me until they remove me; their messages are no longer shown.
// - Chat is between friends only, one line of at most inbox.TEXT_MAX letters.
// No DOM of its own: it tells the app (toast, lobby refresh) and its subscribers.

import * as L from './logic.js';
import { createInbox, cleanText } from './inbox.js';
import { friendCode } from './profile.js';
import { NOTICES } from './notices.js';

const H = {
  app: null, inbox: null, stop: null,
  ok: false, uid: null, items: [], full: false,
  first: true, known: new Set(), handled: new Set(), local: [],
  subs: new Set(), viewing: null, lastSend: 0,
};

const REASONS = {
  none: '연결된 곳에서만 쓸 수 있어요',
  readonly: '이 게임 링크에 쓰기 권한이 있어야 보낼 수 있어요',
  bad: '보낼 수 없는 내용이에요',
  error: '보내지 못했어요. 잠시 후 다시 해 보세요',
};
const why = (r) => REASONS[r] || REASONS.error;

function tell() {
  for (const fn of Array.from(H.subs)) { try { fn(); } catch (err) { console.error('[hub]', err); } }
  try { if (H.app && typeof H.app.refreshLobby === 'function') H.app.refreshLobby(); } catch (err) { /* ignore */ }
}

/** Subscribes to changes; returns the unsubscribe. */
export function onHub(fn) {
  H.subs.add(fn);
  return () => { H.subs.delete(fn); };
}

/** The chat the player is looking at (no toast for its messages); null when none. */
export function setViewing(peer) {
  H.viewing = peer || null;
}

/**
 * What a friend is called on the screens: the nickname they set (as last seen), else "플레이어 " and their friend
 * code, so two friends without a name can be told apart (the user's "친구대신 닉네임으로 표시", 2026-12-20).
 */
export function friendLabel(save, id) {
  const f = L.friendList(save).find((x) => x.id === id);
  if (f && f.alias) return f.alias; // the 별명 I gave them (only I see it)
  if (f && f.name) return f.name;
  try { return `플레이어 ${friendCode(id)}`; } catch (err) { return '플레이어'; }
}
const friendName = friendLabel;

let namesAt = 0;
/**
 * Reads my friends' profiles and keeps the nicknames they have now (a friend who named or renamed their account
 * after we became friends); at most once a minute. Resolves true when a name changed.
 */
export async function refreshFriendNames(app, { force = false } = {}) {
  try {
    if (!app || !app.profiles || typeof app.profiles.getMany !== 'function') return false;
    const ids = L.friendList(app.save).map((f) => f.id);
    if (!ids.length || (!force && Date.now() - namesAt < 60000)) return false;
    namesAt = Date.now();
    const got = await app.profiles.getMany(ids);
    let changed = false;
    for (const [uid, p] of got || []) if (p && p.name && L.noteFriendName(app.save, uid, p.name)) changed = true;
    if (changed) { app.commit(); tell(); }
    return changed;
  } catch (err) {
    return false;
  }
}

/**
 * What the 우편함 shows now: { ok, uid, requests: [{ from, name, t, ids }], threads: [{ peer, name, msgs, last, unread }]
 * (newest first), notices: [{ id, t, title, text, seen }], unread: { requests, chats, notices, total } }.
 */
export function hubState(save = H.app ? H.app.save : null) {
  const out = { ok: H.ok, uid: H.uid, requests: [], threads: [], notices: [], unread: { requests: 0, chats: 0, notices: 0, total: 0 } };
  if (!save) return out;
  const byFrom = new Map();
  const byPeer = new Map();
  const seenIds = new Set();
  const taken = takenBack(H.items);
  for (const it of [...H.items, ...H.local]) {
    if (seenIds.has(it.id)) continue;
    seenIds.add(it.id);
    if (it.k === 'req') {
      if (L.isFriend(save, it.from) || it.t <= (taken.get(it.from) || 0)) continue;
      const cur = byFrom.get(it.from);
      if (cur) { cur.ids.push(it.id); if (it.t > cur.t) { cur.t = it.t; cur.name = it.name || cur.name; } } else byFrom.set(it.from, { from: it.from, name: it.name, t: it.t, ids: [it.id] });
    } else if (it.k === 'msg') {
      if (!L.isFriend(save, it.peer)) continue;
      if (!byPeer.has(it.peer)) byPeer.set(it.peer, []);
      byPeer.get(it.peer).push(it);
    }
  }
  out.requests = Array.from(byFrom.values()).sort((a, b) => b.t - a.t);
  for (const [peer, msgs] of byPeer) {
    msgs.sort((a, b) => a.t - b.t || (a.id < b.id ? -1 : 1));
    const seen = L.chatSeenAt(save, peer);
    const unread = msgs.filter((m) => !m.mine && m.t > seen).length;
    out.threads.push({ peer, name: friendName(save, peer), msgs, last: msgs[msgs.length - 1], unread });
    out.unread.chats += unread;
  }
  out.threads.sort((a, b) => b.last.t - a.last.t);
  out.notices = NOTICES.map((n) => ({ ...n, seen: L.isNoticeSeen(save, n.id) })).sort((a, b) => b.t - a.t);
  out.unread.requests = out.requests.length;
  out.unread.notices = out.notices.filter((n) => !n.seen).length;
  out.unread.total = out.unread.requests + out.unread.chats + out.unread.notices;
  return out;
}

/** sender -> the time of their newest 'can': their requests up to then were taken back. */
function takenBack(items) {
  const m = new Map();
  for (const it of items) if (it.k === 'can' && it.t > (m.get(it.from) || 0)) m.set(it.from, it.t);
  return m;
}

/** The messages with one friend, oldest first (empty when not a friend). */
export function threadWith(peer, save = H.app ? H.app.save : null) {
  const t = hubState(save).threads.find((x) => x.peer === peer);
  return t ? t.msgs : [];
}

/** Whether `uid` has a request waiting in my box. */
export function hasRequestFrom(uid) {
  return hubState().requests.some((r) => r.from === uid);
}

async function process(app, snap) {
  const save = app.save;
  const drop = [];
  let changed = false;
  const taken = takenBack(snap.items);
  for (const it of snap.items) {
    if (H.handled.has(it.id)) continue;
    if (it.k === 'can' || (it.k === 'req' && it.t <= (taken.get(it.from) || 0))) {
      // a request taken back, and the note that says so: both go
      H.handled.add(it.id);
      drop.push(it.id);
      continue;
    }
    if (it.k === 'acc') {
      H.handled.add(it.id);
      drop.push(it.id);
      if (L.isRequested(save, it.from)) {
        const r = L.addFriend(save, it.from, it.name, Date.now(), snap.uid);
        if (r.ok) { changed = true; app.toast(`${it.name || '상대'}님이 친구 요청을 수락했어요`, { kind: 'good', icon: 'check' }); } else L.clearRequest(save, it.from);
      }
    } else if (it.k === 'req') {
      if (L.isFriend(save, it.from)) {
        // they ask for what I already have (an older one-way friend): tell them yes
        H.handled.add(it.id);
        drop.push(it.id);
        H.inbox.send(it.from, 'acc', { name: L.profileName(save) }).catch(() => {});
      } else if (L.isRequested(save, it.from)) {
        // the two requests crossed: both wanted it
        H.handled.add(it.id);
        drop.push(it.id);
        const r = L.addFriend(save, it.from, it.name, Date.now(), snap.uid);
        if (r.ok) {
          changed = true;
          H.inbox.send(it.from, 'acc', { name: L.profileName(save) }).catch(() => {});
          app.toast(`${it.name || '상대'}님과 친구가 됐어요`, { kind: 'good', icon: 'check' });
        }
      }
    }
  }
  // news of this snapshot (not the first one after the game opened)
  if (!H.first) {
    for (const it of snap.items) {
      if (H.known.has(it.id)) continue;
      if (it.k === 'msg' && !it.mine && L.isFriend(save, it.peer) && H.viewing !== it.peer && it.t > L.chatSeenAt(save, it.peer)) {
        app.toast(`${friendName(save, it.peer)}: ${Array.from(it.text).slice(0, 40).join('')}`, { kind: 'info', icon: 'info' });
        try { app.sfx('tick'); } catch (err) { /* ignore */ }
      } else if (it.k === 'req' && it.t > (taken.get(it.from) || 0) && !L.isFriend(save, it.from) && !L.isRequested(save, it.from)) {
        app.toast(`${it.name || '누군가'}님이 친구 요청을 보냈어요`, { kind: 'info', icon: 'info' });
      }
    }
  }
  H.known = new Set(snap.items.map((it) => it.id));
  H.first = false;
  if (changed) app.commit();
  // a full box: the oldest items go (messages first read, requests answered or not)
  if (snap.full) for (const it of snap.items.slice(0, 40)) if (!drop.includes(it.id)) drop.push(it.id);
  if (drop.length) H.inbox.remove(drop).catch(() => {});
}

/** Starts watching my box (once per page). */
export function startHub(app) {
  if (H.app) return;
  H.app = app;
  H.inbox = createInbox({ cloud: () => app.store.cloud() });
  const watch = () => {
    H.stop = H.inbox.watch((snap) => {
      H.ok = !!snap.ok;
      H.uid = snap.uid || H.uid;
      if (snap.ok) {
        H.items = snap.items;
        H.full = !!snap.full;
        const have = new Set(snap.items.map((it) => it.id));
        H.local = H.local.filter((it) => !have.has(it.id));
        process(app, snap).catch((err) => console.error('[hub]', err)).then(tell).then(() => refreshFriendNames(app));
      } else {
        tell();
        // no store yet (a slow start, a refused rule): ask again in a while
        try { if (H.stop) H.stop(); } catch (err) { /* ignore */ }
        H.stop = null;
        setTimeout(() => { if (!H.stop) watch(); }, 60000);
      }
    });
  };
  watch();
}

/** Sends a friend request to an account: { ok, text } (text = what to tell the player). */
export async function sendFriendRequest(app, target) {
  const save = app.save;
  const uid = target && target.uid;
  const name = (target && target.name) || '상대';
  const me = H.uid || (H.inbox ? await H.inbox.myId() : null);
  if (!me) return { ok: false, text: REASONS.none };
  if (uid === me) return { ok: false, text: '내 계정에는 요청을 보낼 수 없어요' };
  if (L.isFriend(save, uid)) return { ok: false, text: '이미 친구예요' };
  if (L.isRequested(save, uid)) return { ok: false, text: '이미 요청을 보냈어요' };
  if (hasRequestFrom(uid)) return acceptRequest(app, uid);
  const can = L.noteRequestSent(JSON.parse(JSON.stringify({ social: save.social })), uid, Date.now(), me);
  if (!can.ok) return { ok: false, text: can.reason };
  const r = await H.inbox.send(uid, 'req', { name: L.profileName(save) });
  if (!r.ok) return { ok: false, text: why(r.reason) };
  L.noteRequestSent(save, uid, Date.now(), me);
  app.commit();
  tell();
  return { ok: true, text: `${name}님에게 친구 요청을 보냈어요` };
}

/** Takes back a request I sent: { ok, text }. The other game drops it when it next runs. */
export async function cancelRequest(app, uid) {
  const save = app.save;
  if (!L.isRequested(save, uid)) return { ok: false, text: '보낸 요청을 찾지 못했어요' };
  if (!H.inbox) return { ok: false, text: REASONS.none };
  const r = await H.inbox.send(uid, 'can', { name: L.profileName(save) });
  if (!r.ok) return { ok: false, text: why(r.reason) };
  L.clearRequest(save, uid);
  app.commit();
  tell();
  return { ok: true, text: '친구 요청을 취소했어요' };
}

/** Accepts the request of `from`: both become friends. */
export async function acceptRequest(app, from) {
  const save = app.save;
  const req = hubState(save).requests.find((r) => r.from === from);
  if (!req) return { ok: false, text: '요청을 찾지 못했어요' };
  const r = L.addFriend(save, from, req.name, Date.now(), H.uid || '');
  if (!r.ok) return { ok: false, text: r.reason };
  app.commit();
  req.ids.forEach((id) => H.handled.add(id));
  H.items = H.items.filter((it) => !req.ids.includes(it.id));
  tell();
  const sent = await H.inbox.send(from, 'acc', { name: L.profileName(save) });
  H.inbox.remove(req.ids).catch(() => {});
  return { ok: true, text: sent.ok ? `${req.name || '상대'}님과 친구가 됐어요` : `${req.name || '상대'}님을 친구로 추가했어요. 상대에게는 아직 알리지 못했어요` };
}

/** Declines (deletes) the request of `from`; nobody is told. */
export async function declineRequest(app, from) {
  const req = hubState(app.save).requests.find((r) => r.from === from);
  if (!req) return { ok: false, text: '요청을 찾지 못했어요' };
  req.ids.forEach((id) => H.handled.add(id));
  H.items = H.items.filter((it) => !req.ids.includes(it.id));
  tell();
  await H.inbox.remove(req.ids).catch(() => 0);
  return { ok: true, text: '요청을 지웠어요' };
}

/** Sends one chat line to a friend: { ok, text } (text = why not). */
export async function sendChat(app, peer, text) {
  const body = cleanText(text);
  if (!body) return { ok: false, text: '보낼 말을 적어 주세요' };
  if (!L.isFriend(app.save, peer)) return { ok: false, text: '친구에게만 보낼 수 있어요' };
  const now = Date.now();
  if (now - H.lastSend < 400) return { ok: false, text: '조금 천천히 보내 주세요' };
  H.lastSend = now;
  const r = await H.inbox.send(peer, 'msg', { text: body });
  if (!r.ok) return { ok: false, text: why(r.reason) };
  if (r.item && !H.items.some((it) => it.id === r.item.id)) H.local.push(r.item);
  tell();
  return { ok: true, text: '' };
}

/**
 * 채팅 삭제 (the user's "채팅 삭제도 지원", 2026-12-20): takes the whole talk with one friend out of MY box - what
 * they sent me and my own copies of what I sent. Their box is theirs: the talk stays on their side.
 * { ok, text, n }.
 */
export async function deleteThread(app, peer) {
  const ids = [...H.items, ...H.local].filter((it) => it.k === 'msg' && it.peer === peer).map((it) => it.id);
  if (!ids.length) return { ok: false, text: '지울 메시지가 없어요', n: 0 };
  if (!H.inbox) return { ok: false, text: REASONS.none, n: 0 };
  const gone = new Set(ids);
  const keptItems = H.items;
  const keptLocal = H.local;
  H.items = H.items.filter((it) => !gone.has(it.id));
  H.local = H.local.filter((it) => !gone.has(it.id));
  ids.forEach((id) => H.handled.add(id));
  tell();
  let n = 0;
  try {
    for (let i = 0; i < ids.length; i += 50) n += (await H.inbox.remove(ids.slice(i, i + 50))) || 0; // remove() takes 60 a call
  } catch (err) {
    n = 0;
  }
  if (!n) {
    H.items = keptItems; H.local = keptLocal;
    tell();
    return { ok: false, text: '지우지 못했어요. 잠시 후 다시 해 보세요', n: 0 };
  }
  return { ok: true, text: '대화를 지웠어요', n };
}

/** Marks a friend's messages read (the chat is open); true when something changed. */
export function markThreadSeen(app, peer) {
  const msgs = threadWith(peer, app.save).filter((m) => !m.mine);
  if (!msgs.length) return false;
  if (!L.markChatSeen(app.save, peer, msgs[msgs.length - 1].t)) return false;
  app.commit();
  tell();
  return true;
}

/** Marks every 공지 opened (the 우편함 was looked at). */
export function markNoticesSeen(app) {
  if (!L.markNoticesSeen(app.save, NOTICES.map((n) => n.id))) return false;
  app.commit();
  tell();
  return true;
}

/** For tests: forget everything. */
export function resetHub() {
  try { if (H.stop) H.stop(); } catch (err) { /* ignore */ }
  namesAt = 0;
  Object.assign(H, { app: null, inbox: null, stop: null, ok: false, uid: null, items: [], full: false, first: true, known: new Set(), handled: new Set(), local: [], viewing: null, lastSend: 0 });
  H.subs.clear();
}
