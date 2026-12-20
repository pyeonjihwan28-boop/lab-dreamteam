// node tests/social.test.js - 우편함: game/inbox.js (items, boxes on the fake db) and game/hub.js (requests and
// their answers, chat between friends, 공지, what is unread) with two games on one store; game/bgm.js.
import assert from 'node:assert/strict';
import * as L from '../game/logic.js';
import * as I from '../game/inbox.js';
import * as H from '../game/hub.js';
import { NOTICES } from '../game/notices.js';
import { startBgm, BGM_VOLUME } from '../game/bgm.js';
import { ALLOWED } from '../game/cloud-firebase.js';
import { createFakeDb } from './fake-db.js';

const tests = [];
const test = (name, fn) => tests.push([name, fn]);
const tick = (ms = 30) => new Promise((r) => setTimeout(r, ms));

test('items: built clean, read with suspicion', () => {
  assert.equal(I.cleanText('  안녕\n\t하세요  '), '안녕 하세요');
  assert.equal(Array.from(I.cleanText('가'.repeat(500))).length, I.TEXT_MAX);
  // 이모티콘 pass as they are: a joined one keeps its joiner (U+200D), and each counts as letters of the limit
  assert.equal(I.cleanText(' \u26bd\ufe0f 골! \u{1F602} '), '\u26bd\ufe0f 골! \u{1F602}');
  assert.equal(I.cleanText('\u{1F468}\u200d\u{1F469}\u200d\u{1F467}'), '\u{1F468}\u200d\u{1F469}\u200d\u{1F467}');
  assert.equal(I.cleanText('a\u200bb\u202ec'), 'abc', 'hidden direction and zero-width marks still go');
  assert.equal(Array.from(I.cleanText('\u{1F525}'.repeat(500))).length, I.TEXT_MAX);
  assert.match(I.newItemId(), /^[a-z0-9]{20}$/);
  assert.deepEqual(I.buildItem('req', { from: 'a-1', name: ' 가람 ', t: 5 }), { k: 'req', from: 'a-1', name: '가람', t: 5 });
  assert.deepEqual(I.buildItem('msg', { from: 'a-1', peer: 'b-1', text: ' hi ', t: 6 }), { k: 'msg', from: 'a-1', peer: 'b-1', text: 'hi', t: 6 });
  assert.equal(I.buildItem('msg', { from: 'a-1', peer: 'b-1', text: '   ' }), null, 'nothing to say');
  assert.equal(I.buildItem('spam', { from: 'a-1' }), null);
  assert.deepEqual(I.buildItem('can', { from: 'a-1', name: '가람', t: 7 }), { k: 'can', from: 'a-1', name: '가람', t: 7 });
  assert.equal(I.buildItem('req', { from: 'bad id!' }), null);
  // in the receiver's box a message is FROM its sender, whatever its peer field claims
  assert.deepEqual(I.readItem({ k: 'msg', from: 'a-1', peer: 'someone-else', text: 'x', t: 9 }, 'abcdefgh12', 'b-1'),
    { id: 'abcdefgh12', k: 'msg', from: 'a-1', name: '', peer: 'a-1', text: 'x', t: 9, mine: false });
  // my own copy of what I sent
  assert.equal(I.readItem({ k: 'msg', from: 'b-1', peer: 'a-1', text: 'y', t: 9 }, 'abcdefgh12', 'b-1').mine, true);
  assert.equal(I.readItem({ k: 'req', from: 'b-1', name: 'me', t: 9 }, 'abcdefgh12', 'b-1'), null, 'a request from myself');
  for (const bad of [null, {}, { k: 'msg', from: 'a-1', text: 'x', t: 0 }, { k: 'msg', from: 'a-1', text: '', t: 5 }, { k: 'zzz', from: 'a-1', t: 5 }, { k: 'req', from: '<x>', t: 5 }]) {
    assert.equal(I.readItem(bad, 'abcdefgh12', 'b-1'), null);
  }
  assert.equal(I.readItem({ k: 'req', from: 'a-1', t: 5 }, 'BAD ID', 'b-1'), null);
  const long = I.readItem({ k: 'req', from: 'a-1', name: `<i>${'가'.repeat(60)}`, t: 5 }, 'abcdefgh12', 'b-1');
  assert.equal(Array.from(long.name).length, L.NAME_MAX);
});

