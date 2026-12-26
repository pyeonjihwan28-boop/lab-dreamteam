// MATCH_CONTRACT.md says what the code does: every word, field and number that the parts of the match share stands in it.
// Whoever adds one adds it there too. node tests/match-contract.test.js
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { ACTS, ACT_KINDS, COUNTS, EVENTS, FIELD, PHASES, PICTURE_MAX, STOPS, TICK_HZ, createMatch, frameOf, readInput, snapOf, step } from '../game/live-sim.js';
import { CATCH_UP_S, GUEST_BEHIND } from '../game/live-loop.js';
import { CHARGE_MS, HOLD_MS } from '../game/live-input.js';
import { LIVE_VERSION } from '../game/live-net.js';
import { AXES, LEVELS, MOODS, MOOD_NAMES, MOOD_S, PLANS, PLAN_EVEN, planCode, planOf } from '../game/live-tactics.js';
import { sceneOf } from '../game/snd/match-sound.js';
import { LEAN, UP } from '../game/view/camera.js';
import { VENUES } from '../game/view/venues.js';

const text = readFileSync(new URL('../MATCH_CONTRACT.md', import.meta.url), 'utf8');
let n = 0, bad = 0;
function test(name, fn) { try { fn(); n += 1; console.log(`ok - ${name}`); } catch (e) { bad += 1; console.log(`FAIL - ${name}\n  ${e && e.stack}`); } }
/** The chapter that begins with this heading. */
const part = (head) => { const at = text.indexOf(`\n## ${head}`); assert.ok(at >= 0, head); const end = text.indexOf('\n## ', at + 5); return text.slice(at, end < 0 ? undefined : end); };
const says = (where, words) => { for (const w of words) assert.ok(new RegExp(`(^|[^\\w])${String(w).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^\\w]|$)`, 'm').test(where), `"${w}" is not in MATCH_CONTRACT.md${where === text ? '' : `, chapter ${where.slice(4, 40).split('\n')[0]}`}`); };

const st = createMatch({ seed: 2, ai: [true, true] });
while (!st.players.some((p) => p.act)) step(st, []);
const f = frameOf(st);

test('every act and event stands in it, the acts with their times', () => {
  const acts = part('6.'), sec = (v) => String(v).replace(/^0/, '');
  says(acts, ACT_KINDS);
  for (const line of acts.split('\n').filter((l) => /^\| `/.test(l))) {
    const kinds = [...line.split('|')[1].matchAll(/`(\w+)`/g)].map((m) => m[1]);
    for (const k of kinds) assert.ok(line.split('|')[2].includes(sec(ACTS[k].len)) && (ACTS[k].hit < 0 || line.split('|')[2].includes(sec(ACTS[k].hit))), `${k}: ${line}`);
  }
  says(part('7.'), EVENTS);
});

test('every field of a man, the ball, the input, the frame and the picture', () => {
  says(part('5.'), [...Object.keys(st.players[0]), ...Object.keys(st.ball), ...Object.keys(st.players.find((p) => p.act).act)]);
  says(part('8.'), [...Object.keys(readInput(null)), HOLD_MS, CHARGE_MS]);
  says(part('9.'), [...Object.keys(f), ...Object.keys(f.ball), ...Object.keys(f.players[0]), ...PHASES]);
  says(part('10.'), [...Object.keys(snapOf(st)), 'pk', PICTURE_MAX]);
  says(part('14.'), Object.keys(sceneOf(f, { me: 0, left: 1, venue: 'night' })));
  says(part('16.'), COUNTS);
});

test('the numbers it names are those of the code', () => {
  says(text, [LIVE_VERSION]);
  says(part('3.'), [TICK_HZ, ...GUEST_BEHIND, CATCH_UP_S]);
  says(part('4.'), [...Object.entries(FIELD).map(([k, v]) => `${k} ${v}`), UP, LEAN]);
  says(part('12.'), Object.keys(VENUES));
  says(part('13.'), Object.entries(STOPS).map(([k, v]) => `${k} ${v}`));
  says(part('15.'), [...AXES.flatMap((a) => [a.id, a.name, ...a.steps]), ...PLANS.map((p) => `${p.name} ${p.code}`), PLAN_EVEN, ...LEVELS.map((l) => l.name), ...MOODS.filter(Boolean), ...Object.values(MOOD_NAMES), MOOD_S]);
  assert.equal(planCode(planOf(134)), 134);
});

test('every file it gives to somebody is there, or is one that he will make', () => {
  const later = new Set(['view/actors.js', 'view/stands.js', 'view/fx.js']);
  for (const m of part('2.').split('\n').filter((l) => /^\| (physics|movement|brain|the engine|figures|stadium|show|sound|UI)/.test(l)).join(' ').matchAll(/`([\w/-]+\.(?:js|css))`/g)) {
    assert.ok(later.has(m[1]) || existsSync(new URL(`../game/${m[1]}`, import.meta.url)), m[1]);
  }
});

console.log(`\n${n} passed, ${bad} failed`);
if (bad) process.exitCode = 1;
