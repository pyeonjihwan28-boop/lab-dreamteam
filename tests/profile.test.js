// node tests/profile.test.js - 계정: the name and friend list in the save (logic.js), the profile document and
// the profiles of the shared store (game/profile.js) against the fake db, and the same through the Firebase adapter's path rule.
import assert from 'node:assert/strict';
import * as L from '../game/logic.js';
import * as D from '../game/data.js';
import * as P from '../game/profile.js';
import { ALLOWED } from '../game/cloud-firebase.js';
import { createFakeDb } from './fake-db.js';

const tests = [];
const test = (name, fn) => tests.push([name, fn]);
const db = D.buildDB();

/** A save with a finished draft (a 베스트 VII) and a few stars. */
function playedSave() {
  const s = L.newSave();
  const squad = db.squads[0];
  const f = D.FORMATIONS['321'];
  const left = squad.cardIds.slice();
  const slots = Array(7).fill(null);
  f.slots.forEach((sl, i) => { const k = left.findIndex((id) => db.byId[id].pos === sl.pos); if (k >= 0) slots[i] = left.splice(k, 1)[0]; });
  for (let i = 0; i < 7; i++) if (!slots[i]) slots[i] = left.shift();
  L.startDraft(s, '321', 1000);
  s.current.slots = slots;
  L.finishDraft(s, 2000);
  L.clearResult(s);
  return s;
}

test('name: cleaned to one short line; an empty one is refused', () => {
  assert.equal(L.cleanName('  지환\n\t선수  '), '지환 선수');
  assert.equal(L.cleanName('a\u200bb\u202ec'), 'abc', 'invisible characters go');
  assert.equal(Array.from(L.cleanName('가'.repeat(40))).length, L.NAME_MAX);
  assert.equal(L.cleanName(null), '');
  assert.equal(L.cleanName('<b>x</b>'), '<b>x</b>', 'markup is not the name\'s business: every screen escapes it');
  const s = L.newSave();
  assert.equal(L.profileName(s), '');
  assert.deepEqual(L.setProfileName(s, '   '), { ok: false, reason: '이름을 한 글자 이상 적어 주세요' });
  assert.deepEqual(L.setProfileName(s, ' 편지환 '), { ok: true, name: '편지환' });
  assert.equal(L.profileName(s), '편지환');
});

test('friends: added once, newest first, up to FRIENDS_MAX, never myself; removed; kept through a reload', () => {
  const s = L.newSave();
  assert.deepEqual(L.addFriend(s, 'u-a', '가', 10), { ok: true });
  assert.deepEqual(L.addFriend(s, 'u-b', '나', 20), { ok: true });
  assert.equal(L.addFriend(s, 'u-a').reason, '이미 친구예요');
  assert.equal(L.addFriend(s, 'me-1', '', 30, 'me-1').reason, '내 계정은 친구로 추가할 수 없어요');
  assert.equal(L.addFriend(s, 'bad id!').ok, false);
  assert.deepEqual(L.friendList(s).map((f) => f.id), ['u-b', 'u-a']);
  assert.equal(L.isFriend(s, 'u-a'), true);
  assert.equal(L.noteFriendName(s, 'u-a', '가나다'), true);
  assert.equal(L.noteFriendName(s, 'u-a', '가나다'), false);
  const again = L.migrate(JSON.parse(JSON.stringify(s)));
  assert.deepEqual(again.social, s.social);
  assert.equal(L.removeFriend(s, 'u-a'), true);
  assert.equal(L.removeFriend(s, 'u-a'), false);
  for (let i = 0; i < L.FRIENDS_MAX + 5; i++) L.addFriend(s, `f-${i}`);
  assert.equal(L.friendList(s).length, L.FRIENDS_MAX);
  // junk in a stored save: dropped, never thrown
  const junk = L.migrate({ ...JSON.parse(JSON.stringify(L.newSave())), social: { name: 7, friends: [null, { id: 'ok-1', name: 'x'.repeat(99), at: 'q' }, { id: 'ok-1' }, { id: '<x>' }, 'z'] } });
  assert.deepEqual(junk.social, { name: '', friends: [{ id: 'ok-1', name: 'x'.repeat(L.NAME_MAX), at: 0 }], sent: [], chatSeen: {}, noticeSeen: [] });
});