test('boxes: a message lands in the other\'s box and leaves my copy; only items of my own box are removed', async () => {
  const fake = createFakeDb();
  const mk = (uid, level = 'interact') => I.createInbox({ cloud: async () => ({ db: fake.forViewer(uid, { level }), uid, canWrite: level !== 'view' }), now: () => fake.clock.now() });
  const A = mk('acct-a');
  const B = mk('acct-b');
  const seenB = [];
  const stopB = B.watch((s) => seenB.push(s));
  await tick();
  assert.deepEqual(seenB[seenB.length - 1], { ok: true, uid: 'acct-b', items: [], full: false });
  const r = await A.send('acct-b', 'msg', { text: '안녕' });
  assert.equal(r.ok, true);
  assert.deepEqual([r.item.mine, r.item.peer, r.item.text], [true, 'acct-b', '안녕']);
  await tick();
  const last = seenB[seenB.length - 1];
  assert.deepEqual(last.items.map((it) => [it.k, it.from, it.peer, it.text, it.mine]), [['msg', 'acct-a', 'acct-a', '안녕', false]]);
  assert.equal(fake.paths('inbox/acct-a/items/').length, 1, 'my own copy');
  assert.equal((await A.send('acct-b', 'req', { name: '가' })).ok, true);
  assert.deepEqual(await A.send('acct-a', 'req'), { ok: false, reason: 'bad' }, 'not to myself');
  assert.deepEqual(await A.send('acct-b', 'msg', { text: '  ' }), { ok: false, reason: 'bad' });
  await tick();
  const ids = seenB[seenB.length - 1].items.map((it) => it.id);
  assert.equal(ids.length, 2);
  assert.equal(await B.remove(ids), 2);
  assert.equal(fake.paths('inbox/acct-b/items/').length, 0);
  stopB();
  const n = seenB.length;
  await A.send('acct-b', 'msg', { text: '또' });
  await tick();
  assert.equal(seenB.length, n, 'stopped: no more news');
  assert.deepEqual(await mk('acct-v', 'view').send('acct-b', 'req'), { ok: false, reason: 'readonly' });
  const none = I.createInbox({ cloud: async () => null });
  assert.deepEqual(await none.send('acct-b', 'req'), { ok: false, reason: 'none' });
  const got = [];
  none.watch((s) => got.push(s));
  await tick();
  assert.deepEqual(got, [{ ok: false, uid: null, items: [], full: false }]);
  assert.ok(ALLOWED.includes(I.INBOX_COLLECTION), 'the GitHub Pages store keeps boxes too');
});

/** A game: a save, toasts, commits, and its own hub (the module keeps one hub, so each game is driven in turn). */
function game(fake, uid, name) {
  const save = L.newSave();
  L.setProfileName(save, name);
  const toasts = [];
  const app = {
    save, toasts, commits: 0,
    store: { cloud: async () => ({ db: fake.forViewer(uid, { level: 'interact' }), uid, canWrite: true }) },
    commit() { app.commits += 1; },
    toast: (text) => toasts.push(text),
    sfx() {},
    refreshLobby() {},
  };
  return app;
}
const boxOf = (fake, uid) => fake.paths(`inbox/${uid}/items/`).map((p) => fake.peek(p));

