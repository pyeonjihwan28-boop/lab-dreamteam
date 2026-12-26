// node tests/avatar.test.js - the round picture of an account (avatar.js): the head of its player where the profile is known, the first
// letter of the name until then, and each unknown profile asked for once.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as D from '../game/data.js';
import * as L from '../game/logic.js';

// a page that can draw: a brush that takes every call, and pictures told apart by their size
const brush = new Proxy({}, { get: (t, k) => (k in t ? t[k] : () => brush), set: (t, k, v) => { t[k] = v; return true; } });
globalThis.Path2D = class { constructor() { return new Proxy(this, { get: () => () => {} }); } };
globalThis.document = { createElement: () => ({ getContext: () => brush, toDataURL: () => 'data:image/png;base64,HEAD' }) };
let seen = null;   // what the page tells when something was added to it
globalThis.MutationObserver = class { constructor(f) { seen = f; } observe() {} };
const { avatarHTML, accountHTML, myHTML, watchFaces } = await import('../game/avatar.js');
const { faceURL } = await import('../game/faces.js');

const tests = [], test = (name, fn) => tests.push([name, fn]);
const db = D.buildDB(), save = L.migrate(JSON.parse(fs.readFileSync(new URL('./saves/late.json', import.meta.url), 'utf8')));
const card = Object.keys(db.byId)[0], HEAD = '<img src="data:image/png;base64,HEAD"', PIC = (id) => (faceURL(db.byId[id].person, 'small') ? `<img src="${faceURL(db.byId[id].person, 'small')}"` : HEAD);

test('the badge: a head, else the first letter, else "?"; a name is never markup', () => {
  assert.ok(avatarHTML('가람', { face: db.byId[card] }).includes(PIC(card)));
  assert.ok(avatarHTML('가람', { face: { ...db.byId[card], person: 'ZZ9' } }).includes(HEAD), 'without a 3D face: the drawn head');
  assert.match(avatarHTML('가람', { size: 'lg', friend: true }), /^<span class="so-av so-av--lg is-friend" aria-hidden="true">가<\/span>$/);
  assert.match(avatarHTML(''), />\?</);
  assert.match(avatarHTML('<b>'), />&lt;</);
  assert.match(avatarHTML('가', { uid: '"x' }), / data-av="&quot;x"/);
  assert.ok(!avatarHTML('가', { uid: 'u', face: db.byId[card] }).includes('data-av'), 'nothing left to look for');
});

test('before the page is looked after nobody is known', () => assert.match(accountHTML('u1', '나래'), /data-av="u1".*>나</));

test('accounts: known ones at once, the others when their profiles have come, each asked for once', async () => {
  const known = new Map([['me', null], ['u1', { face: card }], ['u2', { face: '' }]]), asked = [];
  const shared = { u3: { face: card }, u4: null };
  const app = { save, db, profiles: { mine: () => 'me', peek: (u) => known.get(u), getMany: async (us) => { asked.push(us); for (const u of us) if (u in shared) known.set(u, shared[u]); } } };
  // the badges on the page, as watchFaces finds them
  const els = ['u2', 'u3', 'u4', 'u5'].map((uid) => ({ uid, innerHTML: uid, cls: new Set(), classList: { add(c) { els.find((e) => e.uid === uid).cls.add(c); } }, getAttribute: () => uid, removeAttribute() { this.done = true; } }));
  const doc = { body: {}, visibilityState: 'visible', querySelectorAll: () => els.filter((e) => !e.done) };
  watchFaces(app, doc);
  assert.ok(accountHTML('me', '나').includes(PIC(L.faceCard(save).id)) && myHTML(app).includes(PIC(L.faceCard(save).id)) && accountHTML('u1', '나래').includes(PIC(card)));
  assert.match(accountHTML('u2', '다온'), />다</, 'an account without a player keeps its letter');
  const look = async () => { seen([{ addedNodes: [1] }]); seen([{ addedNodes: [1] }]); await new Promise((f) => { setTimeout(f, 60); }); };
  await look();
  assert.deepEqual(asked, [['u3', 'u4', 'u5']]);
  assert.ok(els[1].innerHTML.includes(PIC(card)) && els[1].cls.has('is-face'));
  assert.deepEqual(els.map((e) => !!e.done), [true, true, true, false], 'the one that could not be read stays open');
  assert.deepEqual([els[0].innerHTML, els[2].innerHTML], ['u2', 'u4'], 'letters stay');
  await look();
  assert.equal(asked.length, 1, 'and is not asked for again at once');
  doc.visibilityState = 'hidden'; els[3].uid = 'u5';
  app.profiles.getMany = async () => { throw new Error('offline'); };
  await look();
});

let failed = 0;
for (const [name, fn] of tests) { try { await fn(); console.log(`ok   ${name}`); } catch (err) { failed += 1; console.error(`FAIL ${name}\n`, err); } }
console.log(`\navatar.test.js: ${tests.length - failed}/${tests.length} tests passed`);
process.exitCode = failed ? 1 : 0;
