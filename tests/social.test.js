// node tests/social.test.js - 우편함: game/inbox.js (items, boxes on the fake db) and game/hub.js (requests and
// their answers, chat between friends, 공지, what is unread) with two games on one store; game/bgm.js, the playlist
// tool and the one-file build tool.
import assert from 'node:assert/strict';
import * as L from '../game/logic.js';
import * as I from '../game/inbox.js';
import * as H from '../game/hub.js';
import { NOTICES } from '../game/notices.js';
import { startBgm, BGM_VOLUME, cleanFile, trackOf, cleanTracks, repoOf, tracksFromTree, findTracks, fileUrl, LIST_EVERY_MS } from '../game/bgm.js';
import { playlistOf, id3Of } from '../tools/make-playlist.mjs';
import { mkdtempSync, mkdirSync, writeFileSync as writeFile, readFileSync, readdirSync, copyFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join as joinPath, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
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

test('이모티콘 and 답글 items: built clean, read with suspicion', () => {
  assert.ok(I.KINDS.includes('rx'));
  assert.equal(I.REACTIONS.length, 8);
  assert.equal(I.messageKey('a-1', 5.9), 'a-1:5');
  // a 답글 carries who and when it answers and the start of that message
  assert.deepEqual(I.buildItem('msg', { from: 'a-1', peer: 'b-1', text: 'hi', t: 6, re: { f: 'b-1', t: 5, x: `  ${'가'.repeat(200)} ` } }),
    { k: 'msg', from: 'a-1', peer: 'b-1', text: 'hi', t: 6, re: { f: 'b-1', t: 5, x: '가'.repeat(I.REPLY_MAX) } });
  // a broken quote is left out, the message still goes
  for (const re of [null, 7, {}, { f: 'bad id!', t: 5, x: 'q' }, { f: 'b-1', t: 0, x: 'q' }, { f: 'b-1', t: 'soon', x: 'q' }]) {
    assert.deepEqual(I.buildItem('msg', { from: 'a-1', peer: 'b-1', text: 'hi', t: 6, re }), { k: 'msg', from: 'a-1', peer: 'b-1', text: 'hi', t: 6 });
  }
  const got = I.readItem({ k: 'msg', from: 'a-1', peer: 'b-1', text: 'x', t: 9, re: { f: 'b-1', t: 5, x: ' <b>원래</b>\n말 ' } }, 'abcdefgh12', 'b-1');
  assert.deepEqual(got.re, { from: 'b-1', t: 5, text: '<b>원래</b> 말' }, 'cleaned text; the screen escapes it');
  // the answered message is one of the two in that chat, or there is no quote
  assert.equal('re' in I.readItem({ k: 'msg', from: 'a-1', peer: 'b-1', text: 'x', t: 9, re: { f: 'c-9', t: 5, x: 'q' } }, 'abcdefgh12', 'b-1'), false);
  assert.equal('re' in I.readItem({ k: 'msg', from: 'a-1', peer: 'b-1', text: 'x', t: 9, re: 'nope' }, 'abcdefgh12', 'b-1'), false);
  assert.equal('re' in I.readItem({ k: 'msg', from: 'a-1', peer: 'b-1', text: 'x', t: 9 }, 'abcdefgh12', 'b-1'), false, 'a plain message keeps its old shape');

  // an 이모티콘: a message of the chat (its sender and time), one of the set, on or off
  assert.deepEqual(I.buildItem('rx', { from: 'a-1', peer: 'b-1', t: 7, rx: { mf: 'b-1', mt: 5, e: '👍', on: true } }),
    { k: 'rx', from: 'a-1', peer: 'b-1', mf: 'b-1', mt: 5, e: '👍', on: true, t: 7 });
  assert.equal(I.buildItem('rx', { from: 'a-1', peer: 'b-1', t: 7, rx: { mf: 'b-1', mt: 5, e: '👍', on: false } }).on, false);
  for (const rx of [null, {}, { mf: 'b-1', mt: 5, e: '💩', on: true }, { mf: 'b-1', mt: 5, e: '<b>', on: true }, { mf: 'b-1', mt: 0, e: '👍', on: true }, { mf: 'bad id!', mt: 5, e: '👍', on: true }]) {
    assert.equal(I.buildItem('rx', { from: 'a-1', peer: 'b-1', t: 7, rx }), null);
  }
  assert.equal(I.buildItem('rx', { from: 'a-1', peer: '', t: 7, rx: { mf: 'b-1', mt: 5, e: '👍', on: true } }), null);
  // in the receiver's box it is FROM its sender, whatever its peer field claims
  assert.deepEqual(I.readItem({ k: 'rx', from: 'a-1', peer: 'zz', mf: 'b-1', mt: 5, e: '👍', on: true, t: 8 }, 'abcdefgh12', 'b-1'),
    { id: 'abcdefgh12', k: 'rx', from: 'a-1', name: '', peer: 'a-1', text: '', t: 8, mine: false, mf: 'b-1', mt: 5, e: '👍', on: true });
  assert.equal(I.readItem({ k: 'rx', from: 'b-1', peer: 'a-1', mf: 'a-1', mt: 5, e: '🔥', on: false, t: 8 }, 'abcdefgh12', 'b-1').mine, true);
  for (const bad of [
    { k: 'rx', from: 'a-1', peer: 'b-1', mf: 'c-9', mt: 5, e: '👍', on: true, t: 8 },      // a message of another chat
    { k: 'rx', from: 'a-1', peer: 'b-1', mf: 'b-1', mt: 5, e: '💩', on: true, t: 8 },      // not in the set
    { k: 'rx', from: 'a-1', peer: 'b-1', mf: 'b-1', mt: 5, e: '👍', on: 'yes', t: 8 },     // on is true or false
    { k: 'rx', from: 'a-1', peer: 'b-1', mf: 'b-1', mt: -1, e: '👍', on: true, t: 8 },
    { k: 'rx', from: 'a-1', peer: 'b-1', mf: 'b-1', mt: 5, e: '👍', on: true, t: 0 },
    { k: 'rx', from: 'b-1', peer: 'b-1', mf: 'b-1', mt: 5, e: '👍', on: true, t: 8 },      // my own copy needs the other as its peer
  ]) assert.equal(I.readItem(bad, 'abcdefgh12', 'b-1'), null, JSON.stringify(bad));
});

test('이모티콘 on a message: both sides see it, a second press takes mine off, no unread and no toast; my box keeps only what still says something', async () => {
  const fake = createFakeDb({ start: Date.now() });
  const a = game(fake, 'acct-a', '가람');
  const b = game(fake, 'acct-b', '나래');
  L.addFriend(a.save, 'acct-b', '나래', 1);
  L.addFriend(b.save, 'acct-a', '가람', 1);
  H.resetHub(); H.startHub(a); await tick();
  assert.equal((await H.sendChat(a, 'acct-b', '골 봤어?')).ok, true);
  await tick(60);
  const mA = H.threadWith('acct-b', a.save)[0];
  assert.deepEqual([mA.key, mA.rx], [I.messageKey('acct-a', mA.t), []]);
  // refusals
  assert.equal((await H.toggleReaction(a, 'acct-b', mA, '💩')).text, '쓸 수 없는 이모티콘이에요');
  assert.equal((await H.toggleReaction(a, 'acct-z', mA, '👍')).text, '친구와의 채팅에서만 달 수 있어요');
  assert.equal((await H.toggleReaction(a, 'acct-b', { from: 'acct-a', t: 12345 }, '👍')).text, '메시지를 찾지 못했어요');
  assert.equal((await H.toggleReaction(a, 'acct-b', null, '👍')).ok, false);

  // B sees the message and puts 👍 on it
  H.resetHub(); H.startHub(b); await tick(60);
  const mB = H.threadWith('acct-a', b.save)[0];
  assert.equal(mB.key, mA.key, 'the two copies of a message share their key');
  const toastsB = b.toasts.length;
  assert.deepEqual(await H.toggleReaction(b, 'acct-a', mB, '👍'), { ok: true, text: '', on: true });
  assert.deepEqual(H.threadWith('acct-a', b.save)[0].rx, [{ e: '👍', n: 1, mine: true }], 'shown at once on my side');
  assert.equal((await H.toggleReaction(b, 'acct-a', mB, '🔥')).text, '조금 천천히 눌러 주세요');
  await tick(280);
  assert.equal((await H.toggleReaction(b, 'acct-a', mB, '🔥')).ok, true);
  await tick(60);
  assert.deepEqual(H.threadWith('acct-a', b.save)[0].rx, [{ e: '👍', n: 1, mine: true }, { e: '🔥', n: 1, mine: true }], 'in the set\'s order');
  assert.deepEqual(boxOf(fake, 'acct-a').filter((x) => x.k === 'rx').map((x) => [x.from, x.mf, x.mt, x.e, x.on]).sort(), [['acct-b', 'acct-a', mA.t, '👍', true], ['acct-b', 'acct-a', mA.t, '🔥', true]].sort());
  assert.equal(boxOf(fake, 'acct-b').filter((x) => x.k === 'rx' && x.from === 'acct-b' && x.peer === 'acct-a').length, 2, 'my own copies');
  assert.equal(b.toasts.length, toastsB);

  // A sees both, with no toast and nothing unread; A adds a 👍 of their own
  H.resetHub(); H.startHub(a); await tick(60);
  const toastsA = a.toasts.length;
  let st = H.hubState(a.save);
  assert.deepEqual(st.threads[0].msgs[0].rx, [{ e: '👍', n: 1, mine: false }, { e: '🔥', n: 1, mine: false }]);
  assert.equal(st.unread.chats, 0, 'an 이모티콘 is not an unread message');
  assert.equal(st.threads.length, 1);
  assert.equal(st.threads[0].last.text, '골 봤어?', 'the last message is still the message');
  assert.equal((await H.toggleReaction(a, 'acct-b', st.threads[0].msgs[0], '👍')).on, true);
  await tick(60);
  assert.deepEqual(H.threadWith('acct-b', a.save)[0].rx, [{ e: '👍', n: 2, mine: true }, { e: '🔥', n: 1, mine: false }]);
  // a live one from B while A is watching: still no toast
  await fake.forViewer('acct-b', { level: 'interact' }).doc('inbox/acct-a/items/bbbbbbbbbb09').set({ k: 'rx', from: 'acct-b', peer: 'acct-a', mf: 'acct-a', mt: mA.t, e: '🎉', on: true, t: Date.now() + 50 });
  await tick(60);
  assert.equal(H.threadWith('acct-b', a.save)[0].rx.some((x) => x.e === '🎉' && x.n === 1 && !x.mine), true);
  assert.equal(a.toasts.length, toastsA, 'no toast for an 이모티콘');
  assert.equal(H.hubState(a.save).unread.total, NOTICES.length);

  // B takes the 👍 off: the newest item of (account, message, 이모티콘) decides
  H.resetHub(); H.startHub(b); await tick(60);
  // (the 🎉 above was written into A's box alone, as a forged half would be: B's own box has no copy of it)
  assert.deepEqual(H.threadWith('acct-a', b.save)[0].rx.map((x) => [x.e, x.n, x.mine]), [['👍', 2, true], ['🔥', 1, true]]);
  await tick(280);
  assert.deepEqual(await H.toggleReaction(b, 'acct-a', H.threadWith('acct-a', b.save)[0], '👍'), { ok: true, text: '', on: false });
  await tick(80);
  assert.deepEqual(H.threadWith('acct-a', b.save)[0].rx.map((x) => [x.e, x.n, x.mine]), [['👍', 1, false], ['🔥', 1, true]]);
  // B's box: the 👍 "on" that was replaced is deleted; then the lone "off" too
  await tick(120);
  assert.deepEqual(boxOf(fake, 'acct-b').filter((x) => x.k === 'rx' && x.from === 'acct-b' && x.e === '👍'), [], 'nothing is left of my 👍 in my own box');
  // A's box: the same housekeeping when A's game runs
  H.resetHub(); H.startHub(a); await tick(120);
  assert.deepEqual(H.threadWith('acct-b', a.save)[0].rx.map((x) => [x.e, x.n, x.mine]), [['👍', 1, true], ['🔥', 1, false], ['🎉', 1, false]]);
  await tick(120);
  assert.deepEqual(boxOf(fake, 'acct-a').filter((x) => x.k === 'rx' && x.from === 'acct-b' && x.e === '👍'), [], 'B\'s 👍 on and off are both gone from A\'s box');
  // an 이모티콘 on a message that is not in my box (any more) goes too; one from a stranger is never shown
  await fake.forViewer('acct-b', { level: 'interact' }).doc('inbox/acct-a/items/bbbbbbbbbb10').set({ k: 'rx', from: 'acct-b', peer: 'acct-a', mf: 'acct-a', mt: 4242, e: '👍', on: true, t: Date.now() + 80 });
  await fake.forViewer('acct-s', { level: 'interact' }).doc('inbox/acct-a/items/ssssssssss10').set({ k: 'rx', from: 'acct-s', peer: 'acct-a', mf: 'acct-a', mt: mA.t, e: '😂', on: true, t: Date.now() + 90 });
  await tick(120);
  assert.equal(fake.peek('inbox/acct-a/items/bbbbbbbbbb10'), undefined, 'the orphan was deleted');
  assert.equal(H.threadWith('acct-b', a.save)[0].rx.some((x) => x.e === '😂'), false, 'a stranger\'s 이모티콘 is not counted');

  // 대화 지우기 takes the 이모티콘 of that talk out of my box with it
  const r = await H.deleteThread(a, 'acct-b');
  assert.equal(r.ok, true);
  await tick(80);
  assert.deepEqual(boxOf(fake, 'acct-a').filter((x) => (x.k === 'msg' || x.k === 'rx') && (x.from === 'acct-b' || x.peer === 'acct-b')), []);
  assert.deepEqual(H.threadWith('acct-b', a.save), []);
  assert.ok(boxOf(fake, 'acct-b').some((x) => x.k === 'msg'), 'the other side keeps its talk');
  H.resetHub();
});

test('답글: the line carries the message it answers and its start; only a message of that chat can be answered', async () => {
  const fake = createFakeDb({ start: Date.now() });
  const a = game(fake, 'acct-a', '가람');
  const b = game(fake, 'acct-b', '나래');
  L.addFriend(a.save, 'acct-b', '나래', 1);
  L.addFriend(b.save, 'acct-a', '가람', 1);
  H.resetHub(); H.startHub(a); await tick();
  const long = `결승 몇 시야? ${'가'.repeat(100)}`;
  assert.equal((await H.sendChat(a, 'acct-b', long)).ok, true);
  await tick(60);
  // B answers it
  H.resetHub(); H.startHub(b); await tick(60);
  const first = H.threadWith('acct-a', b.save)[0];
  assert.equal('re' in first, false);
  assert.deepEqual(await H.sendChat(b, 'acct-a', '8시!', { re: first }), { ok: true, text: '' });
  await tick(450);
  // a quote of a message that is not in this chat is left out
  assert.equal((await H.sendChat(b, 'acct-a', '그냥 말', { re: { from: 'acct-a', t: 777, text: '없는 말' } })).ok, true);
  await tick(60);
  const mine = H.threadWith('acct-a', b.save);
  assert.deepEqual(mine.map((m) => [m.mine, m.text, m.re ? [m.re.from, m.re.t, m.re.text] : null]), [
    [false, long, null],
    [true, '8시!', ['acct-a', first.t, Array.from(long).slice(0, I.REPLY_MAX).join('')]],
    [true, '그냥 말', null],
  ]);
  const stored = boxOf(fake, 'acct-a').find((x) => x.k === 'msg' && x.text === '8시!');
  assert.deepEqual(stored.re, { f: 'acct-a', t: first.t, x: Array.from(long).slice(0, I.REPLY_MAX).join('') }, 'what is stored');
  // A reads the answer with its quote; the quote points at A's own message
  H.resetHub(); H.startHub(a); await tick(60);
  const seenA = H.threadWith('acct-b', a.save);
  assert.equal(seenA[1].text, '8시!');
  assert.deepEqual(seenA[1].re, { from: 'acct-a', t: seenA[0].t, text: Array.from(long).slice(0, I.REPLY_MAX).join('') });
  assert.equal(I.messageKey(seenA[1].re.from, seenA[1].re.t), seenA[0].key, 'the quote names the message both sides have');
  assert.equal(H.hubState(a.save).unread.chats, 2, 'a 답글 is a message like any other');
  // a forged quote that names somebody outside the chat is dropped when read
  await fake.forViewer('acct-b', { level: 'interact' }).doc('inbox/acct-a/items/bbbbbbbbbb20').set({ k: 'msg', from: 'acct-b', peer: 'acct-a', text: '속임', t: Date.now() + 500, re: { f: 'acct-x', t: 5, x: '남의 말' } });
  await tick(60);
  const forged = H.threadWith('acct-b', a.save).find((m) => m.text === '속임');
  assert.ok(forged && !('re' in forged));
  H.resetHub();
});

test('배경음: starts when the page opens (a refusing browser at the first press), follows the setting and the tab, gives up when there is no file', async () => {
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
  assert.equal(b.state(), 'playing', 'tried at once when the page opens (2026-12-20), before any press');
  x.listeners.pointerdown();
  assert.equal(b.state(), 'playing');
  assert.deepEqual([x.made[0].loop, x.made[0].src, x.made[0].volume], [true, 'bgm.mp3', BGM_VOLUME]);
  assert.equal(BGM_VOLUME, 0.26);
  on = false; b.sync();
  assert.equal(b.state(), 'paused');
  on = true; b.sync();
  assert.equal(b.state(), 'playing');
  x.win.document.visibilityState = 'hidden'; x.listeners.visibilitychange();
  assert.equal(b.state(), 'playing', 'a hidden tab plays on');
  assert.equal(x.made[0].paused, false);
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
  assert.deepEqual([bf.state(), bf.now()], ['idle', null], 'and none is named');
});

test('재생 목록: the songs beside the game are found, named, shuffled and played one after another (2026-12-21)', async () => {
  // names: only a sound file beside the game or in music/
  assert.equal(cleanFile('music/가수 - 노래.mp3'), 'music/가수 - 노래.mp3');
  for (const bad of ['../x.mp3', 'music/../x.mp3', 'https://e.x/a.mp3', 'a/b/c.mp3', 'other/x.mp3', 'x.txt', 'x.mp3?y', '.hidden.mp3', 'music\\x.mp3', '/x.mp3', 'music//x.mp3', '', null]) assert.equal(cleanFile(bad), '', String(bad));
  assert.deepEqual(trackOf('music/Some_Band - Night_Drive.mp3'), { file: 'music/Some_Band - Night_Drive.mp3', title: 'Night Drive', artist: 'Some Band' });
  assert.deepEqual(trackOf('bgm.mp3'), { file: 'bgm.mp3', title: '배경음', artist: '' });
  assert.equal(trackOf('응원가.mp3.mp3').title, '응원가');
  assert.equal(fileUrl('music/가 나.mp3'), 'music/%EA%B0%80%20%EB%82%98.mp3');
  assert.deepEqual(cleanTracks({ tracks: ['a.mp3', { file: 'music/b.ogg', title: ' B ', artist: 'X' }, { file: '../c.mp3' }, 'a.mp3', 7] }).map((t) => [t.file, t.title, t.artist]), [['a.mp3', 'a', ''], ['music/b.ogg', 'B', 'X']]);
  // where the game is served from
  assert.deepEqual(repoOf({ protocol: 'https:', hostname: 'someone.github.io', pathname: '/lab-dreamteam/game/' }), { owner: 'someone', repo: 'lab-dreamteam', dir: 'game/' });
  assert.deepEqual(repoOf({ protocol: 'https:', hostname: 'someone.github.io', pathname: '/lab-dreamteam/game/index.html' }), { owner: 'someone', repo: 'lab-dreamteam', dir: 'game/' });
  assert.equal(repoOf({ protocol: 'https:', hostname: 'claude.ai', pathname: '/x/' }), null);
  assert.equal(repoOf({ protocol: 'https:', hostname: 'evil.github.io.example.com', pathname: '/x/' }), null);
  // the repo's file list: this folder's songs only, an emptied upload and a double ending left out
  const tree = [
    { type: 'blob', path: 'game/bgm.mp3', size: 5e6 }, { type: 'blob', path: 'game/bgm.mp3.mp3', size: 5e6 },
    { type: 'blob', path: 'game/music/b - two.mp3', size: 4e6 }, { type: 'blob', path: 'game/music/a.m4a', size: 3e6 },
    { type: 'blob', path: 'game/music/empty.mp3', size: 2 }, { type: 'blob', path: 'game/music/deep/x.mp3', size: 3e6 },
    { type: 'blob', path: 'docs/y.mp3', size: 3e6 }, { type: 'tree', path: 'game/music' }, { type: 'blob', path: 'game/app.js', size: 9e4 },
  ];
  assert.deepEqual(tracksFromTree(tree, 'game/').map((t) => t.file), ['bgm.mp3', 'music/a.m4a', 'music/b - two.mp3']);
  // findTracks: playlist.json and GitHub's list; the answer is kept and GitHub is not asked again at once
  const mem = new Map();
  const storage = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => { mem.set(k, String(v)); } };
  const loc = { protocol: 'https:', hostname: 'someone.github.io', pathname: '/lab-dreamteam/game/' };
  const asked = [];
  let api = { ok: true, json: async () => ({ tree }) };
  const fetchFn = async (url) => {
    asked.push(String(url));
    if (url === 'playlist.json') return { ok: true, json: async () => ({ tracks: [{ file: 'bgm.mp3', title: 'The First Song', artist: 'Somebody' }, { file: 'music/gone.mp3' }] }) };
    return api;
  };
  let t0 = 1e12;
  const one = await findTracks({ fetch: fetchFn, location: loc, storage, now: () => t0 });
  assert.deepEqual(one.map((t) => [t.file, t.title]), [['bgm.mp3', 'The First Song'], ['music/a.m4a', 'a'], ['music/b - two.mp3', 'two']], 'what is there now, a written name kept; a listed song that is gone is left out');
  assert.equal(asked.filter((u) => u.startsWith('https://api.github.com/repos/someone/lab-dreamteam/git/trees/HEAD')).length, 1);
  t0 += 60 * 1000;
  await findTracks({ fetch: fetchFn, location: loc, storage, now: () => t0 });
  assert.equal(asked.filter((u) => u.startsWith('https://api.github.com/')).length, 1, 'a minute later the kept list is used');
  await findTracks({ fetch: fetchFn, location: loc, storage, now: () => t0, force: true });
  assert.equal(asked.filter((u) => u.startsWith('https://api.github.com/')).length, 2, '노래 목록 새로 고침 asks at once');
  t0 += LIST_EVERY_MS + 1; api = { ok: false, json: async () => ({}) };
  const kept = await findTracks({ fetch: fetchFn, location: loc, storage, now: () => t0 });
  assert.equal(kept.length, 3, 'GitHub refuses (too many asks): the kept list goes on');
  const asks = () => asked.filter((u) => u.startsWith('https://api.github.com/')).length;
  const n1 = asks();
  for (let i = 0; i < 5; i++) { t0 += 60 * 1000; await findTracks({ fetch: fetchFn, location: loc, storage, now: () => t0 }); }
  assert.equal(asks(), n1, 'a refused ask counts as well: five page loads later it is not asked again');
  t0 += LIST_EVERY_MS; await findTracks({ fetch: fetchFn, location: loc, storage, now: () => t0 });
  assert.equal(asks(), n1 + 1, 'but after half an hour it is');
  // a browser GitHub never answered: asked once, and the playlist.json of now is the list, not the one of its first visit
  {
    mem.clear();
    let names = ['music/a.mp3'];
    let n = 0;
    const f = async (url) => { if (url === 'playlist.json') { if (!names) throw new TypeError('Failed to fetch'); return { ok: true, json: async () => ({ tracks: names }) }; } n += 1; return { ok: false, status: 403 }; };
    const load = async () => { t0 += 60 * 1000; return (await findTracks({ fetch: f, location: loc, storage, now: () => t0 })).map((t) => t.file); };
    await load();
    names = ['music/a.mp3', 'music/new.mp3'];
    assert.deepEqual([await load(), n], [names, 1]);
    names = null;
    assert.deepEqual(await load(), ['music/a.mp3', 'music/new.mp3'], 'no answer for playlist.json either: what is kept goes on');
    assert.deepEqual((await findTracks({ fetch: f, location: { protocol: 'http:', hostname: 'localhost', pathname: '/' }, storage })).length, 2, 'on any host');
  }
  // another host: playlist.json alone, GitHub is not asked
  const n0 = asked.length;
  const other = await findTracks({ fetch: fetchFn, location: { protocol: 'https:', hostname: 'claude.ai', pathname: '/a/' }, storage: null });
  assert.deepEqual([other.map((t) => t.file), asked.slice(n0)], [['bgm.mp3', 'music/gone.mp3'], ['playlist.json']]);

  // the player
  const mkWin = () => {
    const listeners = {};
    const made = [];
    const broken = new Set();
    class FakeAudio {
      constructor() { this.paused = true; this.ev = {}; this.plays = []; made.push(this); }
      addEventListener(t, fn) { this.ev[t] = fn; }
      play() {
        if (broken.has(this.src)) { const e = new Error('NotSupportedError'); e.name = 'NotSupportedError'; return Promise.reject(e); }
        this.paused = false; this.plays.push(this.src); if (this.ev.playing) this.ev.playing(); return Promise.resolve();
      }
      pause() { this.paused = true; if (this.ev.pause) this.ev.pause(); }
      end() { this.paused = true; if (this.ev.ended) this.ev.ended(); }
    }
    const win = { Audio: FakeAudio, location: { protocol: 'https:', hostname: 'claude.ai', pathname: '/a/' }, document: { visibilityState: 'visible', addEventListener: (t, fn) => { listeners[t] = fn; }, removeEventListener: (t) => { delete listeners[t]; } } };
    return { win, listeners, made, broken };
  };
  const x = mkWin();
  const told = [];
  const five = ['music/a.mp3', 'music/b.mp3', 'music/c.mp3', 'music/d.mp3', 'music/가 - 나.mp3'];
  const b = startBgm({ win: x.win, tracks: five, onTrack: (n) => told.push(n.file) });
  const a = x.made[0];
  assert.equal(b.state(), 'playing');
  assert.equal(a.loop, false, 'more than one song: each plays once, then the next');
  assert.equal(b.now().count, 5);
  for (let i = 0; i < 14; i++) { a.end(); await tick(2); }
  assert.equal(a.plays.length, 15);
  for (let i = 1; i < a.plays.length; i++) assert.notEqual(a.plays[i], a.plays[i - 1], 'never the same song twice in a row');
  for (let i = 0; i < 15; i += 5) assert.equal(new Set(a.plays.slice(i, i + 5)).size, 5, 'every song once before any comes again');
  assert.ok(a.plays.includes('music/%EA%B0%80%20-%20%EB%82%98.mp3'), 'a name with spaces and Korean letters is asked for encoded');
  assert.deepEqual(told.length, 15, 'each song is named as it starts');
  // 다음 곡 / 이전 곡
  const at = b.now().file;
  b.next(); await tick(2);
  const after = b.now().file;
  assert.notEqual(after, at);
  b.prev(); await tick(2);
  assert.equal(b.now().file, at, '이전 곡 goes back to the song before');
  b.next(); await tick(2);
  assert.equal(b.now().file, after, 'and 다음 곡 forward to the same one again');
  // a song that cannot be played is left out and the list goes on
  const y = mkWin();
  y.broken.add('music/b.mp3');
  const by = startBgm({ win: y.win, tracks: ['music/a.mp3', 'music/b.mp3', 'music/c.mp3'] });
  for (let i = 0; i < 8; i++) { await tick(3); y.made[0].end(); }
  await tick(3);
  assert.equal(by.state(), 'playing');
  assert.ok(!y.made[0].plays.includes('music/b.mp3') && by.list().length === 2);
  // nothing known yet: the one old file plays on a loop; when the list comes, it plays on and the list follows it
  const z = mkWin();
  const bz = startBgm({ win: z.win });
  assert.deepEqual([z.made[0].src, z.made[0].loop], ['bgm.mp3', true]);
  bz.setTracks(['bgm.mp3', 'music/a.mp3']);
  assert.deepEqual([z.made[0].src, z.made[0].loop, z.made[0].plays.length, bz.now().count], ['bgm.mp3', false, 1, 2], 'the song that plays is not cut off');
  z.made[0].end(); await tick(2);
  assert.equal(z.made[0].src, 'music/a.mp3');
  // one song: it starts again by itself, and 다음 곡 starts it from the top
  const o = mkWin();
  const bo = startBgm({ win: o.win, tracks: ['music/only.mp3'] });
  assert.equal(o.made[0].loop, true);
  bo.next(); await tick(2);
  assert.deepEqual([bo.state(), bo.now().file], ['playing', 'music/only.mp3']);

  // tools/make-playlist.mjs: the files of a game folder, an ID3 tag's title before the file's name
  const dir = mkdtempSync(joinPath(tmpdir(), 'ldt-pl-'));
  mkdirSync(joinPath(dir, 'music'));
  const frame = (id, text) => { const body = Buffer.concat([Buffer.from([3]), Buffer.from(text, 'utf8')]); const h = Buffer.alloc(10); h.write(id, 0, 'latin1'); h.writeUInt32BE(body.length, 4); return Buffer.concat([h, body]); };
  const frames = Buffer.concat([frame('TIT2', '밤의 경기장'), frame('TPE1', '연구실 밴드')]);
  const head = Buffer.from([0x49, 0x44, 0x33, 3, 0, 0, (frames.length >> 21) & 0x7f, (frames.length >> 14) & 0x7f, (frames.length >> 7) & 0x7f, frames.length & 0x7f]);
  writeFile(joinPath(dir, 'music', 'tagged.mp3'), Buffer.concat([head, frames, Buffer.alloc(2048)]));
  writeFile(joinPath(dir, 'music', 'track 3.mp3'), Buffer.concat([head, frames, Buffer.alloc(2048)]));
  writeFile(joinPath(dir, 'music', '012 - Night Song - Some Band.mp3'), Buffer.concat([head, frames, Buffer.alloc(2048)]));
  writeFile(joinPath(dir, 'music', 'Team - Anthem.mp3'), Buffer.alloc(2048));
  writeFile(joinPath(dir, 'bgm.mp3'), Buffer.alloc(2048));
  writeFile(joinPath(dir, 'bgm.mp3.mp3'), Buffer.alloc(2048));
  writeFile(joinPath(dir, 'music', 'empty.mp3'), Buffer.alloc(2));
  writeFile(joinPath(dir, 'app.js'), 'x');
  assert.deepEqual(id3Of(joinPath(dir, 'music', 'tagged.mp3')), { title: '밤의 경기장', artist: '연구실 밴드' });
  const pl = playlistOf(dir, { tracks: [{ file: 'bgm.mp3', title: '내가 지은 이름' }] });
  assert.deepEqual(pl.tracks, [
    { file: 'bgm.mp3', title: '내가 지은 이름', artist: '' },
    { file: 'music/012 - Night Song - Some Band.mp3', title: 'Night Song - Some Band', artist: '' },
    { file: 'music/tagged.mp3', title: 'tagged', artist: '' },
    { file: 'music/Team - Anthem.mp3', title: 'Anthem', artist: 'Team' },
    { file: 'music/track 3.mp3', title: '밤의 경기장', artist: '연구실 밴드' },
  ], 'the file name names the song (a track number left out, a numbered name shown whole); only a name that says nothing takes its tag');
  // no limit on the number of songs (the user's "노래 개수 제한 없게", 2026-12-21), and any file name
  assert.equal(cleanTracks(Array.from({ length: 300 }, (_, i) => `music/${i} - s.mp3`)).length, 300);
  assert.equal(cleanFile('music/100% Pure #1? - A & B (feat. C), D.mp3'), 'music/100% Pure #1? - A & B (feat. C), D.mp3');
  assert.equal(fileUrl('music/100% #1?.mp3'), 'music/100%25%20%231%3F.mp3');
  assert.equal(cleanFile('music/a..b.mp3'), 'music/a..b.mp3');
  assert.deepEqual(trackOf('music/103 - BCN Squad - DJ Pone.mp3'), { file: 'music/103 - BCN Squad - DJ Pone.mp3', title: 'BCN Squad - DJ Pone', artist: '' });
});

