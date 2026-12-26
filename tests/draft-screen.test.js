// The draft screen: what must not come back (2026-12-26, "네 화면"). The screen itself is played in tests/ui-jsdom.mjs and tests/e2e.py;
// here is what can be seen without a browser. node tests/draft-screen.test.js
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { calmHands } from '../game/ui.js';

let n = 0, bad = 0;
async function test(name, fn) { try { await fn(); n += 1; console.log(`ok - ${name}`); } catch (e) { bad += 1; console.log(`FAIL - ${name}\n  ${e && e.stack}`); } }
const read = (f) => readFileSync(new URL(`../game/${f}`, import.meta.url), 'utf8');
const js = read('draft.js'), css = read('draft.css');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/** A button without a page: only what calmHands asks of it. */
function button() {
  const on = new Map(), at = new Set();
  return { addEventListener: (k, f) => on.set(k, f), removeEventListener: (k) => on.delete(k), setAttribute: (k) => at.add(k), removeAttribute: (k) => at.delete(k), at,
    press() { let through = true; const f = on.get('click'); if (f) f({ type: 'click', isTrusted: true, preventDefault() {}, stopImmediatePropagation() { through = false; } }); return through; } };
}

await test('리롤: whoever goes on tapping while the reel turns does not set it off; after a rest it answers', async () => {
  const b = button(); calmHands(b, 120, { still: true });
  for (let k = 0; k < 6; k++) { assert.equal(b.press(), false, `tap ${k}`); await sleep(50); }
  await sleep(300);
  assert.equal(b.press(), true); assert.equal(b.at.size, 0);
  const acts = js.slice(js.indexOf('  renderActs() {'), js.indexOf('  renderHint('));
  assert.match(acts, /if \(can\) calmHands\(this\.\$\('#dr-reroll'\), REROLL_REST_MS, \{ still: true \}\)/, 'every 리롤 that can be pressed comes up so, the one with a ticket too');
  assert.ok(Number(/REROLL_REST_MS = (\d+)/.exec(js)[1]) >= 600);
});

await test('a page that moved up under a tapping finger: the card that now lies there is not picked before the hand has rested', () => {
  const done = js.slice(js.indexOf('  completeRoll() {'), js.indexOf('  showCards() {'));
  assert.match(done, /this\.showCards\(\);\s+if \(this\.moved\) this\.restTill = performance\.now\(\) \+ REROLL_REST_MS;/);
  assert.match(js, /\(\(ev\.detail > 0 && this\.resting\(\)\) \|\| this\.held\(\)\)/, 'asked first, so that every tap begins the rest anew; keys are not held up');
});

await test('NEW stands in the middle of the upper edge, not on the position at the right', () => {
  const rule = (sel) => { const i = css.indexOf(`\n${sel} {`); assert.ok(i >= 0, sel); return css.slice(i, css.indexOf('}', i)); };
  assert.match(rule('.dr-tabs'), /left: 50%/); assert.match(rule('.dr-tabs'), /translateX\(-50%\)/);
  assert.doesNotMatch(rule('.dr-newtag'), /position: absolute|right:/);
});

await test('the result: the one penalty kick comes before the coins, so the buttons that stay below do not cut it', () => {
  const p = js.slice(js.indexOf('  renderResultPanel() {'), js.indexOf('  async celebrate('));
  const kick = p.indexOf('${pk}'), coins = p.indexOf('aria-label="코인 보상"'), cup = p.indexOf('${this.cupHTML()}'), fresh = p.indexOf('aria-label="새로 모은 카드"');
  assert.ok(kick > 0 && kick < coins && coins < cup && cup < fresh, [kick, coins, cup, fresh].join(' '));
});

await test('드래프트 포기 stays red (the owner, 2026-12-20)', () => assert.match(css, /\.dr-abandon\.btn-ghost \{ background: var\(--danger/));

console.log(`${n} passed, ${bad} failed`);
process.exit(bad ? 1 : 0);