test('requests, read marks: a request is noted once and answered by becoming friends; read times only move forward', () => {
  const s = L.newSave();
  assert.deepEqual(L.noteRequestSent(s, 'u-a', 10, 'me'), { ok: true });
  assert.equal(L.noteRequestSent(s, 'u-a', 11).reason, '이미 요청을 보냈어요');
  assert.equal(L.noteRequestSent(s, 'me', 11, 'me').reason, '내 계정에는 요청을 보낼 수 없어요');
  assert.equal(L.isRequested(s, 'u-a'), true);
  assert.deepEqual(L.addFriend(s, 'u-a', '가', 20), { ok: true });
  assert.equal(L.isRequested(s, 'u-a'), false, 'becoming friends answers the request');
  assert.equal(L.noteRequestSent(s, 'u-a').reason, '이미 친구예요');
  L.noteRequestSent(s, 'u-b', 30);
  assert.equal(L.clearRequest(s, 'u-b'), true);
  assert.equal(L.clearRequest(s, 'u-b'), false);
  // chat read marks: friends only, forward only, dropped with the friend
  assert.equal(L.markChatSeen(s, 'stranger', 99), false);
  assert.equal(L.markChatSeen(s, 'u-a', 100), true);
  assert.equal(L.markChatSeen(s, 'u-a', 50), false);
  assert.equal(L.chatSeenAt(s, 'u-a'), 100);
  // 공지
  assert.equal(L.markNoticesSeen(s, ['n-1', 'n-1', 'BAD ID', 5]), true);
  assert.equal(L.markNoticesSeen(s, ['n-1']), false);
  assert.equal(L.isNoticeSeen(s, 'n-1'), true);
  const again = L.migrate(JSON.parse(JSON.stringify(s)));
  assert.deepEqual(again.social, s.social, 'kept through a reload');
  L.removeFriend(s, 'u-a');
  assert.equal(L.chatSeenAt(s, 'u-a'), 0);
  // junk
  const junk = L.migrate({ ...JSON.parse(JSON.stringify(L.newSave())), social: { friends: [{ id: 'f-1' }], sent: [{ id: 'f-1' }, { id: 's-1', at: 5 }, { id: 's-1' }, 3], chatSeen: { 'f-1': 7, nobody: 9, 'f-x': 'q' }, noticeSeen: ['ok-1', 'ok-1', '<x>', 4] } });
  assert.deepEqual(junk.social, { name: '', friends: [{ id: 'f-1', name: '', at: 0 }], sent: [{ id: 's-1', at: 5 }], chatSeen: { 'f-1': 7 }, noticeSeen: ['ok-1'] });
});

test('friend code: six letters, the same every time, no look-alike letters', () => {
  const a = P.friendCode('user_abc');
  assert.match(a, /^[A-HJ-NP-Z2-9]{6}$/);
  assert.equal(P.friendCode('user_abc'), a);
  assert.notEqual(P.friendCode('user_abd'), a);
  const seen = new Set();
  for (let i = 0; i < 5000; i++) seen.add(P.friendCode(`anon${i}`));
  assert.ok(seen.size > 4990, `few collisions (${seen.size})`);
  assert.equal(P.cleanCode(' ab-c2 3x9 '), 'ABC23X');
  assert.equal(P.cleanCode('a1b0c'), 'ABC', 'letters the code never has are dropped');
});

