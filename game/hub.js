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
// - 이모티콘 on a message and 답글 (the user's "디스코드 처럼 그 채팅 자체에 이모티콘 달수 있게&채팅에 답글 달수 잇게",
//   2026-12-20): an 'rx' item names a message of the chat by its sender and time; per account, message and
//   이모티콘 the newest item says whether it is on. Every message of a thread carries `key` and `rx`
//   ([{ e, n, mine }] in inbox.REACTIONS order); a 답글 carries `re` ({ from, t, text }). An 이모티콘 is no news:
//   no toast, no unread count, no 우편함 row. My box is kept small: an 'rx' that a newer one replaced, one that
//   only says "off", and one whose message is no longer in the box are deleted from it.
// - Anybody can write into my box. What strangers put there is never shown (a request aside) and never costs a friend's
//   line its place: a box that is filling up loses that first (spare).
// - Several tabs of one browser share the save and the box. A tab out of sight may hold an old save, so it changes
//   nothing: what waits is done when it is shown (onSeen). A tab in sight takes another tab's newer save first
//   (takeNewest). A call for a match rings in every tab until one of them answers it (holdHere).
// - A call from somebody who is not a friend (stranger): one a minute, the friend code beside the name, 이 사람 숨기기
//   among the answers, and no question over a draft, a match or another dialog.
// No DOM of its own: it tells the app (toast, lobby refresh) and its subscribers; of the page it reads whether the tab
// is in sight and whether a dialog or a match is up.

import * as L from './logic.js';
import { createInbox, cleanText, messageKey, newItemId, ITEMS_MAX, REACTIONS, REPLY_MAX } from './inbox.js';
import { friendCode, codedName } from './profile.js';
import { PRESENCE_HIDDEN_MS } from './presence.js';
import { hiddenAccounts, hideAccount, HIDDEN_TEXT } from './world.js';
import { CLOUD_EVENT } from './cloud-firebase.js';
import { promoteNow } from './league.js';
import { trophyText } from './league-data.js';
import { NOTICES } from './notices.js';

const H = {
  app: null, inbox: null, stop: null,
  ok: false, uid: null, items: [], junk: [], full: false,
  first: true, known: new Set(), handled: new Set(), local: [],
  subs: new Set(), viewing: null, lastSend: 0, lastRx: 0, duel: null,
  waiting: false,            // something in the box waits for the tab to be shown
  hiddenAt: 0,               // since when the tab has been out of sight (0: it is seen)
  leaving: new Set(),        // items being deleted
  ringing: new Map(),        // call id -> { id, from, cup, d }: asked here, not answered yet
  asked: new Map(), told: new Map(),   // sender -> when a stranger's call was last heard / last turned down by itself (ms)
  held: null, missed: null,  // the call that waits for the player to be free; calls that came during a match
  offs: [],                  // listeners and waits to end (resetHub)
};

const REASONS = {
  none: '연결되면 쓸 수 있어요',
  readonly: '이 게임 링크에 쓰기 권한이 있어야 보낼 수 있어요',
  bad: '보낼 수 없는 내용이에요',
  error: '보내지 못했어요. 잠시 후 다시 해 보세요',
};
const why = (r) => REASONS[r] || REASONS.error;

function tell() {
  for (const fn of Array.from(H.subs)) { try { fn(); } catch (err) { console.error('[hub]', err); } }
  try { if (H.app && typeof H.app.refreshLobby === 'function') H.app.refreshLobby(); } catch (err) { /* ignore */ }
}

// ---- the tabs of this browser ---------------------------------------------------------------------------------

const unseen = () => { try { return document.visibilityState === 'hidden'; } catch (err) { return false; } };

/** Before the save is changed: another tab's newer save is taken over (app.js), so nothing that was done there is lost. */
export function takeNewest(app) {
  try { if (app && typeof app.syncFromOtherTab === 'function') app.syncFromOtherTab(); } catch (err) { console.error('[hub] sync', err); }
}

/** Whether another tab has written a newer save than the one held here (who is a friend may have changed there). */
function behind(app) {
  try { const s = app.store.otherTabSave(); return !!s && (Number(s.rev) || 0) > (Number(app.save.rev) || 0); } catch (err) { return false; }
}

