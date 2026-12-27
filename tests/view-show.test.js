// The stories round the play (view/show.js) and the film they are told with (view/tape.js). node tests/view-show.test.js
import assert from 'node:assert/strict';
import { FIELD, N, STOPS, createMatch, frameOf, liveTeam, statsOf, step } from '../game/live-sim.js';
import { AGAIN_S, END_S, GOAL_S, HANDS_S, HAND_WAYS, SAVE_S, SEAM, UNDER_S, createShow, goalGesture, goalHands, goalWord, manWord, placeName, powerOf, starOf } from '../game/view/show.js';
import { GESTURES, goalPlace, wrist } from '../game/view/goal-hands.js';
import { leadOf } from '../game/view/title.js';
import { WIPE_S } from '../game/view/direct.js';
import { TIMES } from '../game/view/lineup.js';
import { Tape } from '../game/view/tape.js';
import { VENUES } from '../game/view/venues.js';

let n = 0, bad = 0;
function test(name, fn) { try { fn(); n += 1; console.log(`ok - ${name}`); } catch (e) { bad += 1; console.log(`FAIL - ${name}\n  ${e && e.stack}`); } }

/* a stage without a browser: elements that remember what they are told */
const node = () => { const kids = {}; return { hidden: true, dataset: {}, textContent: '', innerHTML: '', className: '', style: { setProperty() {} }, classList: { add() {}, remove() {}, toggle() {} }, setAttribute() {}, append() {}, remove() {}, querySelector: (s) => (kids[s] = kids[s] || node()), addEventListener(k, fn) { (this.on = this.on || {})[k] = fn; }, removeEventListener(k) { if (this.on) delete this.on[k]; } }; };
function stage(o = {}) {
  let last = null; const queue = [], win = { ...node(), requestAnimationFrame: (f) => queue.push(f), cancelAnimationFrame() { queue.length = 0; } }, cues = [], heard = [];
  const box = { ...node(), ownerDocument: { createElement: () => node(), defaultView: win } };
  const view = { ctx: {}, venue: 'bowl', kits: [{ shirt: '#fff' }, { shirt: '#f70' }], size: () => ({ w: 115, h: 74 }), eye: () => ({ x: 80, y: 50, zoom: 1 }), home: () => ({ x: 78, y: 50, zoom: 1 }), standsAt: (i) => last.players[i], headOf: (i) => ({ x: last.players[i].x, y: last.players[i].y - 5.6 }), cue: (e) => cues.push(e), setFrame(f) { last = this.f = f; }, draw() {} };
  const show = createShow({ box, view, sound: { event: (e) => heard.push(e) }, me: 0, ...o }), teams = [liveTeam(null), liveTeam(null)];
  show.setTeams(teams, ['우리', '상대']);
  return { box, view, show, win, queue, cues, heard, teams, el: show.el };
}
/** A whole match through a show, picture by picture; look(f, drawn, stage) at each. */
function run(seed, look, o = {}) {
  const s = stage(o), st = createMatch({ seed, ai: [true, true] }); let now = 0;
  while (st.phase !== 'over') { step(st, []); now += 1000 / 60; const f = frameOf(st), d = s.show.frame(f, now); s.view.setFrame(d); look(f, d, s); }
  return { ...s, st };
}
const goalSeed = [4, 10, 14].find((seed) => { const st = createMatch({ seed, ai: [true, true] }); while (st.phase !== 'over' && !st.goals.length) step(st, []); return st.goals.length; });

test('the score decides how to celebrate, including goals that are also personal milestones', () => {
  for (const side of [0, 1]) {
    const a = { side, slot: 2 }, b = { side: 1 - side, slot: 3 };
    assert.equal(goalGesture([a]), 'one');
    assert.equal(goalGesture([b, a]), 'pump');
    assert.equal(goalGesture([b, a, a]), 'roar');
    assert.equal(goalGesture([a, b, b, b, a]), 'hurry');
    assert.equal(goalGesture([a, a]), 'two');
    assert.equal(goalGesture([a, a, a]), 'three');
    assert.equal(goalGesture([a, { ...a, slot: 4 }]), 'wave');
    assert.equal(goalGesture([a, b, a], true), 'roar');
  }
});

