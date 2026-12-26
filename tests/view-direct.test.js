// The director of the broadcast (view/direct.js) in the show (view/show.js): what he may show, when, and that the match is back in time. node tests/view-direct.test.js
import assert from 'node:assert/strict';
import { FIELD, N, STOPS, TICK_HZ, createMatch, frameOf, liveTeam, statsOf, step } from '../game/live-sim.js';
import { HOLD_MOST_MS, createPractice } from '../game/live-net.js';
import { BACK_S, CUT_BACK_S, Director, FRAMES, GREAT, HELD, WAYS, WIPE_S, atRest, isCalm, hasCrowd, wayFor, worthOf } from '../game/view/direct.js';
import { NEARER } from '../game/view/closeup.js';
import { Actors } from '../game/view/actors.js';
import { SEES } from '../game/view/gaze.js';
import { END_S, createShow } from '../game/view/show.js';

let n = 0, bad = 0;
function test(name, fn) { try { fn(); n += 1; console.log(`ok - ${name}`); } catch (e) { bad += 1; console.log(`FAIL - ${name}\n  ${e && e.stack}`); } }

const node = () => { const kids = {}, on = {}; return { hidden: true, dataset: {}, textContent: '', innerHTML: '', className: '', style: { setProperty() {} }, classList: { add() {}, remove() {}, toggle() {} }, setAttribute() {}, append() {}, remove() {}, on, querySelector: (s) => (kids[s] = kids[s] || node()), addEventListener: (k, f) => { on[k] = f; }, removeEventListener: (k) => { delete on[k]; } }; };
const SIZE = { w: 115, h: 56 };
/**
 * A whole match, picture by picture, 60 a second. kind 'hand' (it waits when it is asked to), 'online' (it never waits). look({ f, d, s, left }) at each picture: f the match, d what is drawn.
 */
function run(seed, kind, look = () => {}, { free = () => true, extra, seconds, reduced = false, venue = 'bowl', sharp, can = () => true, stands } = {}) {
  let last = null, held = 0, now = 0, wait = 0; const queue = [], win = { ...node(), requestAnimationFrame: (f) => queue.push(f), cancelAnimationFrame() { queue.length = 0; } }, box = { ...node(), ownerDocument: { createElement: () => node(), defaultView: win } }, soon = [];
  const view = { ctx: {}, venue, kits: [{ shirt: '#fff' }, { shirt: '#f70' }], size: () => SIZE, eye: () => ({ x: 80, y: 50, zoom: 1 }), home: () => ({ x: 78, y: 50, zoom: 1 }), standsAt: (i) => last.players[i], headOf: (i) => ({ x: last.players[i].x, y: last.players[i].y - 5.5 }), canNear: can, nearing: (i, mood) => soon.push([i, mood]), near: (i, mood) => (sharp ? sharp(i, mood) : true), bring() {}, behind() {}, setFrame: (f) => { last = view.f = f; }, draw() {}, cue() {} };
  const st = createMatch({ seed, ai: [true, true], decide: !!extra, extra, seconds }), len = seconds || 150, holds = [];
  // (faces: the photos from near in these stories are off in the game since 2026-12-25, show.js STORY_FACES; what they did is still tried here)
  const show = createShow({ faces: true, box, view, sound: { event() {} }, me: 0, reduced: () => reduced, ...(stands ? { stands } : {}), left: (f) => len + (f.et ? extra : 0) - f.clock, free, hold: kind === 'hand' ? (ms) => { if (ms > 0) { wait = 0; holds.push({ clock: st.clock / TICK_HZ, s: 0 }); } held = ms; return true; } : null });
  const teams = [liveTeam(null), liveTeam(null)]; teams.forEach((t, s) => t.players.forEach((p, i) => { p.name = `man${s * N + i}`; })); show.setTeams(teams, ['우리', '상대']);
  const s = { show, st, view, box, holds, soon, win, queue, teams, el: show.el, get held() { return held > 0; } };
  while (st.phase !== 'over') {
    now += 1000 / 60; const waits = held > 0; if (waits) { held -= 1000 / 60; wait += 1; holds[holds.length - 1].s = wait / 60; } else step(st, []);
    const f = frameOf(st), d = show.frame(f, now); view.setFrame(d); look({ f, d, s, waits, now });
  }
  return s;
}
const plain = (seed, o = {}) => { const st = createMatch({ seed, ai: [true, true], ...o }); while (st.phase !== 'over') step(st, []); return st; };
/** Matches in which the director holds: found once. */
const HOLDS = process.env.HOLDS ? process.env.HOLDS.split(',').map(Number) : [7, 15, 4];   // (21 until 2026-12-26: with the keeper's feet for a team-mate's pass its match has no such hold any more)
const strap = (s) => s.el.querySelector('.sh-strap');