test('a friend request and its answer make both friends; a request nobody sent is no way in', async () => {
  const fake = createFakeDb({ start: Date.now() });
  const a = game(fake, 'acct-a', '가람');
  const b = game(fake, 'acct-b', '나래');
  // A asks B
  H.resetHub(); H.startHub(a); await tick();
  let r = await H.sendFriendRequest(a, { uid: 'acct-b', name: '나래' });
  assert.deepEqual(r, { ok: true, text: '나래님에게 친구 요청을 보냈어요' });
  assert.equal(L.isRequested(a.save, 'acct-b'), true);
  assert.equal((await H.sendFriendRequest(a, { uid: 'acct-b', name: '나래' })).text, '이미 요청을 보냈어요');
  assert.equal((await H.sendFriendRequest(a, { uid: 'acct-a', name: '나' })).ok, false);
  assert.deepEqual(boxOf(fake, 'acct-b').map((x) => [x.k, x.from, x.name]), [['req', 'acct-a', '가람']]);
  // B sees it and accepts
  H.resetHub(); H.startHub(b); await tick();
  let st = H.hubState(b.save);
  assert.deepEqual(st.requests.map((q) => [q.from, q.name]), [['acct-a', '가람']]);
  assert.equal(st.unread.requests, 1);
  assert.equal(H.hasRequestFrom('acct-a'), true);
  r = await H.acceptRequest(b, 'acct-a');
  assert.equal(r.ok, true);
  assert.equal(L.isFriend(b.save, 'acct-a'), true);
  await tick();
  assert.deepEqual(boxOf(fake, 'acct-b'), [], 'the request is gone from the box');
  assert.deepEqual(boxOf(fake, 'acct-a').map((x) => [x.k, x.from, x.name]), [['acc', 'acct-b', '나래']]);
  // A's game sees the answer
  H.resetHub(); H.startHub(a); await tick(60);
  assert.equal(L.isFriend(a.save, 'acct-b'), true);
  assert.equal(L.isRequested(a.save, 'acct-b'), false);
  assert.deepEqual(a.toasts.slice(-1), ['나래님이 친구 요청을 수락했어요']);
  assert.deepEqual(boxOf(fake, 'acct-a'), []);
  // an answer to a request A never sent: dropped, nobody becomes a friend
  await fake.forViewer('acct-x', { level: 'interact' }).doc('inbox/acct-a/items/zzzzzzzzzz01').set({ k: 'acc', from: 'acct-x', name: '침입자', t: Date.now() });
  await tick(60);
  assert.equal(L.isFriend(a.save, 'acct-x'), false);
  assert.deepEqual(boxOf(fake, 'acct-a'), []);
  // declining deletes the request and tells nobody
  await fake.forViewer('acct-y', { level: 'interact' }).doc('inbox/acct-a/items/zzzzzzzzzz02').set({ k: 'req', from: 'acct-y', name: '와이', t: Date.now() });
  await tick(60);
  assert.deepEqual(a.toasts.slice(-1), ['와이님이 친구 요청을 보냈어요']);
  assert.equal((await H.declineRequest(a, 'acct-y')).ok, true);
  await tick();
  assert.deepEqual(boxOf(fake, 'acct-a'), []);
  assert.deepEqual(boxOf(fake, 'acct-y'), []);
  assert.equal(L.isFriend(a.save, 'acct-y'), false);
  H.resetHub();
});

test('requests that cross make both friends at once', async () => {
  const fake = createFakeDb({ start: Date.now() });
  const a = game(fake, 'acct-a', '가람');
  const b = game(fake, 'acct-b', '나래');
  H.resetHub(); H.startHub(a); await tick();
  await H.sendFriendRequest(a, { uid: 'acct-b', name: '나래' });
  H.resetHub(); H.startHub(b); await tick();
  // B presses 친구 요청 on A while A's request waits: that is a yes
  const r = await H.sendFriendRequest(b, { uid: 'acct-a', name: '가람' });
  assert.equal(r.ok, true);
  assert.equal(L.isFriend(b.save, 'acct-a'), true);
  await tick();
  H.resetHub(); H.startHub(a); await tick(60);
  assert.equal(L.isFriend(a.save, 'acct-b'), true);
  H.resetHub();
});

