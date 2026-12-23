// world.js - 전체 채팅: one talk for everybody in the game, in the lobby (the user's "여기 위 빈공간에 전체 실시간
// 채팅도", 2026-12-21).
//
// The store: one document per account, `chat/<account id>` = { name, t, lines: [{ t, text }] } - the account's
// last WORLD_LINES lines and the time of the newest. Only its owner may write it (the same rule as a profile:
// claude.ai `chat/{self}`, Firebase `match /chat/{uid}` with request.auth.uid == uid), so nobody can write in
// another's name and nobody but the owner (and the store's owner) can take a line away. The talk on the screen
// is the lines of the WORLD_SPEAKERS accounts that spoke last, merged by time (the newest WORLD_SHOWN), watched
// live. A document changes only when its owner speaks, so a listener reads one document per line said.
// - The times are the speakers' own. A line from later than WORLD_AHEAD_MS by the store's clock is not shown (it would
//   stand under everybody's lines until then), nor written again by its owner's game, and what is dated more than a
//   day ahead is not even asked for (inbox.js watchDays). WORLD_DOCS documents are read, so that a few with nothing to
//   show do not take the places of the speakers.
// - A line is plain text of at most WORLD_TEXT_MAX letters, shown escaped, never a link; one line per
//   WORLD_GAP_MS from this browser.
// - A viewer can hide an account for themselves (kept in this browser: hideAccount; its lines here and its calls for a
//   match, hub.js, are not shown; the account's profile takes it back), and take their own line away.
// - A name is whatever its account says: where two accounts in the talk wear one name, or somebody wears mine or a
//   friend's, the friend code stands beside it (doubtful), and a press on a line always tells it.
// - Where the store has no `chat` path (a Firebase project without the rule) the watch fails and the lobby says
//   the talk is not connected; nothing else is touched.
// Never throws; every store call is wrapped.

import { cleanText, watchDays } from './inbox.js';
import { friendCode, codedName } from './profile.js';
import * as L from './logic.js';
import { accountHTML } from './avatar.js';

export const WORLD_COLLECTION = 'chat';
export const WORLD_TEXT_MAX = 80;
export const WORLD_LINES = 5;
export const WORLD_SPEAKERS = 30;
/** Documents read for them. */
export const WORLD_DOCS = 60;
/** How far ahead of the store's clock a line may be (a device whose clock could not be set right). */
export const WORLD_AHEAD_MS = 300000;
export const WORLD_SHOWN = 40;
export const WORLD_GAP_MS = 3000;
export const WORLD_HIDE_MAX = 100;
/** A watch that found no store asks again this soon for the first WORLD_QUICK_TRIES times, then every WORLD_RETRY_MS. */
export const WORLD_RETRY_QUICK_MS = 2000;
export const WORLD_QUICK_TRIES = 8;
export const WORLD_RETRY_MS = 15000;
const HIDE_KEY = 'lab-dreamteam:world-hide';
const ID_RE = /^[A-Za-z0-9_\-.~:@+]{1,128}$/;
const isObj = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** One line as it is kept: cleaned like a friend's message, at most WORLD_TEXT_MAX letters. */
export function cleanLine(x) {
  return Array.from(cleanText(x)).slice(0, WORLD_TEXT_MAX).join('').trim();
}
function cleanLines(raw, last = Infinity) {
  const out = [];
  const seen = new Set();
  for (const l of Array.isArray(raw) ? raw : []) {
    if (!isObj(l)) continue;
    const t = Math.trunc(Number(l.t));
    const text = cleanLine(l.text);
    if (!Number.isFinite(t) || t <= 0 || t > last || !text || seen.has(t)) continue;
    seen.add(t);
    out.push({ t, text });
  }
  out.sort((a, b) => a.t - b.t);
  return out.slice(-WORLD_LINES);
}
/** The document an account writes: { name, t, lines }. */
export function buildDoc(name, lines) {
  const ls = cleanLines(lines);
  return { name: L.cleanName(name), t: ls.length ? ls[ls.length - 1].t : 0, lines: ls };
}
/** A stored document as the game reads it (anything may be in it): { uid, name, lines } or null; lines after `last` are left out. */
export function readDoc(raw, id, last = Infinity) {
  if (!isObj(raw) || typeof id !== 'string' || !ID_RE.test(id)) return null;
  return { uid: id, name: L.cleanName(raw.name) || '플레이어', lines: cleanLines(raw.lines, last) };
}
/** The talk: every line of `docs` but those of `hidden` accounts, oldest first, the newest WORLD_SHOWN. */
export function mergeLines(docs, hidden = null) {
  const out = [];
  for (const d of Array.isArray(docs) ? docs : []) {
    if (!d || (hidden && hidden.has(d.uid))) continue;
    for (const l of d.lines) out.push({ key: `${d.uid}|${l.t}`, uid: d.uid, name: d.name, text: l.text, t: l.t });
  }
  out.sort((a, b) => a.t - b.t || (a.uid < b.uid ? -1 : 1));
  return out.slice(-WORLD_SHOWN);
}