test('played by hand: while the match runs the picture is the match; a story is told only while it waits with the ball in a keeper\'s hands', () => {
  let told = 0, runs = 0;
  for (const seed of HOLDS) {
    const s = run(seed, 'hand', ({ f, d, s: q, waits }) => {
      if (f.phase !== 'play') return;
      if (!q.held) { runs += 1; assert.ok(!d.cam && !d.story && !d.looks, `seed ${seed} at ${f.clock}`); assert.equal(d.ball.x, f.ball.x); assert.equal(d.tick, f.tick); return; }
      if (!waits) { assert.ok(isCalm(f), 'the ball rests'); assert.ok(Math.abs(f.clock - q.holds.at(-1).clock) < 0.1); }
      if (d.story) told += 1;
    });
    assert.deepEqual(s.st.score, plain(seed).score, 'the same match'); assert.equal(s.st.tick, plain(seed).tick); assert.equal(JSON.stringify(s.st.players.map((p) => [p.x, p.y])), JSON.stringify(plain(seed).players.map((p) => [p.x, p.y])));
    assert.ok(s.holds.length > 0, `seed ${seed}`);
    for (const [k, h] of s.holds.entries()) { assert.ok(h.s <= HELD.most + 0.02 && h.s > 1, `${h.s} s`); if (k) assert.ok(h.clock - s.holds[k - 1].clock >= HELD.apart); assert.ok(h.clock >= HELD.early && 150 - h.clock > HELD.late - 0.1); }
  }
  assert.ok(told > 200 && runs > 10000, `${told}`);
});

test('no close-up of a man whose large face is not here: the piece again, or nothing; and one that comes late is waited for a moment', () => {
  let near = 0, slow = 0, late = 0;
  for (const seed of HOLDS) run(seed, 'hand', ({ f, d }) => { if (f.phase !== 'play' || !d.story) return; if (d.looks) near += 1; else slow += 1; }, { sharp: () => false });
  assert.equal(near, 0); assert.ok(slow > 60, `${slow}`);
  for (const seed of HOLDS) { let rest = 0; run(seed, 'hand', ({ f, d }) => { rest = isCalm(f) ? rest + 1 : 0; if (f.phase === 'play' && d.looks) late += 1; }, { sharp: () => rest > 30 }); }
  assert.ok(late > 40, `${late}`);
});

test('who has no picture from near at all is never shown from near, and the moment is told without him', () => {
  let slow = 0; for (const seed of HOLDS) { const s = run(seed, 'hand', ({ d }) => { if (d.story && d.looks && !d.gate) assert.fail('a close-up'); if (d.story && d.phase === 'play') slow += 1; }, { can: () => false, sharp: () => false }); assert.equal(s.soon.length, 0); } assert.ok(slow > 60, `${slow}`);
});

