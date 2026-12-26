// Only who has agreed to be shown has a face or a picture in the public game (the owner, 2026-12-26: most had not agreed). Whoever says yes is written into
// AGREED by the owner's word, nobody else's; whoever takes it back is taken out, and his pictures leave game/. node tests/consent.test.js
import assert from 'node:assert/strict';
import { existsSync, readdirSync } from 'node:fs';
import { FACES } from '../game/faces-list.js';
import { MEN } from '../game/card-men-list.js';
import { CLOSEUPS } from '../game/closeups-list.js';

export const AGREED = [];

for (const [name, list] of Object.entries({ FACES, MEN, CLOSEUPS })) for (const id of Object.keys(list)) assert.ok(AGREED.includes(id.slice(0, 3)), `${name}: ${id} has not agreed`);
for (const d of ['faces', 'men', 'closeups']) {
  const at = new URL(`../game/${d}`, import.meta.url);
  for (const f of existsSync(at) ? readdirSync(at) : []) assert.ok(AGREED.includes(f.slice(0, 3)), `game/${d}/${f}: has not agreed`);
}
console.log('ok - nobody is shown who has not agreed');
