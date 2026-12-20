// node tests/update.test.js - 자동 새로 고침: game/update.js against a stand-in page and server, and the stamp of
// game/ (tools/stamp-version.mjs) being current.
import assert from 'node:assert/strict';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import * as U from '../game/update.js';
import { VERSION } from '../game/version.js';
import { computeVersion, stampText } from '../tools/stamp-version.mjs';

const tests = [];
const test = (name, fn) => tests.push([name, fn]);
const GAME = join(dirname(fileURLToPath(import.meta.url)), '..', 'game');

/** A page (window stand-in) and a server holding version.json. */
function world({ protocol = 'https:', claude = undefined, server = { v: 'aaaaaaaaaaaa', files: ['app.js', 'logic.js', 'version.js'] }, session = true } = {}) {
  const store = new Map();
  const log = [];
  const listeners = {};
  const w = {
    reloads: 0,
    server,
    log,
    location: { protocol },
    claude,
    document: { visibilityState: 'visible', addEventListener: (t, fn) => { listeners[t] = fn; }, removeEventListener: (t) => { delete listeners[t]; } },
    listeners,
  };
  if (session) w.sessionStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => { store.set(k, String(v)); } };
  else Object.defineProperty(w, 'sessionStorage', { get() { throw new Error('denied'); } });
  const fetchFn = async (url, opts = {}) => {
    log.push([url.replace(/\?t=\d+$/, ''), opts.cache]);
    if (url.startsWith('version.json')) {
      if (w.server === null) return { ok: false, json: async () => ({}) };
      if (w.server === 'html') return { ok: true, json: async () => { throw new SyntaxError('not json'); } };
      return { ok: true, json: async () => w.server };
    }
    if (url === 'gone.js') throw new Error('network');
    return { ok: true };
  };
  return { w, fetchFn, store };
}
const start = (x, extra = {}) => U.startUpdates({ win: x.w, fetchFn: x.fetchFn, version: 'aaaaaaaaaaaa', reload: () => { x.w.reloads += 1; }, ...extra });

test('only a web page without the claude.ai platform looks for updates', () => {
  assert.equal(U.shouldCheck({ location: { protocol: 'https:' } }), true);
  assert.equal(U.shouldCheck({ location: { protocol: 'http:' } }), true);
  assert.equal(U.shouldCheck({ location: { protocol: 'file:' } }), false, 'the one-file build opened from a folder');
  assert.equal(U.shouldCheck({ location: { protocol: 'https:' }, claude: { use: async () => null } }), false, 'claude.ai serves the page fresh');
  assert.equal(U.shouldCheck({ location: { protocol: 'https:' }, claude: { use: async () => null, firebase: true } }), true, 'the Firebase stand-in is still the GitHub page');
  assert.equal(U.shouldCheck(null), false);
});

test('the same version: nothing happens; version.json is never taken from the browser\'s memory', async () => {
  const x = world();
  const u = start(x);
  assert.equal(await u.check({ boot: true }), 'same');
  assert.deepEqual(x.w.log, [['version.json', 'no-store']]);
  assert.equal(x.w.reloads, 0);
  u.stop();
});

test('a newer version at the start: every file is fetched fresh, then one reload', async () => {
  const x = world({ server: { v: 'bbbbbbbbbbbb', files: ['app.js', 'logic.js', 'version.js', '../evil.js', 'https://x/y.js', 7] } });
  const said = [];
  const u = start(x, { onNotice: (t) => said.push(t), canReload: () => false });
  assert.equal(await u.check({ boot: true }), 'reload', 'at the start the player is not in the middle of anything');
  assert.deepEqual(x.w.log.slice(1), [['./', 'reload'], ['app.js', 'reload'], ['logic.js', 'reload'], ['version.js', 'reload']], 'only plain file names of the game');
  assert.equal(x.w.reloads, 1);
  assert.deepEqual(said, ['새 버전으로 바꾸는 중이에요']);
  assert.equal(x.store.get(U.UPDATE_KEY), 'bbbbbbbbbbbb');
  u.stop();
  // the reloaded tab still runs the old files (the refresh did not take): told once, never a loop
  const said2 = [];
  const u2 = start(x, { onNotice: (t) => said2.push(t) });
  assert.equal(await u2.check({ boot: true }), 'tried');
  assert.equal(await u2.check(), 'tried');
  assert.equal(x.w.reloads, 1);
  assert.deepEqual(said2, ['새 버전이 있어요. Ctrl+Shift+R로 새로 고쳐 주세요.']);
  u2.stop();
});

test('a newer version later: it waits while the player is busy and reloads from the lobby', async () => {
  const x = world({ server: { v: 'cccccccccccc', files: ['app.js'] } });
  let free = false;
  const u = start(x, { canReload: () => free });
  assert.equal(await u.check(), 'wait');
  assert.equal(x.w.reloads, 0);
  assert.equal(x.store.has(U.UPDATE_KEY), false, 'waiting is not an attempt');
  free = true;
  assert.equal(await u.check(), 'reload');
  assert.equal(x.w.reloads, 1);
  u.stop();
  assert.equal(await u.check(), 'off', 'stopped');
});

test('no stamp on the server, a page that is not JSON, a file that fails, no session storage: the game stays as it is', async () => {
  for (const server of [null, 'html', { v: 'not a version' }, { files: ['a.js'] }]) {
    const x = world({ server });
    const u = start(x);
    assert.equal(await u.check({ boot: true }), 'none');
    assert.equal(x.w.reloads, 0);
    u.stop();
  }
  const y = world({ server: { v: 'dddddddddddd', files: ['app.js', 'gone.js'] } });
  const uy = start(y);
  assert.equal(await uy.check({ boot: true }), 'reload', 'one file failing does not stop the update');
  uy.stop();
  const z = world({ server: { v: 'eeeeeeeeeeee', files: ['app.js'] }, session: false });
  const uz = start(z);
  assert.equal(await uz.check({ boot: true }), 'none', 'without a way to remember the attempt it never reloads by itself');
  assert.equal(z.w.reloads, 0);
  uz.stop();
  const f = world({ protocol: 'file:' });
  const uf = start(f);
  assert.equal(await uf.check({ boot: true }), 'off');
  assert.deepEqual(f.w.log, []);
  uf.stop();
});

test('coming back to the tab asks again', async () => {
  const x = world();
  const u = start(x);
  x.w.listeners.visibilitychange();
  await new Promise((r) => setTimeout(r, 5));
  assert.deepEqual(x.w.log, [['version.json', 'no-store']]);
  u.stop();
  assert.equal(x.w.listeners.visibilitychange, undefined);
});

test('the stamp of game/ is current (run node tools/stamp-version.mjs after the last change)', () => {
  const info = computeVersion(GAME);
  const { js, json } = stampText(info);
  assert.equal(VERSION, info.v, 'game/version.js');
  assert.equal(readFileSync(join(GAME, 'version.js'), 'utf8'), js);
  assert.equal(readFileSync(join(GAME, 'version.json'), 'utf8'), json);
  assert.ok(info.files.includes('version.js') && info.files.includes('app.js') && info.files.includes('index.html') && !info.files.includes('version.json'));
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
console.log(`\nupdate.test.js: ${tests.length - failed}/${tests.length} tests passed`);
if (failed) process.exitCode = 1;
