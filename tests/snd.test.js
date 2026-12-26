// The sound of the game (snd/): the four volumes and their place in the save, the table of sounds against the files, what is
// played how loud, the crowd's rise and fall, the songs' fader. No loudspeaker here: a stand-in mixer writes down what it is given.
// node tests/snd.test.js
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as L from '../game/logic.js';
import { BANK } from '../game/snd/bank.js';
import { ANSWERS, createCrowd } from '../game/snd/crowd.js';
import { DESK } from '../game/snd/desk.js';
import { createMatchSound } from '../game/snd/match-sound.js';
import { unmade } from '../game/snd/mixer.js';
import { createDeck } from '../game/snd/music.js';
import { MADE, NAMES, along, createSounds } from '../game/snd/sounds.js';
import { createSynth } from '../game/snd/synth.js';
import { VOLUMES, VOLUME_MID, cleanVolume, gainOf, volumesHTML } from '../game/snd/volumes.js';
import { VENUES } from '../game/view/venues.js';
import { bundle } from '../tools/build-single.mjs';

const GAME = join(dirname(fileURLToPath(import.meta.url)), '..', 'game');
const tests = [];
const test = (name, fn) => tests.push([name, fn]);
const dB = (k) => 20 * Math.log10(k);

/** A page whose clock is moved by hand, and a mixer that only writes down what it is told to play. */
function studio() {
  let ms = 0, id = 0;
  const jobs = new Map(), voices = [];
  const win = {
    performance: { now: () => ms },
    setInterval: (f, d) => { id += 1; jobs.set(id, { f, d, at: ms + d }); return id; }, clearInterval: (k) => jobs.delete(k),
    setTimeout: (f, d) => { id += 1; jobs.set(id, { f, d: 0, at: ms + (d || 0) }); return id; }, clearTimeout: (k) => jobs.delete(k),
    fetch: (file) => Promise.resolve({ ok: true, arrayBuffer: () => Promise.resolve({ file }) }),
  };
  const param = (v) => ({ value: v, to: v, setTargetAtTime(x) { this.to = x; }, setValueAtTime(x) { this.to = x; }, linearRampToValueAtTime(x) { this.to = x; }, cancelScheduledValues() {} });
  const node = () => ({ gain: param(1), frequency: param(1000), Q: param(1), connect() {}, disconnect() {} });
  const mixer = {
    ctx: { sampleRate: 1000, createGain: node, createBiquadFilter: node, decodeAudioData: (raw, ok) => { ok({ sampleRate: 1000, getChannelData: () => { const d = new Float32Array(400); d[52] = 1; return d; } }); } },
    live: () => true, time: () => ms / 1000, bus: () => node(), dip() {}, hushed: 0, hush() { this.hushed += 1; },
    start(o) { voices.push({ ...o, now: ms / 1000 }); return {}; },
  };
  const run = (s) => { const end = ms + s * 1000; for (;;) { let next = null; for (const [k, j] of jobs) if (j.at <= end && (!next || j.at < next[1].at)) next = [k, j]; if (!next) break; ms = Math.max(ms, next[1].at); if (next[1].d) next[1].at += next[1].d; else jobs.delete(next[0]); next[1].f(); } ms = end; };
  return { win, mixer, voices, run };
}
async function loaded() {
  const s = studio(), sounds = createSounds(s.win, s.mixer);
  for (const part of Object.keys(BANK)) assert.equal(await sounds.warm(part), true);
  return { ...s, sounds };
}

test('a volume is a whole number from 0 to 100, 50 is the game as it is meant, 0 is silence', () => {
  assert.deepEqual([gainOf(0), gainOf(VOLUME_MID), gainOf(100)], [0, 1, 2]);
  for (let v = 5; v <= 100; v += 5) assert.ok(gainOf(v) > gainOf(v - 5), `${v}`);
  assert.deepEqual([undefined, null, 'loud', NaN, -3, 140, 33.4].map(cleanVolume), [50, 50, 50, 50, 0, 100, 33]);
  const html = volumesHTML(() => 35, { id: 'x' });
  for (const { key, label } of VOLUMES) assert.ok(html.includes(`id="x-vol-${key}"`) && html.includes(label), key);
  assert.equal((html.match(/type="range"[^>]*min="0" max="100" step="5" value="35"/g) || []).length, 4);
});

