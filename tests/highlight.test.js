// node tests/highlight.test.js - game/highlight.js: the scripts of the 2D match scenes (buildScenes, sceneAt).
// Nobody can watch a scene here, so the scripts themselves are checked over many matches: everybody stays on the
// pitch, a pass arrives where its receiver is, the ball ends where the scene says (in the goal, at the keeper, on
// the post, wide), nobody stands in the way of a shot, nobody runs faster than a sprint, timelines never overlap.
process.env.TZ = 'Asia/Seoul';

import assert from 'node:assert/strict';
import * as D from '../game/data.js';
import * as H from '../game/highlight.js';

const db = D.buildDB();
const tests = [];
const test = (name, fn) => tests.push([name, fn]);
const clone = (x) => JSON.parse(JSON.stringify(x));
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

const teamOf = (sq) => ({ name: sq.label, players: sq.cardIds.map((id) => { const c = db.byId[id]; return { id: c.id, name: c.name, pos: c.pos, ovr: c.ovr }; }) });
const fiveOf = (t) => ({ ...t, players: [t.players.find((p) => p.pos === 'GK'), ...t.players.filter((p) => p.pos !== 'GK').slice(0, 4)] });

/** A made-up match for a seed: two squads, 0..5 goals by players of either side, sorted by minute like sim.js does. */
function matchOf(seed, { five = false, goals = null } = {}) {
  const r = D.mulberry32(seed * 7919 + 13);
  let home = teamOf(db.squads[Math.floor(r() * db.squads.length)]);
  let away = teamOf(db.squads[Math.floor(r() * db.squads.length)]);
  if (five) { home = fiveOf(home); away = fiveOf(away); }
  const n = goals === null ? Math.floor(r() * 6) : goals;
  const scorers = [];
  for (let i = 0; i < n; i++) {
    const dt = r() < 0.5;
    const t = dt ? home : away;
    const p = t.players[Math.floor(r() * t.players.length)];
    scorers.push({ team: dt ? 'DT' : 'OP', id: p.id, name: p.name, minute: 1 + Math.floor(r() * 30) });
  }
  scorers.sort((a, b) => a.minute - b.minute);
  return { scorers, home, away, seed };
}

const SEEDS = Array.from({ length: 360 }, (_, i) => i + 1);
/** Every scene of the sample: [{ sc, tag }] (seven-a-side, and every fourth match five-a-side). */
const SAMPLE = [];
for (const seed of SEEDS) {
  const m = matchOf(seed, { five: seed % 4 === 0 });
  for (const sc of H.buildScenes({ ...m, extras: 2 })) SAMPLE.push({ sc, tag: `seed ${seed} ${sc.type}/${sc.kind}${sc.mirror ? ' mirrored' : ''}`, m });
}
const shotCue = (sc) => sc.cues.filter((c) => c.type === 'shot' || c.type === 'header').pop();
const lastCue = (sc) => sc.cues[sc.cues.length - 1];

test('the same match gives the same scenes, as plain data', () => {
  for (const seed of [1, 2, 3, 50, 77]) {
    const m = matchOf(seed);
    const a = H.buildScenes({ ...m, extras: 2 });
    const b = H.buildScenes({ ...clone(m), extras: 2 });
    assert.deepEqual(a, b, `seed ${seed}`);
    assert.deepEqual(clone(a), a, 'JSON-safe');
  }
  const m = matchOf(9, { goals: 3 });
  assert.notDeepEqual(H.buildScenes({ ...m, seed: 1 }), H.buildScenes({ ...m, seed: 2 }), 'another seed, another script');
});