test('a picture that has gone while the blade came in or in the middle of the shot: the match again, never the little man drawn large; and the pictures of a story that waits are asked for all the time', () => {
  let all = 0; for (const when of [0, 12, 40]) { let seen = 0, went = 0; for (const seed of HOLDS) { let n = 0, gone = false; run(seed, 'hand', ({ f, d, s }) => { if (f.phase !== 'play') return; if (d.looks) { assert.ok(!gone, 'a close-up without his large head'); seen += 1; } if (s.show.coming || d.looks) n += 1; if (n > when && !gone) { gone = true; went += 1; } }, { sharp: () => !gone }); } assert.ok(went, `${when}`); all += seen; } assert.ok(all > 0);
  let still = 0; for (const seed of HOLDS) { let asked = 0, stop = 0; run(seed, 'hand', ({ s }) => { const l = s.show.dir.ahead; if (l.length && ['face', 'half'].includes(l[0].kind) && stop < 60) { stop += 1; if (stop > 2) { assert.ok(asked > 0, 'they are kept'); still += 1; } } asked = 0; }, { sharp: () => { asked += 1; return true; }, stands: () => stop > 1 && stop < 60 }); } assert.ok(still > 50, `${still}`);
});

test('the picture changes only behind the blade, or the camera goes there and back without a jump: after a key too; with motion reduced there is none, and 일시정지 stops it', () => {
  const blade = (s) => s.el.querySelector('.sh-wipe').style, over = (s) => { const m = /translateX\((-?[\d.]+)%\)/.exec(blade(s).transform || ''); return m ? Math.abs(Number(m[1])) : 999; };
  const check = (seed, kind, o = {}) => { let was = false, changes = 0, eye = null; const r = run(seed, kind, (q) => { const { d, s, f } = q, is = (!!d.looks && !d.gate) || (d.story === 1 && f.phase === 'play'), goes = !o.reduced && (is ? d.looks : eye) && over(s) >= 1, from = eye || { x: 80, y: 50, zoom: 1 }; if (goes && is !== was) assert.ok(is ? Math.hypot(d.cam.x - from.x, d.cam.y - from.y) < 3 && Math.abs(d.cam.zoom - from.zoom) < 0.05 : true, `a jump at ${f.clock}`); eye = is && d.cam ? d.cam : null; if (is !== was) { changes += 1; if (goes) assert.equal(blade(s).transform || '', ''); else if (o.reduced) assert.ok(!/translate/.test(blade(s).transform || '')); else assert.ok(over(s) < 1, `seed ${seed} at ${f.clock}: ${blade(s).transform}`); } was = is; if (o.each) o.each(q, is); }, o); return { changes, r }; };
  let all = 0; for (const seed of HOLDS) all += check(seed, 'hand').changes; assert.ok(all >= 6 && all % 2 === 0, `${all}`);
  assert.ok(check(22, 'online', { extra: 8, seconds: 30 }).changes >= 4);
  let at = 0; assert.ok(check(HOLDS[0], 'hand', { each: ({ s, now }, is) => { if (is && !at) at = now; if (is && now - at > 400) s.show.stir(); } }).changes >= 2);
  assert.ok(check(HOLDS[0], 'hand', { reduced: true }).changes >= 2);
  // (a key while the blade is still coming in: the stage is free in that picture, and nothing waits)
  let cut = 0; check(HOLDS[0], 'hand', { each: ({ s, d }) => { if (s.show.coming && !cut) { s.show.stir(); cut = 1; } else if (cut === 1) { cut = 2; assert.ok(!s.show.coming && !s.show.telling && !s.held && !d.story); assert.equal(blade(s).transform || '', ''); } } }); assert.equal(cut, 2);
  // (일시정지 in the middle of it)
  let stop = 0, place = '', n = 0; check(HOLDS[0], 'hand', { stands: () => stop > 0 && stop < 100, each: ({ s }) => { if (s.show.coming || stop) n += 1; if (n > 5 && stop < 100) { stop += 1; if (stop === 3) place = blade(s).transform; if (stop > 3 && stop < 100) { assert.equal(blade(s).transform, place); assert.ok(s.show.coming); } } } }); assert.equal(stop, 100);
});