test('the goal photo starts on the pitch, with two pulls before the replay', () => {
  const frame = { x: 0.55, y: 0.48, h: 0.445, side: -1, tilt: 0.09 };
  for (const [w, h] of [[1366, 768], [844, 390], [390, 844]]) {
    const at = goalPlace(frame, w, h, 0, 0, 'roar');
    assert.deepEqual(at, { x: w * frame.x, y: h * frame.y, size: h * frame.h, side: -1, tilt: frame.tilt, wide: 1 });
  }
  for (const time of [0.4, 0.69]) {
    const pull = wrist('hurry', time);
    assert.equal(pull.flex, 1);
    assert.ok(pull.x < wrist('hurry', time - 0.14).x && pull.y > wrist('hurry', time - 0.14).y);
  }
  assert.ok(wrist('roar', 0.43).y > wrist('roar', 0.32).y);
  assert.ok(wrist('roar', 0.75).y > wrist('roar', 0.61).y);
  // (the elbows stand out, the two fists of a roar are not twins, and nothing is left of the hands when they have fallen)
  assert.ok(wrist('roar', 0.6).angle < -0.3 && wrist('roar', 0.6, true).y > wrist('roar', 0.6).y + 0.1);
  for (const g of ['roar', 'pump', 'hurry', 'one', 'two', 'three', 'wave']) { assert.ok(wrist(g, 0).y > 2.2 && wrist(g, 1.9).y > 2.2, g); for (let t = 0; t < 2; t += 0.05) { const f = wrist(g, t).flex; assert.ok(f >= 0 && f <= 1, g); } }
  assert.ok(GOAL_S.pic + 0.29 < GOAL_S.joy - leadOf('full'));   // (0.79 until 2026-12-26: the owner found his face held too long, "선수 얼굴 클로즈업이 좀 오랫동안 되는 감이 잇어")
  // (more ways than one for a meaning, in turn; every way has a motion and both hands are away at the end)
  { const a = { side: 0, slot: 3 }, b = { side: 1, slot: 2 }; assert.equal(goalHands([a]), 'one'); assert.equal(goalHands([a, b]), 'pump'); assert.equal(goalHands([a, b, a, b]), 'ear');
    for (const g of Object.values(HAND_WAYS).flat()) { assert.ok(GESTURES.includes(g), g); for (const other of [false, true]) { assert.ok(wrist(g, 0, other).y > 2.2 && wrist(g, 1.95, other).y > 2.2, g); for (let t = 0; t < 2; t += 0.05) { const p = wrist(g, t, other); assert.ok(p.flex >= 0 && p.flex <= 1 && Number.isFinite(p.x + p.y + p.angle + p.scale), g); } } } }
});

test('the score selects both the hand strip and the expression. A late photo must not pop in', () => {
  const a = { side: 0, slot: 0 }, b = { side: 1, slot: 0 };
  for (const [goals, action, expression] of [[[b, b, a], 'hurry', 'focus'], [[b, a, a], 'roar', 'joy']]) {
    const { show, view } = stage(), f = { ...frameOf(createMatch({ seed: 4 })), tick: 0, phase: 'goal', events: [], goals };
    let prepared, fetched, ready = false;
    Object.assign(view, { soon() {}, prepareHands: (i, act) => { prepared = act; }, canNear: () => true, nearing: (i, mood) => { fetched = mood; }, pictured: () => ready, goalFrame: () => ({ x: 81, y: 49, h: 1.4 }) });
    view.setFrame(f); show.begin(f); show.goal.said = true;
    assert.deepEqual([prepared, fetched], [action, expression]);
    const stepAt = (time) => show.scored({ ...f, tick: time * 60 }, time * 1000, 1 / 60);
    assert.equal(stepAt(2.33).near, null);
    ready = true;
    // (only his face is changed now, on the head that is drawn: a late one comes softly there, from nothing, and his hands wait for the picture to be near)
    const d0 = stepAt(2.4); assert.equal(d0.near.a, 0); assert.equal(d0.near.t, 0);
    const d = stepAt(2.6);
    assert.equal(d.near.gesture, action);
    assert.equal(d.near.mood, expression);
    assert.ok(d.near.a > 0.5 && d.near.a < 1);
    assert.equal(stepAt(2.9).near.a, 1);
  }
});