test('one goal scene per scorer, in the order of the match', () => {
  let seen = 0;
  for (const seed of SEEDS.slice(0, 120)) {
    const m = matchOf(seed);
    const scenes = H.buildScenes({ ...m, extras: 2 });
    const goals = scenes.filter((s) => s.kind === 'goal');
    assert.equal(goals.length, m.scorers.length, `seed ${seed}`);
    assert.deepEqual(goals.map((s) => s.goal), m.scorers.map((_, i) => i), 'scene.goal = the index in scorers, in order');
    goals.forEach((s, i) => {
      const g = m.scorers[i];
      assert.equal(s.minute, g.minute);
      assert.equal(s.side, g.team === 'DT' ? 'home' : 'away');
      assert.equal(s.shooter.id, g.id);
      assert.equal(s.shooter.name, g.name);
      const def = g.team === 'DT' ? m.away : m.home;
      assert.equal(s.keeper.id, def.players.find((p) => p.pos === 'GK').id, 'the other side\'s goalkeeper');
      if (s.passer) {
        const att = g.team === 'DT' ? m.home : m.away;
        assert.ok(att.players.some((p) => p.id === s.passer.id) && s.passer.id !== s.shooter.id && s.passer.pos !== 'GK', 'the passer is a team-mate in the field');
      }
      seen += 1;
    });
    for (let i = 1; i < scenes.length; i++) assert.ok(scenes[i].minute >= scenes[i - 1].minute, 'by minute');
  }
  assert.ok(seen > 200);
});

test('chances that are not goals: never at a goal\'s minute, never a goal, and they change nothing', () => {
  for (const seed of SEEDS.slice(0, 120)) {
    const m = matchOf(seed);
    const none = H.buildScenes({ ...m, extras: 0 });
    const two = H.buildScenes({ ...m, extras: 2 });
    assert.ok(none.every((s) => s.kind === 'goal') && none.length === m.scorers.length, 'extras 0: only the goals');
    const extra = two.filter((s) => s.kind !== 'goal');
    assert.deepEqual(two.filter((s) => s.kind === 'goal'), none, 'the goal scenes are the same with and without chances');
    const minutes = new Set(m.scorers.map((g) => g.minute));
    for (const s of extra) {
      assert.ok(['save', 'post', 'wide'].includes(s.kind));
      assert.equal(s.goal, null);
      assert.ok(!minutes.has(s.minute), `seed ${seed}: a chance at a goal's minute`);
      assert.ok(s.minute >= 1 && s.minute <= 30);
      assert.notEqual(s.type, 'rebound');
    }
    assert.equal(new Set(extra.map((s) => s.minute)).size, extra.length, 'two chances never share a minute');
    const want = m.scorers.length >= 6 ? 0 : m.scorers.length >= 4 ? 1 : 2;
    assert.equal(extra.length, want, `seed ${seed}: ${m.scorers.length} goals`);
  }
  assert.equal(H.buildScenes({ ...matchOf(5, { goals: 0 }), extras: 2 }).length, 2, 'a 0:0 still shows two chances');
  assert.equal(H.buildScenes({ ...matchOf(5, { goals: 6 }), extras: 2 }).filter((s) => s.kind !== 'goal').length, 0, 'six goals: no chance is added');
});

test('every pattern is used, with its Korean name', () => {
  const seen = {};
  for (const { sc } of SAMPLE) { seen[sc.type] = (seen[sc.type] || 0) + 1; assert.ok(sc.typeName && typeof sc.typeName === 'string'); }
  for (const t of H.SCENE_TYPES) assert.ok(seen[t] > 15, `${t}: ${seen[t] || 0} scenes`);
  assert.equal(Object.keys(seen).length, H.SCENE_TYPES.length);
  for (const { sc } of SAMPLE) {
    if (sc.type === 'solo') assert.equal(sc.passer, null, 'a solo run has no passer');
    else assert.ok(sc.passer, `${sc.type} has a passer`);
    assert.equal(sc.assist, !!sc.passer && sc.type !== 'rebound', 'a saved shot is not an assist');
    assert.equal(sc.keys.keeper, 'gk');
    assert.equal(sc.actors.filter((a) => a.role === 'shooter').length, 1);
    assert.equal(sc.actors.find((a) => a.key === sc.keys.shooter).id, sc.shooter.id);
    if (sc.passer) assert.equal(sc.actors.find((a) => a.key === sc.keys.passer).id, sc.passer.id);
    assert.equal(sc.actors.find((a) => a.key === 'gk').team, 'def');
    assert.ok(sc.actors.filter((a) => a.team === 'att').length >= 1 && sc.actors.filter((a) => a.team === 'def').length >= 2);
    assert.equal(new Set(sc.actors.map((a) => a.key)).size, sc.actors.length, 'actor keys are unique');
  }
});