// A page of a browser for the music: its Audio behaves as Chrome's does (a refused play() leaves it paused, a file
// that cannot be had fires 'error' and leaves it un-paused, a new address pauses it). files: what the server has;
// kept: the list this browser has from an earlier visit; down: no answer at all; active: sound may start now.
const lines = new Set();
class Line { // the BroadcastChannel between the tabs of one browser
  constructor(name) { this.name = name; lines.add(this); }
  postMessage(m) { for (const x of lines) if (x !== this && x.name === this.name) setImmediate(() => { if (lines.has(x) && x.onmessage) x.onmessage({ data: m }); }); }
  close() { lines.delete(this); }
}
function musicPage({ files = {}, active = true, vis = 'visible', kept = null, location = { protocol: 'https:', hostname: 'claude.ai', pathname: '/a/' } } = {}) {
  const mem = new Map(kept ? [['lab-dreamteam:bgm-list', JSON.stringify({ at: 0, tracks: kept })]] : []);
  const pg = { files, active, down: false, asked: [], heads: [], audio: null, told: [], on: {} };
  const err = (name) => Object.assign(new Error(name), { name });
  class PageAudio {
    constructor() { this.paused = true; this.ev = {}; this.error = null; this.currentTime = 0; pg.audio = this; }
    addEventListener(t, fn) { this.ev[t] = fn; }
    set src(v) { this.at = v; this.paused = true; this.error = null; this.currentTime = 0; }
    get src() { return this.at; }
    play() {
      if (!pg.active) return Promise.reject(err('NotAllowedError'));
      this.paused = false;
      pg.asked.push(this.at);
      const at = this.at;
      if (pg.down || pg.files[at] !== 'song') { setImmediate(() => { if (this.at === at) { this.error = { code: 4 }; this.ev.error(); } }); return Promise.reject(err('NotSupportedError')); }
      setImmediate(() => { if (this.at === at && !this.paused) this.ev.playing(); });
      return Promise.resolve();
    }
    pause() { if (this.paused) return; this.paused = true; this.ev.pause(); }
    end() { this.paused = true; this.ev.pause(); this.ev.ended(); }
  }
  const doc = {};
  pg.win = {
    Audio: PageAudio, BroadcastChannel: Line, location, localStorage: { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => { mem.set(k, String(v)); } },
    document: { visibilityState: vis, addEventListener: (t, fn) => { doc[t] = fn; }, removeEventListener: (t) => { delete doc[t]; } },
    addEventListener: (t, fn) => { pg.on[t] = fn; }, removeEventListener: (t) => { delete pg.on[t]; },
    fetch: async (url, o = {}) => {
      if (pg.down) throw new TypeError('Failed to fetch');
      if (o.method === 'HEAD') { pg.heads.push(url); return { ok: !!pg.files[url], status: pg.files[url] ? 200 : 404 }; }
      const f = pg.files[url];
      if (f && typeof f.then === 'function') return f;
      return f ? { ok: true, status: 200, json: async () => f } : { ok: false, status: 404 };
    },
  };
  pg.fire = (t) => { if (doc[t]) doc[t](); };
  pg.show = (v) => { pg.win.document.visibilityState = v ? 'visible' : 'hidden'; pg.fire('visibilitychange'); };
  pg.sounds = () => !!(pg.audio && !pg.audio.paused && !pg.audio.error);
  pg.listeners = () => Object.keys(doc).length + Object.keys(pg.on).length;
  pg.start = (o = {}) => { pg.bgm = startBgm({ win: pg.win, onTrack: (n) => pg.told.push(n && n.file), ...o }); return pg.bgm; };
  return pg;
}
const hits = (...names) => Object.fromEntries(names.map((n) => [n, 'song']));