test('profile document: what the game shows of an account, and nothing a stranger could not have written', () => {
  const s = playedSave();
  L.setProfileName(s, '편지환');
  const xi = L.bestXIView(s);
  const body = P.buildProfile(s, 'me-1', 5000);
  assert.deepEqual(Object.keys(body), ['v', 'name', 'title', 'lv', 'tr', 'xi', 'dex', 'code', 'r', 'n', 't', 'b', 's', 'fc']);
  assert.deepEqual([body.r, body.n], [body.xi.r, L.ownedCount(s)], 'the fields the 순위표 orders by repeat xi and dex');
  assert.equal(body.name, '편지환');
  assert.deepEqual(body.xi.ids, xi.slots);
  assert.equal(body.xi.f, xi.formation);
  assert.equal(Object.keys(body.dex).length, L.ownedCount(s));
  assert.equal(body.code, P.friendCode('me-1'));
  assert.ok(JSON.stringify(body).length < 6000, 'a small document');
  const p = P.readProfile(JSON.parse(JSON.stringify(body)), 'me-1', db);
  assert.equal(p.name, '편지환');
  assert.equal(p.dexCount, L.ownedCount(s));
  assert.equal(p.dexTotal, db.total);
  assert.deepEqual(p.xi.ids, xi.slots);
  assert.equal(p.xi.rating, Math.round(xi.stats.rating * 10) / 10);
  assert.equal(P.xiEnh(p.xi, db).length, 7);
  // the player of the round picture: the 대표 선수, the one I chose, and what a profile without the field (an older build) shows
  assert.equal(p.face, L.starCard(s).card.id);
  const other = L.facesOf(s).find((f) => f.person !== L.starCard(s).card.person);
  assert.deepEqual(L.setFace(s, other.person), { ok: true });
  const chosen = P.buildProfile(s, 'me-1', 5000);
  assert.equal(P.readProfile(chosen, 'me-1', db).face, other.card.id);
  L.setFace(s, '');
  const { fc, ...older } = body;
  assert.equal(P.readProfile(older, 'me-1', db).face, fc);
  assert.equal(P.readProfile({ ...body, fc: 'nope' }, 'me-1', db).face, fc, 'an unknown card');
  assert.equal(P.readProfile({ name: '새', dex: {} }, 'u2', db).face, '', 'nobody yet');
  // a document somebody else wrote
  const evil = P.readProfile({
    name: `<img src=x onerror=alert(1)>${'가'.repeat(50)}`, title: '<b>해커</b>', lv: 1e9, tr: -5,
    xi: { f: '321', ids: ['nope', 1, 2, 3, 4, 5, 6], st: [9, 9, 9, 9, 9, 9, 9], r: 1e9 },
    dex: { [db.cards[0].id]: 99, 'not-a-card': 5, __proto__: 3 }, code: 'AAAAAA', t: 'x',
  }, 'someone', db);
  assert.equal(Array.from(evil.name).length, L.NAME_MAX);
  assert.equal(evil.title, '', 'only the game\'s own 칭호');
  assert.equal(evil.lv, 1, 'never a league above the one the 트로피 reach');
  // a profile written before the league lines went up ten times: 698,050 트로피 is 스타 리그, whatever it says
  assert.deepEqual([P.readProfile({ lv: 5, tr: 698050 }, 'u1').lv, P.readProfile({ lv: 5, tr: 2500000 }, 'u1').lv, P.readProfile({ lv: 2, tr: 2500000 }, 'u1').lv], [4, 5, 2]);
  assert.deepEqual([0, 49, 50, 5000, 150000, 849999, 850000].map(P.leagueByTrophies), [1, 1, 2, 3, 4, 4, 5]);
  // and one from before the lines of 2026-12-22 (no `b`) is shown in today's unit, as its save will be moved; so is one that
  // says the lines of that day (b 22), which is what every build still writes; one that says today's is taken as it is
  assert.deepEqual([[4, 1550000], [5, 10000000], [3, 350000], [2, 55000], [1, 9000]].map(([lv, tr]) => { const p = P.readProfile({ lv, tr }, 'u1'); return [p.lv, p.trophies]; }), [[4, 575000], [5, 887500], [3, 77500], [2, 2525], [1, 45]]);
  const seen = (list, b) => list.map(([lv, tr]) => { const p = P.readProfile({ lv, tr, b }, 'u1'); return [p.lv, p.trophies]; });
  assert.equal(body.b, 22);
  assert.deepEqual(seen([[4, 31000000], [5, 230000000], [2, 55000], [4, 115000000], [4, 190000000]], 22), [[4, 155000], [5, 1000000], [2, 275], [4, 575000], [4, 950000]]);
  assert.deepEqual(seen([[4, 155000], [5, 1000000], [2, 275]], 23), [[4, 155000], [5, 1000000], [2, 275]]);
  // also a small one: somebody still protected far under the line of a league is not shown with 200 times the 트로피 (5,000,000
  // in the 스타 리그 would stand first)
  assert.deepEqual(seen([[4, 5000000], [4, 10000000], [3, 300000]], 22), [[3, 25000], [3, 50000], [2, 1500]]);
  // a save of today that a tab with an older build holds is, as it is stored, one of that build's own: after five wins of
  // 500,000 there its profile is right here
  const there = L.newSave(); Object.assign(there.league, { lv: 4, peak: 4, tr: 575000 });
  const held = L.storedSave(there).league;
  assert.deepEqual(seen([[held.lv, held.tr], [held.lv, held.tr + 5 * 500000]], held.ln), [[4, 575000], [4, 587500]]);
  // written and read again, every total is the same, also under the line of a league that is still held
  for (const [lv, tr] of [[1, 0], [1, 49], [2, 41], [2, 4999], [3, 77501], [4, 120000], [4, 849999], [4, 999999], [5, 850000], [5, 1234567], [5, 9999999], [5, 680000], [5, 849999], [5, 700001]]) {
    const own = L.newSave(); Object.assign(own.league, { lv, peak: lv, tr });
    const d = JSON.parse(JSON.stringify(P.buildProfile(own, 'me-1'))), back = P.readProfile(d, 'me-1');
    assert.deepEqual([back.trophies, back.lv], [tr, Math.min(lv, P.leagueByTrophies(tr))], `league ${lv} with ${tr}`);
    assert.deepEqual([d.b, Number.isSafeInteger(d.tr), d.tr >= [0, 0, 8000, 800000, 24000000, 160000000][lv]], [22, true, true], 'and an older build reads a number of its own size');
  }
  assert.equal(evil.trophies, 0);
  assert.equal(evil.xi, null, 'an unknown card: no 베스트 VII');
  assert.deepEqual(evil.dex, [{ id: db.cards[0].id, stars: L.ENH_MAX }]);
  assert.equal(evil.code, P.friendCode('someone'), 'the code comes from the account id, not from the document');
  assert.equal(P.readProfile(null, 'x', db), null);
  assert.equal(P.readProfile({}, 'bad id!', db), null);
  // stars a profile claims are capped
  const p2 = P.readProfile({ ...body, xi: { ...body.xi, st: [7, -1, 2, 0, 0, 0, 0] } }, 'me-1', db);
  assert.deepEqual(p2.xi.stars.slice(0, 3), [L.ENH_MAX, 0, 2]);
});