test('who is seen from near looks where the story wants, whatever the ball does: his chin down in regret and up from it, and back to the ball in the match', () => {
  const st = createMatch({ seed: 6, ai: [true, true] }); while (st.phase !== 'play' || st.tick < 600) step(st, []);
  const f = frameOf(st), A = new Actors(); A.setTeams([liveTeam(null), liveTeam(null)]); A.update(f, 0); const view = { size: () => SIZE, eye: () => ({ x: 60, y: 40, zoom: 1 }), headOf: (i) => ({ x: A.men[i].j.x[3], y: A.men[i].j.y[3] }) };
  for (const [who, mood] of [[2, 'regret'], [9, 'joy'], [6, 'joy'], [4, 'focus']]) {
    const dir = new Director({ view, tape: null }); dir.tell([{ kind: 'face', who, s: 1.75, mood }], f); const chin = []; let want = 0;
    for (let i = 0; i < 100; i++) { const d = dir.frame(f, 1 / 60); want = d.looks[0].a; A.update(d, i * 17); const m = A.men[who], off = Math.atan2(m.j.hy, m.j.hx) - want; assert.equal(m.eyes.sees, SEES.US); assert.equal(m.mood, mood); if (i > 20) assert.ok(Math.abs(off) < 0.3, `${mood} ${who} at ${i}: ${off}`); chin.push(m.j.pitch); }
    if (mood === 'regret') assert.ok(chin[5] < -0.15 && chin[95] > chin[5] + 0.08, `${chin[5]} ${chin[95]}`); else assert.ok(Math.min(...chin) > -0.2, `${mood} ${Math.min(...chin)}`);
    A.update({ ...f, tick: f.tick + 1 }, 2000); assert.equal(A.men[who].stare, null); assert.equal(A.men[who].mood, ''); assert.notEqual(A.men[who].eyes.sees, SEES.US);
  }
});

test('two men are one picture only side by side: both whole in it, and nobody else', () => {
  const dir = new Director({ view: { size: () => SIZE }, tape: null }), f = frameOf(createMatch({ seed: 3, ai: [true, true] })), put = (dx, dy) => ({ ...f, players: f.players.map((p, i) => (i === 7 ? { ...p, x: 30 + dx, y: 50 + dy } : i === 6 ? { ...p, x: 30, y: 50 } : i < 5 ? { ...p, x: 26 + i * 3, y: 46 + i * 2 } : p)) });
  assert.ok(!dir.canTwo(put(1, 7), 7, 6) && !dir.canTwo(put(60, 0), 7, 6) && !dir.canTwo(put(2, 0), 7, 6)); const g = put(9, 2); assert.ok(dir.canTwo(g, 7, 6));
  dir.tell([{ kind: 'two', s: 1.3, mood: 'regret', who: 7, with: 6 }], g); const d = dir.frame(g, 0.1), w = (SIZE.w * d.cam.zoom) / 2, h = (SIZE.h * d.cam.zoom) / 2, sees = (p, o = 0) => Math.abs(p.x - d.cam.x) < w + o && p.y - 8 > d.cam.y - h - 8 && p.y - 7.6 < d.cam.y + h;
  for (const i of [6, 7]) { const p = d.players[i]; assert.ok(Math.abs(p.x - d.cam.x) < w - 2 && p.y - 7.6 > d.cam.y - h && p.y < d.cam.y + h, `man ${i}`); } d.players.forEach((p, i) => { if (i !== 6 && i !== 7) assert.ok(!sees(p, 1.5), `man ${i} is in it`); });
});