test('배경음: a finger starts it at the first tap (the browser allows sound only when the finger is lifted)', async () => {
  for (const up of ['pointerup', 'touchend']) {
    const pg = musicPage({ files: hits('music/a.mp3'), active: false });
    pg.start({ tracks: ['music/a.mp3'] });
    await tick(5);
    pg.fire('pointerdown'); await tick(5);
    assert.equal(pg.sounds(), false, 'the finger goes down: still refused');
    pg.active = true; pg.fire(up); await tick(5);
    assert.deepEqual([pg.sounds(), pg.told], [true, ['music/a.mp3']], up);
    pg.bgm.stop();
    assert.equal(pg.listeners(), 0, 'nothing listens after stop()');
  }
});

test('배경음: the game open in two tabs plays one song - in the tab in front, or the one used last', async () => {
  const songs = { 'music/a.mp3': 'song', 'music/b.mp3': 'song', 'music/c.mp3': 'song' };
  const tab = (vis, o) => { const pg = musicPage({ files: songs, vis }); pg.start({ tracks: Object.keys(songs), ...o }); return pg; };
  const one = tab('visible'); await tick(5);
  one.show(false);
  one.audio.end(); await tick(5);
  assert.equal(one.sounds(), true, 'alone it plays on behind another window (2026-12-21), song after song');
  let on = true;
  const two = tab('visible', { wanted: () => on }); await tick(10);
  assert.deepEqual([one.sounds(), two.sounds()], [false, true], 'the tab that is opened takes the music');
  assert.equal(one.told.at(-1), null, 'and the other one names no song');
  two.audio.end(); await tick(10); two.show(false); await tick(10);
  assert.deepEqual([one.sounds(), two.sounds()], [false, true], 'both hidden: the one that had it goes on');
  one.show(true); await tick(10);
  assert.deepEqual([one.sounds(), two.sounds()], [true, false], 'the tab that is shown takes it back');
  assert.equal(one.told.at(-1), one.bgm.now().file);
  // a hidden tab that starts by itself (the automatic update reloads it) does not take it from the tab in front
  two.bgm.stop();
  const again = tab('hidden'); await tick(10);
  assert.deepEqual([one.sounds(), again.sounds()], [true, false]);
  one.audio.end(); await tick(10); again.audio.ev.ended(); await tick(10);
  assert.deepEqual([one.sounds(), again.sounds()], [true, false], 'nor later');
  again.bgm.stop();
  // two windows side by side: the one that is used
  const w = tab('visible', { wanted: () => on }); await tick(10);
  assert.deepEqual([one.sounds(), w.sounds()], [false, true]);
  one.fire('pointerdown'); await tick(10);
  assert.deepEqual([one.sounds(), w.sounds()], [true, false]);
  w.fire('keydown'); one.audio.end(); await tick(10);
  assert.deepEqual([one.sounds(), w.sounds()], [false, true], 'also when the other one goes on to its next song at that very moment');
  // a window that is still looking for its songs takes the music when it has them, whatever the other one plays by then
  let list = null;
  const late = musicPage({ files: { ...songs, 'playlist.json': new Promise((done) => { list = () => done({ ok: true, json: async () => ({ tracks: Object.keys(songs) }) }); }) } });
  late.start(); w.audio.end(); await tick(10);
  list(); await tick(10);
  assert.deepEqual([w.sounds(), late.sounds()], [false, true]);
  late.bgm.stop(); w.fire('keydown'); await tick(10);
  on = false; w.bgm.sync(); await tick(10);
  assert.deepEqual([one.sounds(), w.sounds(), w.told.at(-1)], [false, false, null], '배경음 off here is silence, not the other tab\'s song');
  // both start in one moment (two tabs updated at once): never none, never two
  one.bgm.stop(); w.bgm.stop();
  const p = tab('hidden'); const q = tab('hidden'); await tick(20);
  assert.equal([p, q].filter((x) => x.sounds()).length, 1);
  p.bgm.stop(); q.bgm.stop();
  assert.equal(lines.size, 0);
});

