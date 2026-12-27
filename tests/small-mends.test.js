// Five small mends of 2026-12-27, each through the screen it belongs to: the day in 전체 채팅 and in the 우편함's chats, the 공지 of a new save, 내일의 조건 when there is
// none, the margin of 아레나, a double press on 경기장 목록 and on the lobby's ways out, the ground a line names, a long name beside the score. node tests/small-mends.test.js
process.env.TZ = 'Asia/Seoul';
import assert from 'node:assert/strict';
import { makePage, saveOf, until } from './tools/page.mjs';
const page = makePage();
globalThis.Element ||= Object;
const L = await import('../game/logic.js');
const { buildDB } = await import('../game/data.js');
const { createFirestoreDb } = await import('../game/cloud-firebase.js');
const { createFakeFirestore } = await import('./fake-db.js');
const { NOTICES } = await import('../game/notices.js');

let n = 0, bad = 0;
async function test(name, fn) { try { await fn(); n += 1; console.log(`ok - ${name}`); } catch (e) { bad += 1; console.log(`FAIL - ${name}\n  ${e && e.stack}`); } }
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
const db = buildDB(), DAY = 864e5, day = (t) => new Date(t).toLocaleDateString('ko-KR', { month: 'long', day: 'numeric' });
const noon = new Date().setHours(12, 0, 0, 0), words = (html) => html.replace(/<svg.*?<\/svg>/gs, '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
const base = (save, o = {}) => ({ save, db, fast: true, reducedMotion: true, now: () => new Date(), sfx() {}, commit() {}, toast() {}, dialog: async () => null, confirm: async () => true, go() {}, store: { save: () => true, cloud: async () => null }, ...o });

await test('전체 채팅: a line for the day over the first line of each day, as in a friend\'s chat', async () => {
  const W = await import('../game/world.js');
  const pr = createFakeFirestore(), t = noon - 5 * DAY, say = (uid, ...l) => pr.docs.set(`chat/${uid}`, { name: uid, t: l[l.length - 1][0], lines: l.map(([at, text]) => ({ t: at, text })) });
  pr.clock.t = noon + 60000;
  say('acct-b', [t, '다섯 날 전'], [t + 60000, '같은 날']); say('acct-c', [noon, '오늘']);
  const cloud = { db: createFirestoreDb({ sdk: pr.forUser('acct-me'), fs: pr.fs, serverNow: () => pr.clock.t }), uid: 'acct-me', canWrite: true };
  page.$('#lob-chat').contains = () => true;
  const stop = W.mountWorld(base(L.newSave(), { store: { cloud: async () => cloud } }), page.root);
  for (const f of page.$('#lob-chat').on.click) f({ target: Object.assign(page.$('#lob-chat-bar'), { id: 'lob-chat-bar' }), stopPropagation() {} });
  const log = page.$('#lob-chat-log'); await until(() => /오늘/.test(log.innerHTML), 3000, 'the lines');
  const got = [...log.innerHTML.matchAll(/<p class="so-chat-day">([^<]*)<\/p>|<span>([^<]*)<\/span>/g)].map((m) => m[1] || m[2]);
  assert.deepEqual(got, [day(t), '다섯 날 전', '같은 날', day(noon), '오늘']);
  stop(); W.resetWorld();
});

await test('우편함: a chat whose last message is of an older day says the day, one of today the hour', async () => {
  const H = await import('../game/hub.js'), { mailView } = await import('../game/social.js');
  const pr = createFakeFirestore(); pr.clock.t = Date.now();
  const save = (await import('../game/store.js')).beginSave(), at = Date.now(), old = at - 5 * DAY;
  save.social.friends = [{ id: 'acct-b', name: '가온', at: 1 }, { id: 'acct-c', name: '나래', at: 1 }];
  const put = (id, from, t, text) => pr.docs.set(`inbox/acct-me/items/${id}`, { k: 'msg', from, peer: from, text, t });
  put('msg0000001', 'acct-b', old, '오래된 말'); put('msg0000002', 'acct-c', at - 1000, '방금 말');
  const cloud = { db: createFirestoreDb({ sdk: pr.forUser('acct-me'), fs: pr.fs, serverNow: () => pr.clock.t }), uid: 'acct-me', canWrite: true };
  const app = base(save, { viewId: 'mail', store: { save: () => true, cloud: async () => cloud } });
  H.startHub(app); await until(() => H.hubState(save).threads.length === 2, 4000, 'the two chats'); assert.equal(H.hubState(save).unread.total, 2, 'in a new save the letters are all that is news');
  page.root.innerHTML = ''; mailView.render(page.root, {}, app);
  const end = (name) => page.root.innerHTML.split('<li class="so-li">').find((x) => x.includes(`<b>${name}</b>`)).match(/so-row-end"><small>([^<]*)</)[1];
  assert.equal(end('가온'), day(old));
  assert.equal(end('나래'), day(at - 1000) === day(Date.now()) ? new Date(at - 1000).toLocaleTimeString('ko-KR', { hour: 'numeric', minute: '2-digit' }) : day(at - 1000));
  if (mailView.leave) mailView.leave(); H.resetHub();
});

await test('a save that begins now counts no 공지, all can be read; a stored one counts what it counted', async () => {
  const S = await import('../game/store.js'), H = await import('../game/hub.js');
  page.box.clear();
  const store = S.createStore(), fresh = store.load();
  let m = H.hubState(fresh);
  assert.deepEqual([m.unread.total, m.notices.length], [0, NOTICES.length]);
  assert.deepEqual(L.migrate(JSON.parse(JSON.stringify(fresh))).social, fresh.social, 'kept by the next opening');
  // stored before: nothing is marked for it, not even in a save that never had the list
  const was = L.newSave(); was.rev = 3; assert.equal(H.hubState(was).unread.notices, NOTICES.length);
  page.box.clear(); page.box.set(S.SAVE_KEY || 'lab-dreamteam-save-v1', JSON.stringify(was)); m = H.hubState(S.createStore().load()); assert.equal(m.unread.notices, NOTICES.length);
  delete was.social; page.box.set(S.SAVE_KEY || 'lab-dreamteam-save-v1', JSON.stringify(was)); m = H.hubState(S.createStore().load()); assert.equal(m.unread.notices, NOTICES.length);
  page.box.clear();
});

await test('아레나 stands in the frame of the other screens, with and without a 베스트 VII', async () => {
  const { arenaView } = await import('../game/arena.js');
  for (const save of [L.newSave(), L.migrate(saveOf('mid'))]) {
    page.root.innerHTML = ''; arenaView.render(page.root, {}, base(save)); await wait(20);
    assert.match(page.root.innerHTML, /^<div class="wrap mt-wrap">[\s\S]*<\/div>$/); assert.match(page.root.innerHTML, /아레나/); arenaView.leave();
  }
});

await test('경기장 목록: a second press in the first moment does nothing on the list, one after it counts, one made by a script always', async () => {
  const { stadiumView } = await import('../game/stadium.js');
  const root = page.root, app = base(L.migrate(saveOf('mid')), { now: () => new Date(2026, 11, 26, 10) });
  root.innerHTML = ''; stadiumView.render(root, {}, app);
  const id = /<article class="st-card" data-id="(s\d)"/.exec(root.innerHTML)[1];
  page.press('play', { id }); await until(() => /id="st-list"/.test(root.innerHTML) || /st-match/.test(root.innerHTML), 3000, 'the result');
  assert.ok(!root.hasAttribute('data-calm'));
  app.fast = false; page.press('st-list'); assert.match(root.innerHTML, /<article class="st-card"/, 'the list is there at once');
  const tap = (isTrusted = true) => { let stopped = false; root.dispatchEvent({ type: 'click', isTrusted, preventDefault() {}, stopImmediatePropagation() { stopped = true; } }); return stopped; };
  assert.equal(tap(), true); assert.equal(tap(false), false);
  await wait(250); assert.equal(tap(), true, 'still the same double press');
  await wait(260); assert.equal(tap(), false, 'half a second later the list is as always');
  // a result that has just been shown (after 건너뛰기, or at once where no film can run, as here) rests too: nobody leaves it unseen
  page.press('play', { id }); await until(() => /id="st-skip"/.test(root.innerHTML), 3000, 'the next result');
  assert.equal(tap(), true, 'the second press of 건너뛰기 does nothing on the result');
  await wait(500); assert.equal(tap(), false);
  // 로비로 under a result: 플레이 of the lobby comes up in its place; from the list itself nothing rests
  const went = []; app.go = (v) => { went.push(v); };
  page.press('home'); assert.deepEqual(went, ['lobby']); assert.equal(tap(), true, 'the second press of 로비로 does nothing in the lobby');
  await wait(500); assert.equal(tap(), false);
  // the next match opened from a result: 결과 바로 보기 comes up under the button of the next round; opened from the list it rests for nobody
  app.reducedMotion = false; root.innerHTML = ''; stadiumView.render(root, {}, app);
  for (const rest of [false, true]) { page.press('play', { id }); await until(() => /id="st-skip"/.test(root.innerHTML) && root.hasAttribute('data-calm') === rest, 3000, `a match that ${rest ? 'rests' : 'starts'}`); assert.equal(tap(), rest); }
  await wait(500); assert.equal(tap(), false); app.reducedMotion = true;
  root.innerHTML = ''; stadiumView.render(root, {}, app); page.press('home'); assert.deepEqual(went, ['lobby', 'lobby']); assert.equal(tap(), false);
  stadiumView.leave();
});

await test('the lobby: a press on the 다음 line goes where its words say, whatever was learnt since; the second half of a double press chooses nothing on the screen that comes', async () => {
  const { refreshLobby, onLobbyClick } = await import('../game/lobby.js'), { STEPS } = await import('../game/next-line.js'), now = new Date(2026, 11, 26, 10);
  const save = L.migrate(saveOf('mid')), went = [], app = base(save, { viewId: 'lobby', fast: false, now: () => now, go: (v, p) => { app.viewId = v; went.push([v, p]); } });
  save.stats.drafts = 3; save.league.stat.p = 5; save.metrics.activeDays = 3; save.current = null; save.lastResult = null; save.tips = { at: '', n: 0, seen: STEPS.map((s) => s.id).filter((id) => id !== 'away' && id !== 'level') };
  save.settings.lv = {}; let somebody = true; const x = { cta: null, start() {}, away: () => somebody, news: () => false }, root = page.root, line = () => words(root.querySelector('#lob-track').innerHTML);
  let host; const press = (id) => { host = Object.assign(new root.constructor(page), {}); const el = { id, classList: { contains: () => false }, dataset: {}, closest: (q) => (q === 'button' ? el : null) }; app.viewId = 'lobby'; onLobbyClick({ target: el, currentTarget: { contains: () => true, parentElement: host } }, app, x); return went.pop(); };
  const second = () => { let stopped = false; host.dispatchEvent({ type: 'click', isTrusted: true, preventDefault() {}, stopImmediatePropagation() { stopped = true; } }); return stopped; };
  save.tips.seen.push('level'); refreshLobby(root, app, x); assert.match(line(), /한 판/); somebody = false; assert.deepEqual(press('lob-track'), ['day', { mode: 'away', down: true }], 'he is gone, the words stood there'); assert.equal(second(), true);
  refreshLobby(root, app, x); assert.doesNotMatch(line(), /한 판/);
  // 플레이 with a draft under way: its second half took a card of the draft on a narrow phone; with the picker (a dialog over the lobby) nothing rests
  x.start = () => app.go('draft'); assert.deepEqual(press('btn-start'), ['draft', undefined]); assert.equal(second(), true, 'btn-start');
  x.start = () => {}; press('btn-start'); assert.equal(second(), false, 'the picker');
  for (const id of ['tile-stadium', 'lob-day', 'tile-trade']) { press(id); assert.equal(second(), true, id); }
  await wait(450); assert.equal(second(), false, 'then the screen is as always');
});

await test('난이도 보통 도전: the ground it names stands on 보통 when it opens, and no other one; the 티켓 are not touched by the press', async () => {
  const { refreshLobby, onLobbyClick } = await import('../game/lobby.js'), { STEPS } = await import('../game/next-line.js'), now = new Date(2026, 11, 26, 10);
  const save = L.migrate(saveOf('mid')), went = [], app = base(save, { viewId: 'lobby', now: () => now, go: (v, p) => went.push([v, p]) }), x = { cta: null, start() {} }, root = page.root;
  save.stats.drafts = 3; save.league.stat.p = 5; save.current = null; save.lastResult = null; save.settings.lv = {}; save.tips = { at: '', n: 0, seen: STEPS.map((s) => s.id).filter((id) => id !== 'level') };
  refreshLobby(root, app, x); assert.match(words(root.querySelector('#lob-track').innerHTML), /난이도 보통 도전/); const tk = JSON.stringify(save.tk);
  const el = { id: 'lob-track', classList: { contains: () => false }, dataset: {}, closest: (q) => (q === 'button' ? el : null) }; onLobbyClick({ target: el, currentTarget: { contains: () => true, parentElement: null } }, app, x);
  assert.equal(went[0][0], 'stadium'); assert.deepEqual(save.settings.lv, { [went[0][1].id]: 1 }); assert.equal(JSON.stringify(save.tk), tk);
});

await test('app.js: back in the lobby the second half of a double press chooses nothing; 플레이 leads to a 드래프트 대회 that waits', async () => {
  const src = (await import('node:fs')).readFileSync(new URL('../game/app.js', import.meta.url), 'utf8');
  assert.match(src, /if \(id === 'lobby' && app\.viewId && app\.viewId !== 'lobby' && !app\.fast\) calmHands\(host, 400\);/);
  assert.match(src, /save\.lastResult \|\| save\.current \|\| safe\(\(\) => draftCupWaits\(save\), false\)\) go\('draft'\)/);
});

await test('the ground a line names is brought into the window; opened without one, or drawn again for another tab, the list stays at its top', async () => {
  const { stadiumView } = await import('../game/stadium.js'), { placeOf } = await import('../game/goal-rules.js');
  const root = page.root, app = base(L.migrate(saveOf('mid')), { now: () => new Date(2026, 11, 26, 10) }), rect = (top, bottom) => () => ({ top, bottom, height: bottom - top });
  const card = root.querySelector('.st-body article[data-id="s1"]'); let moved = 0; card.scrollIntoView = () => { moved += 1; }; root.getBoundingClientRect = rect(0, 800); root.kids.set('.st-run', null); card.querySelector('.st-go').getBoundingClientRect = rect(900, 950);
  const open = async (p) => { root.innerHTML = ''; stadiumView.render(root, p, app); await wait(5); return moved; };
  const p = placeOf(app.save, 'stadium', { id: 's1' }).params; assert.equal(await open({ tab: 'stadium' }), 0); assert.equal(await open(p), 1); assert.equal(await open({ ...p, ...stadiumView.place() }), 1);
  delete root.getBoundingClientRect; root.kids.delete('.st-run'); stadiumView.leave();
});

await test('a name of nine letters beside the score of a result takes two lines on a phone', async () => {
  assert.match((await import('node:fs')).readFileSync(new URL('../game/stadium.css', import.meta.url), 'utf8'), /\.st-side > b \{[^}]*overflow-wrap: anywhere/);
});

await test('the result on a narrow phone: a long line wraps in its box, and 로비로 is brought clear of the 랩 button while the box still slides in', async () => {
  const css = (await import('node:fs')).readFileSync(new URL('../game/stadium.css', import.meta.url), 'utf8');
  assert.match(css, /\.st-res-rows li\.is-note span \{ flex: 0 1 auto;/);
  const { seeResult } = await import('../game/stadium.js'); let seen = '';
  const el = (name, top, bottom, right = 288) => ({ name, getBoundingClientRect: () => ({ top, bottom, right }), scrollIntoView: () => { seen = name; } });
  const see = (tall, slide) => {   // a result of 320x568: the box at 0, its inside `slide` px lower for a moment, 로비로 ending at `tall`
    const kids = { '.st-res': el('res', slide, tall + 18 + slide), '.btn-lg': el('list', tall - 112 + slide, tall - 56 + slide), '.st-res-acts > :last-child': el('home', tall - 46 + slide, tall + slide) };
    seeResult({ ...el('box', 0, tall + 18), querySelector: (q) => kids[q] }, { clientHeight: 524, clientWidth: 320 }); return seen;
  };
  assert.deepEqual([see(448, 0), see(448, 6), see(460, 0), see(530, 0)], ['home', 'home', 'list', 'box']);
});

console.log(`${n} passed, ${bad} failed`); process.exit(bad ? 1 : 0);