test('the match is on the screen again .7 s before the ball is live, and runs up to the point where it waits', () => {
  for (const seed of HOLDS) {
    let back = 0, tick = 0, most = 0, step0 = 9;
    run(seed, 'hand', ({ f, d, s, waits }) => {
      if (f.phase !== 'play') return;
      if (waits || s.held) { if (d.story) { back = 0; return; } if (d.held) { back += 1; tick = f.tick; d.players.forEach((p, i) => { if (back / 60 > BACK_S - 0.05) assert.ok(Math.hypot(p.x - f.players[i].x, p.y - f.players[i].y) < 0.1, `man ${i} is not where he stood`); }); if (back / 60 > BACK_S - 0.03) assert.ok(Math.hypot(d.cam.x - 78, d.cam.y - 50) < 0.5, 'the camera is home'); most = Math.max(most, back); return; } if (back) step0 = Math.min(step0, d.tick - tick); back += 1; tick = d.tick; most = Math.max(most, back); assert.ok(d.tick <= f.tick + 1e-6); } else if (back) { assert.ok(back / 60 >= BACK_S - 0.05, `${back / 60} s`); assert.ok(Math.abs(d.tick - tick) <= 2.1, `it goes on where it was: ${d.tick - tick}`); back = 0; }
    });
    assert.ok(most > 0 && step0 >= 0, `${step0}`);
  }
});

test('any key ends it in that very picture, the ball is live .4 s later; a busy hand gets no story at all', () => {
  let at = 0, cut = 0, live = 0;
  run(HOLDS[0], 'hand', ({ f, d, s, now }) => {
    if (f.phase !== 'play') return;
    if (d.story && !at) at = now;
    if (at && !cut && now - at > (HELD.keep + 0.3) * 1000) { cut = now; s.show.stir(); s.stirred = true; return; }
    if (cut && !live) { assert.ok(!d.story && !d.looks, 'the match at once'); if (!s.held) live = now; }
  });
  assert.ok(cut && live && (live - cut) / 1000 <= CUT_BACK_S + 0.05, `${(live - cut) / 1000} s`);
  for (const seed of HOLDS) assert.equal(run(seed, 'hand', () => {}, { free: () => false }).holds.length, 0);
});

test('a match of two people waits for nothing: no story in play, and in the stops only inside the time that is there', () => {
  for (const [seed, o] of [[5, {}], [22, { extra: 8, seconds: 30 }]]) {
    let ready = 0, wide = 0, told = 0, kicks = 0, tick = 0;
    const s = run(seed, 'online', ({ f, d }) => {
      assert.ok(!tick || f.tick === tick + 1, 'a step for every picture'); tick = f.tick;
      if (f.phase === 'play') { assert.ok(!d.story && !d.cam); if (ready) { assert.ok(wide / 60 >= 0.7, `${wide / 60}`); assert.ok(ready / 60 <= STOPS.extra + 0.02); } ready = 0; }
      if (f.phase === 'ready' && f.et) { ready += 1; if (d.looks) { told += 1; wide = 0; } else wide += 1; }
      if (f.phase === 'pens') { if (d.looks) { kicks += 1; assert.equal(f.pk.stage, 1, 'never over the choice'); } }
    }, o);
    const p = plain(seed, o.extra ? { extra: 8, seconds: 30, decide: true } : {}); assert.equal(s.st.tick, p.tick); assert.deepEqual(s.st.score, p.score); assert.equal(s.holds.length, 0);
    if (o.extra) assert.ok(told > 60 && kicks > 60, `${told} ${kicks}`);
  }
});

test('whoever is shown is the right man, alone in the picture, turned to us; his strap has his name', () => {
  let faces = 0, seen = 0;
  const check = ({ f, d, s }) => {
    if (!d.looks || !(d.cam.on >= 0)) return;
    faces += 1; const i = d.cam.on, p = d.players[i], w = SIZE.w * d.cam.zoom, h = SIZE.h * d.cam.zoom, say = strap(s);
    assert.equal(d.looks[0].i, i); assert.ok(Math.abs(d.looks[0].a - Math.PI / 2) < 1.05 && Math.abs(p.dir - Math.PI / 2) < 1.05, 'three quarters at the most');
    assert.ok(['joy', 'hope', 'regret', 'focus'].includes(d.looks[0].mood));
    assert.ok(Math.hypot(p.x - f.players[i].x, p.y - f.players[i].y) < 1e-6 || f.phase !== 'play', 'where he stands');
    // (after a moment nobody stands before him)
    seen = s.show.dir.t > 0.75 ? seen + 1 : seen; if (s.show.dir.t > 0.75) d.players.forEach((q, k) => { if (k !== i && q.y - p.y > -0.5 && q.y - p.y < 7) assert.ok(Math.abs(q.x - p.x) >= 3.3, `man ${k} hides him: ${q.x - p.x}`); });
    if (!say.hidden && say.dataset.kind === 'cut') assert.ok(say.innerHTML.includes(`man${i}<`), say.innerHTML);
    // (his head has air over it: it stands over the middle, and not at the edge)
    if (s.show.dir.t > 1.2) { const up = d.cam.y - (p.y - 5.5); assert.ok(up > -0.2 && up < h * 0.3, `${up}`); assert.ok(Math.abs(d.cam.x - p.x) < w * 0.2); }
  };
  for (const seed of HOLDS) run(seed, 'hand', check); run(22, 'online', check, { extra: 8, seconds: 30 });
  assert.ok(faces > 300, `${faces}`);
});