test('배경음: a first visit waits for the list instead of asking for bgm.mp3; without a list a lone bgm.mp3 plays', async () => {
  const list = { tracks: ['music/a.mp3', 'music/b.mp3'] };
  const x = musicPage({ files: { ...hits('music/a.mp3', 'music/b.mp3'), 'playlist.json': list } });
  x.start(); x.fire('pointerdown');
  assert.deepEqual(x.asked, [], 'a press before the list is there asks for nothing');
  await x.bgm.ready; await tick(5);
  assert.ok(x.sounds() && x.asked.length === 1 && x.asked[0].startsWith('music/'), String(x.asked));
  x.bgm.stop();
  // GitHub is slow: the songs of playlist.json do not wait for it, and its answer does not cut the song off
  let answer = null;
  const slow = new Promise((done) => { answer = done; });
  const loc = { protocol: 'https:', hostname: 'someone.github.io', pathname: '/lab/game/' };
  const hub = 'https://api.github.com/repos/someone/lab/git/trees/HEAD?recursive=1';
  const y = musicPage({ location: loc, files: { ...hits('music/a.mp3', 'music/b.mp3'), 'playlist.json': list, [hub]: slow } });
  y.start(); await tick(10);
  const first = y.bgm.now();
  assert.deepEqual([y.sounds(), first.count], [true, 2]);
  answer({ ok: true, json: async () => ({ tree: ['a', 'b', 'c'].map((k) => ({ type: 'blob', path: `game/music/${k}.mp3`, size: 5e6 })) }) });
  await y.bgm.ready; await tick(5);
  assert.deepEqual([y.sounds(), y.bgm.now().file, y.bgm.now().count, y.asked.length], [true, first.file, 3, 1]);
  y.bgm.stop();
  const lone = musicPage({ location: loc, files: { ...hits('bgm.mp3'), [hub]: new Promise(() => {}) } });
  lone.start(); await tick(10);
  assert.deepEqual([lone.sounds(), lone.bgm.now().title], [true, '배경음'], 'nor does a lone bgm.mp3');
  lone.bgm.stop();
  // the next visit: the kept list plays at once, whatever is still on its way
  const back = musicPage({ kept: ['music/a.mp3'], files: { ...hits('music/a.mp3'), 'playlist.json': new Promise(() => {}) } });
  back.start(); await tick(5);
  assert.equal(back.sounds(), true);
  back.bgm.stop();
  // no list, or one without songs: the old file, under either name
  for (const files of [hits('bgm.mp3'), hits('bgm.mp3.mp3'), { ...hits('bgm.mp3'), 'playlist.json': { tracks: [] } }]) {
    const z = musicPage({ files });
    z.start(); await z.bgm.ready; await tick(10);
    assert.deepEqual([z.sounds(), z.audio.loop, z.bgm.now().title], [true, true, '배경음'], JSON.stringify(files));
    z.bgm.stop();
  }
  // nothing anywhere: each name is asked for once, then silence
  const n = musicPage();
  n.start(); await n.bgm.ready; await tick(10); n.fire('keydown'); await tick(5);
  assert.deepEqual([n.bgm.state(), n.asked, n.heads, n.told], ['none', ['bgm.mp3', 'bgm.mp3.mp3'], [], [null]]);
  // the network was gone when the page opened: its songs are looked for when it is back
  n.files = { ...hits('music/a.mp3'), 'playlist.json': { tracks: ['music/a.mp3'] } };
  n.on.online(); await tick(15);
  assert.equal(n.sounds(), true);
  n.bgm.stop();
});

