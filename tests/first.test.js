// node tests/first.test.js - 첫 경기 (first.js): who may play it, whom he borrows, the words on the pitch, how it ends, and that a beginner has a real chance.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as D from '../game/data.js';
import * as F from '../game/first.js';
import * as L from '../game/logic.js';
import * as S from '../game/live-sim.js';
import { INTRO_KEY, introDue } from '../game/intro.js';
import { namesOf } from '../game/live-input.js';
import { LEVELS } from '../game/live-tactics.js';

const db = D.buildDB(), tests = [], test = (name, fn) => tests.push([name, fn]);
const NOW = new Date(2026, 11, 26, 17), src = (f) => fs.readFileSync(new URL(`../game/${f}`, import.meta.url), 'utf8');

test('only before the first draft: a save that has drafted, or stands in a draft, never gets it', () => {
  const save = L.newSave(NOW);
  assert.equal(F.firstOpen(save), true);
  L.startDraft(save, '321', NOW);
  assert.equal(F.firstOpen(save), false);
  assert.equal(F.firstOpen({ stats: { drafts: 1 } }), false);
  assert.equal(F.firstOpen(null), false);
  // the button itself: the intro shows by itself only then, and only greet() asks for it
  assert.equal(introDue({ stats: { drafts: 3 } }, { getItem: () => null }), false);
  assert.equal(introDue(L.newSave(NOW), { getItem: (k) => (k === INTRO_KEY ? '1' : null) }), false);
  for (const name of fs.readdirSync(new URL('./saves', import.meta.url)).filter((n) => /^(mid|late|pk).*\.json$/.test(n))) {
    const raw = JSON.parse(fs.readFileSync(new URL(`./saves/${name}`, import.meta.url), 'utf8')), old = L.migrate(raw.save || raw, NOW);
    assert.equal(F.firstOpen(old), false, name);
  }
  const app = src('app.js');
  assert.equal(app.split('play: true').length, 2, 'one place asks for the button');
  assert.match(app, /playIntro\(app\)\.catch/, '설정 > 인트로 보기 has none');
});

test('it is offered until the match has reached its end or a draft has begun, and never to a save from before', () => {
  const save = L.newSave(NOW), kept = {}, win = { localStorage: { getItem: (k) => (k in kept ? kept[k] : null), setItem: (k, v) => { kept[k] = v; } } }, at = () => F.offerDue(save, win.localStorage);
  assert.equal(at(), false, 'somebody from before the offer has no mark');
  F.noteOffer(win, 'open'); assert.equal(at(), true);
  save.settings.tutorial = true; assert.equal(at(), true, 'the tutorial on the way does not take it away');
  assert.equal(F.offerDue({ stats: { drafts: 1 } }, win.localStorage), false);
  const drafting = L.newSave(NOW); L.startDraft(drafting, '321', NOW); assert.equal(F.offerDue(drafting, win.localStorage), false);
  F.noteOffer(win, 'done'); assert.equal(at(), false);
  F.noteOffer(win, 'open'); assert.equal(at(), false, 'the end was reached once');
  const shut = { get localStorage() { throw new Error('denied'); } }; F.noteOffer(shut, 'open'); assert.equal(F.offerDue(save, null), false);
  assert.match(src('intro.js'), /if \(!play\) timer = setTimeout\(\(\) => finish\('done'\), INTRO_TITLE_MS\)/, 'the title waits while the button is on it');
});