test('a request taken back (요청 취소): gone from my save, hidden and dropped on the other side; asking again works', async () => {
  const fake = createFakeDb({ start: Date.now() });
  const a = game(fake, 'acct-a', '가람');
  const b = game(fake, 'acct-b', '나래');
  H.resetHub(); H.startHub(a); await tick();
  assert.deepEqual(await H.cancelRequest(a, 'acct-b'), { ok: false, text: '보낸 요청을 찾지 못했어요' });
  await H.sendFriendRequest(a, { uid: 'acct-b', name: '나래' });
  await tick(5);
  assert.deepEqual(await H.cancelRequest(a, 'acct-b'), { ok: true, text: '친구 요청을 취소했어요' });
  assert.equal(L.isRequested(a.save, 'acct-b'), false);
  assert.deepEqual(boxOf(fake, 'acct-b').map((x) => x.k).sort(), ['can', 'req'], 'only B may delete from B\'s box: a note goes there');
  // B's game: the request never shows, no toast, and both items leave the box
  H.resetHub(); H.startHub(b); await tick(60);
  assert.deepEqual(H.hubState(b.save).requests, []);
  assert.equal(H.hasRequestFrom('acct-a'), false);
  assert.deepEqual(b.toasts, []);
  assert.deepEqual(boxOf(fake, 'acct-b'), []);
  assert.equal((await H.acceptRequest(b, 'acct-a')).ok, false, 'nothing to accept');
  // a request that arrives while B's game is open, then is taken back: it disappears there too
  H.resetHub(); H.startHub(a); await tick();
  await H.sendFriendRequest(a, { uid: 'acct-b', name: '나래' });
  H.resetHub(); H.startHub(b); await tick(60);
  assert.equal(H.hubState(b.save).requests.length, 1);
  await tick(5);
  await fake.forViewer('acct-a', { level: 'interact' }).doc('inbox/acct-b/items/zzzzzzzzzz03').set(I.buildItem('can', { from: 'acct-a', name: '가람', t: Date.now() }));
  await tick(60);
  assert.deepEqual(H.hubState(b.save).requests, []);
  assert.deepEqual(boxOf(fake, 'acct-b'), []);
  // A asks again later: a new request, newer than the note, shows as usual
  L.clearRequest(a.save, 'acct-b');
  H.resetHub(); H.startHub(a); await tick(5);
  assert.equal((await H.sendFriendRequest(a, { uid: 'acct-b', name: '나래' })).ok, true);
  H.resetHub(); H.startHub(b); await tick(60);
  assert.deepEqual(H.hubState(b.save).requests.map((q) => q.from), ['acct-a']);
  // an answer that crosses a take-back: A no longer asks, so the 'acc' is dropped and A adds nobody
  assert.equal((await H.acceptRequest(b, 'acct-a')).ok, true);
  L.clearRequest(a.save, 'acct-b');
  H.resetHub(); H.startHub(a); await tick(60);
  assert.equal(L.isFriend(a.save, 'acct-b'), false);
  assert.deepEqual(boxOf(fake, 'acct-a'), []);
  H.resetHub();
});