test('before the whistle the two teams walk out and stand in a row, then the men are at their places; it may be cut short until then', () => {
  let story = 0, quiet = 0;
  const s = run(1, (f, d, q) => {
    if (f.phase !== 'ready' || f.clock || f.goals.length) return;
    if (d === f) { quiet += 1; assert.ok(!q.show.skippable && q.box.dataset.story === undefined); return; }
    story += 1; assert.equal(quiet, 0, 'it does not come again'); assert.ok(q.show.skippable); assert.equal(d.story, 1); assert.equal(d.gate, 1); assert.equal(q.box.dataset.story, 'intro'); assert.equal(d.looks.length, 2 * N);
  });
  assert.ok(Math.abs(story / 60 - (STOPS.start - TIMES.kick)) < 0.05, `${story / 60} s`); assert.ok(Math.abs(quiet / 60 - TIMES.kick) < 0.05, `${quiet / 60} s`);
  assert.equal(s.show.skippable, false);
});

test('a goal: the breath, the man, the replay from his own passes, all inside the stop; the match is not touched', () => {
  const plain = createMatch({ seed: goalSeed, ai: [true, true] }), kept = new Map(); while (plain.phase !== 'over') step(plain, []);
  let near = 9, face = 0, far = 0, shown = 0, lead = 0, seen = new Set(), at = 0;
  const s = run(goalSeed, (f, d, q) => {
    if (f.phase === 'play') { kept.set(Math.round(f.tick), f.ball); at = f.tick; }
    if (f.phase !== 'goal') return;
    kept.set(Math.round(f.tick), f.ball); assert.ok(q.show.skippable); seen.add(q.box.dataset.story);
    if (d === f || d.tick > f.tick - 30) { lead += 1; if (d.cam && !d.face) near = Math.min(near, d.cam.zoom);
      if (d.face) { const g = f.goals[f.goals.length - 1], p = d.players[g.side * N + g.slot]; if (f.tick - q.show.goal.tick > 60 * (GOAL_S.face + 1.3)) { face += 1; assert.ok(Math.hypot(d.cam.x - p.x, d.cam.y - p.y + 4.5) < 0.3 && d.cam.zoom * 115 < 12, 'his head is the middle of it'); } }
      return; }
    shown += 1;
    const a = kept.get(Math.floor(d.tick)), b = kept.get(Math.ceil(d.tick)), x = d.ball.x, y = d.ball.y;
    if (a && b) far = Math.max(far, Math.min(Math.hypot(x - a.x, y - a.y), Math.hypot(x - b.x, y - b.y)) - Math.hypot(a.x - b.x, a.y - b.y));
    assert.ok(Math.abs(d.ball.x - d.cam.x) < 115 * d.cam.zoom * 0.5, 'the ball is in the picture of the replay');
    assert.equal(d.phase, 'play');
  });
  assert.deepEqual(s.st.score, plain.score); assert.equal(s.st.tick, plain.tick);
  assert.ok(far < 1e-6, `the replay is the match: ${far} m off`);
  assert.ok(shown > 120 && lead > 0, `${shown} pictures of replays`);
  assert.ok((seen.has('goal') || seen.has('against')) && seen.has('replay'), [...seen].join());
  assert.ok(near > 0.15 && near < 0.9, `one step nearer after a goal: ${near}`); assert.ok(face > 20, `${face} pictures of his face: the second step`);
  assert.equal(s.cues.shift().name, 'lineup', 'the people greet the two teams');
  assert.ok(s.cues.length && s.cues.every((e) => e.again === 1 && e.n > 0), 'what is told again says so');
  assert.ok(GOAL_S.joy + 2 < STOPS.goal && STOPS.goal >= 5 && STOPS.goal <= 14);   // (13.8 since 2026-12-26: the whole replay from above at the speed of life, then HYPERLAB at 0.75 of it, as the owner asked)
});

test('whole (a short scene, reel.js): after a goal of either side the picture goes to its scorer, never to my beaten keeper, and not on to his face', () => {
  let theirs = 0, mine = 0, face = 0;
  for (const seed of [4, 10, 14]) run(seed, (f, d, q) => {
    const g = f.goals[f.goals.length - 1]; if (f.phase !== 'goal' || !q.show.goal || g.own || !d.cam) return; const t = (f.tick - q.show.goal.tick) / 60; if (d.face) face += 1; if (t < 2.3 || t > 3) return;
    const m = q.view.standsAt(g.side * N + g.slot); assert.ok(Math.hypot(d.cam.x - m.x, d.cam.y + 1.5 - m.y) < 3, `side ${g.side}, ${t.toFixed(2)} s: ${Math.hypot(d.cam.x - m.x, d.cam.y + 1.5 - m.y).toFixed(1)} m beside him`); if (g.side) theirs += 1; else mine += 1;
  }, { whole: true, again: () => false });
  assert.equal(face, 0); assert.ok(theirs > 20 && mine > 20, `${mine} and ${theirs} pictures`);
});

