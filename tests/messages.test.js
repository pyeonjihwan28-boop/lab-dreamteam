// messages.test.js - the messages of the tickets and of the 한 판 come at the same moment (the first screen of a day): where each of them stands.
// What they cover on a real screen was measured in a browser (SPEC.md, 티켓); here the rules that keep them apart.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const css = (f) => readFileSync(new URL(`../game/${f}.css`, import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

test('오늘의 티켓 stands at the top, the other messages at the bottom; where all are at the top it takes its turn', () => {
  assert.match(css('base'), /\.toast\.is-tickets \{ position: fixed; top: /);
  assert.match(css('base'), /\.toasts \{[^}]*bottom: 16px/);
  assert.match(css('day'), /body\[data-view="day"\] \.toasts \{ inset: 3px 0 auto 0; \}/);
  assert.match(css('base'), /body\[data-view="day"\] \.toast\.is-tickets \{ position: static; translate: none; \}/);
  assert.match(css('live'), /body:has\(#lv-how:not\(\[hidden\]\)\) \.toasts \{ top: 56px; bottom: auto; \}\s*body:has\(#lv-how:not\(\[hidden\]\)\) \.toast\.is-tickets \{ position: static; translate: none; \}/);
});
test('two messages of tickets have one place: the newer one is seen', () => {
  assert.match(css('base'), /\.toast\.is-tickets:has\(~ \.is-tickets\) \{ visibility: hidden; \}/);
});
test('on the shortest phones a line of a message stands under 플레이', () => {
  assert.match(css('lobby'), /max-height: 599px\) \{ body\[data-view="lobby"\] \.toasts \{ bottom: 8px; \} \}/);
});