/** The accounts among `lines` whose name another account wears too, or that wear my name or a friend's: Set(uid). me = my id. */
export function doubtful(lines, save, me = '') {
  const key = (n) => String(n || '').replace(/\s+/g, '').toLowerCase();
  const owner = new Map();
  for (const f of L.friendList(save)) for (const n of [f.name, f.alias]) if (n) owner.set(key(n), f.id);
  if (L.profileName(save)) owner.set(key(L.profileName(save)), me);
  const by = new Map();
  for (const l of lines) { const k = key(l.name); if (!by.has(k)) by.set(k, new Set()); by.get(k).add(l.uid); }
  const out = new Set();
  for (const [k, uids] of by) {
    for (const uid of uids) if (uid !== me && !L.isFriend(save, uid) && (uids.size > 1 || (owner.has(k) && owner.get(k) !== uid))) out.add(uid);
  }
  return out;
}

/** The accounts this browser hides: read and written as a list in `storage` (localStorage). */
export function readHidden(storage) {
  try {
    const a = JSON.parse((storage && storage.getItem(HIDE_KEY)) || '[]');
    return new Set((Array.isArray(a) ? a : []).filter((x) => typeof x === 'string' && ID_RE.test(x)).slice(-WORLD_HIDE_MAX));
  } catch { return new Set(); }
}
export function writeHidden(storage, set) {
  try { if (!storage) return false; storage.setItem(HIDE_KEY, JSON.stringify([...set].slice(-WORLD_HIDE_MAX))); return true; } catch { return false; }
}

/**
 * The talk in the shared store. o = { cloud: () => Promise<{ db, uid, canWrite } | null>, now?, name?: () => string }.
 * watch(cb) -> stop(): cb({ ok, uid, docs, trying }) on every change (ok false = no store or refused; the watch
 * keeps asking, and `trying` is true while it still asks quickly).
 * say(text, name) -> { ok, line } | { ok: false, reason: 'empty' | 'fast' | 'offline' | 'readonly' | 'refused' }.
 * unsay(t) takes this account's line of time t away.
 */
