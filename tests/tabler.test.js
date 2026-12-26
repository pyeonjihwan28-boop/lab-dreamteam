// tabler.test.js - the pack's 24 Tabler icons (game/tabler.js): every one draws, a wrong name draws nothing.
// Run: node tests/tabler.test.js
import assert from 'node:assert/strict';
import { TABLER_NAMES, tabler } from '../game/tabler.js';

assert.equal(TABLER_NAMES.length, 24);
for (const n of TABLER_NAMES) {
  const s = tabler(n, 18);
  assert.match(s, /^<svg class="tb tb-[a-z0-9-]+" viewBox="0 0 24 24" width="18" height="18"/, n);
  assert.ok(/<path d="[MmLlHhVvCcSsQqTtAaZz0-9 .,-]+"\/>/.test(s), `${n}: a path`);
  assert.ok(!/<script|href|on[a-z]+=|style=/i.test(s), `${n}: nothing but the drawing`);
}
for (const n of ['player-pause', 'player-play', 'device-gamepad-2', 'stopwatch', 'rotate-clockwise', 'run', 'shoe', 'ball-football', 'trophy', 'tournament']) assert.ok(TABLER_NAMES.includes(n), `${n} is used by the game`);
assert.equal(tabler('nope'), '');
assert.equal(tabler('__proto__'), '');
assert.match(tabler('trophy', 9999), /width="96"/);
assert.match(tabler('trophy', 20, 'x" onload="1'), /class="tb tb-trophy"/);
console.log('tabler.test.js: 4/4 tests passed');