test('profiles of the shared store: published when changed, read by others, found by code', async () => {
  const fake = createFakeDb();
  let t = 1_800_000_000_000;
  const mk = (uid, level = 'interact') => P.createProfiles({ cloud: async () => ({ db: fake.forViewer(uid, { level }), uid, canWrite: level !== 'view' }), now: () => t, db });
  const A = mk('acct-a');
  const B = mk('acct-b');
  const sa = playedSave();
  L.setProfileName(sa, '가람');
  assert.equal(await A.publish(sa), 'ok');
  assert.equal(await A.publish(sa), 'same', 'nothing changed: no write');
  L.setProfileName(sa, '가람2');
  assert.equal(await A.publish(sa), 'wait', 'writes are at least minGapMs apart');
  t += 20000;
  assert.equal(await A.publish(sa), 'ok');
  assert.equal(fake.peek('profiles/acct-a').name, '가람2');
  assert.equal(await A.myId(), 'acct-a');
  assert.equal(B.mine(), '', 'the store has not been asked');
  // B reads A
  assert.equal(B.peek('acct-a'), undefined);
  const got = await B.get('acct-a');
  assert.equal(got.ok, true);
  assert.equal(got.profile.name, '가람2');
  assert.equal(B.peek('acct-a').name, '가람2');
  assert.deepEqual(await B.get('nobody-here'), { ok: true, profile: null }, 'no profile yet is not an error');
  assert.equal(B.mine(), 'acct-b', 'known before the first write');
  // two parts of the game ask at the same moment: one read
  const C = mk('acct-c'), reads = () => fake.log.filter((x) => x.viewer === 'acct-c' && x.verb === 'get').length;
  const both = await Promise.all([C.get('acct-a'), C.getMany(['acct-a'])]);
  assert.deepEqual([reads(), both[0].profile.name, both[1].get('acct-a').name], [1, '가람2', '가람2']);
  await C.get('acct-a', { fresh: true });
  assert.equal(reads(), 2, 'a fresh one is read anew');
  const many = await B.getMany(['acct-a', 'nobody-here', 'acct-a', 'bad id!']);
  assert.deepEqual([...many.keys()].sort(), ['acct-a', 'nobody-here']);
  // by code
  const code = P.friendCode('acct-a');
  const found = await B.findByCode(code.toLowerCase());
  assert.equal(found.ok, true);
  assert.deepEqual(found.profiles.map((p) => p.uid), ['acct-a']);
  assert.deepEqual(await B.findByCode('AB'), { ok: false, reason: 'code' });
  // a document that claims somebody else's code is not that account
  fake.put('profiles/imposter', { ...fake.peek('profiles/acct-a') });
  assert.deepEqual((await B.findByCode(code)).profiles.map((p) => p.uid), ['acct-a']);
  // closing the game: the profile is written away at once, and a fresh read says so (the cache would not)
  assert.equal(P.onlineState((await B.get('acct-a', { fresh: true })).profile, t).online, true);
  assert.equal(await A.publish(sa, { force: true, away: true }), 'ok');
  assert.equal(P.onlineState((await B.getMany(['acct-a'])).get('acct-a'), t).online, true, 'the cached one');
  assert.equal(P.onlineState((await B.getMany(['acct-a'], { fresh: true })).get('acct-a'), t).online, false);
  assert.equal(await A.publish(sa, { force: true }), 'ok');
  assert.equal(P.onlineState((await B.getMany(['acct-a'], { fresh: true })).get('acct-a'), t).online, true, 'back again');
  // a viewer who may not write, and a page without the store
  const V = mk('acct-v', 'view');
  assert.equal(await V.publish(playedSave()), 'readonly');
  const none = P.createProfiles({ cloud: async () => null, db });
  assert.equal(await none.publish(sa), 'none');
  assert.deepEqual(await none.get('acct-a'), { ok: false, reason: 'none' });
  assert.deepEqual(await none.findByCode(code), { ok: false, reason: 'none' });
  assert.equal(await none.myId(), null);
  // a store that refuses: an error, asked again only after the gap
  const bad = P.createProfiles({ cloud: async () => ({ db: { doc: () => ({ set: async () => { throw new Error('denied'); }, get: async () => { throw new Error('denied'); } }), collection: () => ({ where: () => ({ limit: () => ({ get: async () => { throw new Error('denied'); } }) }) }) }, uid: 'acct-x', canWrite: true }), now: () => t, db });
  assert.equal(await bad.publish(sa), 'error');
  assert.equal(await bad.publish(sa), 'wait');
  assert.deepEqual(await bad.get('acct-a'), { ok: false, reason: 'error' });
  assert.deepEqual(await bad.findByCode(code), { ok: false, reason: 'error' });
});