export function createWorld(o = {}) {
  const now = typeof o.now === 'function' ? o.now : () => Date.now();
  const retryQuickMs = Math.max(10, Number(o.retryQuickMs) || WORLD_RETRY_QUICK_MS);
  const retryMs = Math.max(10, Number(o.retryMs) || WORLD_RETRY_MS);
  let lastSay = -Infinity;
  let mine = null;   // this account's lines, as last seen or written

  async function handle() {
    try {
      const c = await o.cloud();
      return c && c.db && typeof c.db.doc === 'function' && typeof c.db.collection === 'function' && typeof c.uid === 'string' && ID_RE.test(c.uid) ? c : null;
    } catch { return null; }
  }
  const storeTime = (db) => {
    let t = NaN;
    try { t = typeof db.now === 'function' ? Number(db.now()) : NaN; } catch { t = NaN; }
    return Math.trunc(Number.isFinite(t) ? t : now());
  };
  /** The latest time a line may have now. A store without a clock of its own is judged by this device's: a day of room. */
  const latest = (db) => storeTime(db) + (typeof db.now === 'function' ? WORLD_AHEAD_MS : 86400000);

  function watch(cb) {
    let stopped = false;
    let off = null;
    let timer = null;
    let tries = 0;
    const tell = (x) => { if (!stopped) { try { cb(x); } catch (e) { console.error('[world]', e); } } };
    // The store may not be there yet (the page connects after the lobby is drawn) or may refuse for now (a rule
    // just added): the watch asks again, quickly at first (`trying` says so), then every WORLD_RETRY_MS.
    const again = (uid) => {
      if (stopped) return;
      tries += 1;
      tell({ ok: false, uid, docs: [], trying: tries <= WORLD_QUICK_TRIES });
      timer = setTimeout(attempt, tries <= WORLD_QUICK_TRIES ? retryQuickMs : retryMs);
    };
    async function attempt() {
      timer = null;
      if (stopped) return;
      const c = await handle();
      if (stopped) return;
      if (!c) { again(null); return; }
      try {
        const un = watchDays(() => storeTime(c.db), (until) => c.db.collection(WORLD_COLLECTION).where('t', '<=', until).orderBy('t', 'desc').limit(WORLD_DOCS).onSnapshot((snap) => {
          const docs = [];
          const last = latest(c.db);
          for (const d of snap && Array.isArray(snap.docs) ? snap.docs : []) {
            let x = null;
            try { x = readDoc(d.data(), String(d.id), last); } catch { x = null; }
            if (x && x.lines.length && docs.length < WORLD_SPEAKERS) docs.push(x);
          }
          const me = docs.find((d) => d.uid === c.uid);
          if (me) mine = me.lines.slice();
          tries = 0;
          tell({ ok: true, uid: c.uid, docs, trying: false });
        }, () => {
          try { if (typeof off === 'function') off(); } catch { /* ignore */ }
          off = null;
          again(c.uid);
        }));
        if (stopped) un(); else off = un;
      } catch {
        again(c.uid);
      }
    }
    attempt();
    return () => {
      stopped = true;
      if (timer !== null) { clearTimeout(timer); timer = null; }
      try { if (typeof off === 'function') off(); } catch { /* ignore */ }
    };
  }

  async function myLines(c) {
    const last = latest(c.db);
    if (mine) return mine.filter((l) => l.t <= last);
    try {
      const snap = await c.db.doc(`${WORLD_COLLECTION}/${c.uid}`).get();
      const raw = snap && (snap.exists === true || (typeof snap.exists === 'function' && snap.exists())) ? snap.data() : null;
      const d = raw ? readDoc(raw, c.uid, last) : null;
      return d ? d.lines : [];
    } catch { return []; }
  }

  async function say(text, name) {
    const line = cleanLine(text);
    if (!line) return { ok: false, reason: 'empty' };
    if (now() - lastSay < WORLD_GAP_MS) return { ok: false, reason: 'fast' };
    const c = await handle();
    if (!c) return { ok: false, reason: 'offline' };
    if (c.canWrite === false) return { ok: false, reason: 'readonly' };
    const lines = await myLines(c);
    let t = storeTime(c.db);
    if (lines.length && t <= lines[lines.length - 1].t) t = lines[lines.length - 1].t + 1;
    const doc = buildDoc(name, [...lines, { t, text: line }]);
    lastSay = now();
    try { await c.db.doc(`${WORLD_COLLECTION}/${c.uid}`).set(doc); } catch { lastSay = -Infinity; return { ok: false, reason: 'refused' }; }
    mine = doc.lines.slice();
    return { ok: true, line: { key: `${c.uid}|${t}`, uid: c.uid, name: doc.name || '플레이어', text: line, t } };
  }

  async function unsay(t) {
    const c = await handle();
    if (!c || c.canWrite === false) return false;
    const lines = (await myLines(c)).filter((l) => l.t !== Number(t));
    try {
      if (lines.length) await c.db.doc(`${WORLD_COLLECTION}/${c.uid}`).set(buildDoc(typeof o.name === 'function' ? o.name() : '', lines));
      else await c.db.doc(`${WORLD_COLLECTION}/${c.uid}`).delete();
    } catch { return false; }
    mine = lines;
    return true;
  }

  return { watch, say, unsay, async myId() { const c = await handle(); return c ? c.uid : null; } };
}

// ---------- the lobby's panel ----------

const CHAT_SVG = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M4 5h16v11H9l-5 4z"/></svg>';
const SEND_SVG = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M4 12l16-7-6 16-3-7z"/></svg>';
const X_SVG = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true" focusable="false"><path d="M6 6l12 12M18 6L6 18"/></svg>';