test('timelines: steps of one actor never overlap, cues are in order, one closing cue', () => {
  for (const { sc, tag } of SAMPLE) {
    const by = {};
    for (const s of sc.steps) (by[s.who] || (by[s.who] = [])).push(s);
    for (const [who, list] of Object.entries(by)) {
      assert.ok(who === 'ball' || sc.actors.some((a) => a.key === who), `${tag}: step of unknown ${who}`);
      let end = 0;
      for (const s of list) {
        assert.ok(s.t0 >= end && s.t1 >= s.t0 && s.t0 >= 0 && s.t1 <= sc.ms, `${tag}: ${who} ${s.t0}-${s.t1} after ${end} (scene ${sc.ms})`);
        end = s.t1;
      }
    }
    const closing = ['goal', 'save', 'post', 'wide'];
    const last = lastCue(sc);
    assert.equal(last.type, sc.kind, `${tag}: the last cue closes the scene`);
    assert.equal(sc.cues.filter((c) => c.type === sc.kind).length, 1, tag);
    for (let i = 1; i < sc.cues.length; i++) assert.ok(sc.cues[i].t >= sc.cues[i - 1].t, `${tag}: cues in order`);
    const shot = shotCue(sc);
    assert.ok(shot && shot.t < last.t && last.t < sc.ms, `${tag}: shot, then the end, then a moment to see it`);
    const early = sc.cues.filter((c) => closing.includes(c.type) && c !== last);
    assert.ok(early.length === (sc.type === 'rebound' ? 1 : 0), `${tag}: only the 리바운드 has a save before its end`);
    assert.ok(sc.slow && sc.slow.t0 < sc.slow.t1 && sc.slow.t1 <= last.t && sc.slow.rate > 0 && sc.slow.rate < 1, `${tag}: slow motion around the shot`);
    assert.equal(sc.end.where, { goal: 'goal', save: 'keeper', post: 'post', wide: 'wide' }[sc.kind]);
  }
});

test('everybody stays on the pitch and the ball in the picture', () => {
  const V = H.PITCH.view;
  for (const { sc, tag } of SAMPLE) {
    for (let t = 0; t <= sc.ms; t += 40) {
      const now = H.sceneAt(sc, t);
      for (const a of sc.actors) {
        const p = now.actors[a.key];
        assert.ok(p.x >= 1.9 && p.x <= 98.1 && p.y >= 1.4 && p.y <= 73.1, `${tag}: ${a.key} at ${p.x.toFixed(1)}, ${p.y.toFixed(1)} (t ${t})`);
      }
      const b = now.ball;
      assert.ok(b.x >= V.x + 1 && b.x <= V.x + V.w - 1 && b.y >= V.y + 0.9 && b.y <= V.y + V.h - 1, `${tag}: ball at ${b.x.toFixed(1)}, ${b.y.toFixed(1)} (t ${t})`);
      assert.ok(b.h >= 0 && b.h <= 1.2, `${tag}: ball height ${b.h}`);
    }
    const gk = sc.actors.find((a) => a.key === 'gk');
    assert.ok(Math.abs(gk.x - 50) < 0.01 && gk.y < 4, 'the keeper starts on his line');
  }
});

test('a pass arrives at its receiver, and the shot starts at the shooter\'s feet', () => {
  let passes = 0;
  for (const { sc, tag } of SAMPLE) {
    for (const c of sc.cues) {
      if (!c.to) continue;
      passes += 1;
      assert.ok(c.type === 'pass' || c.type === 'cross');
      assert.ok(c.at > c.t, `${tag}: a pass takes time`);
      const now = H.sceneAt(sc, c.at);
      assert.ok(dist(now.ball, now.actors[c.to]) <= 2.1, `${tag}: the ball is ${dist(now.ball, now.actors[c.to]).toFixed(2)} from ${c.to} when it arrives`);
      const from = H.sceneAt(sc, c.t);
      const giver = sc.actors.filter((a) => a.team === 'att').map((a) => dist(from.ball, from.actors[a.key])).sort((x, y) => x - y)[0];
      assert.ok(giver <= 2.1, `${tag}: a team-mate has the ball when it is passed (${giver.toFixed(2)})`);
    }
    const shot = shotCue(sc);
    const now = H.sceneAt(sc, shot.t);
    assert.ok(dist(now.ball, now.actors[sc.keys.shooter]) <= 2.1, `${tag}: the shot starts ${dist(now.ball, now.actors[sc.keys.shooter]).toFixed(2)} from the shooter`);
    if (sc.type === 'cross') assert.ok(now.ball.h > 0.3, `${tag}: a cross is met in the air`);
  }
  assert.ok(passes > 800);
});