test('it ends with his goal, told to its end; a very early one lets it go on, a goal against never ends it', () => {
  const f = (o) => ({ phase: 'play', clock: 30, goals: [], score: [0, 0], ball: { x: S.FIELD.w / 2 }, ...o }), my = { side: 0, slot: 6 }, his = { side: 1, slot: 6 };
  assert.equal(F.firstDone(f({ clock: 70 })), false);
  assert.equal(F.firstDone(f({ phase: 'goal', goals: [my], score: [1, 0] })), false, 'the story is still told');
  assert.equal(F.firstDone(f({ phase: 'ready', goals: [my], score: [1, 0] })), true);
  assert.equal(F.firstDone(f({ phase: 'ready', goals: [his, my], score: [1, 1] })), true, 'the equaliser too');
  assert.equal(F.firstDone(f({ phase: 'ready', goals: [his], score: [0, 1] })), false);
  const early = { goals: [my], score: [1, 0] };
  assert.equal(F.firstDone(f({ ...early, phase: 'ready', clock: 12 })), false);
  assert.equal(F.firstDone(f({ ...early, clock: 30 })), false);
  assert.equal(F.firstDone(f({ ...early, clock: 41 })), true);
  assert.equal(F.firstDone(f({ ...early, clock: 41, ball: { x: S.FIELD.w * 0.8 } })), false, 'not in the middle of an attack');
  assert.equal(F.firstDone(f({ goals: [my, his], score: [1, 1], clock: 41 })), false, 'level again: he may win it');
  assert.equal(F.firstDone(f({ phase: 'ready', goals: [my, my], score: [2, 0], clock: 15 })), true);
});

test('a goal against is told in about five seconds until the ball is live again', () => {
  const h = F.firstMatch(db, 1), t = (x) => S.liveTeam({ formation: x.formation, players: x.players });
  let st = null, from = 0;
  for (let seed = 1; !from && seed < 40; seed++) {   // (nobody plays for him: sooner or later one goes in)
    st = S.createMatch({ home: t(h.team), away: t(h.opp), seed, ai: [false, true], seconds: h.seconds, level: 'normal' });   // (쉬움 lets a side that does nothing alone since 2026-12-27; the time is the same)
    for (let x = 0; !(from && st.phase === 'play') && st.phase !== 'over';) {
      if (st.phase === 'goal' && !from) { assert.equal(st.goals[0].side, 1); from = st.tick; }
      if (from && st.phase === 'goal' && st.tick - from > F.AGAINST_S * S.TICK_HZ) x = 1;   // live.js firstGoes
      S.step(st, [S.readInput({ mx: 0, my: 0, a: 0, b: 0, x }), null]);
    }
  }
  assert.ok(from, 'a goal was let in');
  const s = (st.tick - from) / S.TICK_HZ; assert.ok(s > 4 && s < 5.6, `${s} s`);
});

test('two teams of seven from the lab squads, level on paper, the borrowed one named so, the computer on 쉬움 and the title says it', () => {
  const h = F.firstMatch(db, 5), mean = (l) => l.reduce((s, p) => s + p.ovr, 0) / l.length;
  assert.equal(h.team.name, '빌린 팀');
  assert.equal(h.team.players.length, 7); assert.equal(h.opp.players.length, 7);
  for (const p of [...h.team.players, ...h.opp.players]) assert.equal(db.byId[p.id], p);
  assert.ok(Math.abs(mean(h.team.players) - mean(h.opp.players)) < 3);
  assert.equal(h.edge, null, 'nobody plays above his cards');
  assert.equal(LEVELS.find((l) => l.id === h.level).name, '쉬움');
  assert.match(h.def.name, /쉬움/);
  assert.ok(h.friendly && h.first && h.seconds >= 60 && h.seconds <= 90);
  assert.equal(F.firstMatch({ squads: [] }), null);
});