test('he who is shown for a save or a miss is he who did it', () => {
  for (const seed of HOLDS) run(seed, 'hand', ({ f, d, s }) => {
    if (!d.looks || f.phase !== 'play') return;
    const i = d.cam.on, kind = d.looks[0].mood; assert.ok(s.show.dir.list.length <= 2); assert.ok(kind === 'joy' ? i % N === N - 1 : i % N !== N - 1, 'the keeper has saved, a man of the field has missed');
  });
});

test('no way of telling comes twice running, and none that cannot be shown', () => {
  for (const [name, m] of Object.entries(WAYS)) for (const [key, list] of Object.entries(m)) {
    if (list.length < 2) continue; const used = [], seen = new Set(); for (let k = 0; k < 30; k++) { const w = wayFor(list, used, () => true); assert.ok(w); assert.notEqual(w.n, used.at(-1), `${name} ${key}`); used.push(w.n); seen.add(w.n); } assert.equal(seen.size, list.length);
    assert.equal(wayFor(list, [], () => false), null); assert.equal(wayFor(list, [0], (w) => w === list[0]).n, 0, 'the only one is better than none');
    // (a match that waits: the story and its way back stay within what it may cost)
    if (key === 'held') for (const w of list) { const s = w.reduce((a, q) => a + q[2], 0); assert.ok(WIPE_S + s + BACK_S <= HELD.most + 1e-9, `${s}`); assert.equal(w.length, 1, 'one shot: a face needs its time'); assert.ok(s >= NEARER.s + 0.3); }
  }
});

test('a story is for the great moments', () => {
  const near = { d: 12, power: 0.7 }, far = { d: 38, power: 0.3 }, e = (name, extra) => ({ name, extra });
  assert.ok(worthOf(e('parry', 1), near, true) > GREAT && worthOf(e('post', 0), far) > GREAT && worthOf(e('miss', 8), near) > GREAT);
  assert.ok(worthOf(e('catch', 1), far) < GREAT && worthOf(e('parry', 0), near, true) === 0 && worthOf(e('miss', 90), near) === 0 && worthOf(e('miss', 40), far) < GREAT);
  const st = createMatch({ seed: 15, ai: [true, true] }); let seen = 0; while (st.phase !== 'over') { step(st, []); const f = frameOf(st); if (atRest(f)) { seen += 1; assert.equal(f.ball.owner % N, N - 1); } } assert.ok(seen > 0);
});

test('a picture of the people only where there are people, inside the world', () => {
  assert.ok(hasCrowd('final') && hasCrowd('night') && !hasCrowd('lawn') && !hasCrowd('roof'));
  const view = { size: () => SIZE }, d = new Director({ view, tape: null }), f = frameOf(createMatch({ seed: 1 }));
  for (const at of [-50, 34, FIELD.w - 34, 900]) { d.tell([{ kind: 'stand', s: 1, at }], f); const q = d.frame(f, 0.1), w = SIZE.w * q.cam.zoom; assert.ok(q.cam.x - w / 2 > -17 && q.cam.x + w / 2 < FIELD.w + 17 && q.cam.y < 0 && q.story === 1); d.stop(); }
  assert.equal(d.on, false); assert.equal(d.frame(f, 0.1), null);
});