test('the ball ends where the scene says: in the goal, at the keeper, on the post, wide', () => {
  const G = H.PITCH.goal;
  const count = { goal: 0, save: 0, post: 0, wide: 0 };
  for (const { sc, tag } of SAMPLE) {
    const end = lastCue(sc);
    const now = H.sceneAt(sc, end.t);
    const b = now.ball;
    count[sc.kind] += 1;
    assert.ok(Math.abs(b.x - sc.end.x) < 0.02 && Math.abs(b.y - sc.end.y) < 0.02, `${tag}: scene.end is where the ball is at the closing cue`);
    if (sc.kind === 'goal') {
      assert.ok(b.x > G.x0 + 1.2 && b.x < G.x1 - 1.2 && b.y < 0 && b.y > -G.depth, `${tag}: in the goal mouth (${b.x}, ${b.y})`);
      const after = H.sceneAt(sc, sc.ms);
      assert.ok(Math.abs(after.ball.x - b.x) < 0.01 && Math.abs(after.ball.y - b.y) < 0.01, `${tag}: the ball stays in the net`);
      assert.ok(dist(after.actors.gk, b) >= 3, `${tag}: the keeper is ${dist(after.actors.gk, b).toFixed(2)} from the ball`);
    } else if (sc.kind === 'save') {
      assert.ok(dist(now.actors.gk, b) <= 1.6, `${tag}: at the keeper (${dist(now.actors.gk, b).toFixed(2)})`);
      const after = H.sceneAt(sc, sc.ms).ball;
      assert.ok((after.x < G.x0 - 2 || after.x > G.x1 + 2) && after.y < 0, `${tag}: pushed round the post (${after.x}, ${after.y})`);
    } else if (sc.kind === 'post') {
      assert.ok(Math.min(Math.abs(b.x - G.x0), Math.abs(b.x - G.x1)) <= 0.2 && Math.abs(b.y) <= 0.5, `${tag}: on a post (${b.x}, ${b.y})`);
      const after = H.sceneAt(sc, sc.ms).ball;
      assert.ok(after.y > 5 && (after.x < G.x0 || after.x > G.x1), `${tag}: it comes back out (${after.x}, ${after.y})`);
    } else {
      assert.ok((b.x < G.x0 - 2 || b.x > G.x1 + 2) && b.y < -G.depth, `${tag}: past the post, behind the line (${b.x}, ${b.y})`);
    }
  }
  for (const k of Object.keys(count)) assert.ok(count[k] > 40, `${k}: ${count[k]}`);
});

test('nobody stands in a shot, and a goal passes the keeper clearly', () => {
  for (const { sc, tag } of SAMPLE) {
    const shot = shotCue(sc);
    const end = lastCue(sc);
    for (let t = shot.t; t <= end.t; t += 10) {
      const now = H.sceneAt(sc, t);
      const b = now.ball;
      for (const a of sc.actors) {
        if (a.key === sc.keys.shooter) continue;
        const d = dist(now.actors[a.key], b);
        if (a.key !== 'gk') assert.ok(d >= 3.2 || b.h >= 0.3, `${tag}: ${a.key} is ${d.toFixed(2)} from the ball in flight (t ${t})`);
        else if (sc.kind === 'goal' && b.y > -0.4 && b.h < 0.15 && sc.type !== 'counter') assert.ok(d >= 3.3, `${tag}: the ball passes ${d.toFixed(2)} from the keeper (t ${t})`);
      }
    }
    if (sc.type === 'counter') assert.ok(sc.steps.some((s) => s.who === 'ball' && s.shot && s.loft >= 0.25), `${tag}: the counter ends with a dink over the keeper`);
  }
});