test('순위표: a profile saved before it had `r` and `n` still ranks on the 평점 and 도감 tabs', async () => {
  // a store that leaves a document without the ordered field out of the answer, as Firestore does
  const docs = new Map();
  const strict = {
    doc: () => ({ get: async () => ({ exists: false, data: () => undefined }) }),
    collection: () => ({
      orderBy: (field, dir) => ({
        limit: (n) => ({
          get: async () => ({
            docs: [...docs].filter(([, d]) => d[field] !== undefined)
              .sort((a, b) => (dir === 'desc' ? b[1][field] - a[1][field] : a[1][field] - b[1][field]))
              .slice(0, n).map(([id, d]) => ({ id, data: () => d })),
          }),
        }),
      }),
    }),
  };
  const now = 1_800_000_000_000;
  const fresh = playedSave();
  L.setProfileName(fresh, '새 계정');
  const fp = { ...P.buildProfile(fresh, 'acct-new', now), tr: 200 };
  const old = { ...P.buildProfile(playedSave(), 'acct-old', now), tr: 475 };
  delete old.r; delete old.n; // as the game wrote it before the 순위표
  const weak = { ...fp, tr: 10, r: 1, n: 1, xi: { ...fp.xi, r: 1 }, dex: Object.fromEntries(Object.entries(fp.dex).slice(0, 1)) };
  docs.set('acct-new', fp); docs.set('acct-old', old); docs.set('acct-weak', weak);
  const R = P.createProfiles({ cloud: async () => ({ db: strict, uid: 'acct-me', canWrite: true }), now: () => now, db });
  const ids = async (f, o) => (await R.top(f, o)).profiles.map((x) => x.uid);
  assert.deepEqual(await ids('tr'), ['acct-old', 'acct-new', 'acct-weak']);
  const byR = await R.top('r');
  assert.equal(byR.ok, true);
  assert.ok(byR.profiles.some((x) => x.uid === 'acct-old'), 'the old profile is on the 평점 tab');
  const rating = (x) => (x.xi ? x.xi.rating : 0);
  assert.deepEqual(byR.profiles.map(rating), byR.profiles.map(rating).slice().sort((a, b) => b - a), 'ranked by the rating the profile shows');
  assert.equal(byR.profiles[byR.profiles.length - 1].uid, 'acct-weak');
  const byN = await R.top('n');
  assert.deepEqual(byN.profiles.map((x) => x.uid).sort(), ['acct-new', 'acct-old', 'acct-weak']);
  assert.equal(byN.profiles[2].uid, 'acct-weak');
  assert.deepEqual(await ids('r', { limit: 2, fresh: true }), byR.profiles.slice(0, 2).map((x) => x.uid), 'the limit holds after the merge');
  assert.equal((await R.top('zzz')).ok, false);
  // what the game's own tests left in the store is not listed; a player who only shares the name is (2026-12-23)
  const xi = { f: '231', ids: ['KL04-1', 'KH01-1', 'KH01-1', 'KH03-3', 'KH01-3', 'KHB-3', 'KH01-2'], st: [], r: 96 };
  docs.set('acct-test', { ...fp, name: '김연구', tr: 9000, xi }); docs.set('acct-kim', { ...fp, name: '김연구', tr: 8000 });
  const now4 = await ids('tr', { fresh: true });
  assert.equal(now4[0], 'acct-kim'); assert.ok(!now4.includes('acct-test'));
  // one player under two account ids stands there once, with the row written last; my own row always stays (2026-12-25)
  const all = Object.fromEntries(db.cards.slice(0, 40).map((c) => [c.id, 2])), seven = { f: '231', ids: db.cards.slice(0, 7).map((c) => c.id), st: [], r: 99 }, me = { ...fp, name: '한사람', tr: 7000, dex: all, n: 40, xi: seven };
  docs.set('acct-two', me); docs.set('acct-one', { ...me, tr: 6990, t: now - 9e6, dex: Object.fromEntries(Object.entries(all).slice(0, 38)), n: 38 });
  let l = await ids('tr', { fresh: true }); assert.ok(l.includes('acct-two') && !l.includes('acct-one'));
  docs.set('acct-one', { ...docs.get('acct-one'), name: '다른사람' }); l = await ids('tr', { fresh: true }); assert.ok(l.includes('acct-one'), 'another name: another player');
  docs.set('acct-one', { ...docs.get('acct-one'), name: '한사람', xi: { ...seven, ids: db.cards.slice(20, 27).map((c) => c.id) } }); assert.ok((await ids('tr', { fresh: true })).includes('acct-one'), 'another seven: another player');
  docs.set('acct-one', { ...docs.get('acct-one'), xi: seven, dex: { ...all, [db.cards[0].id]: 5 } }); assert.ok((await ids('tr', { fresh: true })).includes('acct-one'), 'more stars than the newer one: another player');
  docs.set('acct-me', { ...me, tr: 6990, t: now - 9e6 }); l = await ids('tr', { fresh: true }); assert.ok(l.includes('acct-me') && !l.includes('acct-two'), 'mine stays');
});