test('nicknames: a friend without a saved name shows as 플레이어 and their code; the names friends have now are read from their profiles', async () => {
  const { friendCode } = await import('../game/profile.js');
  const fake = createFakeDb({ start: Date.now() });
  const a = game(fake, 'acct-a', '가람');
  L.addFriend(a.save, 'acct-b', '', Date.now(), 'acct-a');
  L.addFriend(a.save, 'acct-c', '다온', Date.now(), 'acct-a');
  assert.equal(H.friendLabel(a.save, 'acct-b'), `플레이어 ${friendCode('acct-b')}`);
  assert.equal(H.friendLabel(a.save, 'acct-c'), '다온');
  assert.notEqual(H.friendLabel(a.save, 'acct-b'), H.friendLabel(a.save, 'acct-zz'), 'two nameless accounts are told apart');
  // no profiles on this app: nothing to read, nothing breaks
  H.resetHub();
  assert.equal(await H.refreshFriendNames(a), false);
  // B has named the account since; C renamed theirs
  const asked = [];
  a.profiles = { getMany: async (ids) => { asked.push(ids.slice()); return new Map([['acct-b', { name: '나래' }], ['acct-c', { name: '다온2' }], ['acct-x', { name: '남' }]]); } };
  assert.equal(await H.refreshFriendNames(a), true);
  assert.deepEqual(asked, [['acct-c', 'acct-b']]);
  assert.deepEqual([H.friendLabel(a.save, 'acct-b'), H.friendLabel(a.save, 'acct-c')], ['나래', '다온2']);
  assert.equal(L.isFriend(a.save, 'acct-x'), false, 'a profile of somebody else adds nobody');
  assert.equal(a.commits, 1);
  assert.equal(await H.refreshFriendNames(a), false, 'not again within a minute');
  assert.equal(asked.length, 1);
  assert.equal(await H.refreshFriendNames(a, { force: true }), false, 'nothing changed');
  // 별명: what I call a friend wins over their own name, and only my save holds it
  assert.deepEqual(L.setFriendAlias(a.save, 'acct-b', '  우리 반\n 나래  '), { ok: true, alias: '우리 반 나래' });
  assert.equal(H.friendLabel(a.save, 'acct-b'), '우리 반 나래');
  assert.equal(L.friendAlias(a.save, 'acct-b'), '우리 반 나래');
  assert.equal(L.friendList(a.save).find((f) => f.id === 'acct-b').name, '나래', 'their own name is kept beside it');
  assert.deepEqual(L.migrate(JSON.parse(JSON.stringify(a.save))).social, a.save.social, 'kept through a reload');
  assert.equal(L.setFriendAlias(a.save, 'acct-zz', 'x').ok, false, 'not a friend');
  assert.deepEqual(L.setFriendAlias(a.save, 'acct-c', ''), { ok: true, alias: '' });
  assert.equal('alias' in L.friendList(a.save).find((f) => f.id === 'acct-c'), false);
  assert.deepEqual(L.setFriendAlias(a.save, 'acct-b', ''), { ok: true, alias: '' });
  assert.equal(H.friendLabel(a.save, 'acct-b'), '나래', 'taken away: their own name again');
  // the thread list carries the label
  H.resetHub(); H.startHub(a); await tick();
  await fake.forViewer('acct-b', { level: 'interact' }).doc('inbox/acct-a/items/zzzzzzzzzz09').set({ k: 'msg', from: 'acct-b', peer: 'acct-a', text: '안녕', t: Date.now() });
  await tick(60);
  assert.deepEqual(H.hubState(a.save).threads.map((x) => x.name), ['나래']);
  // 채팅 삭제: the whole talk leaves my box (their messages and my copies); their box is not touched
  assert.equal((await H.sendChat(a, 'acct-b', '응 안녕')).ok, true);
  await fake.forViewer('acct-c', { level: 'interact' }).doc('inbox/acct-a/items/zzzzzzzzzz10').set({ k: 'msg', from: 'acct-c', peer: 'acct-a', text: '나는 남아', t: Date.now() });
  await tick(60);
  assert.equal(H.threadWith('acct-b', a.save).length, 2);
  const theirs = boxOf(fake, 'acct-b').length;
  const del = await H.deleteThread(a, 'acct-b');
  assert.deepEqual([del.ok, del.n], [true, 2]);
  await tick(60);
  assert.deepEqual(H.threadWith('acct-b', a.save), []);
  assert.deepEqual(boxOf(fake, 'acct-a').map((x) => x.from), ['acct-c'], 'the other talk stays');
  assert.equal(boxOf(fake, 'acct-b').length, theirs, 'their side keeps it');
  assert.equal((await H.deleteThread(a, 'acct-b')).ok, false, 'nothing left to delete');
  H.resetHub();
});