test('nobody runs faster than a sprint, and nobody starts on top of somebody else', () => {
  let top = 0;
  for (const { sc, tag } of SAMPLE) {
    let prev = H.sceneAt(sc, 0);
    for (let t = 20; t <= sc.ms; t += 20) {
      const now = H.sceneAt(sc, t);
      for (const a of sc.actors) {
        const v = dist(now.actors[a.key], prev.actors[a.key]) / 0.02;   // units a second
        if (a.key !== 'gk') { top = Math.max(top, v); assert.ok(v <= 36, `${tag}: ${a.key} moves at ${v.toFixed(1)} units/s (t ${t})`); }
        else assert.ok(v <= 60, `${tag}: the keeper moves at ${v.toFixed(1)} units/s (t ${t})`);
      }
      prev = now;
    }
    for (let i = 0; i < sc.actors.length; i++) {
      for (let j = i + 1; j < sc.actors.length; j++) {
        assert.ok(dist(sc.actors[i], sc.actors[j]) >= 3.6, `${tag}: ${sc.actors[i].key} and ${sc.actors[j].key} start ${dist(sc.actors[i], sc.actors[j]).toFixed(2)} apart`);
      }
    }
  }
  assert.ok(top > 15, `somebody does sprint (${top.toFixed(1)})`);
});

test('a ground pass is not played through a defender', () => {
  let low = 0;
  let all = 0;
  for (const { sc } of SAMPLE) {
    const shot = shotCue(sc);
    for (let t = 300; t < shot.t; t += 20) {
      const now = H.sceneAt(sc, t);
      const b = now.ball;
      if (b.h > 0.2 || !b.step || b.step.carry) continue;
      for (const a of sc.actors) {
        if (a.team !== 'def' || a.key === 'gk') continue;
        all += 1;
        if (dist(now.actors[a.key], b) < 1.8) low += 1;
      }
    }
  }
  assert.ok(all > 50000, `${all} samples`);
  assert.ok(low / all < 0.0005, `${low} of ${all} samples have a defender on a pass`);
});

test('small teams, a goalkeeper who scores, a scorer nobody knows, a team of two', () => {
  // five-a-side (the 5 대 5 twist): GK + 4
  const m5 = matchOf(11, { five: true, goals: 4 });
  const s5 = H.buildScenes({ ...m5, extras: 2 });
  assert.equal(s5.filter((s) => s.kind === 'goal').length, 4);
  for (const s of s5) { assert.ok(s.actors.length <= 9, `five-a-side: ${s.actors.length} on the pitch`); assert.ok(s.actors.filter((a) => a.team === 'def').length === 5); }
  // the goalkeeper scores: he is on the pitch as an attacker
  const m = matchOf(3, { goals: 0 });
  const gk = m.home.players.find((p) => p.pos === 'GK');
  const sg = H.buildScenes({ ...m, scorers: [{ team: 'DT', id: gk.id, name: gk.name, minute: 9 }], extras: 0 });
  assert.equal(sg.length, 1);
  assert.equal(sg[0].shooter.id, gk.id);
  assert.ok(sg[0].actors.some((a) => a.team === 'att' && a.id === gk.id && a.role === 'shooter'));
  // a scorer who is not in the list still gets his scene
  const su = H.buildScenes({ ...m, scorers: [{ team: 'OP', id: 'nobody', name: '모르는 선수', minute: 4 }], extras: 0 });
  assert.equal(su.length, 1);
  assert.equal(su[0].shooter.name, '모르는 선수');
  assert.equal(su[0].side, 'away');
  // a keeper and one player: nobody to pass, so it is a solo run
  const two = { name: '둘', players: [m.home.players.find((p) => p.pos === 'GK'), m.home.players.find((p) => p.pos === 'FW')] };
  for (let seed = 1; seed <= 12; seed++) {
    const st = H.buildScenes({ scorers: [{ team: 'DT', id: two.players[1].id, name: two.players[1].name, minute: 3 }], home: two, away: m.away, seed, extras: 1 });
    const g = st.find((s) => s.kind === 'goal');
    assert.equal(g.type, 'solo');
    assert.equal(g.passer, null);
    assert.equal(g.keys.passer, null);
    assert.equal(g.assist, false);
    assert.ok(st.filter((s) => s.kind !== 'goal').every((s) => s.side === 'away' || s.type === 'solo'), 'their chances are solo runs too');
  }
});