test('the stick and the buttons of a phone stand back in every story and are there again before the ball is live (data-hands, live.css)', () => {
  let goal = 0, intro = 0, back = 0, since = -1, was = '';
  const s = run(goalSeed, (f, d, q) => {
    const away = q.box.dataset.hands === 'away'; if (f.phase !== was) since = f.tick; was = f.phase; const t = (f.tick - since) / 60;
    if (f.phase === 'goal') { goal += 1; assert.ok(away, `a goal, ${t} s`); }
    if (f.phase === 'play' && !away) back += 1; if (f.phase === 'play') assert.ok(!away, 'the ball is live');
    if (f.phase === 'ready' && !f.clock && !f.goals.length) { intro += away; if (t > STOPS.start - HANDS_S + 0.02) assert.ok(!away, `${t} s`); }
    if (f.phase === 'ready' && f.goals.length && !f.et) assert.ok(!away || t < UNDER_S + 0.02, 'the kick-off after a goal: they come out from under the blade');
  });
  assert.ok(goal > 60 && intro > 30 && back > 600, `${goal} ${intro} ${back}`);
  s.show.end({ score: s.st.score, win: s.st.win, pk: null, stats: statsOf(s.st) }); assert.equal(s.box.dataset.hands, 'away', 'the end'); s.show.destroy(); assert.equal(s.box.dataset.hands, undefined);
});

test('every picture of the replay is seen from the side of the match: the ball goes into the same goal again', () => {
  const kinds = [0, 0, 0];
  for (let seed = goalSeed; seed < goalSeed + 12 && Math.min(...kinds) < 1; seed++) run(seed, (f, d, q) => {
    const g = q.show.goal; if (f.phase !== 'goal' || !g || !g.film || d.tick > f.tick - 30) return;
    const R = g.film; if (!R.set) { R.set = true; R.kind = kinds.indexOf(Math.min(...kinds)); kinds[R.kind] += 1; }     // each of the three in its turn
    if (d.tick < R.end - 6) return;
    assert.equal(d.ball.x > FIELD.w / 2, g.right, `picture ${R.kind}: the other goal`);
    assert.ok(Math.abs((g.right ? FIELD.w : 0) - d.cam.x) < 115 * d.cam.zoom * 0.5, `picture ${R.kind}: the goal is seen`);
  });
  assert.ok(Math.min(...kinds) > 0, kinds.join());
});

test('the film remembers eight seconds, in frames made once', () => {
  const st = createMatch({ seed: 2, ai: [true, true] }), t = new Tape(); let kept = null;
  for (let i = 0; i < 3000; i++) { step(st, []); const f = frameOf(st); if (f.phase !== 'play') continue; t.keep(f); if (t.n === t.size && !kept) kept = t.ring.slice(); }
  assert.equal(t.ring.length, 480); assert.ok(kept.every((o, i) => o === t.ring[i]));
  assert.ok(Math.abs(t.to - t.from - 479) < 5, `${t.to - t.from}`); assert.ok(t.events.length < 200);
  const f = t.frame(t.from + 100.5); assert.ok(Math.abs(f.tick - t.from - 100.5) < 1e-6);
  for (const k of ['next', 'drb', 'sta', 'plan', 'mood', 'danger', 'et', 'win', 'goals', 'events', 'pk', 'ctl', 'score']) assert.ok(k in f, k);
});

test('the way of a goal: passes one after another, a lone touch of the other side does not end the attack', () => {
  const t = new Tape(), e = (tick, name, actor, x) => t.events.push({ n: tick, tick, name, actor, x, y: 50 });
  e(10, 'steal', 9, 0); e(20, 'steal', 2, 10); e(30, 'pass', 2, 20); e(50, 'touch', 4, 40); e(55, 'touch', 8, 42); e(56, 'touch', 4, 43); e(60, 'pass', 4, 45); e(70, 'touch', 4, 48); e(80, 'through', 4, 50); e(100, 'touch', 1, 90); e(120, 'power', 1, 100);
  const s = t.story(0, 140);
  assert.equal(s.from, 20); assert.equal(s.shot, 120);
  assert.deepEqual(s.passes.map((p) => [p.by, p.to, p.x, p.x2]), [[2, 4, 20, 40], [4, 1, 50, 90]]);
});

