// node tests/build-single.test.js - tools/build-single.mjs: what the one-file build makes of an ES module (names passed
// on, folders, renamed imports), and that the hand-played match inside such a build plays exactly like its modules.
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import vm from 'node:vm';
import { bundle, idOf, transform } from '../tools/build-single.mjs';
import { computeVersion } from '../tools/stamp-version.mjs';
import * as SIM from '../game/live-sim.js';

const tests = [];
const test = (name, fn) => tests.push([name, fn]);
/** Runs the bundle of `entry` and hands back what that module exports. */
const load = (entry, dir) => { const box = { Promise, Math, Object, Error, console }; vm.runInNewContext(bundle(entry, dir, 'globalThis.out = ').js, box); return box.out; };
function folder(files) {
  const dir = mkdtempSync(join(tmpdir(), 'ldt-build-'));
  for (const [name, text] of Object.entries(files)) {
    if (name.includes('/')) mkdirSync(join(dir, name.split('/')[0]), { recursive: true });
    writeFileSync(join(dir, name), text);
  }
  return dir;
}

test('a module is known by its path from game/, wherever it is asked for', () => {
  assert.equal(idOf('./live.js', './live-sim.js'), './live-sim.js');
  assert.equal(idOf('./live.js', './view/match-view.js'), './view/match-view.js');
  assert.equal(idOf('./view/match-view.js', './figure.js'), './view/figure.js');
  assert.equal(idOf('./view/match-view.js', '../live-sim.js'), './live-sim.js');
  assert.throws(() => idOf('./view/x.js', '../../tools/x.js'), /outside game/);
});

test('imports, renamed names, names passed on and folders come out as in the modules', async () => {
  const dir = folder({
    'main.js': "import { two, three as drei } from './door.js';\nimport * as V from './view/pic.js';\nexport const sum = two + drei;\nexport const seen = V.pic();\nexport const later = () => import('./view/late.js');\n",
    'door.js': "export { two, tre as three } from './num.js'; // the door\nexport const own = 1;\n",
    'num.js': 'export const two = 2;\nexport const tre = 3;\n',
    'view/pic.js': "import { two } from '../num.js';\nimport { ink } from './ink.js';\nexport function pic() { return `${ink}${two}`; }\n",
    'view/ink.js': "export const ink = 'ink';\n",
    'view/late.js': "export const late = 'late';\n",
  });
  try {
    const m = load('./main.js', dir);
    assert.equal(m.sum, 5);
    assert.equal(m.seen, 'ink2');
    assert.equal((await m.later()).late, 'late');
    const d = load('./door.js', dir);
    assert.deepEqual(Object.keys(d).sort(), ['own', 'three', 'two']);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('what the build cannot carry stops it, instead of a page that breaks later', () => {
  assert.throws(() => transform('./x.js', "import x from './y.js';"), /unsupported import/);
  assert.throws(() => transform('./x.js', "import {\n  a } from './y.js';"), /unsupported import/);
  assert.throws(() => transform('./x.js', 'export { a };'), /unsupported export/);
  assert.throws(() => transform('./x.js', 'export let a = 1;'), /live binding/);
});

test('the stamp follows the code in the folders of game/, not the songs and sounds in them', () => {
  const dir = folder({ 'app.js': 'x', 'view/a.js': '1', 'music/song.mp3': 'la', 'sfx/kick.wav': 'k', 'version.js': 'v', 'version.json': '{}' });
  try {
    const a = computeVersion(dir);
    assert.deepEqual(a.files, ['app.js', 'version.js', 'view/a.js']);
    writeFileSync(join(dir, 'music/song.mp3'), 'lala');
    assert.equal(computeVersion(dir).v, a.v);
    writeFileSync(join(dir, 'view/a.js'), '2');
    assert.notEqual(computeVersion(dir).v, a.v);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('the hand-played match inside the one file plays exactly like its modules', () => {
  const B = load('./live-sim.js');
  assert.deepEqual(Object.keys(B).sort(), Object.keys(SIM).sort());
  const players = ['GK', 'DF', 'DF', 'MF', 'MF', 'FW', 'FW'].map((pos, i) => ({ id: `p${i}`, person: '', name: `P${i}`, pos, ovr: 80 + i }));
  const run = (M) => {
    const t = (n) => M.liveTeam({ name: n, formation: '2-2-2', players });
    const st = M.createMatch([t('A'), t('B')], { seed: 7, ai: [true, true], seconds: 20 });
    for (let k = 0; k < 900 && st.phase !== 'over'; k++) M.step(st, [{}, {}]);
    return JSON.stringify([st, M.snapOf(st)]);
  };
  assert.equal(run(B), run(SIM));
});

let failed = 0;
for (const [name, fn] of tests) {
  try { await fn(); console.log(`ok   ${name}`); } catch (err) { failed += 1; console.log(`FAIL ${name}`); console.log(err && err.stack ? err.stack.split('\n').slice(0, 12).join('\n') : err); }
}
console.log(`\nbuild-single.test.js: ${tests.length - failed}/${tests.length} tests passed`);
if (failed) process.exitCode = 1;