/** The tab is in sight again: what waited is done now, on the newest save. */
function onSeen() {
  const app = H.app;
  if (!app) return;
  if (unseen()) { if (!H.hiddenAt) H.hiddenAt = Date.now(); return; }
  const gone = H.hiddenAt ? Date.now() - H.hiddenAt : 0;
  H.hiddenAt = 0;
  // after the page's other listeners: app.js takes the newer save first
  setTimeout(() => {
    if (H.app !== app || unseen()) return;
    giveGifts(app);
    if (H.waiting) { H.waiting = false; process(app, { uid: H.uid, items: H.items, junk: H.junk, full: H.full }).catch((err) => console.error('[hub]', err)); }
    tell();
    refreshFriendNames(app);
    // friends see 접속 중 again at once, not with the next beat (profile.js wrote nothing meanwhile)
    if (gone >= PRESENCE_HIDDEN_MS && app.profiles && typeof app.profiles.publish === 'function') app.profiles.publish(app.save, { force: true }).catch(() => {});
  }, 0);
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
    if (!app || !app.profiles || typeof app.profiles.getMany !== 'function' || unseen()) return false;
    const ids = L.friendList(app.save).map((f) => f.id);
    if (!ids.length || (!force && Date.now() - namesAt < 60000)) return false;
    namesAt = Date.now();
    const changed = keepFriendNames(app, await app.profiles.getMany(ids));
    if (changed) tell();
    return changed;
  } catch (err) {
    return false;
  }
}

/** Keeps the nicknames friends wear in the profiles just read (Map: uid -> profile); true when one is new. */
export function keepFriendNames(app, got) {
  const had = new Map(L.friendList(app.save).map((f) => [f.id, f.name]));
  const news = [...(got || [])].filter(([uid, p]) => p && p.name && had.has(uid) && had.get(uid) !== L.cleanName(p.name));
  if (!news.length || unseen()) return false;
  takeNewest(app);
  let changed = false;
  for (const [uid, p] of news) if (L.noteFriendName(app.save, uid, p.name)) changed = true;
  if (changed) app.commit();
  return changed;
}

/**
 * What the 우편함 shows now: { ok, uid, requests: [{ from, name, t, ids }], threads: [{ peer, name, msgs, last, unread }]
 * (newest first), notices: [{ id, t, title, text, seen }], unread: { requests, chats, notices, total } }.
 * A message of `msgs` is its inbox item plus key (inbox.messageKey) and rx: [{ e, n, mine }] (the 이모티콘 on it).
 */