/** The markup the lobby puts above the 순위표 button (lobby.js); mountWorld fills it. */
export function worldHTML() {
  return `<div class="lob-chat" id="lob-chat">
    <button type="button" class="lob-chat-bar" id="lob-chat-bar" aria-expanded="false" aria-controls="lob-chat-panel">${CHAT_SVG}<span class="lob-chat-bar-tx"><b>전체 채팅</b><span id="lob-chat-last">연결하는 중이에요</span></span></button>
    <section class="lob-chat-panel" id="lob-chat-panel" aria-label="전체 채팅" hidden>
      <header class="lob-chat-head"><b>전체 채팅</b><small>게임을 연 모두가 봐요</small><button type="button" class="lob-chat-x" id="lob-chat-x" aria-label="전체 채팅 접기">${X_SVG}</button></header>
      <div class="lob-chat-log" id="lob-chat-log" role="log" aria-live="polite" tabindex="0"></div>
      <form class="lob-chat-form" id="lob-chat-form" autocomplete="off"><label class="sr-only" for="lob-chat-in">모두에게 보낼 말</label><input type="text" id="lob-chat-in" class="lob-chat-in" maxlength="${WORLD_TEXT_MAX}" placeholder="모두에게 한마디" enterkeyhint="send"><button type="submit" class="lob-chat-send" id="lob-chat-send" aria-label="보내기">${SEND_SVG}</button></form>
    </section>
  </div>`;
}

const W = { world: null, open: false, state: null, hidden: null, stop: null, sent: [], app: null };

/** What the player is told after 이 사람 숨기기. */
export const HIDDEN_TEXT = '숨겼어요 · 이 사람의 프로필에서 해제';

/** 이 사람 숨기기, one list for the talk and the calls. It is read anew each time: another tab may have hidden somebody. */
export function hiddenAccounts() {
  if (W.hidden) return W.hidden;      // no storage to keep it in: this page's own list
  return readHidden(localStore());
}
const localStore = () => { try { return window.localStorage || null; } catch { return null; } };
/** Hides an account in this browser, or (on = false) shows it again. */
export function hideAccount(uid, on = true) {
  const set = hiddenAccounts();
  if (on) set.add(uid); else set.delete(uid);
  if (!writeHidden(localStore(), set)) W.hidden = set;
}

function timeText(t) {
  try { const d = new Date(t); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; } catch { return ''; }
}
function paint(root) {
  const last = root.querySelector('#lob-chat-last');
  const log = root.querySelector('#lob-chat-log');
  const input = root.querySelector('#lob-chat-in');
  const send = root.querySelector('#lob-chat-send');
  if (!last || !log) return;
  const st = W.state;
  const okNow = !!st && st.ok;
  const lines = okNow ? mergeLines(st.docs, hiddenAccounts()) : [];
  const save = W.app ? W.app.save : null;
  const odd = doubtful(lines, save, okNow ? st.uid : '');
  const nameOf = (l) => (odd.has(l.uid) ? codedName(l.name, l.uid) : l.name);
  if (!st || (!okNow && st.trying)) last.textContent = '연결하는 중이에요';
  else if (!okNow) last.textContent = '아직 연결되지 않았어요';
  else if (!lines.length) last.textContent = '첫 한마디를 남겨 보세요';
  else { const l = lines[lines.length - 1]; last.textContent = `${nameOf(l)}: ${l.text}`; }
  if (input) input.disabled = !okNow;
  if (send) send.disabled = !okNow;
  if (!W.open) return;   // nobody sees the lines: they are written, and the speakers' pictures read (avatar.js), when the talk opens
  const note = '<p class="lob-chat-note">모두가 보는 채팅 · 전화번호, 주소 같은 개인 정보는 쓰지 마세요</p>';
  let html = note;
  if (!st || (!okNow && st.trying)) html += '<p class="lob-chat-note">전체 채팅에 연결하는 중이에요.</p>';
  else if (!okNow) html += '<p class="lob-chat-note is-off">전체 채팅이 아직 연결되지 않았어요. 연결되면 바로 열려요.</p>';
  html += lines.map((l) => `<button type="button" class="lob-chat-line${st && l.uid === st.uid ? ' is-me' : ''}" data-k="${esc(l.key)}">${accountHTML(l.uid, l.name, { size: 'sm' })}<b>${esc(nameOf(l))}</b><span>${esc(l.text)}</span><small>${esc(timeText(l.t))}</small></button>`).join('');
  const atEnd = log.scrollHeight - log.scrollTop - log.clientHeight < 40;
  if (log.__html !== html) { log.innerHTML = html; log.__html = html; if (atEnd || !log.__seen) { try { log.scrollTop = log.scrollHeight; } catch { /* no layout */ } } log.__seen = true; }
}
function setOpen(root, on) {
  W.open = !!on;
  const bar = root.querySelector('#lob-chat-bar');
  const panel = root.querySelector('#lob-chat-panel');
  if (!bar || !panel) return;
  panel.hidden = !W.open;
  bar.hidden = W.open;
  bar.setAttribute('aria-expanded', W.open ? 'true' : 'false');
  if (W.open) {
    paint(root);
    const log = root.querySelector('#lob-chat-log');
    try { log.scrollTop = log.scrollHeight; } catch { /* no layout */ }
  }
}