test('배경음: a network that is gone empties no list; only a song that is not there is left out', async () => {
  const six = ['a', 'b', 'c', 'd', 'e', 'f'].map((k) => `music/${k}.mp3`);
  const x = musicPage({ files: hits(...six) });
  x.start({ tracks: six }); await tick(5);
  x.down = true;
  x.audio.end(); await tick(10);
  const song = x.bgm.now().file;
  assert.deepEqual([x.bgm.state(), x.bgm.list().length, x.told.at(-1), x.asked.length], ['paused', 6, null, 2], 'one try, every song kept, no song named');
  for (let i = 0; i < 4; i++) x.fire('pointerdown');
  await tick(10);
  assert.equal(x.asked.length, 2, 'quick presses do not ask again and again');
  x.bgm.next(); await tick(10);
  assert.deepEqual([x.bgm.list().length, x.asked.length], [6, 3], '다음 곡 tries the next one');
  x.bgm.prev(); await tick(10);
  assert.equal(x.bgm.now().file, song);
  x.down = false; x.on.online(); await tick(10);
  assert.deepEqual([x.sounds(), x.told.at(-1), x.bgm.list().length], [true, song, 6], 'the network is back: the song plays, and is named again');
  // in the middle of a song: it goes on from there, also when no event says that the network is back
  x.bgm.stop();
  const y = musicPage({ files: hits(...six) });
  y.start({ tracks: six, retryMs: 30 }); await tick(5);
  const now = y.bgm.now().file;
  y.down = true; y.audio.currentTime = 71; y.audio.error = { code: 2 }; y.audio.ev.error(); await tick(5);
  assert.equal(y.sounds(), false);
  await tick(45); y.down = false; await tick(45);
  assert.deepEqual([y.sounds(), y.bgm.now().file, y.audio.currentTime], [true, now, 71]);
  y.bgm.stop();
  // a tab that is shown again asks at once
  const v = musicPage({ files: hits(...six) });
  v.start({ tracks: six }); await tick(5);
  v.down = true; v.audio.end(); await tick(5); v.show(false); v.down = false;
  const realNow = Date.now; Date.now = () => realNow() + 4000;
  try { v.show(true); await tick(5); } finally { Date.now = realNow; }
  assert.equal(v.sounds(), true);
  v.bgm.stop();
  // a file that is not there, and one that is there but is no sound, are left out; the others go on
  const z = musicPage({ files: { ...hits('music/a.mp3', 'music/c.mp3'), 'music/b.mp3': 'no sound' } });
  z.start({ tracks: ['music/a.mp3', 'music/b.mp3', 'music/c.mp3', 'music/gone.mp3'] });
  for (let i = 0; i < 8; i++) { await tick(8); if (z.sounds()) z.audio.end(); }
  await tick(8);
  assert.deepEqual([z.sounds(), z.bgm.list().map((t) => t.file)], [true, ['music/a.mp3', 'music/c.mp3']]);
  assert.deepEqual([z.asked.filter((u) => u.includes('gone')).length, z.asked.filter((u) => u.includes('b.mp3')).length], [1, 2]);
  z.bgm.stop();
  // none of them is there: silence, said once more to whoever names the song
  const n = musicPage({ files: {} });
  n.start({ tracks: six.slice(0, 3) }); await tick(20);
  assert.deepEqual([n.bgm.state(), n.bgm.now(), n.told], ['none', null, [null]]);
  n.bgm.stop();
});