test('the volumes in the save: kept, only where they are not the usual ones; old saves and nonsense give the usual ones', () => {
  const s = L.newSave(1);
  assert.equal('vol' in s.settings, false);
  for (const { key } of VOLUMES) assert.equal(L.settingVolume(s, key), 50);
  assert.equal(L.setSetting(s, 'vol', { crowd: 20 }), true);
  assert.equal(L.setSetting(s, 'vol', { ui: 0 }), true);
  const back = L.migrate(JSON.parse(JSON.stringify(s)));
  assert.deepEqual(back.settings.vol, { crowd: 20, ui: 0 });
  assert.deepEqual(VOLUMES.map(({ key }) => L.settingVolume(back, key)), [50, 20, 50, 0]);
  for (const v of [{ crowd: 101 }, { crowd: '20' }, { voice: 20 }, {}, 20, null]) assert.equal(L.setSetting(s, 'vol', v), false, JSON.stringify(v));
  const old = JSON.parse(JSON.stringify(L.newSave(1)));
  old.settings.vol = { crowd: 900, match: 10, x: 4 };
  assert.deepEqual(L.migrate(old).settings.vol, { match: 10 });
  L.setSetting(s, 'vol', { crowd: 50, ui: 50 });
  assert.equal('vol' in s.settings, false);
});

test('the files: small, all there, every sound inside its file and none over another', () => {
  let bytes = 0;
  for (const [part, { file, items }] of Object.entries(BANK)) {
    const size = statSync(join(GAME, file)).size, all = Object.entries(items).flatMap(([k, l]) => l.map((x) => [k, ...x])).sort((a, b) => a[1] - b[1]);
    bytes += size;
    all.forEach(([k, at, len, lu], i) => {
      assert.ok(at > 0 && len > 0.02 && lu < 0 && lu > -45, `${part}/${k}`);
      if (i) assert.ok(at >= all[i - 1][1] + all[i - 1][2], `${part}/${k} lies over ${all[i - 1][0]}`);
    });
  }
  assert.ok(bytes < 1.5e6, `${bytes} bytes`);
  // what a match plays again and again has at least four recordings, a long ball and the post three, an answer of the crowd two
  assert.ok(BANK.pitch.items.long.length >= 3 && BANK.pitch.items.post.length >= 3);
  for (const k of ['pass', 'shot', 'touch', 'bounce', 'step', 'stepHard', 'stepDirt', 'tackle', 'clash', 'net', 'parry', 'catch']) assert.ok(BANK.pitch.items[k].length >= 4, `${k}: ${BANK.pitch.items[k].length}`);
  for (const k of ['roar', 'ooh', 'groan', 'gasp', 'cheerFew', 'oohFew', 'groanFew']) assert.ok(BANK.crowd.items[k].length >= 2, k);
});