test('chat: between friends only, read marks, unread counts, a toast for a new message, 공지', async () => {
  const fake = createFakeDb({ start: Date.now() });
  const a = game(fake, 'acct-a', '가람');
  L.addFriend(a.save, 'acct-b', '나래', 1);
  H.resetHub(); H.startHub(a); await tick();
  assert.deepEqual(await H.sendChat(a, 'acct-z', 'hi'), { ok: false, text: '친구에게만 보낼 수 있어요' });
  assert.deepEqual(await H.sendChat(a, 'acct-b', '   '), { ok: false, text: '보낼 말을 적어 주세요' });
  assert.deepEqual(await H.sendChat(a, 'acct-b', '안녕 나래'), { ok: true, text: '' });
  assert.equal((await H.sendChat(a, 'acct-b', '바로 또')).text, '조금 천천히 보내 주세요');
  await tick(60);
  assert.deepEqual(H.threadWith('acct-b', a.save).map((m) => [m.mine, m.text]), [[true, '안녕 나래']]);
  assert.equal(H.hubState(a.save).unread.chats, 0, 'my own messages are not unread');
  // B answers; a stranger writes too
  const tB = Date.now() + 1000;
  await fake.forViewer('acct-b', { level: 'interact' }).doc('inbox/acct-a/items/bbbbbbbbbb01').set({ k: 'msg', from: 'acct-b', peer: 'acct-a', text: '반가워', t: tB });
  await fake.forViewer('acct-s', { level: 'interact' }).doc('inbox/acct-a/items/ssssssssss01').set({ k: 'msg', from: 'acct-s', peer: 'acct-a', text: '광고', t: tB + 1 });
  await tick(60);
  let st = H.hubState(a.save);
  assert.deepEqual(st.threads.map((t) => [t.peer, t.name, t.unread, t.last.text]), [['acct-b', '나래', 1, '반가워']], 'a stranger\'s message is not shown');
  assert.equal(st.unread.chats, 1);
  assert.deepEqual(a.toasts.slice(-1), ['나래: 반가워']);
  assert.equal(H.markThreadSeen(a, 'acct-b'), true);
  assert.equal(H.markThreadSeen(a, 'acct-b'), false);
  assert.equal(H.hubState(a.save).unread.chats, 0);
  // a message while its chat is open: no toast
  H.setViewing('acct-b');
  const n = a.toasts.length;
  await fake.forViewer('acct-b', { level: 'interact' }).doc('inbox/acct-a/items/bbbbbbbbbb02').set({ k: 'msg', from: 'acct-b', peer: 'acct-a', text: '뭐 해?', t: tB + 5 });
  await tick(60);
  assert.equal(a.toasts.length, n);
  H.setViewing(null);
  // 공지: unread until the 우편함 was opened
  st = H.hubState(a.save);
  assert.equal(st.notices.length, NOTICES.length);
  assert.equal(st.unread.notices, NOTICES.length);
  assert.equal(st.unread.total, st.unread.chats + NOTICES.length);
  assert.equal(H.markNoticesSeen(a), NOTICES.length > 0);
  assert.equal(H.hubState(a.save).unread.notices, 0);
  // removing the friend hides the chat
  L.removeFriend(a.save, 'acct-b');
  assert.deepEqual(H.hubState(a.save).threads, []);
  H.resetHub();
  // without the store the 공지 still count
  const lone = { save: L.newSave() };
  assert.equal(H.hubState(lone.save).unread.total, NOTICES.length);
  for (const nt of NOTICES) assert.match(nt.id, /^[a-z0-9][a-z0-9-]{0,39}$/);
});