test('한 파일 빌드: the Firebase project stays out of it unless --with-firebase asks for it (tools/build-single.mjs)', () => {
  const root = joinPath(dirname(fileURLToPath(import.meta.url)), '..');
  // in a copy of the game and its tools: the build writes beside itself, and never into this repo from here
  const build = (config, ...args) => {
    const dir = mkdtempSync(joinPath(tmpdir(), 'ldt-one-'));
    try {
      for (const d of ['game', 'tools']) {
        mkdirSync(joinPath(dir, d));
        for (const f of readdirSync(joinPath(root, d), { withFileTypes: true })) if (f.isFile()) copyFileSync(joinPath(root, d, f.name), joinPath(dir, d, f.name));
      }
      const cfg = joinPath(dir, 'game', 'firebase-config.js');
      writeFile(cfg, config(readFileSync(cfg, 'utf8')));
      const r = spawnSync(process.execPath, [joinPath(dir, 'tools', 'build-single.mjs'), ...args], { encoding: 'utf8' });
      let html = '';
      try { html = readFileSync(joinPath(dir, 'dist', 'lab-dreamteam.html'), 'utf8'); } catch { html = ''; }
      return { ok: r.status === 0, said: `${r.stdout}${r.stderr}`, html };
    } finally { try { rmSync(dir, { recursive: true, force: true }); } catch { /* the system clears its temp folder */ } }
  };
  const area = /(↓↓↓[^\n]*\n)[\s\S]*?(\/\/ ↑↑↑)/;
  const pasted = (src) => src.replace(area, '$1const firebaseConfig = {\n  apiKey: "k-test",\n  projectId: "p-test"\n};\n$2');
  const plain = build(pasted);
  assert.ok(plain.ok, plain.said);
  assert.match(plain.said, /firebase: not in this file/);
  assert.ok(plain.html.includes('__def("./firebase-config.js"') && !/k-test|p-test/.test(plain.html));
  const asked = build(pasted, '--with-firebase');
  assert.match(asked.said, /firebase: IN/);
  assert.match(asked.html, /projectId: "p-test"/);
  // nothing pasted is fine; a project outside the marked lines stops the build instead of slipping in
  assert.ok(build((src) => src.replace(area, '$1$2')).ok);
  const loose = build(() => 'export const FIREBASE_CONFIG = { apiKey: "k-test", projectId: "p-test" };\n');
  assert.deepEqual([loose.ok, loose.html], [false, '']);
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