test('what cannot be read gives no scenes and never throws', () => {
  const m = matchOf(1);
  assert.deepEqual(H.buildScenes(), []);
  assert.deepEqual(H.buildScenes({}), []);
  assert.deepEqual(H.buildScenes({ scorers: m.scorers, home: null, away: m.away }), []);
  assert.deepEqual(H.buildScenes({ scorers: m.scorers, home: { players: [] }, away: m.away }), []);
  assert.ok(Array.isArray(H.buildScenes({ scorers: 'x', home: m.home, away: m.away, seed: 'abc', extras: 'many' })));
  assert.ok(Array.isArray(H.buildScenes({ scorers: [null, 5, { team: 'DT' }], home: m.home, away: m.away, seed: NaN })));
  const odd = { name: 7, players: [{ id: 1, pos: 'XX' }, { name: null, pos: 'GK', ovr: 'abc' }, null, 'x'] };
  const sc = H.buildScenes({ scorers: [{ team: 'OP', id: 1, minute: 0 }], home: m.home, away: odd, seed: 4, extras: 2 });
  assert.equal(sc.filter((s) => s.kind === 'goal').length, 1);
  assert.equal(sc.find((s) => s.kind === 'goal').minute, 1, 'a minute under 1 is the first minute');
  // the player without a document: a harmless stand-in
  const none = H.mountHighlight(null);
  assert.equal(none.el, null);
  none.skip(); none.destroy();
  return none.play({});
});

test('lengths and colours', () => {
  const lens = SAMPLE.map(({ sc }) => H.sceneDuration(sc)).sort((a, b) => a - b);
  assert.ok(lens[0] >= 3600 && lens[lens.length - 1] <= 6000, `scenes take ${lens[0]}..${lens[lens.length - 1]} ms`);
  const goals = SAMPLE.filter(({ sc }) => sc.kind === 'goal').map(({ sc }) => H.sceneDuration(sc));
  assert.ok(Math.min(...goals) >= 4500 && Math.max(...goals) <= 6000, `goal scenes take ${Math.min(...goals)}..${Math.max(...goals)} ms`);
  assert.ok(H.SCENE_MS >= 4500 && H.SCENE_MS <= 6000);
  const sc = SAMPLE[0].sc;
  assert.equal(H.sceneDuration(sc, 2), Math.round(H.sceneDuration(sc) / 2));
  assert.equal(H.sceneDuration(null), 0);
  assert.equal(H.kitColor('#5cc8ff'), '#5cc8ff');
  assert.equal(H.kitColor('#FFD23F'), '#ffd23f');
  assert.equal(H.kitColor('#1ed760'), '#1ed760', 'the bright green stands out from the grass');
  for (const bad of ['#ffffff', '#fafafa', '#27853f', '#1b6a31', 'red', '', null, undefined, 12]) assert.equal(H.kitColor(bad), '#ff5a36', `${bad}`);
});

// ---------------------------------------------------------------------------

let failed = 0;
for (const [name, fn] of tests) {
  try {
    await fn();
    console.log(`ok   ${name}`);
  } catch (err) {
    failed += 1;
    console.log(`FAIL ${name}`);
    console.log(err && err.stack ? err.stack.split('\n').slice(0, 12).join('\n') : err);
  }
}
const kinds = {};
for (const { sc } of SAMPLE) kinds[sc.kind] = (kinds[sc.kind] || 0) + 1;
console.log(`Scenes checked: ${SAMPLE.length} (${Object.entries(kinds).map(([k, n]) => `${k} ${n}`).join(', ')}) from ${SEEDS.length} matches`);
console.log(`\nhighlight.test.js: ${tests.length - failed}/${tests.length} tests passed`);
if (failed) process.exitCode = 1;