test('배경음: starts after the first touch, follows the setting and the tab, gives up when there is no file', async () => {
  const mkWin = ({ fail = null, protocol = 'https:' } = {}) => {
    const listeners = {};
    const made = [];
    class FakeAudio {
      constructor() { this.paused = true; this.ev = {}; made.push(this); }
      addEventListener(t, fn) { this.ev[t] = fn; }
      play() {
        if (fail) { const e = new Error(fail); e.name = fail; return Promise.reject(e); }
        this.paused = false; if (this.ev.playing) this.ev.playing(); return Promise.resolve();
      }
      pause() { this.paused = true; if (this.ev.pause) this.ev.pause(); }
    }
    const win = { Audio: FakeAudio, location: { protocol }, document: { visibilityState: 'visible', addEventListener: (t, fn) => { listeners[t] = fn; }, removeEventListener: (t) => { delete listeners[t]; } } };
    return { win, listeners, made };
  };
  let on = true;
  const x = mkWin();
  const b = startBgm({ win: x.win, wanted: () => on });
  b.sync();
  assert.equal(x.made.length, 0, 'nothing before the player touched the page');
  x.listeners.pointerdown();
  assert.equal(b.state(), 'playing');
  assert.deepEqual([x.made[0].loop, x.made[0].src, x.made[0].volume], [true, 'bgm.mp3', BGM_VOLUME]);
  assert.equal(BGM_VOLUME, 0.6);
  on = false; b.sync();
  assert.equal(b.state(), 'paused');
  on = true; b.sync();
  assert.equal(b.state(), 'playing');
  x.win.document.visibilityState = 'hidden'; x.listeners.visibilitychange();
  assert.equal(b.state(), 'paused', 'a hidden tab is quiet');
  x.win.document.visibilityState = 'visible'; x.listeners.visibilitychange();
  assert.equal(b.state(), 'playing');
  b.stop();
  assert.equal(x.made[0].paused, true);
  // no file
  const y = mkWin({ fail: 'NotSupportedError' });
  const by = startBgm({ win: y.win });
  y.listeners.keydown();
  await tick(5);
  assert.equal(by.state(), 'none');
  y.listeners.keydown();
  assert.equal(y.made.length, 1, 'asked for once');
  assert.deepEqual(y.made[0].src, 'bgm.mp3.mp3', 'both names were tried, the second one last');
  // an emptied bgm.mp3 beside the real song under its double ending (a Windows upload): the second name plays
  const w = mkWin();
  const realPlay = w.win.Audio.prototype.play;
  w.win.Audio.prototype.play = function () {
    if (this.src === 'bgm.mp3') { const e = new Error('NotSupportedError'); e.name = 'NotSupportedError'; if (this.ev.error) this.ev.error(); return Promise.reject(e); }
    return realPlay.call(this);
  };
  const bw = startBgm({ win: w.win });
  w.listeners.pointerdown();
  await tick(5);
  assert.deepEqual([bw.state(), w.made.length, w.made[0].src], ['playing', 1, 'bgm.mp3.mp3']);
  // the browser wants another gesture: asked again at the next one
  const z = mkWin({ fail: 'NotAllowedError' });
  const bz = startBgm({ win: z.win });
  z.listeners.pointerdown();
  await tick(5);
  assert.equal(bz.state(), 'idle');
  // a file opened from a folder: no music
  const f = mkWin({ protocol: 'file:' });
  const bf = startBgm({ win: f.win });
  assert.equal(f.listeners.pointerdown, undefined);
  assert.equal(bf.state(), 'idle');
});

let failed = 0;
for (const [name, fn] of tests) {
  try {
    await fn();
    console.log(`ok   ${name}`);
  } catch (err) {
    failed += 1;
    console.log(`FAIL ${name}`);
    console.log(err && err.stack ? err.stack.split('\n').slice(0, 12).join('\n') : err);
  }
}
console.log(`\nsocial.test.js: ${tests.length - failed}/${tests.length} tests passed`);
if (failed) process.exitCode = 1;