test('the GitHub Pages store keeps profiles too', () => {
  assert.ok(ALLOWED.includes(P.PROFILE_COLLECTION));
});

test('친구 접속 표시: a profile written in the last 100 seconds is 접속 중, an older one says how long ago', () => {
  const now = 1_800_000_000_000;
  assert.equal(P.ONLINE_MS, 100000); assert.equal(P.SEEN_BEAT_MS, 40000);
  assert.ok(P.ONLINE_MS >= P.SEEN_BEAT_MS * 2.5, 'two beats may be lost'); assert.ok(P.FRIEND_LOOK_MS <= 20000);
  assert.deepEqual(P.onlineState({ t: now - 1000 }, now), { online: true, text: '접속 중' });
  assert.deepEqual(P.onlineState({ t: now + 60000 }, now), { online: true, text: '접속 중' }, 'a clock a little ahead');
  assert.deepEqual(P.onlineState({ t: now - 99999 }, now), { online: true, text: '접속 중' });
  assert.deepEqual(P.onlineState({ t: now - 100000 }, now), { online: false, text: '1분 전 접속' });
  assert.deepEqual(P.onlineState({ t: now - 300000 }, now), { online: false, text: '5분 전 접속' });
  assert.deepEqual(P.onlineState({ t: now - 59 * 60000 }, now), { online: false, text: '59분 전 접속' });
  assert.deepEqual(P.onlineState({ t: now - 3 * 3600000 }, now), { online: false, text: '3시간 전 접속' });
  assert.deepEqual(P.onlineState({ t: now - 49 * 3600000 }, now), { online: false, text: '2일 전 접속' });
  for (const bad of [null, {}, { t: 0 }, { t: 'x' }, 7]) assert.deepEqual(P.onlineState(bad, now), { online: false, text: '' });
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
console.log(`\nprofile.test.js: ${tests.length - failed}/${tests.length} tests passed`);
if (failed) process.exitCode = 1;
