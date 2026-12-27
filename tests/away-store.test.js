// 한 판 over the store: people with the game's own profile.js against the stand-in of Firestore and its documented rules (no network), and what the
// 오늘의 드래프트 screen and the lobby's button make of it. node tests/away-store.test.js
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makePage, saveOf } from './tools/page.mjs';
const page = makePage();
const L = await import('../game/logic.js');
const G = await import('../game/league.js');
const D = await import('../game/away-data.js');
const R = await import('../game/day-rules.js');
const A = await import('../game/away.js');
const { buildDB } = await import('../game/data.js');
const { createProfiles } = await import('../game/profile.js');
const { createFirestoreDb } = await import('../game/cloud-firebase.js');
const { createFakeFirestore, parseRules } = await import('./fake-db.js');
const { hideAccount } = await import('../game/world.js');
const { dayView } = await import('../game/day.js');
const { refreshLobby, tickLobby, onLobbyClick } = await import('../game/lobby.js');
const { mailView, mailCount } = await import('../game/social.js');
const { hubState } = await import('../game/hub.js');
const { awayBack } = await import('../game/live.js');

const RULES = parseRules(/```\n(rules_version[\s\S]*?)```/.exec(readFileSync(new URL('../docs/02-systems/firebase.md', import.meta.url), 'utf8').replace(/\r/g, ''))[1]);
const D0 = 20814, at = (d, h = 12, m = 0) => (D0 + d) * 864e5 - 9 * 36e5 + h * 36e5 + m * 6e4, db = buildDB();
let n = 0, bad = 0, runs = 0;
async function test(name, fn) { A.resetAway(); try { await fn(); n += 1; console.log(`ok - ${name}`); } catch (e) { bad += 1; console.log(`FAIL - ${name}\n  ${e && e.stack}`); } }
const NAMES = ['하루', '하준', '서윤', '도윤', '지우', '은우', '시아', '이안', '로아', '유나', '태오', '아린', '선우', '나래'];

function world(count, clock = at(1)) {
  const pr = createFakeFirestore({ rules: RULES, clock: { t: clock } });
  const people = Array.from({ length: count }, (_, i) => {
    const uid = `someone-${String(i).padStart(2, '0')}`, save = L.migrate(saveOf('mid')), box = new Map(); save.day = L.newSave().day; save.away = L.newSave().away;
    L.setProfileName(save, NAMES[i % NAMES.length]);
    const ps = createProfiles({ db, now: () => pr.clock.t, storage: { getItem: (k) => box.get(k) ?? null, setItem: (k, v) => { box.set(k, v); }, removeItem: (k) => { box.delete(k); } }, cloud: async () => (me.off ? null : { uid, canWrite: true, db: createFirestoreDb({ sdk: pr.forUser(uid), fs: pr.fs, serverNow: () => pr.clock.t }) }) });
    const me = { uid, save, ps, off: false, name: NAMES[i % NAMES.length] };
    me.write = async () => assert.equal(await ps.publish(me.save, { force: true }), 'ok');
    /** A match of mine against him that ended so. */
    me.plays = async (him, score, o = {}) => {
      const day = Math.floor((pr.clock.t + 9 * 36e5) / 864e5), run = D.beginAway(me.save, { id: `run${1000 + (runs += 1)}`, uid: him.uid, day, power: [103, 108], level: o.level });
      if (o.left) { D.noteAway(me.save, run, { score, minute: o.left }); D.leaveAway(me.save, day); } else assert.ok(D.finishAway(me.save, run, { score, card: o.card || '' }, day));
      pr.clock.t += 1000; if (o.write !== false) await me.write();
    };
    me.app = () => { const app = { save: me.save, db, profiles: ps, viewId: 'day', fast: true, reducedMotion: true, went: [], toasts: [], dialogs: [], commits: 0, now: () => new Date(pr.clock.t), sfx() {}, commit() { app.commits += 1; }, toast: (t) => app.toasts.push(t), dialog(o) { app.dialogs.push(o); return Promise.resolve(app.answer); }, go: (v, p) => { app.went.push([v, p]); } }; return app; };
    return me;
  });
  return { pr, people };
}
const text = (h) => h.replace(/<svg.*?<\/svg>/gs, '').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
const wait = (ms = 0) => new Promise((r) => { setTimeout(r, ms); });
/** The section as he sees it on opening the screen now. */
async function sees(p, all = false) { A.resetAway(); const app = p.app(); await A.loadAway(app, { fresh: true }); return { app, html: A.awayHTML(app, all), rows: A.awayRows(app) }; }