export function hubState(save = H.app ? H.app.save : null) {
  const out = { ok: H.ok, uid: H.uid, requests: [], threads: [], notices: [], unread: { requests: 0, chats: 0, notices: 0, total: 0 } };
  if (!save) return out;
  const byFrom = new Map();
  const byPeer = new Map();
  const rxByPeer = new Map();
  const seenIds = new Set();
  const taken = takenBack(H.items);
  const hidden = hiddenAccounts();
  for (const it of [...H.items, ...H.local]) {
    if (seenIds.has(it.id)) continue;
    seenIds.add(it.id);
    if (it.k === 'req') {
      if (L.isFriend(save, it.from) || it.t <= (taken.get(it.from) || 0) || hidden.has(it.from)) continue;
      const cur = byFrom.get(it.from);
      if (cur) { cur.ids.push(it.id); if (it.t > cur.t) { cur.t = it.t; cur.name = it.name || cur.name; } } else byFrom.set(it.from, { from: it.from, name: it.name, t: it.t, ids: [it.id] });
    } else if (it.k === 'msg') {
      if (!L.isFriend(save, it.peer)) continue;
      if (!byPeer.has(it.peer)) byPeer.set(it.peer, []);
      byPeer.get(it.peer).push(it);
    } else if (it.k === 'rx') {
      if (!L.isFriend(save, it.peer)) continue;
      if (!rxByPeer.has(it.peer)) rxByPeer.set(it.peer, []);
      rxByPeer.get(it.peer).push(it);
    }
  }
  out.requests = Array.from(byFrom.values()).sort((a, b) => b.t - a.t);
  for (const [peer, list] of byPeer) {
    list.sort((a, b) => a.t - b.t || (a.id < b.id ? -1 : 1));
    const on = reactionsOn(rxByPeer.get(peer) || []);
    const msgs = list.map((m) => {
      const key = messageKey(m.from, m.t);
      return { ...m, key, rx: on.get(key) || [] };
    });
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

/** The newest 'rx' item of every (account, message, 이모티콘): Map(group key -> item). */
function newestRx(items) {
  const last = new Map();
  for (const it of items) {
    if (it.k !== 'rx') continue;
    const g = `${it.from}|${messageKey(it.mf, it.mt)}|${it.e}`;
    const cur = last.get(g);
    if (!cur || it.t > cur.t || (it.t === cur.t && it.id > cur.id)) last.set(g, it);
  }
  return last;
}
/** The 이모티콘 that are on, by message: Map(message key -> [{ e, n, mine }] in REACTIONS order). */
function reactionsOn(items) {
  const count = new Map(); // message key -> Map(e -> { n, mine })
  for (const it of newestRx(items).values()) {
    if (!it.on) continue;
    const key = messageKey(it.mf, it.mt);
    if (!count.has(key)) count.set(key, new Map());
    const c = count.get(key).get(it.e) || { n: 0, mine: false };
    c.n += 1;
    if (it.mine) c.mine = true;
    count.get(key).set(it.e, c);
  }
  const out = new Map();
  for (const [key, by] of count) out.set(key, REACTIONS.filter((e) => by.has(e)).map((e) => ({ e, n: by.get(e).n, mine: by.get(e).mine })));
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

// ---- calls for a match (live.js) and a tournament (cup4.js) -----------------------------------------------------

const TAB = newItemId();
const CALLS_KEY = 'lab-dreamteam:calls';
const CALL_MS = 120000;        // a call is over by then (live-net.js: 45 s for the answer, 20 s for the line)
const CUP_MS = 3600000;        // a tournament's lines come for as long as it is played
const CALL_GAP_MS = 60000;     // one call a minute from somebody who is not a friend,
const STRANGERS_MAX = 4;       // and from so many of them (accounts are free to make)
const CALL_HOLD_MS = 40000;    // how long a call waits for a player who is in the middle of something (the caller: 45 s)
const CALL_LEFT_MS = 1500;     // how long a question stays in the box after it was heard
const HIDE = 'hide';
const asks = (d) => (d.y === 'cup' ? d.c.y : d.y) === 'inv';

function callsHeld() {
  try { const o = JSON.parse(window.localStorage.getItem(CALLS_KEY) || '{}'); return o && typeof o === 'object' ? o : {}; } catch (err) { return {}; }
}
/** Whether another tab of this browser has the call or tournament `id`: it hears the lines and takes them out of the box. */
function elsewhere(id) {
  const c = callsHeld()[id];
  return !!c && c.tab !== TAB && Number(c.until) > Date.now();
}
/** This tab made or answered the call `id`: the others stop ringing (onTabs). */
function holdHere(id, ms = CALL_MS) {
  H.ringing.delete(id);
  try {
    const all = callsHeld();
    const now = Date.now();
    for (const k of Object.keys(all)) if (!(Number(all[k] && all[k].until) > now)) delete all[k];
    all[id] = { tab: TAB, until: now + ms };
    window.localStorage.setItem(CALLS_KEY, JSON.stringify(all));
  } catch (err) { /* no storage: no other tab to tell */ }
}
/** Another tab has answered a call that rings here: the question goes, and its "no" is not sent (sendDuelLine). */
function onTabs(e) {
  if (e && e.key !== null && e.key !== CALLS_KEY) return;
  for (const c of [...H.ringing.values()]) {
    if (!elsewhere(c.id)) continue;
    H.ringing.delete(c.id);
    if (H.held === c) letGo(); else if (c.close) c.close();
  }
}

function hand(from, d) {
  if (typeof H.duel !== 'function') return;
  try { H.duel(from, d); } catch (err) { console.error('[hub] duel', err); }
}

/** Calls done(true) once ready() holds (looked at twice a second), or done(false) after ms. Returns the stop. */
function waitFor(ms, ready, done) {
  const end = Date.now() + ms;
  const t = setInterval(() => {
    const ok = ready();
    if (!ok && Date.now() < end) return;
    clearInterval(t);
    done(ok);
  }, 500);
  const stop = () => clearInterval(t);
  H.offs.push(stop);
  return stop;
}

/** One line of the handshake of a match or a tournament. A question rings, everything else goes to whom it is for. */
function hear(app, it) {
  const d = it.d;
  const cup = d.y === 'cup';
  if (!asks(d)) {
    if (cup ? d.c.y === 'off' : d.y === 'bye') {
      H.ringing.delete(d.m);
      if (H.held && H.held.id === d.m && H.held.from === it.from) { letGo(); return; } // taken back before it was shown
    }
    hand(it.from, d);
    return;
  }
  const call = { id: d.m, from: it.from, cup, d };
  // a match of a tournament (t) is answered by its room, without a question
  if (d.t) hand(it.from, d);
  else if (L.isFriend(app.save, it.from)) ask(app, call);
  else stranger(app, call);
}

/**
 * Hands a question on. live.js and cup4.js open its dialog in this very call; it is watched, so the other tabs stop
 * ringing the moment it is answered here, and a stranger's has 이 사람 숨기기 as one more answer (which declines).
 */
function ask(app, call, { stranger = false } = {}) {
  H.ringing.set(call.id, call);
  const own = app.dialog;
  if (typeof own !== 'function') { hand(call.from, call.d); return; }
  app.dialog = (o = {}) => {
    app.dialog = own;
    const p = own(stranger ? { ...o, actions: [{ label: '이 사람 숨기기', kind: 'ghost', value: HIDE }, ...(o.actions || [])] } : o);
    call.close = () => { try { p.close(null); } catch (err) { /* closed */ } };
    Promise.resolve(p).then((v) => {
      if (H.ringing.has(call.id)) holdHere(call.id, call.cup ? CUP_MS : CALL_MS);
      if (v !== HIDE) return;
      hideAccount(call.from);
      app.toast(HIDDEN_TEXT, { kind: 'good', icon: 'check' });
      tell();
    }).catch((err) => console.error('[hub] call', err));
    return p;
  };
  hand(call.from, call.d);
  app.dialog = own;
}

/** What the player is in the middle of, as the words for when the question will come; '' = free (or at another window: then the call is to bring them back). */
function occupied(app) {
  if (unseen()) return '';
  try {
    if (document.querySelector('dialog[open]')) return '창을 닫으면 열려요';
    if (document.querySelector('#coach')) return '튜토리얼이 끝나면 열려요';
    if (app.viewId === 'draft') return '로비로 가면 열려요';
    if (document.querySelector('.st-match')) return '경기가 끝나면 열려요';
  } catch (err) { /* no page */ }
  return '';
}

/** Tells the caller that I cannot take it now, once a minute to one caller. */
function turnDown(call) {
  const now = Date.now();
  if (now - (H.told.get(call.from) || 0) < CALL_GAP_MS) return;
  H.told.set(call.from, now);
  const no = { y: 'no', m: call.id, why: 'busy' };
  sendDuelLine(call.from, call.cup ? { y: 'cup', m: call.id, c: no } : no);
}

/** The call that waited is over. */
function letGo() {
  const c = H.held;
  H.held = null;
  if (c) { H.ringing.delete(c.id); if (c.stop) c.stop(); }
}

/** A call from somebody who is not a friend (the colleagues in the 상대 고르기 list mostly are not: it must still arrive). */
function stranger(app, call) {
  if (hiddenAccounts().has(call.from)) return;
  const now = Date.now();
  for (const m of [H.asked, H.told]) for (const [k, t] of m) if (now - t >= CALL_GAP_MS) m.delete(k);
  if (H.asked.has(call.from) || H.asked.size >= STRANGERS_MAX) { turnDown(call); return; }
  H.asked.set(call.from, now);
  // 16 letters is what a call's name may have (live-net.js cleanCall)
  const name = codedName(call.cup ? call.d.c.name : call.d.name, call.from, 16);
  call.d = call.cup ? { ...call.d, c: { ...call.d.c, name } } : { ...call.d, name };
  if (app.viewId === 'live' || app.viewId === 'cup4') {
    // turned down over there; told when the match is over
    hand(call.from, call.d);
    if (H.missed) { H.missed.n += 1; H.missed.name = name; return; }
    H.missed = { n: 1, name };
    waitFor(1800000, () => app.viewId !== 'live' && app.viewId !== 'cup4', (over) => {
      const m = H.missed;
      H.missed = null;
      if (over && m) app.toast(`경기 중에 ${m.name} 님${m.n > 1 ? ` 외 ${m.n - 1}명` : ''}이 대전을 신청했어요`, { kind: 'info', icon: 'info' });
    });
    return;
  }
  const when = occupied(app);
  if (!when) { ask(app, call, { stranger: true }); return; }
  if (H.held) { turnDown(call); return; }
  H.held = call;
  H.ringing.set(call.id, call);
  const what = call.cup ? '토너먼트 초대' : call.d.b > 0 ? '코인 내기 신청' : call.d.f === 1 ? '친선 경기 신청' : '대전 신청';
  app.toast(`${name} 님의 ${what} · ${when}`, { kind: 'info', icon: 'info' });
  try { app.sfx('tick'); } catch (err) { /* no sound */ }
  call.stop = waitFor(CALL_HOLD_MS, () => !occupied(app), (free) => {
    if (H.held !== call) return;
    letGo();
    if (free) ask(app, call, { stranger: true }); else turnDown(call);
  });
}

// ---- the box ------------------------------------------------------------------------------------------------------

const SPARE_AT = ITEMS_MAX - 40;   // from here on room is made
const REQUESTS_KEPT = 20;

/**
 * What a box that is filling up can spare (the watch shows only its newest ITEMS_MAX, so what fills it hides the rest):
 * documents that are no items, chat of accounts that are not friends, all but the newest request of one sender and the
 * REQUESTS_KEPT newest of all. Only a box full of friends' own talk loses its oldest items.
 */
function spare(app, snap) {
  const junk = snap.junk || [];
  if (snap.items.length + junk.length < SPARE_AT) return [];
  if (behind(app)) return junk;      // who is a friend is not known here just now
  const save = app.save;
  const out = junk.slice();
  // somebody I have asked, or whose yes has not been taken in yet, is no stranger
  const yes = new Set(snap.items.filter((it) => it.k === 'acc').map((it) => it.from));
  const known = (id) => L.isFriend(save, id) || L.isRequested(save, id) || yes.has(id);
  const senders = new Set();
  for (const it of snap.items.slice().reverse()) {
    if ((it.k === 'msg' || it.k === 'rx') && !known(it.peer)) out.push(it.id);
    else if (it.k === 'req' && !known(it.from)) { if (senders.has(it.from) || senders.size >= REQUESTS_KEPT) out.push(it.id); else senders.add(it.from); }
  }
  return out.length || !snap.full ? out : snap.items.slice(0, 40).map((it) => it.id);
}

/** Deletes items of my box, each asked for once at a time (every deletion brings a new snapshot). */
function takeOut(ids) {
  const list = [...new Set(ids)].filter((id) => !H.leaving.has(id)).slice(0, 60); // remove() takes 60 a call
  if (!list.length || !H.inbox) return;
  for (const id of list) H.leaving.add(id);
  H.inbox.remove(list).catch(() => 0).then(() => { for (const id of list) H.leaving.delete(id); });
}

async function process(app, snap) {
  let save = app.save;
  const away = unseen();
  let synced = false;
  const drop = [];
  let changed = false;
  const taken = takenBack(snap.items);
  for (const it of snap.items) {
    if (H.handled.has(it.id)) continue;
    if (it.k === 'duel') {
      // a line of a live match's handshake (live-net.js): heard once, then gone. What lay in the box before the
      // game opened is an old call nobody waits for.
      H.handled.add(it.id);
      if (elsewhere(it.d.m) || (it.d.t && elsewhere(it.d.t))) continue;
      // a question stays for a moment: the other tabs are to hear it too
      if (H.first || !asks(it.d)) drop.push(it.id); else setTimeout(() => takeOut([it.id]), CALL_LEFT_MS);
      if (!H.first) hear(app, it);
      continue;
    }
    if (it.k === 'can' || (it.k === 'req' && it.t <= (taken.get(it.from) || 0))) {
      // a request taken back, and the note that says so: both go
      H.handled.add(it.id);
      drop.push(it.id);
      continue;
    }
    if (it.k !== 'acc' && it.k !== 'req') continue;
    // an answer, or a request that crosses mine, changes the friend list: not from a tab out of sight
    if (away) { H.waiting = true; continue; }
    if (it.k === 'req' && !L.isFriend(save, it.from) && !L.isRequested(save, it.from)) continue;
    if (!synced) { synced = true; takeNewest(app); save = app.save; }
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
  // 이모티콘 housekeeping: of every (account, message, 이모티콘) only the newest item says something. Older ones go;
  // a lone "off" goes too (nothing is left for it to take off); so does one whose message is not in my box.
  {
    const newest = newestRx(snap.items);
    const groupSize = new Map();
    for (const it of snap.items) {
      if (it.k !== 'rx') continue;
      const g = `${it.from}|${messageKey(it.mf, it.mt)}|${it.e}`;
      groupSize.set(g, (groupSize.get(g) || 0) + 1);
    }
    const have = new Set();
    for (const it of [...snap.items, ...H.local]) if (it.k === 'msg') have.add(`${it.peer}|${messageKey(it.from, it.t)}`);
    for (const it of snap.items) {
      if (it.k !== 'rx' || H.handled.has(it.id)) continue;
      const g = `${it.from}|${messageKey(it.mf, it.mt)}|${it.e}`;
      const old = newest.get(g) !== it;
      const loneOff = !old && !it.on && groupSize.get(g) === 1;
      const orphan = !snap.full && !have.has(`${it.peer}|${messageKey(it.mf, it.mt)}`); // a full box: the message may lie beyond the window
      if (old || loneOff || orphan) { H.handled.add(it.id); drop.push(it.id); }
    }
  }
  // news of this snapshot (not the first one after the game opened)
  if (!H.first) {
    const told = new Set(snap.items.filter((it) => it.k === 'req' && H.known.has(it.id)).map((it) => it.from));
    for (const it of snap.items) {
      if (H.known.has(it.id)) continue;
      if (it.k === 'msg' && !it.mine && L.isFriend(save, it.peer) && H.viewing !== it.peer && it.t > L.chatSeenAt(save, it.peer)) {
        app.toast(`${friendName(save, it.peer)}: ${Array.from(it.text).slice(0, 40).join('')}`, { kind: 'info', icon: 'info' });
        try { app.sfx('tick'); } catch (err) { /* ignore */ }
      } else if (it.k === 'req' && it.t > (taken.get(it.from) || 0) && !L.isFriend(save, it.from) && !L.isRequested(save, it.from)) {
        // once for one sender, however many they send; never for a hidden account
        if (told.has(it.from) || hiddenAccounts().has(it.from)) continue;
        told.add(it.from);
        app.toast(`${it.name || '누군가'}님이 친구 요청을 보냈어요`, { kind: 'info', icon: 'info' });
      }
    }
  }
  H.known = new Set(snap.items.map((it) => it.id));
  H.first = false;
  if (changed) app.commit();
  takeOut([...drop, ...spare(app, snap)]);
}

/**
 * 선물 (logic.GIFTS): the owner's gift for this account, taken once as soon as the account id is known.
 * Once per account and page; a save that came back from the cloud without it gets it at the next start.
 */
function giveGifts(app) {
  // a tab out of sight waits (onSeen): in an old save the gift would be missing and come a second time
  if (!H.uid || H.gifted === H.uid || unseen()) return;
  H.gifted = H.uid;
  takeNewest(app);
  let got = [];
  try { got = L.takeGifts(app.save, friendCode(H.uid)); } catch (err) { console.error('[hub] gifts', err); return; }
  if (!got.length) return;
  // gifted 트로피 reach their leagues at once
  if (got.some((g) => g.trophies > 0)) { try { promoteNow(app.save); } catch (err) { console.error('[hub] promote', err); } }
  try { app.commit(); } catch (err) { console.error('[hub] commit', err); }
  if (got.some((g) => g.reset)) {
    // the owner started this account again: whatever screen was open shows things that are gone
    try { app.toast('게임 관리자가 이 계정을 초기화했어요. 처음부터 다시 시작해요', { kind: 'info', icon: 'info' }); } catch (err) { /* no toast */ }
    try { app.go('lobby'); } catch (err) { console.error('[hub] go', err); }
    return;
  }
  for (const g of got) {
    if (g.trophies > 0) { try { app.toast(`선물이 도착했어요: 트로피 +${trophyText(g.trophies)}`, { kind: 'good' }); } catch (err) { /* no toast */ } continue; }
    const c = app.db && app.db.byId ? app.db.byId[g.card] : null;
    const what = c ? `${c.name} (${c.label})` : '카드';
    try { app.toast(g.set ? `${what} 카드의 강화가 ★${g.stars}로 바뀌었어요` : `선물이 도착했어요: ${what} ★${g.stars}`, { kind: g.set ? 'info' : 'good' }); } catch (err) { /* no toast */ }
  }
}

/** Starts watching my box (once per page). */
export function startHub(app) {
  if (H.app) return;
  H.app = app;
  H.inbox = createInbox({ cloud: () => app.store.cloud() });
  if (unseen()) H.hiddenAt = Date.now();
  // what others see of the account follows the newest save of this browser, whichever tab writes it (profile.js)
  if (app.profiles && typeof app.profiles.useNewest === 'function' && typeof app.store.otherTabSave === 'function') app.profiles.useNewest(() => app.store.otherTabSave());
  const watch = () => {
    H.stop = H.inbox.watch((snap) => {
      H.ok = !!snap.ok;
      H.uid = snap.uid || H.uid;
      giveGifts(app);
      if (snap.ok) {
        H.items = snap.items;
        H.junk = snap.junk || [];
        H.full = !!snap.full;
        const have = new Set(snap.items.map((it) => it.id));
        H.local = H.local.filter((it) => !have.has(it.id));
        process(app, snap).catch((err) => console.error('[hub]', err)).then(tell).then(() => refreshFriendNames(app));
      } else {
        tell();
        // no store yet (a slow start, a refused rule): ask again in a while
        try { if (H.stop) H.stop(); } catch (err) { /* ignore */ }
        H.stop = null;
        setTimeout(() => { if (H.app === app && !H.stop) watch(); }, 60000);
      }
    });
  };
  watch();
  const on = (target, name, fn) => { try { target().addEventListener(name, fn); H.offs.push(() => target().removeEventListener(name, fn)); } catch (err) { /* no page */ } };
  on(() => document, 'visibilitychange', onSeen);
  on(() => window, 'storage', onTabs);
  on(() => window, CLOUD_EVENT, () => { if (!H.stop) watch(); });   // the store came after a slow start: not in a minute, now
}

/** The listener of the hand-played 온라인 대전's handshake (live.js): fn(from, body) for every 'duel' line that arrives. */
export function onDuelLine(fn) {
  H.duel = typeof fn === 'function' ? fn : null;
}

/** Drops one line of that handshake into `to`'s box: true when it was stored. */
export async function sendDuelLine(to, body) {
  if (!H.inbox) return false;
  const cup = !!body && body.y === 'cup';
  const y = cup ? body.c && body.c.y : body && body.y;
  if (y === 'no' && elsewhere(body.m)) return true;   // another tab has answered already
  if (['inv', 'acc', 'yes', 'no'].includes(y)) holdHere(body.m, cup ? CUP_MS : CALL_MS);
  if (y === 'inv' || y === 'acc' || y === 'yes') H.asked.delete(to);   // whom I call or say yes to may call again at once
  try {
    const r = await H.inbox.send(to, 'duel', { duel: body });
    return !!(r && r.ok);
  } catch (err) {
    return false;
  }
}

/** My own id in the shared store, once the 우편함 answered (else null). */
export function hubId() {
  return H.uid || null;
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
  takeNewest(app);
  L.noteRequestSent(app.save, uid, Date.now(), me);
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
  takeNewest(app);
  L.clearRequest(app.save, uid);
  app.commit();
  tell();
  return { ok: true, text: '친구 요청을 취소했어요' };
}

/** Accepts the request of `from`: both become friends. */
export async function acceptRequest(app, from) {
  takeNewest(app);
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

/**
 * Sends one chat line to a friend: { ok, text } (text = why not). re = the message this one answers (a message
 * of that chat as threadWith gives it: { from, t, text }): the line goes as a 답글 with the start of that message.
 */
export async function sendChat(app, peer, text, { re = null } = {}) {
  const body = cleanText(text);
  if (!body) return { ok: false, text: '보낼 말을 적어 주세요' };
  if (!L.isFriend(app.save, peer)) return { ok: false, text: '친구에게만 보낼 수 있어요' };
  const now = Date.now();
  if (now - H.lastSend < 400) return { ok: false, text: '조금 천천히 보내 주세요' };
  H.lastSend = now;
  let quote = null;
  if (re && typeof re.from === 'string' && Number(re.t) > 0) {
    // only a message of this chat can be answered
    const target = threadWith(peer, app.save).find((m) => m.from === re.from && m.t === re.t);
    if (target) quote = { f: target.from, t: target.t, x: Array.from(target.text).slice(0, REPLY_MAX).join('') };
  }
  const r = await H.inbox.send(peer, 'msg', { text: body, re: quote });
  if (!r.ok) return { ok: false, text: why(r.reason) };
  if (r.item && !H.items.some((it) => it.id === r.item.id)) H.local.push(r.item);
  tell();
  return { ok: true, text: '' };
}

/**
 * Puts an 이모티콘 on a message of the chat with `peer`, or takes mine off when it is on (the user's "디스코드 처럼
 * 그 채팅 자체에 이모티콘 달수 있게", 2026-12-20). msg = { from, t } (a message as threadWith gives it), e = one of
 * inbox.REACTIONS. { ok, text, on } (on = what mine is now).
 */
export async function toggleReaction(app, peer, msg, e) {
  if (!REACTIONS.includes(e)) return { ok: false, text: '쓸 수 없는 이모티콘이에요', on: false };
  if (!L.isFriend(app.save, peer)) return { ok: false, text: '친구와의 채팅에서만 달 수 있어요', on: false };
  const target = msg ? threadWith(peer, app.save).find((m) => m.from === msg.from && m.t === msg.t) : null;
  if (!target) return { ok: false, text: '메시지를 찾지 못했어요', on: false };
  if (!H.inbox) return { ok: false, text: REASONS.none, on: false };
  const cur = target.rx.find((x) => x.e === e);
  const on = !(cur && cur.mine);
  const now = Date.now();
  if (now - H.lastRx < 250) return { ok: false, text: '조금 천천히 눌러 주세요', on: !on };
  H.lastRx = now;
  const r = await H.inbox.send(peer, 'rx', { rx: { mf: target.from, mt: target.t, e, on } });
  if (!r.ok) return { ok: false, text: why(r.reason), on: !on };
  if (r.item && !H.items.some((it) => it.id === r.item.id)) H.local.push(r.item);
  tell();
  return { ok: true, text: '', on };
}

/**
 * 채팅 삭제 (the user's "채팅 삭제도 지원", 2026-12-20): takes the whole talk with one friend out of MY box - what
 * they sent me and my own copies of what I sent. Their box is theirs: the talk stays on their side.
 * { ok, text, n }.
 */
export async function deleteThread(app, peer) {
  // the 이모티콘 of that talk go with it; a talk of 이모티콘 alone is no talk
  const all = [...H.items, ...H.local].filter((it) => (it.k === 'msg' || it.k === 'rx') && it.peer === peer);
  const ids = all.some((it) => it.k === 'msg') ? Array.from(new Set(all.map((it) => it.id))) : [];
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
  if (unseen()) return false;    // nobody has read them (onSeen tells the chat again)
  const msgs = threadWith(peer, app.save).filter((m) => !m.mine);
  if (!msgs.length || !(msgs[msgs.length - 1].t > L.chatSeenAt(app.save, peer))) return false;
  takeNewest(app);
  if (!L.markChatSeen(app.save, peer, msgs[msgs.length - 1].t)) return false;
  app.commit();
  tell();
  return true;
}

/** Marks every 공지 opened (the 우편함 was looked at). */
export function markNoticesSeen(app) {
  if (unseen() || NOTICES.every((n) => L.isNoticeSeen(app.save, n.id))) return false;
  takeNewest(app);
  if (!L.markNoticesSeen(app.save, NOTICES.map((n) => n.id))) return false;
  app.commit();
  tell();
  return true;
}

/** For tests: forget everything. */
export function resetHub() {
  try { if (H.stop) H.stop(); } catch (err) { /* ignore */ }
  for (const off of H.offs) { try { off(); } catch (err) { /* gone */ } }
  namesAt = 0;
  Object.assign(H, { app: null, inbox: null, stop: null, ok: false, uid: null, items: [], junk: [], full: false, first: true, known: new Set(), handled: new Set(), local: [], viewing: null, lastSend: 0, lastRx: 0, waiting: false, hiddenAt: 0, leaving: new Set(), held: null, missed: null, offs: [] });
  for (const m of [H.subs, H.ringing, H.asked, H.told]) m.clear();
}
