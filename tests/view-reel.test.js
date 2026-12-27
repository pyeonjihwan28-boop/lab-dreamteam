// The scenes of a match that was not played by hand (view/reel.js): attacks the engine plays, the same ones for the same match. node tests/view-reel.test.js
import assert from 'node:assert/strict';
import { FORMATIONS } from '../game/data.js';
import { N, SHOTS, TICK_HZ, frameOf } from '../game/live-sim.js';
import { again, attack, createReel, dice, go, lineOf, search } from '../game/view/reel.js';

let n = 0, bad = 0;
function test(name, fn) { try { fn(); n += 1; console.log(`ok - ${name}`); } catch (e) { bad += 1; console.log(`FAIL - ${name}\n  ${e && e.stack}`); } }
const find = (o) => { const g = search(o); let q = g.next(), pieces = 0, long = 0; while (!q.done) { const t = performance.now(); q = g.next(); long = Math.max(long, performance.now() - t); pieces += 1; } return { film: q.value, pieces, long }; };

test('an attack is a number: twice the same, with everybody on the pitch and the ball at a midfielder of that side', () => {
  for (const side of [0, 1]) for (const seed of [1, 77, 9e8]) {
    const [a, b] = [attack(side, seed), attack(side, seed)];
    assert.equal(JSON.stringify(a.st), JSON.stringify(b.st));
    assert.equal(Math.floor(a.st.ball.owner / N), side); assert.equal(a.st.players[a.st.ball.owner].pos, 'MF');
    for (const p of a.st.players) assert.ok(p.x > 0 && p.x < 157.5 && p.y > 0 && p.y < 102);
  }
  const d = dice(0); assert.ok([1, 2, 3].every(() => { const v = d(); return v > 0 && v < 1; }));
});

test('it finds a goal of the side that scored, by a man of the field, and shows that very goal; found in small pieces', () => {
  for (const [side, seed, forms] of [[0, 5, null], [1, 6, null], [0, 70000, ['321', '231']], [1, 123456789, ['222', '222']]]) {
    const { film, pieces } = find({ side, goal: true, seed, forms });
    assert.ok(film, `side ${side} seed ${seed}`); assert.equal(film.kind, 'goal'); assert.ok(pieces > 1);
    const A = again(film); assert.ok(A.st.tick >= film.from && film.at - film.from <= 5.4 * TICK_HZ + 1);
    let k = 0; const ins = A.D.side; assert.equal(ins, side);
    assert.equal(frameOf(A.st).goals.length, 0, 'it begins before the goal');
    assert.ok(film.slot >= 0 && A.st.players[side * N + film.slot].pos !== 'GK'); k += 1; assert.equal(k, 1);
  }
});

test('the scenes are those they were before the teams walked out: the count of a scene begins at 0', () => {
  for (const [side, goal, seed, ...want] of [[1, true, 9176, 9277, 'goal', 0, 330], [0, true, 18352, 19059, 'goal', 0, 170], [1, false, 27528, 27528, 'save', -1, 171], [0, true, 36704, 36906, 'goal', 0, 177]]) {
    const { film } = find({ side, goal, seed }); assert.deepEqual([film.seed, film.kind, film.slot, film.at], want); assert.ok(attack(side, film.seed).st.tick >= 0);
  }
});

test('a scene that begins inside the attack (오늘의 드래프트): so long before the goal, with the attack under way and the men running, nobody at a kick-off', () => {
  for (let i = 0; i < 24; i++) {
    const { film } = find({ side: i % 2, goal: true, seed: 1 + i * 99991, forms: ['222', '231'], inside: 3.1 }), A = again(film), at0 = attack(film.side, film.seed, film.odds, film.forms).st.tick;
    assert.equal(film.at - film.from, Math.round(3.1 * TICK_HZ)); assert.ok(film.from > at0, 'the attack began before it'); assert.equal(A.st.phase, 'play');
    assert.ok(A.st.players.filter((p) => p.pos !== 'GK' && Math.hypot(p.vx, p.vy) > 1.5).length >= 6, `seed ${film.seed}: they run`);
  }
});