await test('the round trip with three people: a result reaches him without a 오늘의 드래프트, he plays back, she reads that; the third sees nothing of it', async () => {
  const { pr, people: [a, b, c] } = world(3); for (const p of [a, b, c]) await p.write();
  const first = await sees(b); assert.equal(first.rows.length, 2); assert.ok(!first.rows.some((r) => r.text), 'nothing yet'); assert.match(text(first.html), /한 판/);
  await a.plays(b, [1, 0]);
  assert.equal(b.save.day.n, 0, 'he never drafted');
  let v = await sees(b); assert.equal(v.rows[0].uid, a.uid); assert.equal(v.rows[0].text, '하루 님이 1 : 0으로 이겼어요'); assert.match(text(v.html), /하루 님이 1 : 0으로 이겼어요 되갚기/); assert.equal(A.awayNews(v.app), true);
  assert.ok(!(await sees(c)).rows.some((r) => r.text), 'nobody else is told');
  A.resetAway(); v = await sees(b); A.sawRows(v.app); assert.equal(v.app.commits, 1); assert.equal(A.awayNews(v.app), false); assert.match(A.awayHTML(v.app), /이겼어요/, 'it stays while he is here');
  v = await sees(b); assert.equal(v.rows.find((r) => r.uid === a.uid).text, '맞대결 1패', 'told once');
  await b.plays(a, [2, 1], { card: 'KHB-0.1' });
  v = await sees(a); assert.equal(v.rows[0].text, '하준 님이 2 : 1로 이겼어요'); assert.ok(v.rows[0].back);
  await a.plays(b, [1, 1]); v = await sees(b); assert.equal(v.rows[0].text, '하루 님과 1 : 1로 비겼어요'); assert.equal(v.rows[0].back, false);
  await a.plays(c, [0, 1], { left: 63 }); v = await sees(c); assert.equal(v.rows[0].text, '하루 님이 63분에 나가서 내 팀이 이겼어요');
  assert.equal(pr.refused.length, 0, 'the documented rules let everything through');
});
await test('난이도: what he chose is read in the row and in the 우편함; all 보통 writes nothing more than before', async () => {
  const { pr, people: [a, b] } = world(2), mine = () => pr.docs.get(`profiles/${a.uid}`); await a.write(); await b.write(); await a.plays(b, [2, 1], { level: 0 });
  assert.match(JSON.stringify(mine()), /"vl":\[0\]/);
  let v = await sees(b); assert.equal(v.rows[0].text, '하루 님이 쉬움에서 2 : 1로 이겼어요'); assert.match(text(v.html), /하루 님이 쉬움에서 2 : 1로 이겼어요/); assert.match(text(A.awayMailHTML(v.app)), /하루 님이 쉬움에서 2 : 1로 이겼어요/);
  A.sawRows(v.app); assert.match(text(A.awayMailHTML(v.app)), /하루 님이 쉬움에서 2 : 1로 이겼어요/, 'also when it was read');
  await a.plays(b, [1, 0], { level: 2 }); v = await sees(b); assert.equal(v.rows[0].text, '하루 님이 어려움에서 1 : 0으로 이겼어요');
  A.sawRows(v.app); await a.plays(b, [1, 0]); v = await sees(b); assert.equal(v.rows[0].text, '하루 님이 1 : 0으로 이겼어요'); assert.ok(!/"vl"/.test(JSON.stringify(mine())));
  assert.equal(pr.refused.length, 0);
});
await test('nobody writes into anybody else: his own document is the only one that changed, and the rules refuse another', async () => {
  const { pr, people: [a, b] } = world(2); await a.write(); await b.write(); const his = JSON.stringify(pr.docs.get(`profiles/${b.uid}`)); await a.plays(b, [3, 0]);
  assert.equal(JSON.stringify(pr.docs.get(`profiles/${b.uid}`)), his);
  assert.deepEqual([...pr.docs.keys()].filter((k) => !k.startsWith('profiles/')), [], 'no other collection');
  await assert.rejects(async () => createFirestoreDb({ sdk: pr.forUser(a.uid), fs: pr.fs, serverNow: () => pr.clock.t }).doc(`profiles/${b.uid}`).set({ v: 1, name: 'x' }));
});
await test('hidden by me: not in the rows, not in the news, no side door', async () => {
  const { people: [a, b, c] } = world(3); for (const p of [a, b, c]) await p.write(); await a.plays(b, [1, 0]);
  hideAccount(a.uid, true);
  try { const v = await sees(b); assert.deepEqual(v.rows.map((r) => r.uid), [c.uid]); assert.equal(A.awayNews(v.app), false); assert.equal(A.awayDoor(v.app, a.uid), null); assert.ok(A.awayDoor(v.app, c.uid)); } finally { hideAccount(a.uid, false); }
  const v = await sees(b); assert.equal(v.rows[0].uid, a.uid); assert.ok(A.awayDoor(v.app, a.uid)); assert.equal(A.awayDoor(v.app, b.uid), null, 'not against myself');
});
await test('alone, without a connection, without a best seven: no section, no question', async () => {
  const { pr, people: [a, b] } = world(2); await a.write(); assert.equal((await sees(a)).html, '', 'only me in the game');
  await b.write(); a.off = true; assert.equal((await sees(a)).html, ''); a.off = false;
  const bare = { ...b, save: L.newSave() }; const app = b.app(); app.save = bare.save; A.resetAway(); pr.log.length = 0;
  assert.equal(await A.loadAway(app), false); assert.equal(A.awayHTML(app), ''); assert.equal(pr.log.length, 0);
  await b.ps.publish(L.newSave(), { force: true }); pr.clock.t += 120000; assert.equal((await sees(a)).html, '', 'somebody without a best seven is not offered');
});
await test('three rows, ten with the button; news first, then the nearest strength; a time to come does not stand first', async () => {
  const { pr, people } = world(14); for (const p of people) { pr.clock.t += 1000; await p.write(); }
  await people[5].plays(people[0], [2, 1]); await people[6].plays(people[0], [0, 1]);
  for (const i of [7, 8]) await people[i].plays(people[0], [1, 0]);
  const liar = pr.docs.get(`profiles/${people[9].uid}`); pr.docs.set(`profiles/${people[9].uid}`, { ...liar, t: at(300) });
  const v = await sees(people[0]); assert.equal(v.rows.length, 10); assert.equal((v.html.match(/away-play/g) || []).length, 3); assert.match(v.html, /새 소식 1개 더 보기/, 'four have news'); assert.equal((v.html.match(/is-ask/g) || []).length, 2, 'on the two of the three I lost to'); assert.doesNotMatch(A.awayHTML(v.app, true), /away-all/); assert.equal((A.awayHTML(v.app, true).match(/away-play/g) || []).length, 10);
  assert.deepEqual(new Set(v.rows.slice(0, 4).map((r) => r.uid)), new Set([5, 6, 7, 8].map((i) => people[i].uid))); assert.ok(!v.rows.some((r) => r.uid === people[9].uid));
  // a low window: one row of news over the day's draft, and only that one counts as read
  page.window.innerHeight = 568; try { assert.equal((A.awayHTML(v.app).match(/away-play/g) || []).length, 1); assert.match(A.awayHTML(v.app), /새 소식 3개 더 보기/); A.sawRows(v.app); assert.equal(Object.keys(people[0].save.away.seen).length, 1); } finally { page.window.innerHeight = 844; }
  assert.equal(A.awayNews(v.app), true); A.sawRows(v.app, true); assert.equal(A.awayNews(v.app), false); assert.match(A.awayHTML(v.app), /다른 팀 보기/);
});
await test('what others may write: twenty invented accounts stay behind the button, tags are text, a borrowed name shows its code', async () => {
  const { pr, people: [me, b] } = world(2); await me.write(); await b.write(); const good = pr.docs.get(`profiles/${b.uid}`);
  for (let i = 0; i < 20; i++) pr.docs.set(`profiles/fake-${i}`, { ...good, name: i ? `<b>x${i}` : NAMES[0], t: at(1), vs: [me.uid], vm: [`${me.uid}|${D0 + 1}|1.0.0|2.1|0|100.100|<img>.1`] });
  const v = await sees(me); assert.ok(v.rows.length <= 10); assert.equal((v.html.match(/away-play/g) || []).length, 3); assert.ok(!/<b>x|<img>/.test(v.html));
  const thief = v.rows.find((r) => r.uid === 'fake-0') || (await (async () => { for (let i = 1; i < 20; i++) pr.docs.delete(`profiles/fake-${i}`); return (await sees(me)).rows.find((r) => r.uid === 'fake-0'); })());
  assert.match(thief.name, /^하루\([A-Z2-9]{6}\)$/, 'he wears my name');
});
await test('the 오늘의 드래프트 screen: known news over the day, once told it is stored; the button opens the match; nothing but save.away and save.day.met moved', async () => {
  const { people: [a, b] } = world(2); await a.write(); await b.write(); await a.plays(b, [1, 0]);
  const app = b.app(), was = JSON.parse(JSON.stringify(b.save)); await A.loadAway(app); assert.equal(A.awayNews(app), true); let seen = 2000;
  page.root.isConnected = true; page.$('.aw-rows').getBoundingClientRect = () => ({ top: seen, bottom: seen + 200, height: 200 }); dayView.render(page.root, { mode: 'away' }, app); const said = text(page.root.innerHTML);
  assert.ok(said.indexOf('하루 님이') > 0 && said.indexOf('하루 님이') < said.indexOf('오늘의 조건'), 'over the day'); assert.match(said, /컴퓨터가 맡은 내 팀에 다른 사람이 도전했어요/);
  assert.deepEqual(b.save.away.seen, {}, 'under the edge of the window: not read yet'); seen = 300; page.root.onscroll(); assert.deepEqual(b.save.away.seen, { [a.uid]: [0, 0, 1, D0 + 1] }); assert.ok(app.commits >= 1);
  page.press('away-play', { uid: a.uid }); await wait(20); await wait(20);
  assert.equal(app.went.length, 1); const [view, p] = app.went[0]; assert.equal(view, 'live'); assert.deepEqual([p.hand, p.at, p.friend.uid, p.friend.name, p.from], [true, G.BESTXI_AT, a.uid, '하루', 'day']);
  dayView.leave(); const now = JSON.parse(JSON.stringify(b.save)); delete now.away; delete was.away; now.day.met = was.day.met; assert.deepEqual(now, was);
});
await test('the 오늘의 드래프트 screen in a low window: the draft that waits stands first, so that its 시작 is in sight', async () => {
  const { people: [a, b] } = world(2); await a.write(); await b.write(); await a.plays(b, [1, 0]);
  const app = b.app(), high = page.window.innerHeight; await A.loadAway(app); page.root.isConnected = true; page.$('.aw-rows').getBoundingClientRect = () => ({ top: 2000, bottom: 2200, height: 200 });
  const order = (h) => { page.window.innerHeight = h; dayView.render(page.root, { mode: 'away' }, app); const t = text(page.root.innerHTML); dayView.leave(); return t.indexOf('하루 님이') < t.indexOf('오늘의 조건'); };
  try { assert.deepEqual([568, 390, 768, 844].map(order), [false, false, true, true]); } finally { page.window.innerHeight = high; }
});
await test('the lobby: the button says it until it was read, after the results of a day; the press opens the screen with the rows', async () => {
  const { people: [a, b] } = world(2); await a.write(); await b.write(); const app = b.app(), root = page.root, x = { cta: null, start() {} }, said = () => text(root.querySelector('#lob-day').innerHTML); app.viewId = 'lobby';
  refreshLobby(root, app, x); assert.doesNotMatch(said(), /한 판/); await a.plays(b, [1, 0]);
  tickLobby(root, app, x); await wait(30); assert.match(said(), /오늘의 드래프트 내 팀이 한 판 했어요/); assert.match(root.querySelector('#lob-day').innerHTML, /lob-day-dot/);
  const press = () => { const el = { id: 'lob-day', classList: { contains: () => false }, dataset: {}, closest: (q) => (q === 'button' ? el : null) }; onLobbyClick({ target: el, currentTarget: { contains: () => true } }, app, x); return app.went.pop(); };
  assert.deepEqual(press(), ['day', { mode: 'away' }]); A.sawRows(app); refreshLobby(root, app, x); assert.doesNotMatch(said(), /한 판/); assert.equal(press()[0], 'day');
});
await test('every door leads to the same card with the 난이도: the row, the button of a team window, a profile; the lobby\'s 다음 line brings the rows into sight', async () => {
  const { people: [a, b] } = world(2), d = D0 + 1, p = (w) => R.pickBy(R.dayBoard(d), w);
  a.save.day.got = [{ d, s: R.dayStamp(), p: p((c) => c.ovr) }]; b.save.day.got = [{ d, s: R.dayStamp(), p: p((c, z) => -Math.abs(c.ovr - z.fair)) }]; await a.write(); await b.write();
  const app = b.app(); let asked = null, moved = 0; app.dialog = (o) => { asked = o; return Promise.resolve('play'); }; page.root.isConnected = true; page.$('.aw').scrollIntoView = () => { moved += 1; }; page.$('.aw-rows').getBoundingClientRect = () => ({ top: 300, bottom: 500, height: 200 });
  dayView.render(page.root, { mode: 'away' }, app); assert.equal(moved, 0); dayView.leave();
  dayView.render(page.root, { mode: 'away', down: true }, app); assert.equal(moved, 1); await wait(40); assert.match(text(page.root.innerHTML), /하루/);
  page.press('team', { uid: a.uid }); assert.ok(asked.actions.some((x) => x.label === '베스트 VII로 한 판' && x.value === 'play'), JSON.stringify(asked.actions)); await wait(40); const [win] = app.went.splice(0);
  page.press('away-play', { uid: a.uid }); await wait(40); const [row] = app.went.splice(0); dayView.leave();
  assert.equal(win[0], 'live'); assert.deepEqual(win, row); assert.equal(win[1].hand, true); assert.ok(!('level' in win[1]), 'the 난이도 is asked on the card of the match (away-match.test.js), not on the way');
});
await test('the seven he has gone away: the word for it, no match; offline the seven that was read is played', async () => {
  const { pr, people: [a, b] } = world(2); await a.write(); await b.write(); let v = await sees(a);
  b.save.bestXI = null; await b.ps.publish(L.newSave(), { force: true }); assert.equal(await A.playAway(v.app, b.uid, { from: 'day' }), false); assert.match(v.app.toasts[0], /상대의 베스트 VII가 아직 없어요/); assert.equal(v.app.went.length, 0);
  const w = world(2); for (const p of w.people) await p.write(); v = await sees(w.people[0]); w.people[0].off = true; assert.equal(await A.playAway(v.app, w.people[1].uid, { from: 'day' }), true); assert.equal(v.app.went[0][0], 'live'); assert.ok(pr);
});
await test('how much is asked: two questions an opening, a read a document, kept a minute', async () => {
  const { pr, people } = world(8); for (const p of people) await p.write(); for (const p of people.slice(1, 4)) await p.plays(people[0], [1, 0]);
  A.resetAway(); pr.log.length = 0; const app = people[0].app(); await A.loadAway(app); await A.loadAway(app); assert.equal(pr.log.length, 2, JSON.stringify(pr.log).slice(0, 300));
  pr.clock.t += 61000; await A.loadAway(app); assert.equal(pr.log.length, 4);
});
/** The 우편함 of `p` on the page, its rows `top` pixels down. */
function openBox(app, top = 300) { page.root.isConnected = true; page.$('.aw-rows').getBoundingClientRect = () => ({ top, bottom: top + 200, height: 200 }); app.viewId = 'mail'; mailView.render(page.root, {}, app); return text(page.root.innerHTML); }
const others = (app) => hubState(app.save).unread.total;      // the 공지 and whatever else is unread there
await test('the 우편함: a row of its own over the rest, counted once in the lobby, read there it is news nowhere', async () => {
  const { people: [a, b] } = world(2); await a.write(); await b.write(); await a.plays(b, [1, 0]); await a.plays(b, [2, 1]);
  const app = b.app(), root = page.root, x = { cta: null, start() {} }; app.viewId = 'lobby'; assert.equal(mailCount(app), others(app));
  tickLobby(root, app, x); await wait(30); assert.equal(mailCount(app), others(app) + 1, 'one row, however many matches');
  refreshLobby(root, app, x); assert.match(text(root.querySelector('#lob-mail').innerHTML), new RegExp(`새 소식 ${mailCount(app)}`)); assert.match(text(root.querySelector('#lob-day').innerHTML), /내 팀이 한 판 했어요/);
  let said = openBox(app, 900); assert.ok(said.indexOf('하루 NEW 오늘 · 경기력') > 0 && said.indexOf('한 판') < said.indexOf('채팅'), said.slice(0, 200)); assert.match(said, /하루 님과 2판 · 내 팀 2패 되갚기/); assert.match(said, /컴퓨터가 맡은 내 팀에/);
  assert.equal(mailCount(app), others(app) + 1, 'under the edge of the window: not read yet'); page.$('.aw-rows').getBoundingClientRect = () => ({ top: 200, bottom: 400, height: 200 }); page.root.onscroll();
  assert.equal(mailCount(app), others(app)); assert.deepEqual(b.save.away.seen, { [a.uid]: [0, 0, 2, D0 + 1] }); mailView.leave();
  refreshLobby(root, app, x); assert.doesNotMatch(text(root.querySelector('#lob-day').innerHTML), /한 판/); assert.equal(A.awayRows(app)[0].text, '맞대결 2패', 'no news on the 오늘의 드래프트 screen either');
  said = openBox(app); assert.doesNotMatch(said, /NEW 오늘/); assert.match(said, /하루 님이 2 : 1로 이겼어요 되갚기/, 'it stays as a read one, with the last match'); assert.ok(said.indexOf('하루 님이') > said.indexOf('채팅')); mailView.leave();
  A.resetAway(); await A.loadAway(app, { fresh: true }); assert.equal(mailCount(app), others(app), 'nor after a reload');
});
await test('read on the 오늘의 드래프트 screen it is not counted in the 우편함; answered, the button says 한 판', async () => {
  const { pr, people: [a, b] } = world(2); await a.write(); await b.write(); await a.plays(b, [4, 0]); const app = b.app(); await A.loadAway(app); A.sawRows(app);
  assert.equal(mailCount(app), others(app)); let said = openBox(app); assert.doesNotMatch(said, /NEW 오늘/); assert.match(said, /하루 님이 이겼어요 되갚기/, 'no score from three goals on'); assert.doesNotMatch(said, /4 : 0/);
  page.press('away-play', { uid: a.uid }); await wait(5); const el = { dataset: {}, disabled: false, innerHTML: '', getAttribute: (k) => ({ 'data-act': 'away-play', 'data-uid': a.uid }[k] ?? null), setAttribute() {}, removeAttribute() {}, closest: () => el }; await page.root.onclick({ target: el }); await wait(30);
  assert.equal(app.went.at(-1)[0], 'live'); assert.deepEqual([app.went.at(-1)[1].from, app.went.at(-1)[1].friend.uid], ['mail', a.uid]); assert.deepEqual(awayBack('mail', a.uid), ['mail', { back: true }]); mailView.leave();
  await b.plays(a, [1, 0]); said = openBox(app); assert.match(said, /맞대결 1승 1패 한 판/); mailView.leave();
  pr.clock.t += 864e5; await a.plays(b, [1, 0]); A.resetAway(); await A.loadAway(app, { fresh: true }); assert.equal(mailCount(app), others(app) + 1); assert.match(openBox(app), /하루 님이 1 : 0으로 이겼어요 되갚기/, 'the next one is news again'); mailView.leave();
});
await test('after 되갚기 the row says how it stands between the two, stands where it stood and is not NEW; the next day too; left while ahead it is still to be answered', async () => {
  const { pr, people: [a, b, c] } = world(3); for (const p of [a, b, c]) await p.write(); await a.plays(b, [1, 0]); await c.plays(b, [2, 1]); pr.clock.t += 864e5;
  const app = b.app(), hand = async () => { const el = { dataset: {}, disabled: false, innerHTML: '', getAttribute: (k) => ({ 'data-act': 'away-play', 'data-uid': a.uid }[k] ?? null), setAttribute() {}, removeAttribute() {}, closest: () => el }; await page.root.onclick({ target: el }); await wait(5); mailView.leave(); };
  const back = () => { page.root.isConnected = true; const [view, p] = awayBack('mail', a.uid); assert.equal(view, 'mail'); mailView.render(page.root, p, app); return text(page.root.innerHTML); };
  await A.loadAway(app, { fresh: true }); let said = openBox(app); assert.match(said, /하루 NEW 어제 · .* 하루 님이 1 : 0으로 이겼어요 되갚기/); assert.match(said, /다른 사람이 도전했어요/);
  await hand(); said = back(); assert.match(said, /하루 어제 · 경기력 \d+ · 나 \d+ 하루 님이 1 : 0으로 이겼어요 되갚기/, 'left while ahead: nothing is kept, and it is not NEW'); assert.match(said, /서윤 NEW/, 'the others are as they were'); assert.ok(said.indexOf('MATCH') < said.indexOf('CHATS'), 'the section has not moved');
  await hand(); await b.plays(a, [1, 0]); said = back(); assert.match(said, /하루 오늘 · 경기력 \d+ · 나 \d+ 맞대결 1승 1패 한 판/); assert.doesNotMatch(said, /하루 님이/); assert.ok(said.indexOf('하루') < said.indexOf('서윤 NEW') && said.indexOf('MATCH') < said.indexOf('CHATS')); assert.equal(mailCount(app), others(app)); mailView.leave();
  assert.equal(A.awayRows(app).find((r) => r.uid === a.uid).text, '맞대결 1승 1패', 'the same words on the 오늘의 드래프트 screen'); assert.match(text(A.awayHTML(app)), /서윤 .*?되갚기/);
  said = openBox(app); assert.match(said, /맞대결 1승 1패 한 판/); assert.doesNotMatch(said, /NEW 어제/); assert.match(said, /서윤 어제 · 경기력 \d+ · 나 \d+ 서윤 님이 2 : 1로 이겼어요 되갚기/, 'read and not answered: as before'); mailView.leave();
  pr.clock.t += 864e5; A.resetAway(); await A.loadAway(app, { fresh: true }); assert.match(openBox(app), /하루 어제 · 경기력 \d+ · 나 \d+ 맞대결 1승 1패 한 판/); mailView.leave();
  await b.plays(a, [0, 2], { left: 40 }); assert.match(openBox(app), /맞대결 1승 2패 한 판/); mailView.leave(); await b.plays(a, [2, 2]); assert.match(openBox(app), /맞대결 1승 1무 2패 한 판/); mailView.leave();
});
await test('난이도 and 되갚기 together: lost on 쉬움, answered on 어려움, the 우편함 tells how it stands and no 난이도; the other one reads mine', async () => {
  const { people: [a, b] } = world(2); await a.write(); await b.write(); await a.plays(b, [2, 1], { level: 0 }); const app = b.app(); await A.loadAway(app, { fresh: true });
  assert.match(openBox(app), /하루 님이 쉬움에서 2 : 1로 이겼어요 되갚기/); mailView.leave(); await b.plays(a, [1, 0], { level: 2 });
  const said = openBox(app); assert.match(said, /맞대결 1승 1패 한 판/); assert.doesNotMatch(said, /쉬움에서|어려움에서/); mailView.leave();
  let v = await sees(a); assert.equal(v.rows[0].text, '하준 님이 어려움에서 1 : 0으로 이겼어요'); A.sawRows(v.app); await b.plays(a, [0, 1], { level: 0, left: 63 }); v = await sees(a); assert.equal(v.rows[0].text, '하준 님이 쉬움에서 63분에 나가서 내 팀이 이겼어요');
});
await test('read in the 우편함 and not answered, the 오늘의 드래프트 screen says 되갚기 too', async () => {
  const { people: [a, b] } = world(2); await a.write(); await b.write(); await a.plays(b, [1, 0]); const app = b.app(); await A.loadAway(app); openBox(app); mailView.leave();
  assert.match(text(A.awayHTML(app)), /맞대결 1패 되갚기/); assert.doesNotMatch(A.awayHTML(app), /is-ask|btn-primary/, 'a quiet button: it is no news'); await b.plays(a, [0, 0]); assert.match(text(A.awayHTML(app)), /맞대결 1무 1패 한 판/);
});
await test('the 우편함 with nobody, offline, with a hidden one, with an old save, and beside an older version of the game', async () => {
  const { people: [a, b, c] } = world(3); for (const p of [a, b, c]) await p.write(); let app = b.app(); await A.loadAway(app); assert.doesNotMatch(openBox(app), /MATCH/, 'nobody has played: no empty section'); mailView.leave();
  await a.plays(b, [1, 0]); hideAccount(a.uid, true); try { A.resetAway(); await A.loadAway(app, { fresh: true }); assert.equal(mailCount(app), others(app)); assert.doesNotMatch(openBox(app), /MATCH/); mailView.leave(); } finally { hideAccount(a.uid, false); }
  A.resetAway(); b.off = true; assert.doesNotMatch(openBox(app), /MATCH/); await wait(10); mailView.leave(); assert.equal(mailCount(app), others(app)); b.off = false;
  const old = JSON.parse(JSON.stringify(b.save)); delete old.away; b.save = L.migrate(old); app = b.app(); A.resetAway(); await A.loadAway(app, { fresh: true }); assert.match(openBox(app), /하루 님이 1 : 0으로/); assert.equal(mailCount(app), others(app)); mailView.leave();
  const back = JSON.parse(JSON.stringify(app.save)); delete back.away; app.save = L.migrate(back); assert.equal(mailCount(app), others(app), 'an older version in another window wrote the save without it: not told again on this page'); assert.doesNotMatch(openBox(app), /NEW 오늘/); mailView.leave();
});
await test('the 우편함 asks no more than the lobby: nothing within ten minutes, two questions after that; three rows, then all', async () => {
  const { pr, people } = world(7); for (const p of people) await p.write(); for (const p of people.slice(1, 6)) await p.plays(people[0], [0, 1]);
  const app = people[0].app(), asked = () => pr.log.filter((x) => x[0] === 'getDocs').length /* (the names of friends are read there as before) */, real = Date.now; A.resetAway(); await A.loadAway(app); let was = asked(); let said = openBox(app); await wait(10); assert.equal(asked(), was);
  assert.equal((page.root.innerHTML.match(/away-play/g) || []).length, 3); assert.match(said, /새 소식 2개 더 보기/); assert.equal(mailCount(app), others(app) + 2);
  const el = { disabled: false, getAttribute: (k) => (k === 'data-act' ? 'away-all' : null), closest: () => el }; await page.root.onclick({ target: el }); assert.equal((page.root.innerHTML.match(/away-play/g) || []).length, 5); assert.equal(mailCount(app), others(app)); mailView.leave();
  try { Date.now = () => real() + 601000; pr.clock.t += 601000; was = asked(); openBox(app); await wait(10); assert.equal(asked(), was + 2); mailView.leave(); } finally { Date.now = real; }
  // opened before the first answer: the row comes under the chats, where it moves nothing
  A.resetAway(); await people[1].plays(people[0], [1, 0]); pr.clock.t += 61000; said = openBox(app); assert.doesNotMatch(said, /MATCH/); await wait(30); said = text(page.root.innerHTML); assert.ok(said.indexOf('MATCH') > said.indexOf('CHATS'), said.slice(0, 300)); mailView.leave();
});
console.log(`${n} passed, ${bad} failed`); process.exit(bad ? 1 : 0);
