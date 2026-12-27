// The 거래소 screen (game/trade.js, game/trade.css): what a player ran into on 2026-12-26 must not come back. Read from the
// source, without a browser; tests/ui-jsdom.mjs presses the buttons.  node tests/trade-screen.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const js = readFileSync(new URL('../game/trade.js', import.meta.url), 'utf8');
const css = readFileSync(new URL('../game/trade.css', import.meta.url), 'utf8');
/** One function of trade.js, from its first line to the closing brace at the line's start. */
const fn = (name) => {
  const a = js.search(new RegExp(`^(async )?function ${name}\\(`, 'm'));
  assert.ok(a >= 0, `${name} is there`);
  return js.slice(a, js.indexOf('\n}\n', a));
};

test('자동 판매: a double tap does not sell, and the armed button names the price', () => {
  assert.match(fn('openPost'), /calmHands\(armed, 700, \{ still: true \}\)/);
  assert.match(fn('autoBtnHTML'), /한 번 더 누르면 \$\{fmt\(price\)\}에 팔려요/);
});

test('the green band is one low row: no example that looks like a sale, no description', () => {
  const band = fn('bandHTML');
  assert.doesNotMatch(band, /예:|trd-band-d|trd-kicker/);
  for (const w of ['거래소', 'chipHTML()', 'trd-album', '카드 팔기']) assert.ok(band.includes(w), w);
});

test('the star note stands only over a list with a 강화 카드 in it', () => {
  assert.match(fn('marketHTML'), /page\.some\(\(r\) => r\.kind === 'enh'\) \?[^\n]*강화 카드는 별도 함께 넘어와요/);
});

test('the picker: cards that can be sold first, the number of copies once', () => {
  assert.match(fn('sellItems'), /const order = \(a, b\) => \(Number\(b\.ok\) - Number\(a\.ok\)\)/);
  assert.doesNotMatch(js + css, /trd-pick-n\b/);
});

test('touch areas: a seller\'s name is 44 px high, the price buttons stand 8 px apart', () => {
  assert.match(css, /button\.trd-who-btn \{[^}]*min-height: 44px/);
  assert.match(css, /\.trd-quick \{[^}]*gap: 8px/);
});

test('the listing the lobby\'s 다음 line named stands on top; without one the order stays', () => {
  const rows = (first) => {
    const S = { first, pinned: new Map(), open: ['a', 'b', 'c'].map((id) => ({ id, expiresAt: Infinity })) };
    return new Function('S', 'rowOf', `${fn('marketRows')}\n} return marketRows({});`)(S, (app, o) => o.id).join('');
  };
  assert.equal(rows('c'), 'cab');
  assert.equal(rows(''), 'abc');
  assert.equal(rows('sold'), 'abc');
});

test('a low window: the picker scrolls as a whole; a narrow one: 자동 판매 has a row of its own', () => {
  const low = css.slice(css.indexOf('@media (max-height: 600px)'));
  assert.match(low, /^[^@]*\.trd-pick \{ overflow-y: auto;/m);
  assert.match(low, /\.trd-pick-main \{ flex: none; overflow: visible;/);
  assert.match(css, /#trd-auto-go \{ order: -1; flex: 1 1 100%; \}/);
});