test('inside a shot the picture creeps nearer; with motion reduced it stands', () => {
  for (const calm of [false, true]) {
    const d = new Director({ view: { size: () => SIZE, headOf: () => ({ x: f.players[5].x, y: f.players[5].y - 5.6 }) }, tape: null, reduced: () => calm }), f = frameOf(createMatch({ seed: 1 })), z = []; d.tell([{ kind: 'face', who: 5, s: 1.5, mood: 'focus' }], f);
    for (let k = 0; k < 80; k++) z.push(d.frame(f, 1 / 60).cam.zoom);
    assert.ok(z[0] * SIZE.w >= FRAMES.face.w - 0.1 && z[0] * SIZE.h >= FRAMES.face.h - 0.1); if (calm) assert.equal(new Set(z).size, 1); else { assert.ok(z.at(-1) < z[0] * 0.5 && z.at(-1) * SIZE.w > FRAMES.face.w * 0.9); assert.ok(z.every((v, k) => !k || v < z[k - 1])); }
  }
});

test('one of the beaten at the end, in the time that is there', () => {
  let seed = 1; while (plain(seed).score[0] === plain(seed).score[1]) seed += 1;
  const s = run(seed, 'hand'), lost = s.st.score[0] > s.st.score[1] ? 1 : 0; let done = 0, now = 1e6, k = 0, sad = 0;
  s.show.end({ score: s.st.score.slice(), win: s.st.win, pk: null, stats: statsOf(s.st) }, () => { done += 1; });
  while (!done && k < 1200) { const q = s.queue.splice(0); now += 1000 / 60; for (const f of q) f(now); k += 1; const l = s.show.telling && s.show.dir.list[0]; if (l) { sad += 1; assert.equal(Math.floor(l.who / N), lost); assert.ok(k / 60 >= END_S.lost - WIPE_S - 0.02); } }
  assert.equal(done, 1); assert.ok(sad / 60 > 0.9 && sad / 60 < 1.5 + WIPE_S, `${sad / 60}`); assert.ok(Math.abs(k / 60 - END_S.all - END_S.best) < 0.2); s.show.destroy();
});

test('a 연습 waits for the picture, never longer than it may; its steps stay the same', () => {
  const clock = { now: 0 }; let later = null;
  const timers = { now: () => clock.now, setTimeout: (f) => { later = f; return 1; }, clearTimeout() {}, setInterval: () => 1, clearInterval() {} }, frames = [], p = createPractice({ seed: 9, timers, onFrame: (f) => frames.push(f) });
  later(); const go = (ms) => { for (let k = 0; k < ms / 10; k++) { clock.now += 10; p.pump(); } };
  go(1000); assert.equal(p.hold(1000), false, 'only while it is played'); go(2400 + STOPS.start * 1000); const at = frames.at(-1).tick;
  assert.equal(p.hold(1500), true); assert.ok(p.held); go(1400); assert.equal(frames.at(-1).tick, at); go(300); assert.ok(!p.held && frames.at(-1).tick > at && frames.at(-1).tick - at < 20, 'it goes on by itself, and makes nothing up');
  const b = frames.at(-1).tick; p.hold(1e9); go(HOLD_MOST_MS - 50); assert.equal(frames.at(-1).tick, b); go(200); assert.ok(frames.at(-1).tick > b, 'whoever forgets it');
  const c = frames.at(-1).tick; p.hold(2000); go(200); p.hold(0); go(100); assert.ok(frames.at(-1).tick > c);
  const e = frames.at(-1).tick; p.hold(1000); go(500); p.pause(true); go(5000); p.pause(false); go(300); assert.equal(frames.at(-1).tick, e, '일시정지 does not use it up'); go(400); assert.ok(frames.at(-1).tick > e);
  p.destroy();
});

console.log(`\n${n} passed, ${bad} failed`);
if (bad) process.exitCode = 1;