test('what a goal meant, and what its man has done', () => {
  const g = (...l) => l.map(([side, slot]) => ({ side, slot }));
  assert.equal(goalWord(g([0, 1])), '선제골'); assert.equal(goalWord(g([0, 1], [1, 1])), '동점골'); assert.equal(goalWord(g([1, 1], [0, 1], [0, 2])), '역전골');
  assert.equal(goalWord(g([0, 1], [1, 1], [0, 2])), ''); assert.equal(goalWord(g([0, 1], [0, 2])), '추가골'); assert.equal(goalWord(g([0, 1], [0, 2], [1, 2])), '만회골'); assert.equal(goalWord(g([0, 1], [1, 2], [1, 3]), true), '결승골');
  assert.equal(manWord(g([0, 1], [0, 1])), '멀티골'); assert.equal(manWord(g([0, 1], [1, 1], [0, 1], [0, 1])), '해트트릭'); assert.equal(manWord(g([0, -2], [0, -2])), '');
});

test('who is named before the whistle: strength, the main man, the ground', () => {
  const team = liveTeam(null); team.players[4].ovr = 90;
  assert.equal(starOf(team), 4); assert.equal(powerOf(team), Math.round(team.players.reduce((s, p) => s + p.ovr, 0) / N));
  for (const k of Object.keys(VENUES)) assert.ok(placeName(k), k);
});

test('the end: its best man, a result once, and any key cuts it short', () => {
  for (const cut of [false, true]) {
    const s = run(goalSeed, () => {}); let done = 0, now = 1e6, frames = 0, tick = 0;
    s.show.end({ score: s.st.score.slice(), win: s.st.win, pk: null, stats: statsOf(s.st) }, () => { done += 1; });
    while (!done && frames < 1200) { const q = s.queue.splice(0); assert.ok(q.length); now += 1000 / 60; for (const f of q) f(now); frames += 1; if (!s.view.f.looks || s.view.f.cam.on === undefined) { assert.ok(s.view.f.tick >= tick); tick = s.view.f.tick; } if (cut && frames === 60) s.win.on.keydown({ key: 'a' }); }
    assert.equal(done, 1); assert.ok(cut ? frames <= 61 : Math.abs(frames / 60 - END_S.all - END_S.best) < 0.2, `${frames / 60} s`);
    // (cut short, nothing comes any more: no blade, no best man behind the result)
    if (cut) for (let i = 0; i < 240; i++) { for (const f of s.queue.splice(0)) f(now += 1000 / 60); assert.equal(s.show.cutAt, null); assert.ok(!s.show.telling && s.box.dataset.story === 'done' && !s.show.el.querySelector('.sh-in').innerHTML); }
    assert.ok(!s.win.on.keydown); s.show.destroy();
  }
});

test('without a picture there is no story, and the result comes at once', () => {
  const show = createShow({ box: null, view: { ctx: null }, me: 0 }), f = {}; let done = 0;
  assert.equal(show.frame(f, 0), f); assert.equal(show.skippable, false); show.setTeams([], []); show.end({ score: [1, 0] }, () => { done = 1; }); assert.equal(done, 1); show.destroy();
});