test('a chance is no goal', () => { for (const side of [0, 1]) { const { film } = find({ side, goal: false, seed: 11 + side }); assert.ok(film && ['save', 'post', 'miss'].includes(film.kind)); assert.equal(film.slot, -1); } });

test('a chance that is no goal stays none as long as it is seen: no rebound goes in', () => {
  for (const [side, seed] of [[0, 3], [1, 40], [0, 900], [1, 7000], [0, 123456], [1, 5e7]]) { const { film } = find({ side, goal: false, seed }), A = again(film); while (A.st.tick < film.at + 1.15 * TICK_HZ) { go(A); assert.equal(A.st.phase, 'play', `side ${side} seed ${seed}`); } }
});

test('calm (오늘의 드래프트): after 막았어요 the attackers do not have the ball near the goal again while it is seen, and a goal does not come out of a crowd', () => {
  for (const [side, seed] of [[0, 3], [1, 40], [0, 900], [1, 7000], [0, 123456], [1, 5e7], [0, 77], [1, 4242]]) {
    const { film } = find({ side, goal: false, seed, inside: 2, calm: true }), A = again(film); while (A.st.tick < film.at) go(A);
    while (A.st.tick < film.at + 2.4 * TICK_HZ) { go(A); assert.equal(A.st.phase, 'play'); const b = A.st.ball; assert.ok(!(b.owner >= 0 && Math.floor(b.owner / N) === side && Math.hypot((side ? 0 : 157.5) - b.x, 51 - b.y) < 30), `side ${side} seed ${seed}`); }
  }
  const crowds = [false, true].map((calm) => Array.from({ length: 30 }, (_, i) => {
    const side = i % 2, { film } = find({ side, goal: true, seed: 1 + i * 7717, inside: 2, calm }), A = again(film); let n = 0, seen = A.st.ev.n;
    assert.equal(film.kind, 'goal'); assert.ok(film.at - film.from >= 2 * TICK_HZ - 1, 'long enough before it');
    while (A.st.tick < film.at) { go(A); for (const e of A.st.ev.list) if (e.n > seen) { seen = e.n; if (SHOTS.includes(e.name)) n = A.st.players.filter((p) => Math.hypot(p.x - A.st.ball.x, p.y - A.st.ball.y) < 7).length; } }
    return n;
  }).filter((x) => x > 4).length);
  assert.ok(crowds[1] <= 1 && crowds[1] < crowds[0], `more than four round the ball: ${crowds}`);
});

test('seven men stand where their positions say, whoever they are', () => {
  for (const f of Object.values(FORMATIONS)) {
    const men = f.slots.map((s, i) => ({ name: `m${i}`, pos: s.pos })), l = lineOf(men.slice().reverse(), 'strange');
    assert.equal(l.players.length, 7); FORMATIONS[l.formation].slots.forEach((s, i) => assert.equal(l.players[i].pos, s.pos)); assert.equal(new Set(l.players).size, 7);
    assert.equal(lineOf(men, f.id).formation, f.id);
  }
});

test('without a canvas there is no player of scenes', () => {
  const el = () => ({ style: {}, dataset: {}, children: [], className: '', innerHTML: '', setAttribute() {}, append() {}, prepend() {}, remove() {}, addEventListener() {}, removeEventListener() {}, querySelector: () => el(), get ownerDocument() { return doc; }, clientWidth: 0, clientHeight: 0 });
  const doc = { createElement: () => el(), defaultView: { addEventListener() {}, removeEventListener() {} } };
  const men = FORMATIONS['222'].slots.map((s, i) => ({ id: `a${i}`, name: `m${i}`, pos: s.pos, ovr: 80 }));
  assert.equal(createReel({ box: el(), home: { name: 'a', players: men }, away: { name: 'b', players: men } }), null);
});

console.log(`\n${n} passed, ${bad} failed`);
if (bad) process.exitCode = 1;
