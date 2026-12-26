// The players on the cards (card-men.js): every picture that is named is there and no other, all 84 cards have one, and a card without one is drawn as before. node tests/card-men.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, statSync } from 'node:fs';
import { MEN } from '../game/card-men-list.js';
import { MAN_BOX, manURL } from '../game/card-men.js';
import { poseSVG } from '../game/art.js';
import { cardHTML, miniCardHTML } from '../game/components.js';
import { buildDB } from '../game/data.js';

const at = (p) => new URL(`../game/${p}`, import.meta.url);
const cards = buildDB().cards;

test('the players who agreed, two pictures each, all there, none left over, light', () => {
  const named = [];
  for (const [id, e] of Object.entries(MEN)) for (const [k, tag] of [['big', 'b'], ['small', 's']]) {
    assert.match(e[k], new RegExp(`^men/${id}-${tag}-[0-9a-f]{6}\\.webp$`));
    assert.ok(existsSync(at(e[k])), e[k]);
    assert.ok(statSync(at(e[k])).size < (k === 'big' ? 110e3 : 25e3), `${e[k]} is heavy`);
    named.push(e[k].slice(4));
  }
  assert.deepEqual(existsSync(at('men')) ? readdirSync(at('men')).sort() : [], named.sort());
});

test('every card of a player with a picture shows him, the figure stays at the right, texts as before', () => {
  assert.equal(cards.length, 84);
  for (const c of cards) {
    const u = manURL(c, 'big');
    assert.equal(!!u, c.person in MEN, c.id);
    if (!u) { assert.ok(!cardHTML(c, { size: 'lg' }).includes('class="man"'), c.id); continue; }
    const h = cardHTML(c, { size: 'lg' });
    assert.ok(h.includes(`href="${u}"`), c.id);
    assert.equal((h.match(/class="man"/g) || []).length, 1);
    assert.match(h, /class="man-fig" transform="(matrix\(-1 0 0 1 100 0\) )?translate\(3/);
    assert.ok(h.includes(c.name) && h.includes(`>${c.ovr}<`));
    assert.ok(cardHTML(c, { size: 'sm' }).includes(manURL(c, 'small')));
    const m = miniCardHTML(c);
    assert.ok(m.includes(manURL(c, 'small')) && m.includes('class="man-fig" display="none"'));
  }
  assert.ok(MAN_BOX.x + MAN_BOX.w < 80);
});

test('not owned, face down or without a picture: no player', () => {
  assert.ok(!cardHTML(cards[0], { owned: false }).includes('class="man"'));
  assert.ok(!cardHTML(null, { back: true }).includes('class="man"'));
  const plain = poseSVG(cards[0]);
  assert.ok(!/man|clip-path/.test(plain));
  const un = poseSVG({ ...cards[0], id: 'zz-9' }, { man: 'big' });
  assert.ok(!un.includes('class="man"') && !un.includes('man-gap'));
});

test('groups open and close in pairs', () => {
  for (const o of [{}, { man: 'big' }, { man: 'small', near: true }]) for (const c of cards) {
    const s = poseSVG(c, o);
    assert.equal((s.match(/<g[ >]/g) || []).length, (s.match(/<\/g>/g) || []).length, c.id);
  }
});