test('HYPERLAB plays just the decisive part of recorded goals, never in live play or reduced motion', () => {
  let pictures=0;
  run(goalSeed,(f,d,q)=>{
    q.view.preparePov=()=>{};
    if(!d.pov) return;
    pictures++;
    assert.equal(f.phase,'goal');
    assert.ok(q.show.skippable);
    assert.equal(d.pov.who,q.show.goal.who);
    assert.ok(d.tick>=d.pov.from-1 && d.tick<=d.pov.to+1);
    assert.ok(q.show.goal.film.first>0);
  });
  assert.ok(pictures>25);
  run(goalSeed,(f,d,q)=>{q.view.preparePov=()=>{};assert.ok(!d.pov);},{reduced:()=>true});
});
// (the owner's "세레머니랑 리플레이, 하이퍼랩이 들어갈때를 좀만 더 개선해줘", 2026-12-27)
test('the seams after a goal: the replay ends on the man whose eyes come next, and through his eyes nothing stands still before the cut', () => {
  let ended = 0, still = 0, most = 0, last = null, pov = 0;
  run(goalSeed, (f, d, q) => {
    q.view.preparePov = () => {}; const g = q.show.goal; if (!g || q.show.goal !== g || f.goals.length > 1) return; const t = (f.tick - g.tick) / 60, r = t - GOAL_S.joy, w = 115;
    const cut = AGAIN_S.top + leadOf('lab');
    if (d.cam && !d.pov && g.pov && r > cut - 0.3 && r < cut) { ended += 1; const h = q.view.headOf(g.who); assert.ok(Math.abs(h.x - d.cam.x + SEAM.left * w * d.cam.zoom) < 0.05 * w * d.cam.zoom && d.cam.zoom < 0.2, `him at ${r} s, zoom ${d.cam.zoom}`); }
    if (d.pov) { pov += 1; still = last !== null && d.tick - last < 0.1 ? still + 1 : 0; most = Math.max(most, still); last = d.tick; }
  });
  assert.ok(ended > 8 && pov > 200, `${ended} ${pov}`); assert.ok(most < 6, `${most} pictures of HYPERLAB stood still`);
});

test('a goal without HYPERLAB: the second replay from above has its whole way on the tape and does not stand still at its end', () => {
  // (the tape runs on after the goal for HYPERLAB: for one evening that had taken the first 0.6 s of this replay away, 2026-12-27)
  let seen = 0, still = 0, most = 0, last = null, key = null;
  run(goalSeed, (f, d, q) => {
    const g = q.show.goal; if (!g || !g.film2 || g.film2.pov || f.phase !== 'goal') return;
    if (key !== g.tick) { key = g.tick; last = null; still = 0; assert.ok(g.tick - g.film2.from > 5.3 * 60, `it begins ${((g.tick - g.film2.from) / 60).toFixed(2)} s before the goal`); }
    seen += 1; still = last !== null && d.tick - last < 0.1 ? still + 1 : 0; most = Math.max(most, still); last = d.tick;
  });
  assert.ok(seen > 200, `${seen}`); assert.ok(most < 6, `${most} pictures stood still`);
});

test('the blade comes in before the end of what the director tells, and does not stand there all at once', () => {
  const s = stage({ self: true }), f = { ...frameOf(createMatch({ seed: 3 })), phase: 'play' }; let now = 0, before = 0, told = false; s.show.frame(f, now);
  s.show.story([{ kind: 'stand', who: 1, s: 1.3, mood: '' }], f, now);
  for (let i = 0; i < 150; i++) { now += 1000 / 60; s.view.setFrame(s.show.frame(f, now)); if (s.show.telling) { told = true; if (s.show.cutAt !== null && s.show.cutAt > now) before += 1; } }
  assert.ok(told && !s.show.telling); assert.ok(before >= 13 && before <= 17, `${before} pictures`);
});

test('eligible slow pieces choose the keeper for saves, shooter for misses',()=>{
  const {show,view}=stage();
  view.preparePov=()=>{};
  show.tape.keep({...frameOf(createMatch({seed:3})),tick:300});
  const shot=(moment,strike=320)=>show.shots([['slow','both',1.6,'']],{by:1,gk:13,tick:348,strike,from:314,moment,e:{name:'miss'}})[0];
  // (every second moment that could have it, from the first on, goals, saves and misses counted together: the owner's "하이퍼랩은 나올 상황 발생하면 2번중에 1번만", 2026-12-26)
  assert.equal(shot('save').pov.who,13);
  assert.ok(!shot('save').pov, 'the second time it is the plain slow piece');
  assert.equal(shot('miss').pov.who,1);
  assert.ok(!shot('miss',null).pov);
  assert.ok(!shot('miss').pov); assert.equal(shot('save').pov.who,13);
  // (the moment itself is over before the blade of the cut sets off, through his eyes and from above; a long way to it does not become a hurry)
  for (let i = 0; i < 4; i++) { const q = shot('save'), at = (348 - q.from) / 60 / q.rate; assert.ok(at <= q.s - WIPE_S - SAVE_S + 1e-9, `the save at ${at} s of ${q.s}`); assert.ok(q.rate <= 0.75, `${q.rate}`); }
});
console.log(`\n${n} passed, ${bad} failed`);
if (bad) process.exitCode = 1;