test('every name the game asks for is known, and every sound finds its recordings on every ground', async () => {
  const names = new Set([...NAMES, ...Object.keys(ANSWERS)]);
  for (const f of [...readdirSync(GAME), ...readdirSync(join(GAME, 'view')).map((x) => `view/${x}`)].filter((x) => x.endsWith('.js'))) {
    for (const m of readFileSync(join(GAME, f), 'utf8').matchAll(/\bsfx\((?:app, |h\.app, )?'(\w+)'/g)) assert.ok(names.has(m[1]), `${f}: ${m[1]}`);
  }
  const { sounds, voices, run } = await loaded();
  for (const key of Object.keys(VENUES)) {
    sounds.ground(key);
    for (const name of NAMES) for (const power of [0, 0.5, 1]) {
      if (MADE.includes(name)) continue;
      run(3);
      const n = voices.length;
      assert.equal(sounds.play(name, { power }), true);
      assert.ok(voices.length > n, `${name} on ${key} is silent`);
      for (const v of voices.slice(n)) assert.ok(v.gain > 0 && v.gain < 4 && ['match', 'ui'].includes(v.bus), `${name} ${v.gain} ${v.bus}`);
    }
  }
  // the entrance of a player has no recordings: each of its names is a voice of its own
  const own = createSynth({}).names;
  for (const name of MADE) assert.ok(NAMES.includes(name) && own.includes(name) && !Object.values(BANK).some((b) => b.items[name]), name);
});

test('the same take never twice in a row, and never quite the same pitch and level', async () => {
  const { sounds, voices, run } = await loaded();
  for (const name of ['pass', 'shot', 'touch', 'step', 'click']) {
    voices.length = 0;
    for (let i = 0; i < 40; i++) { run(0.5); sounds.play(name, { power: 0.5 }); }
    for (let i = 1; i < voices.length; i++) assert.ok(voices[i].from !== voices[i - 1].from, `${name} ${i}`);
    assert.ok(new Set(voices.map((v) => v.rate.toFixed(4))).size > 30, name);
  }
});

test('the harder the louder and the brighter: a full shot over a weak one over a pass', async () => {
  const { sounds, voices, run } = await loaded();
  const level = (name, power) => { let sum = 0; for (let i = 0; i < 60; i++) { run(0.5); voices.length = 0; sounds.play(name, { power }); const v = voices[0], k = Object.values(BANK.pitch.items).flat().find((x) => Math.abs(0.05 + x[0] - v.from) < 0.004); sum += dB(v.gain) + k[2]; } return sum / 60; };
  const pass = level('pass', 0.2), weak = level('shot', 0.59), full = level('shot', 0.76);
  assert.ok(full - weak > 2.5 && weak - pass > 2.5, `${pass.toFixed(1)} ${weak.toFixed(1)} ${full.toFixed(1)}`);
  for (const name of ['pass', 'shot', 'long', 'header', 'touch', 'bounce', 'clash', 'post', 'net', 'parry', 'catch', 'board', 'step']) assert.ok(level(name, 0.8) > level(name, 0.2) + 1.5, name);
  voices.length = 0; run(1); sounds.play('pass', { power: 0.3 }); run(1); sounds.play('pass', { power: 0.6 });
  assert.ok(voices[1].low > voices[0].low * 1.8);
});

test('the match: a replay is told softer and without whistle or crowd; what happened while nobody looked is not told in one breath', () => {
  const said = [], was = DESK.now;
  DESK.now = { play: (name, o = {}) => said.push([name, o]), scene() {}, over() {}, dip() {}, whistled() {} };
  try {
    const m = createMatchSound({ sfx: () => {}, me: 0 }), ev = (n, name, o = {}) => ({ n, tick: n, name, actor: 2, other: -1, x: 80, y: 50, z: 0, power: 0.7, extra: 0, ...o });
    const names = (e) => { said.length = 0; m.event(e); return said.map((x) => x[0]); };
    assert.deepEqual(names(ev(1, 'shot')), ['shot', 'crowdShot']);
    assert.deepEqual(names(ev(2, 'goal')), ['crowdGoal', 'whistleGoal']);
    assert.deepEqual(names(ev(3, 'net')), ['net']);
    assert.deepEqual(names(ev(1, 'shot')), ['shot'], 'again');
    assert.ok(said[0][1].lift < -2);
    assert.deepEqual(names(ev(2, 'goal')), []);
    assert.deepEqual(names(ev(4, 'goal', { actor: 9, extra: 1 })), ['crowdAgainst', 'whistleGoal']);
    assert.deepEqual(names(ev(5, 'miss', { extra: 5 })), ['whiz', 'crowdNear']);
    assert.deepEqual(names(ev(6, 'miss', { extra: 80 })), ['crowdWide']);
    assert.deepEqual(names(ev(7, 'parry', { extra: 0 })), ['parry'], 'a ball that was no shot: the ground says nothing');
    m.stop();
  } finally { DESK.now = was; }
});

test('the ground: quiet while nothing happens, up with the danger, far up for a goal, silent after one against, empty at last', async () => {
  const { win, mixer, sounds, run, voices } = await loaded(), crowd = createCrowd(win, mixer, sounds);
  let time = 0;
  const play = (s, danger, more = {}) => { for (let i = 0; i < s * 20; i++) { time += 0.05; crowd.scene({ phase: 'play', danger, score: [0, 0], left: 100, time, ...more }); run(0.05); } return crowd.state().heat; };
  crowd.begin({ crowd: 1 });
  const calm = play(8, 0), near = play(6, 0.9), after = play(12, 0);
  assert.ok(calm < 0.05 && near > 0.55 && after < 0.12, `${calm.toFixed(2)} ${near.toFixed(2)} ${after.toFixed(2)}`);
  assert.ok(play(6, 0, { left: 20 }) > calm + 0.1, 'the last half minute of a close match is not calm');
  play(6, 0);
  voices.length = 0; crowd.say('goal', {});
  const first = play(1, 0), second = play(5, 0);
  assert.ok(voices.filter((v) => v.bus === 'crowd').length >= 4 && first > 0.55 && second > 0.3, `${first.toFixed(2)} ${second.toFixed(2)}`);
  crowd.say('against', {});
  assert.ok(crowd.state().hush > 10 && play(2, 0) < 0.3);
  crowd.leave(); run(20);
  assert.equal(crowd.state().on, false, 'nothing runs on when the ground is empty');
  voices.length = 0; run(10);
  assert.equal(voices.length, 0);
});

test('a small answer does not talk over a big one, and the same one not twice in a breath', async () => {
  const { win, mixer, sounds, voices, run } = await loaded(), crowd = createCrowd(win, mixer, sounds);
  crowd.begin({ crowd: 1 }); run(0.1);
  crowd.say('goal', {}); voices.length = 0;
  crowd.say('shot', { power: 1 }); crowd.say('save', {});
  assert.equal(voices.filter((v) => v.bus === 'crowd').length, 0);
  run(3); voices.length = 0;
  crowd.say('near', { near: 1 }); const n = voices.length; crowd.say('near', { near: 1 });
  assert.ok(n > 0 && voices.length === n);
  crowd.cut();
});

test('the very first answer waits for its recordings, unless the screen has gone meanwhile', async () => {
  const s = studio(), sounds = createSounds(s.win, s.mixer), crowd = createCrowd(s.win, s.mixer, sounds), wait = () => new Promise((r) => { setTimeout(r, 5); });
  crowd.say('goal', {}); assert.equal(s.voices.length, 0);
  await wait();
  assert.ok(s.voices.length > 1);
  const b = studio(), late = createCrowd(b.win, b.mixer, createSounds(b.win, b.mixer));
  late.say('goal', {}); late.cut(); await wait();
  assert.equal(b.voices.length, 0);
});

test('no loop to be heard: the murmur is laid from pieces that begin somewhere else each time', async () => {
  const { win, mixer, sounds, voices, run } = await loaded(), crowd = createCrowd(win, mixer, sounds);
  crowd.begin({ crowd: 1 });
  for (let i = 0; i < 1200; i++) { crowd.scene({ phase: 'play', danger: 0, score: [0, 0], left: 100, time: i / 20 }); run(0.05); }
  const calm = voices.filter((v) => v.bus === 'bed' && v.pan < 0 && Math.abs(v.from - 0.05 - BANK.crowd.items.calm[0][0]) < BANK.crowd.items.calm[0][1]).sort((a, b) => a.at - b.at);
  assert.ok(calm.length > 10, `${calm.length} pieces in a minute`);
  for (let i = 1; i < calm.length; i++) assert.ok(calm[i].at < calm[i - 1].at + calm[i - 1].dur / calm[i - 1].rate - 1, 'no hole between two pieces');
  assert.ok(new Set(calm.map((v) => v.from.toFixed(2))).size > calm.length * 0.8 && new Set(calm.map((v) => (v.dur / v.rate).toFixed(1))).size > calm.length * 0.4);
  crowd.cut();
});

test('the songs: they fade out before they stop, step back for a match and come back, and stand where the owner put them', async () => {
  const s = studio(), els = [];
  s.win.Audio = class { constructor() { this.volume = 1; this.paused = true; this.currentTime = 0; els.push(this); } addEventListener() {} play() { this.paused = false; return Promise.resolve(); } pause() { this.paused = true; } };
  const deck = createDeck(s.win), el = new deck.win.Audio(), real = els[0];
  el.volume = 0.26; el.src = 'a.mp3'; el.play(); s.run(2);
  assert.ok(Math.abs(real.volume - 0.26) < 0.002, `${real.volume}`);
  deck.back(0.4, 1); s.run(4);
  assert.ok(Math.abs(real.volume - 0.26 * 0.4) < 0.003, `${real.volume}`);
  deck.back(1, 1); s.run(4); deck.volume(gainOf(0)); s.run(0.1);
  assert.equal(real.volume, 0);
  deck.volume(1); s.run(0.1);
  el.pause(); s.run(0.05);
  assert.equal(real.paused, false, 'still on its way out'); assert.equal(el.paused, true);
  s.run(1);
  assert.equal(real.paused, true); assert.ok(real.volume < 0.01);
});

test('small helpers: a line through points, and what a browser adds on top of its compressor', () => {
  assert.deepEqual([along([[0, 0], [1, 10]], -1), along([[0, 0], [1, 10]], 0.5), along([[0, 0], [1, 10]], 3)], [0, 5, 10]);
  assert.ok(unmade() < 1 && unmade() > 0.3, `${unmade()}`);
});

test('the one-file version carries the three files, each once', () => {
  const { js } = bundle('./snd/bank.js');
  for (const { file } of Object.values(BANK)) {
    const b64 = readFileSync(join(GAME, file)).toString('base64');
    assert.equal(js.split(b64).length, 2, file);
    assert.ok(!js.includes(`'${file}'`));
  }
});

let failed = 0;
for (const [name, fn] of tests) {
  try { await fn(); console.log(`ok   ${name}`); } catch (err) { failed += 1; console.log(`FAIL ${name}`); console.log(err && err.stack ? err.stack.split('\n').slice(0, 8).join('\n') : err); }
}
console.log(`\nsnd.test.js: ${tests.length - failed}/${tests.length} tests passed`);
if (failed) process.exitCode = 1;