/** Fills the lobby's chat (worldHTML) and watches the talk while the lobby is up. Returns stop(). */
export function mountWorld(app, root) {
  const host = root.querySelector('#lob-chat');
  if (!host) return () => {};
  W.app = app;
  if (!W.world) W.world = createWorld({ cloud: () => app.store.cloud(), name: () => L.profileName(app.save) });
  if (W.stop) { try { W.stop(); } catch { /* ignore */ } }
  setOpen(root, W.open);
  paint(root);
  W.stop = W.world.watch((x) => { W.state = x; if (root.isConnected) paint(root); });

  const onClick = async (e) => {
    const b = e.target instanceof Element ? e.target.closest('button') : null;
    if (!b || !host.contains(b)) return;
    e.stopPropagation();
    if (b.id === 'lob-chat-bar') { app.sfx('click'); setOpen(root, true); return; }
    if (b.id === 'lob-chat-x') { setOpen(root, false); try { root.querySelector('#lob-chat-bar').focus({ preventScroll: true }); } catch { /* ignore */ } return; }
    if (!b.dataset.k) return;
    const st = W.state;
    const line = st && st.ok ? mergeLines(st.docs, hiddenAccounts()).find((l) => l.key === b.dataset.k) : null;
    if (!line) return;
    app.sfx('click');
    if (line.uid === st.uid) {
      const ok = await app.confirm({ title: '내 한마디를 지울까요?', text: line.text, ok: '지우기', cancel: '그대로 두기' });
      if (ok) { const done = await W.world.unsay(line.t); if (!done) app.toast('지우지 못했어요. 잠시 뒤에 다시 해 주세요', { kind: 'bad' }); }
      return;
    }
    const v = await app.dialog({
      title: line.name,
      body: `<p class="dlg-text">${esc(line.text)}</p><p class="dlg-text">친구 코드 ${esc(friendCode(line.uid))}</p>`,
      actions: [
        { label: '닫기', kind: 'ghost', value: null },
        { label: '이 사람 숨기기', kind: 'ghost', value: 'hide' },
        { label: '프로필 보기', kind: 'primary', value: 'profile' },
      ],
    });
    if (v === 'profile') app.go('profile', { uid: line.uid, from: 'lobby' });
    else if (v === 'hide') {
      hideAccount(line.uid);
      if (root.isConnected) paint(root);
      app.toast(HIDDEN_TEXT, { kind: 'good' });
    }
  };
  const onSubmit = async (e) => {
    if (!(e.target instanceof Element) || e.target.id !== 'lob-chat-form') return;
    e.preventDefault();
    e.stopPropagation();
    const input = root.querySelector('#lob-chat-in');
    const text = input ? input.value : '';
    if (!cleanLine(text)) return;
    const r = await W.world.say(text, L.profileName(app.save));
    if (r.ok) { if (input && input.value === text) input.value = ''; return; }
    const why = { fast: '조금 천천히 보내 주세요', offline: '지금은 전체 채팅에 연결할 수 없어요', readonly: '지금은 보낼 수 없어요', refused: '보내지 못했어요. 잠시 뒤에 다시 해 주세요' }[r.reason];
    if (why) app.toast(why, { kind: 'bad' });
  };
  const onKey = (e) => { if (e.key === 'Escape' && W.open) { e.preventDefault(); setOpen(root, false); } e.stopPropagation(); };
  host.addEventListener('click', onClick);
  host.addEventListener('submit', onSubmit);
  host.addEventListener('keydown', onKey);
  return () => {
    host.removeEventListener('click', onClick);
    host.removeEventListener('submit', onSubmit);
    host.removeEventListener('keydown', onKey);
    if (W.stop) { try { W.stop(); } catch { /* ignore */ } W.stop = null; }
  };
}
/** For tests: forget the page's talk. */
export function resetWorld() { if (W.stop) { try { W.stop(); } catch { /* ignore */ } } W.world = null; W.open = false; W.state = null; W.hidden = null; W.stop = null; W.app = null; }