test('one word at a time, only until it is done', () => {
  const none = { run: 0, shot: 0, pass: 0, win: 0, far: false }, ball = (o) => ({ mine: true, x: 0.5, near: 20, theirs: false, ...o });
  assert.equal(F.wordFor(none, ball()), 'run');
  assert.equal(F.wordFor(none, ball({ x: 0.8 })), 'shot', 'before the goal the shot comes first');
  const ran = { ...none, run: 2 };
  assert.equal(F.wordFor(ran, ball()), 'goal');
  assert.equal(F.wordFor(ran, ball({ near: 3 })), 'pass');
  assert.equal(F.wordFor(ran, { mine: false, x: 0.5, near: 3, theirs: true }), 'win');
  const all = { run: 2, shot: 2, pass: 1, win: 1, far: true };
  for (const at of [ball(), ball({ x: 0.9, near: 1 }), { mine: false, x: 0.5, near: 3, theirs: true }]) assert.equal(F.wordFor(all, at), '');
  for (const d of ['keys', 'touch', 'pad']) for (const w of ['run', 'goal', 'shot', 'pass', 'win']) {
    const { text } = F.sayOf(w, d, namesOf(d)), plain = text.replace(/<\/?b>/g, '');
    assert.ok(plain && plain.length <= 28 && !/[<>]|undefined/.test(plain), `${d} ${w}: ${plain}`);
    assert.equal(text.split('<b>').length, text.split('</b>').length, text);
  }
  assert.equal(F.sayOf('win', 'touch', namesOf('touch')).text, '상대에게 붙어서 <b>태클</b>');
  assert.match(F.sayOf('run', 'touch', namesOf('touch')).text, /스틱<\/b>으로/);
  assert.match(F.sayOf('run', 'keys', namesOf('keys')).text, /방향키<\/b>로/);
});

test('the guide says it over the pitch, lights the control, and is quiet while a story is told', () => {
  const part = () => { const c = new Set(); return { hidden: false, innerHTML: '', setAttribute() {}, classList: { add: (x) => c.add(x), remove: (x) => c.delete(x), has: (x) => c.has(x) } }; };
  const stick = part(), a = part(), b = part(), stage = { append() {} };
  const root = { ownerDocument: { createElement: part, defaultView: null }, querySelector: (q) => ({ '#lv-stage': stage, '#lv-stick': stick, '#lv-a': a, '#lv-b': b })[q] || null };
  const g = new F.Guide(root), o = { device: 'touch', names: namesOf('touch'), moving: true, told: false };
  const st = S.createMatch({ home: S.liveTeam({}), away: S.liveTeam({}), seed: 1, ai: [false, true] });
  while (st.phase === 'ready') S.step(st, [S.readInput(null), null]);
  const f = S.frameOf(st);
  g.frame({ ...f, phase: 'ready' }, 0, o); assert.equal(g.el.hidden, true);
  g.frame(f, 100, o); assert.equal(g.el.hidden, false); assert.match(g.el.innerHTML, /스틱/); assert.ok(stick.classList.has('is-lit'));
  g.frame(f, 200, { ...o, told: true }); assert.equal(g.el.hidden, true); assert.ok(!stick.classList.has('is-lit'));
  for (const name of ['shot', 'pass', 'steal']) { g.event({ name, actor: 9 }); g.event({ name, actor: 3 }); }
  assert.deepEqual([g.k.shot, g.k.pass, g.k.win], [1, 1, 1], 'what the opponent does teaches nothing');
});

test('the end says the score as it is, names a man of the match, and leads to the draft', () => {
  const men = ['하나', '둘', '셋', '넷', '다섯', '여섯', '일곱'], say = (...a) => { const w = F.endWords(...a); return `${w.big} | ${w.next} | ${w.why} | ${w.can}`; };
  assert.equal(say([1, 0], [{ side: 0, slot: 6 }], men), '첫 골! 1 : 0 | 이제 내 팀을 뽑아요 | 골을 넣은 일곱 선수 | 드래프트에서 뽑을 수 있는 선수예요');
  assert.match(say([2, 1], [{ side: 0, slot: 6 }, { side: 1, slot: 2 }, { side: 0, slot: 4 }], men), /^2 : 1 .*골을 넣은 다섯 선수/);
  assert.equal(say([0, 1], [{ side: 1, slot: 6 }], men, 1), '0 : 1 | 아쉬워요. 이제 내 팀을 뽑아요 | 빌린 팀에서 가장 잘 뛴 둘 선수 | 드래프트에서 뽑을 수 있는 선수예요');
  assert.match(say([0, 0], [], men, 0), /^0 : 0 \| 이제 내 팀을 뽑아요 \| 빌린 팀에서 가장 잘 뛴 하나/);
  assert.match(say([1, 0], [{ side: 0, slot: -3 }], men), /^1 : 0 \| .*\|  \| 내 팀으로 리그/, 'an own goal is not his, and nobody is named without a reason');
  const html = F.endHTML([0, 0], []);
  assert.match(html, /이제 내 팀을 뽑아요/); assert.match(html, /data-act="first-draft"/);
  assert.ok(!/보상|코인|트로피|승리|초 만에/.test(html + say([1, 0], [{ side: 0, slot: 6 }], men)));
});

test('every man it can name does come in a spin of the draft', () => {
  const want = new Set(F.firstMatch(db, 1).team.players.map((p) => p.id)), rng = D.mulberry32(9);
  for (let k = 0; k < 6000 && want.size; k++) {
    const save = L.newSave(NOW); save.coins = 1e6; L.startDraft(save, '321', NOW);
    const r = L.spin(save, {}, rng); if (r) r.cards.forEach((id) => want.delete(id));
  }
  assert.deepEqual([...want], []);
});

test('nothing of it goes into the record: no way of league.js is called for it', () => {
  const s = src('live.js'), body = s.slice(s.indexOf('  firstGoes(f) {'), s.indexOf('  /** The score on the pitch has the focus'));
  assert.ok(body.length > 200 && !/\bG\./.test(body));
  assert.equal((body.match(/setSetting|commit\(/g) || []).length, 2, 'the tutorial as seen, as greet() notes it');
  assert.ok(!/save|coins|logic\.js|league\.js/.test(src('first.js').replace(/^\/\/.*$/gm, '').replace(/export const firstOpen.*\n/, '').replace(/export function offerDue.*\n/, '').replace(/\/\*\*.*?\*\//gs, '')));
});

test('a beginner who sees late and runs at the goal scores in most first matches, and not in all: the computer plays', () => {
  const h = F.firstMatch(db, 1), home = S.liveTeam({ formation: h.team.formation, players: h.team.players }), away = S.liveTeam({ formation: h.opp.formation, players: h.opp.players });
  let scored = 0, against = 0; const N = 16;
  for (let k = 0; k < N; k++) {
    const st = S.createMatch({ home, away, seed: 100 + k * 37, ai: [false, true], seconds: h.seconds, level: h.level }), rnd = D.mulberry32(k + 1), m = { mx: 0, my: 0, a: 0, b: 0, p: 70 };
    let next = 0;
    while (st.phase !== 'over' && !F.firstDone(S.frameOf(st))) {
      if (st.phase === 'play' && st.tick >= next) {
        next = st.tick + 30 + rnd() * 30;
        const me = st.players[st.ctl[0]], b = st.ball, have = b.owner === st.ctl[0], dx = (have ? S.FIELD.w : b.x) - me.x, dy = (have ? S.FIELD.h / 2 : b.y) - me.y, d = Math.hypot(dx, dy) || 1;
        m.mx = dx / d; m.my = dy / d + (have ? (rnd() - 0.5) * 0.7 : 0);
        if (have && d < 24 && rnd() < 0.6) { m.b += 1; m.p = 40 + rnd() * 60; } else if (rnd() < 0.15 || (!have && d < 3)) m.a += 1;
      }
      S.step(st, [S.readInput({ ...m }), null]);
    }
    if (st.score[0]) scored++; if (st.score[1]) against++;
  }
  assert.ok(scored >= N / 2, `scored in ${scored} of ${N}`);
  console.log(`  (scored in ${scored} of ${N}, conceded in ${against})`);
});

let bad = 0;
for (const [name, fn] of tests) { try { await fn(); console.log(`ok ${name}`); } catch (err) { bad++; console.error(`FAIL ${name}\n${err.stack}`); } }
console.log(`${tests.length - bad} of ${tests.length} passed`);
process.exit(bad ? 1 : 0);
