// node tests/advice.test.js - what the game tells its player is true (2026-12-23): the one next step (advice.js) with its reason, what comes tomorrow,
// why a match ended as it did and what to try (match-facts.js), and the chances of a penalty (logic.js pkChance, league.js shootoutOdds).
import assert from 'node:assert/strict';
import { FORMATIONS, FORMATION_IDS, POS_NAME, buildDB } from '../game/data.js';
import * as L from '../game/logic.js';
import * as G from '../game/league.js';
import * as TK from '../game/tickets.js';
import { CUPS, LEAGUES, SPECIALS } from '../game/league-data.js';
import { goalValue, stampsOf, weekGoal, weekNo } from '../game/goal-data.js';
import { afterMatch, dayDone, formationTip, groundTip, groundsFor, nextStep, specialDays, tomorrow } from '../game/advice.js';
import { noteHand } from '../game/goal-rules.js';
import { handReport, handSums, matchFacts, outcomeOf } from '../game/match-facts.js';
import { matchOdds, strength } from '../game/sim.js';

const tests = [];
const test = (name, fn) => tests.push([name, fn]);
const clone = (x) => JSON.parse(JSON.stringify(x));
const DB = buildDB();
const rngOf = (seed) => () => { seed = (seed + 0x6d2b79f5) >>> 0; let t = seed; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const at = (d, h = 12) => new Date(2027, 0, 3 + d, h);
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
const WAITING = ['shootout', 'run', 'resume'];

function draftOnce(s, formation, now, r) {
  L.startDraft(s, formation, now);
  while (s.current.slots.some((x) => x === null)) {
    if (!s.current.roll) L.spin(s, { mom: s.inv.mom > 0 }, r);
    const opts = s.current.roll.cards.flatMap((id) => L.openSlotsFor(s, id).map((i) => [id, i]));
    if (!opts.length) { if (!L.reroll(s, r, now)) { s.inv.reroll += 1; L.reroll(s, r, now); } continue; }
    const value = ([id, i]) => { const sl = s.current.slots.slice(); sl[i] = id; return DB.byId[id].ovr + L.teamStats(s.current.formation, sl).chem * 0.12; };
    L.pick(s, ...opts.reduce((a, b) => (value(b) > value(a) ? b : a)));
  }
  const x = L.finishDraft(s, now);
  L.penalty(s, 1, r, now);
  L.clearResult(s);
  return x;
}
/** Somebody who has played for weeks: every card, stars, a league. */
function player(lv = 3, over = {}) {
  const s = L.newSave();
  for (const c of DB.cards) for (let i = 0; i < 3; i++) L.addCopy(s, c.id);
  s.bestXI = { formation: '321', slots: L.autoBestXISlots(s, '321') || ['KL04-1', 'SY02-0', 'KH01-1', 'SY02-1', 'SY03-1', 'SYB-1', 'KH01-2'], at: 1, auto: true };
  for (const id of s.bestXI.slots) s.enh[id] = lv;
  s.coins = 4e6;
  Object.assign(s.league, { lv, peak: lv, tr: LEAGUES[lv - 1].min + 5 });
  Object.assign(s.league.stat, { w: 40, p: 61, cw: 1 });
  s.stats.drafts = 41;
  L.claimDaily(s, at(1));
  for (const a of L.achievementList(s)) if (a.done && !a.claimed) L.claimAchievement(s, a.id);
  return Object.assign(s, over);
}
function shape(x, what = '') {
  assert.ok(x && typeof x.id === 'string' && x.key.startsWith(x.id), what);
  assert.ok([...x.why].length >= 2 && [...x.why].length <= 14, `why "${x.why}" ${what}`);
  assert.ok([...x.title].length >= 2 && [...x.title].length <= 18, `title "${x.title}" ${what}`);
  assert.ok(!/[.!?]|요$|다$|undefined|NaN|null/.test(x.title + ' ' + x.why), `${x.title} | ${x.why}`);
  assert.ok(x.action && x.action.label && (x.action.view ? typeof x.action.params === 'object' : Array.isArray(x.action.args) && x.action.modal), what);
}

test('a new player: the first draft, then the surest ground, then what there is to take', () => {
  for (const s of [L.newSave(), null, undefined, {}]) { const x = nextStep(s, at(1)); shape(x); assert.equal(x.id, 'first'); }
  const s = L.newSave(), r = rngOf(5), t = draftOnce(s, '321', at(1), r);
  for (const just of ['', 'draft']) {
    const x = nextStep(s, at(1), { just });
    shape(x);
    assert.deepEqual([x.id, x.at, x.why], ['team', t.at, '첫 승 도전']);
    assert.equal(x.odds, Math.max(...groundsFor(s, G.openTeam(s), at(1)).map((g) => g.odds.win)));
    assert.deepEqual([x.action.view, x.action.params.id, x.action.params.at], ['stadium', x.ground, t.at]);
  }
  const res = G.playStadium(s, t.at, nextStep(s, at(1)).ground, r, at(1));
  assert.equal(res.result, 'W', 'the first match of all');
  const after = nextStep(s, at(1), { res });
  assert.ok(after.id === 'draft' && after.why !== '첫 승 도전');
  assert.equal(nextStep(s, at(1)).id, 'reward', 'back in the lobby the day\'s 출석 waits');
  s.current = { formation: '321', slots: [t.ids[0], null, null, null, null, null, null], freeRerolls: 1, charm: false, roll: null, spins: 1, spinSpent: 0, startedAt: 1, sawLegend: false, freshIds: [] };
  const go = nextStep(s, at(1), { just: 'resume' });
  assert.deepEqual([go.id, go.why, go.action.view], ['resume', '6명 남음', 'draft'], 'what waits is never passed over');
});

test('a guided player: whoever only does what the step says, for 24 days: every step can be done, is true, and is never the same match again', () => {
  const seen = new Set(), byHand = { 1: new Set(), 2: new Set() };
  for (const seed of [1, 2]) {
    const s = L.newSave(), r = rngOf(seed);
    for (let d = 1; d <= 24; d++) {
      let now = at(d, 9), just = '', res = null, drafts = 0, last = '';
      for (let k = 0; k < 260; k++) {   // (90 until 2026-12-26; the first tickets are 100)
        now = new Date(now.getTime() + 60000);
        L.syncBestXI(s);
        const before = JSON.stringify(s.league) + JSON.stringify(s.copies), x = nextStep(s, now, { just, res }), was = res;
        shape(x, `day ${d}`);
        assert.equal(JSON.stringify(s.league) + JSON.stringify(s.copies), before, 'a step only reads');
        assert.ok(WAITING.includes(x.id) || ![].concat(just).some((j) => j === x.id || j === x.key), `named again: ${x.key}`);
        seen.add(x.id);
        res = null; just = x.id;
        if (x.id === 'rest') { assert.equal(x.title === '오늘 할 일 끝', dayDone(s, now)); assert.ok(x.later.length && s.tk.e === 0); break; }
        if (x.ground) {
          const def = x.action.params.tab === 'special' ? G.specialNow(s, now, x.at === G.BESTXI_AT) : G.stadiumList(s).find((g) => g.id === x.ground), t = G.entryTeams(s).find((y) => y.at === x.at), same = `${x.at} ${x.ground}`;
          assert.ok(!was || same !== last, `the same match again: ${x.title}`);
          assert.equal(G.teamOdds(s, def, t).win, x.odds);
          if (/^승리 확률/.test(x.why)) assert.equal(x.why, `승리 확률 ${x.odds}%`);
          const lv = s.league.lv, week = clone(L.weekSet(s, now)), first = !stampsOf(s.goals, x.ground).some((m) => m.id === t.formation && m.have);
          res = G.playStadium(s, x.at, x.ground, r, now);
          if (res.shootout) res = G.autoShootout(s, r, now);
          assert.ok(res.ok, `${x.title}: ${res.reason}`);
          if (/첫 승 도전$/.test(x.why)) assert.ok(first, x.why);
          if (res.match.winner === 'DT') {
            if (/^이기면/.test(x.why)) assert.ok(s.league.lv > lv && x.why.endsWith(LEAGUES[lv].name), x.why);
            if (x.why === '주간 도전 1승 남음') assert.ok(week.ids.some((id) => weekGoal(week, id).had < weekGoal(week, id).n && weekGoal(L.weekSet(s, now), id).had === weekGoal(week, id).n));
          }
          last = same; afterLossCheck(s, res, now);
        } else if (['draft', 'first'].includes(x.id) || (x.id === 'goal' && x.action.modal === 'formation')) {
          if (drafts++ >= 60) break;   // (5 until 2026-12-26: with fifty matches a day a day is longer)
          draftOnce(s, (x.action.args[0] || {}).formation || '321', now, r); just = 'draft';
        } else if (x.id === 'reward') {
          const b = L.claimableBreakdown(s, now);
          assert.ok(b.total > 0);
          if (x.action.modal === 'daily') assert.equal(x.why, `${L.claimDaily(s, now).reward.toLocaleString('ko-KR')}코인`);
          else { if (b.week) L.claimWeek(s, now); for (const m of L.missionsToday(s, now)) if (m.done && !m.claimed) L.claimMission(s, m.id, now); for (const a of L.achievementList(s)) if (a.done && !a.claimed) L.claimAchievement(s, a.id); }
        } else if (x.id === 'pack') { assert.equal(x.action.params.pack, G.packSlots(s, now).findIndex((p) => p && p.ready)); for (let i = 3; i >= 0; i--) G.openWinPack(s, i, r, now); }
        else if (x.card && x.id !== 'pick') { assert.deepEqual([x.action.modal, x.action.args[0]], ['card', x.card]); if (x.id === 'card') assert.equal(x.why, `성공 확률 ${Math.round(100 * L.enhanceInfo(s, x.card).rate)}%`); assert.ok(L.enhance(s, x.card, r, now).ok); }
        else if (x.id === 'pick') { while (s.inv.pick > 0 && !L.enhanceInfo(s, x.card).can) L.usePick(s, x.card); assert.ok(L.enhanceInfo(s, x.card).have.copies > L.enhanceInfo(s, x.card).next.copies); }
        else if (x.id === 'formation') assert.ok(L.setAutoBestXIFormation(s, x.action.params.formation).ok);
        else if (x.id === 'cup') { const c = G.cupList(s, now, true).find((y) => y.id === x.cup); assert.equal(x.odds, G.teamCupOdds(s, c, G.bestXITeam(s))); assert.ok(x.odds >= 40 && !c.today && G.startCup(s, x.at, x.cup, r, now).ok); }
        else if (x.id === 'run') { const run = G.cupRun(s); assert.equal(x.title, `${run.def.name} ${run.roundName}`); res = G.playCupRound(s, r, now); if (res.shootout) res = G.autoShootout(s, r, now); last = ''; }
        else if (x.id === 'shop') { assert.ok(s.coins >= 24e4); for (let i = 0; i < 4; i++) assert.ok(L.buy(s, 'pack5', r, now).ok); }
        else if (x.id === 'goal') just = x.key;            // the line-up and the match by hand: a person's work
        else if (x.id === 'practice') {                    // the first one plays it, the second never does
          assert.ok(s.goals.hand.last === '' && x.why === '첫 직접 조작 경기');
          byHand[seed].add(s.league.stat.p);
          if (seed === 1) assert.ok(noteHand(s, { level: 'easy', reason: 'full', me: 0, score: [1, 0], stats: {} }, now).counted);
        }
        else assert.fail(`what is ${x.id}`);
      }
    }
    assert.ok(s.league.lv >= 3 && goalValue(s.goals, 'ground') >= 10 && s.goals.week.n >= 2, 'and gets somewhere');
  }
  assert.ok(byHand[1].size === 1 && byHand[2].size >= 2 && [...byHand[2]].every((n) => [15, 35, 55].includes(n)), 'asked once when it is played, three times at most when it never is');
  for (const id of ['first', 'draft', 'team', 'xi', 'reward', 'pack', 'card', 'cup', 'run', 'goal', 'formation', 'shop']) assert.ok(seen.has(id), `never: ${id}`);
  assert.ok(!seen.has('rest'), 'and is never told to stop: a draft always brings 쉬움 티켓 (2026-12-27; before, the day ended with the fiftieth match)');
});

/** After a defeat: a tip about the 베스트 VII says the chance that it then really has. */
function afterLossCheck(s, res, now) {
  if (outcomeOf(res) !== 'L') return '';
  const x = nextStep(s, now, { res }), t = clone(s);
  shape(x, 'after a defeat');
  assert.ok(!(x.ground === res.def.id && x.at === res.team.at), 'not the same match again');
  if (x.id !== 'formation' && x.id !== 'lineup') return '';
  if (x.id === 'formation') L.setAutoBestXIFormation(t, x.formation); else L.resetBestXIAuto(t);
  const def = CUPS.some((c) => c.id === res.def.id) ? { ...res.def, up: G.cupDay(s, res.def.id, now).up } : null, odds = def ? G.teamCupOdds(t, def, G.bestXITeam(t)) : G.teamOdds(t, res.def, G.bestXITeam(t)).win;
  if (!/확률/.test(x.why)) return '';
  assert.equal(x.why, `${def ? '우승' : '승리'} 확률 ${odds}%`);
  return x.id;
}

test('after a defeat: something that helps and can be done, by kind of team', () => {
  const now = at(1), s = player(3), r = rngOf(3);
  let formation = 0, n = 0;
  // a line-up set by hand that is weaker than it could be: the automatic one is named
  const weak = clone(s), fw = DB.cards.filter((c) => c.pos === 'FW').sort((a, b) => a.ovr - b.ovr)[0];
  L.swapBestXI(weak, 0, fw.id);
  assert.equal(L.bestXIView(weak).manual, true);
  for (const [save, want] of [[s, ''], [weak, 'lineup']]) for (let i = 0; i < 400 && n < 60; i++) {
    const t = clone(save), res = G.playStadium(t, -1, 's6', r, now);
    assert.ok(res.ok, res.reason);
    if (res.result !== 'L') continue;
    n += 1;
    const x = nextStep(t, now, { res });
    assert.ok(['formation', 'lineup', 'card', 'pick', 'xi', 'draft'].includes(x.id), `${x.id}: never a pack to buy after a defeat`);
    if (want) assert.ok(['lineup', 'formation', 'card'].includes(x.id), x.id);
    if (afterLossCheck(t, res, now)) formation += 1;
  }
  assert.ok(n >= 20 && formation >= 1, `${n} defeats, ${formation} tips`);
  // a drafted team that lost: the 베스트 VII where it is clearly better, else a draft that says what was missing
  const words = new Set();
  for (let i = 0; i < 60; i++) {
    const t = player(2), d = draftOnce(t, FORMATION_IDS[i % 4], now, rngOf(50 + i)), res = G.playStadium(t, d.at, 's4', r, now);
    if (!res.ok || res.result !== 'L') continue;
    const x = nextStep(t, now, { res });
    if (x.id === 'xi') assert.ok(x.ground === 's4' && x.team === '베스트 VII' && x.odds >= 40);
    else { assert.equal(x.id, 'draft'); words.add(x.why); }
  }
  const empty = L.newSave(), r2 = rngOf(9);
  for (let i = 0; i < 80; i++) {
    empty.league.lv = 3; empty.coins = 1e6;
    const d = draftOnce(empty, '321', now, r2);
    empty.bestXI = null;
    const res = G.playStadium(empty, d.at, 's5', r2, now);
    if (res.ok && res.result === 'L') words.add(nextStep({ ...empty, bestXI: null }, now, { res }).why);
  }
  assert.ok([...words].some((w) => /^강한 (공격수|미드필더|수비수|골키퍼) 먼저$/.test(w)), [...words].join(' / '));
});

test('what was done or passed over is not named again; there is always something else', () => {
  const s = player(3), now = at(1);
  draftOnce(s, '222', now, rngOf(8));
  const passed = [], ids = [];
  for (let i = 0; i < 12; i++) { const x = nextStep(s, now, { just: passed }); shape(x); if (passed.includes(x.key)) break; passed.push(x.key); ids.push(x.id); }
  assert.equal(new Set(passed).size, passed.length);
  assert.ok(ids.length >= 5 && ids.includes('team') && ids.includes('xi') && ids.includes('draft'), ids.join(' '));
  const a = nextStep(s, now, { just: ['reward', 'pack', 'team'] }), b = nextStep(s, now, { just: ['reward', 'pack', 'team', a.key] });
  assert.notEqual(a.key, b.key);
});

test('the end of a day: rest only when it is over, and what it promises for tomorrow is there tomorrow', () => {
  const s = player(4), now = at(5);
  L.claimDaily(s, now);
  assert.equal(dayDone(s, now), false);
  s.tk.e = 0;   // (since 2026-12-27 no fifty a day: the 쉬움 티켓 have run out)
  const m = L.missionsToday(s, now);
  const open = nextStep(s, now, { just: ['draft', 'goal', 'reward'] });
  assert.deepEqual([open.id, open.title], ['rest', '쉬움 티켓 없음'], 'the matches are over, the 미션 are not');
  s.missions.claimed = m.map((x) => x.id); s.missions.prog = Object.fromEntries(m.map((x) => [x.id, x.target]));
  assert.equal(dayDone(s, now), true);
  const x = nextStep(s, now);
  assert.deepEqual([x.id, x.title], ['rest', '오늘 할 일 끝']);
  shape(x);
  for (let d = 1; d <= 40; d++) {
    const t = clone(s), day = at(d, 20), next = at(d + 1, 9);
    if (L.dailyStatus(t, day).canClaim) L.claimDaily(t, day);
    t.tk.e = 0; t.tk.day = TK.dayNo(day); t.tk.o = 0;
    for (const y of tomorrow(t, day)) {
      if (y.id === 'daily') assert.equal(y.text, `출석 ${L.claimDaily(clone(t), next).reward.toLocaleString('ko-KR')}코인`);
      if (y.id === 'special') { assert.equal(y.text, G.currentSpecial(next).def.name); assert.notEqual(G.currentSpecial(day).def.id, G.currentSpecial(next).def.id); }
      if (y.id === 'bestxi') { const w = clone(t); assert.equal(TK.daily(w, next).e, 50); assert.equal(y.text, '쉬움 티켓 50장'); }
      if (y.id === 'week') { const w = clone(t), mon = Array.from({ length: 8 }, (_, i) => at(d + 1 + i, 9)).find((z) => z.getDay() === 1); assert.equal(L.weekSet(w, mon).end, null); assert.equal(y.when, next.getDay() === 1 ? '내일' : '월요일'); }
    }
  }
  const w = L.weekSet(s, now);
  for (const id of w.ids) { const def = weekGoal(w, id); w.prog[id] = def.set ? (1 << def.n) - 1 : def.n; }
  w.end = weekNo(now);
  assert.equal(L.claimWeek(s, now).ok, true);
  assert.ok(tomorrow(s, now).some((y) => y.id === 'week'), 'the next set to look forward to');
});

test('the result screen in one call: the facts, the news, the step, and tomorrow after the last 쉬움 티켓', () => {
  const s = player(3), now = at(3), r = rngOf(12);
  s.tk.e = 50;
  for (let i = 1; i <= 50; i++) {
    const res = G.playStadium(s, -1, 's5', r, now), was = JSON.stringify(res), x = afterMatch(s, res, now);
    assert.ok(res.ok);
    assert.equal(JSON.stringify(res), was);
    assert.deepEqual(x.news, res.goals);
    assert.ok(x.facts.length >= 1 && x.facts.length <= 3);
    shape(x.step);
    assert.equal(!!x.later, i === 50, `match ${i}`);
  }
  assert.ok(afterMatch(s, null, now).step && afterMatch(s, null, now).facts.length === 0);
});

test('the ground recommended to a team: the choice of the next step, its true chance, nothing closed or too dear', () => {
  const now = at(1), why = new Set();
  for (let i = 0; i < 40; i++) {
    const s = player(1 + (i % 5)), r = rngOf(700 + i);
    s.league.stat.p = 61 + (i % 4);
    if (i % 8 === 7) s.coins = 0;
    if (i % 3) for (const d of [...G.stadiumList(s), ...SPECIALS]) s.goals.gr[d.id] = 15;
    if (i % 2) draftOnce(s, FORMATION_IDS[i % 4], now, r);
    for (const t of [G.openTeam(s), G.bestXITeam(s)].filter(Boolean)) {
      const x = groundTip(s, t, now), rows = groundsFor(s, t, now);
      if (!rows.length) { assert.equal(x, null); continue; }
      const def = x.kind === 'x' ? G.specialNow(s, now, !!t.bestxi) : G.stadiumList(s, !!t.bestxi).find((d) => d.id === x.id);
      assert.ok(def.open && def.canPay && def.name === x.name && x.odds === G.teamOdds(s, def, t).win);
      assert.ok([...x.why].length <= 14 && (!/^승리 확률/.test(x.why) || x.why === `승리 확률 ${x.odds}%`), x.why);
      if (rows.some((g) => g.odds.win >= 40)) assert.ok(x.odds >= 40, 'a fair chance where there is one');
      why.add(x.why.replace(/\d+/g, 'n'));
      // the lobby names the same one
      const n = nextStep(s, now, { just: ['reward', 'pack', 'goal', 'cup', 'pick', 'card', 'formation', 'shop', 'practice'] });
      if (n.id === 'team' && !t.bestxi) assert.equal(n.ground, x.id);
      if (n.id === 'xi' && t.bestxi) assert.equal(n.ground, x.id);
    }
  }
  assert.ok(why.size >= 2, [...why].join(' / '));
  const first = L.newSave(), t = draftOnce(first, '321', now, rngOf(5));
  assert.ok(t && groundTip(first, G.openTeam(first), now).why === '첫 승 도전');
});

test('the formation recommended for a draft: the goal of the week, one step near its end, else another one than usual', () => {
  const now = at(1), s = player(3), tip = (x) => { const t = formationTip(x, now); assert.ok(t.name === FORMATIONS[t.formation].name && [...t.why].length <= 14, t.why); return [t.formation, t.why]; };
  assert.deepEqual(tip(L.newSave()), ['321', '첫 팀 추천']);
  const w = L.weekSet(s, now);
  Object.assign(w, { ids: ['win', 'lab', 'f23'], size: 0, prog: {}, end: null });
  assert.deepEqual(tip(s), ['231', '이번 주 도전']);
  w.prog.f23 = 2;
  assert.deepEqual(tip(s), ['231', '1승 남음']);
  w.prog.f23 = 3;
  s.goals.fm = { 321: 80, 312: 12, 231: 46, 222: 30 };
  assert.deepEqual(tip(s), ['231', '4승 남음']);
  s.goals.fm[231] = 60;
  assert.deepEqual(tip(s), ['312', '색다른 포메이션']);
  delete s.goals.fm[222];
  assert.deepEqual(tip(s), ['222', '색다른 포메이션']);
  s.goals.fm = {};   // a save from before the counting: never the formation it has played all along
  for (const f of FORMATION_IDS) { s.settings.formation = s.bestXI.formation = f; const t = tip(s); assert.ok(t[0] !== f && t[1] === '색다른 포메이션', f); }
});

test('the special grounds as a calendar: what is open, until when, what comes and when', () => {
  const s = player(5), low = L.newSave();
  for (let d = 0; d < 60; d++) for (const h of [0, 9, 23]) {
    const now = at(d, h), x = specialDays(s, now), start = new Date(x.next.startsAt);
    assert.equal(x.now.id, G.currentSpecial(now).def.id);
    assert.equal(G.currentSpecial(start).def.id, x.next.id);
    const days = Math.round((new Date(start.getFullYear(), start.getMonth(), start.getDate()) - new Date(now.getFullYear(), now.getMonth(), now.getDate())) / 864e5);
    assert.deepEqual([x.next.when, x.now.until], days === 1 ? ['내일', '오늘까지'] : ['모레', '내일까지'], `${days} days`);
    assert.ok(days >= 1 && days <= 2 && x.next.text === `${x.next.when} ${x.next.short}` && [...x.next.text].length <= 12);
    assert.ok(SPECIALS.some((y) => y.name.startsWith(x.next.short.slice(0, 4)) && y.id === x.next.id));
    const y = specialDays(low, now);
    assert.ok(!y.now.open && /열려요$/.test(y.now.lockText));
  }
});

test('damaged saves and odd results: always a step, never an error', () => {
  const base = player(3), now = at(2);
  draftOnce(base, '231', now, rngOf(4));
  const res = G.playStadium(clone(base), -1, 's3', rngOf(2), now), drafted = G.playStadium(clone(base), G.openTeam(base).at, 's4', rngOf(3), now);
  assert.ok(res.ok && drafted.ok);
  const junk = [null, undefined, 0, -1, 'x', [], {}, NaN, true];
  const all = (s, why) => { for (const o of [{}, { just: 'draft' }, { res }, { res: drafted }, { res: { ok: false } }, { res: { ok: true, match: { winner: 'OP' } } }, { res: { ok: true, match: { winner: 'DT' }, team: {}, def: {} } }, { res: 7 }]) shape(nextStep(s, now, o), why); tomorrow(s, now); dayDone(s, now); specialDays(s, now); assert.ok(FORMATIONS[formationTip(s, now).formation]); groundTip(s, G.openTeam(base), now); groundTip(s, G.bestXITeam(base), now); const x = afterMatch(s, res, now); assert.ok(Array.isArray(x.facts) && Array.isArray(x.news) && x.step); };
  for (const key of Object.keys(base)) for (const j of junk) { const s = L.migrate({ ...clone(base), [key]: j }); all(s, `migrated ${key}`); }
  for (const key of ['league', 'goals', 'bestXI', 'inv', 'history', 'missions', 'daily', 'enh', 'copies', 'stats', 'coins', 'best', 'settings', 'current']) for (const j of junk) all({ ...clone(base), [key]: j }, `raw ${key} ${String(j)}`);
  for (const t of [NaN, null, 'x', new Date(NaN)]) { shape(nextStep(clone(base), t)); specialDays(base, t); tomorrow(clone(base), t); }
  for (const j of junk) { assert.equal(outcomeOf(j), ''); assert.deepEqual(matchFacts(j), []); assert.deepEqual(groundsFor(j, j, now), []); assert.equal(groundTip(base, j, now), null); assert.deepEqual(handReport(j), { facts: [], tip: null }); assert.equal(handSums(j, 0).gf, 0); }
});

// ---------------------------------------------------------------------------
// Why a match ended as it did
// ---------------------------------------------------------------------------
test('match facts: each one is true of the two teams, the good ones first after a win; the result stays as it is', () => {
  const now = at(1), n = { W: 0, D: 0, L: 0 }, ids = new Set();
  const look = (res) => {
    const was = JSON.stringify(res), facts = matchFacts(res), out = outcomeOf(res), me = res.team.players, op = res.opp.players;
    // what is true of the team every time stands behind what happened in this match
    for (const good of [true, false]) { const row = facts.filter((f) => out === 'D' || f.good === good).map((f) => ['formation', 'chem'].includes(f.id)); assert.ok(row.indexOf(true) < 0 || !row.slice(row.indexOf(true)).includes(false), JSON.stringify(facts)); }
    assert.equal(JSON.stringify(res), was, 'only read');
    n[out] += 1;
    assert.ok(facts.length >= 1 && facts.length <= 3 && new Set(facts.map((f) => f.id + f.good)).size === facts.length);
    if (out === 'W') assert.ok(facts[0].good && facts.every((f, i) => f.good || i === facts.length - 1));
    if (out === 'L') assert.ok(!facts[0].good, 'what was missing comes first');
    const odds = matchOdds(strength({ players: me }), strength({ players: op })), ko = Array.isArray(res.match.pk) || typeof res.round === 'number', win = Math.round(100 * (ko ? odds.win + odds.draw / 2 : odds.win));
    for (const f of facts) {
      ids.add(f.id);
      assert.ok([...f.text].length <= 21 && f.text.includes(f.name) && f.text.includes(f.value) && !/[.!?]|NaN|undefined/.test(f.text), f.text);
      const [a, b] = (f.value.match(/\d+/g) || []).map(Number), line = (row, pos) => mean(row.filter((p) => p.pos === pos).map((p) => p.ovr));
      if (f.id === 'power') assert.ok(a === Math.round(res.team.power) && b === Math.round(res.opp.power) && f.good === a > b);
      if (f.id === 'line') { const pos = Object.keys(POS_NAME).find((k) => POS_NAME[k] === f.name); assert.ok(a === Math.round(line(me, pos)) && b === Math.round(line(op, pos)) && f.good === a > b && Math.abs(a - b) >= 3); }
      if (f.id === 'chem') assert.equal(Number(/\d+/.exec(f.name)[0]), L.teamStats(res.team.formation, res.team.ids).chem);
      if (f.id === 'scorer') assert.equal(a, res.match.scorers.filter((g) => g.team === 'DT' && g.name === f.name).length);
      if (f.id === 'nil') assert.equal(res.match.ga, 0);
      if (f.id === 'pk') assert.deepEqual([a, b], res.match.pk);
      if (f.id === 'luck') { assert.equal(f.value, `이 상대 승률 ${Math.min(99, Math.max(1, win))}%`); assert.ok({ 이변: out === 'W' && win < 40, '아쉬운 패배': out === 'L' && win >= 50, '아쉬운 무승부': out === 'D' && win >= 50, '값진 무승부': out === 'D' && odds.loss >= 0.495, '팽팽한 승부': true }[f.name], f.text); }
      if (f.id === 'formation') { const men = me.filter((p) => f.value.includes(POS_NAME[p.pos])), over = mean(men.map((p) => p.ovr)) - mean(me.map((p) => p.ovr)); assert.ok(f.name === FORMATIONS[res.team.formation].name && (f.good ? over > 0 && men.length === { 셋: 3, 둘: 2, 명: 1 }[f.value.slice(-1)] : over < 0 && f.value.endsWith(' 몫이 큼')), f.text); }
    }
  };
  const s = player(5);
  for (let i = 0; i < 700; i++) {
    const r = rngOf(i), t = clone(s);
    for (const id of t.bestXI.slots) t.enh[id] = i % 6;
    if (i % 3) { draftOnce(t, FORMATION_IDS[i % 4], now, r); }
    const team = i % 3 ? G.openTeam(t).at : -1, day = at(1 + (i % 8));
    let res;
    if (i % 5 === 0) { const c = G.startCup(t, team, CUPS[i % 4].id, r, day); if (!c.ok) continue; res = G.playCupRound(t, r, day); if (res.shootout) { assert.deepEqual(matchFacts(res), [], 'not over yet'); res = G.autoShootout(t, r, day); } }
    else if (i % 5 === 1) { res = G.playStadium(t, team, G.currentSpecial(day).def.id, r, day); if (res.shootout) res = G.autoShootout(t, r, day); }
    else res = G.playStadium(t, team, `s${1 + (i % 7)}`, r, day);
    if (res && res.ok) look(res);
  }
  assert.ok(n.W > 150 && n.L > 60 && n.D > 40, JSON.stringify(n));
  for (const id of ['power', 'line', 'chem', 'luck', 'scorer', 'formation', 'pk']) assert.ok(ids.has(id), id);
  const by = G.playStadium(clone(s), -1, 's5', rngOf(1), now);
  assert.deepEqual(matchFacts({ ...by, live: true }), [], 'a match by hand is not explained by the numbers');
});

/** The end of a match by hand as live-net.js gives it: my seven's numbers in one line, theirs in another. */
function byHand(score, mine, theirs, over = {}) {
  const row = (x, goals) => Array.from({ length: 7 }, (_, i) => ({ goals: i === 2 ? goals : 0, assists: 0, shots: 0, on: i ? 0 : x.on, passes: i ? 0 : x.passes, done: i ? 0 : x.done, steals: i ? 0 : x.steals, saves: i === 6 ? x.saves | 0 : 0, dist: 0, top: 0 }));
  const men = [...row(mine, score[0]), ...row(theirs, score[1])];
  return { started: true, reason: 'full', me: 0, score, stats: { men, own: mine.own ?? 50, score }, teams: [0, 1].map((k) => ({ players: Array.from({ length: 7 }, (_, i) => ({ name: `${k ? '상대' : '우리'}${i}` })) })), ...over };
}
test('a match by hand: true facts from its own numbers, and after a draw or a defeat one thing the keys can do', () => {
  const even = { on: 4, passes: 20, done: 14, steals: 9 }, say = (e) => { const r = handReport(e); return [r.facts.map((f) => (f.good ? '+' : '-') + f.text), r.tip && r.tip.text]; };
  assert.deepEqual(say(byHand([1, 3], { ...even, on: 2 }, { ...even, on: 7 })), [['-유효 슛 2 대 7'], '골대 30m 안에서 슛']);
  assert.deepEqual(say(byHand([0, 1], { ...even, done: 9 }, even)), [['-패스 성공 45% 대 70%'], '가까운 동료에게 짧은 패스']);
  assert.deepEqual(say(byHand([0, 1], { ...even, steals: 3 }, even)), [['-공 뺏기 3 대 9'], '노란 원 안에서 태클']);
  assert.deepEqual(say(byHand([0, 2], { ...even, own: 35 }, even)), [['-점유 35% 대 65%'], '빈 동료에게 패스']);
  assert.deepEqual(say(byHand([1, 2], { ...even, on: 6 }, { ...even, on: 5 })), [['-마무리 유효 슛 6개에 1골'], '키퍼 반대쪽으로 슛']);
  assert.deepEqual(say(byHand([3, 0], { ...even, on: 5 }, even)), [['+우리2 3골', '+무실점 상대 유효 슛 4개', '+마무리 유효 슛 5개에 3골'], null], 'a win needs no advice');
  assert.deepEqual(say(byHand([1, 1], even, even)), [['+팽팽한 승부 1 대 1'], null]);
  assert.deepEqual(say(byHand([0, 1], even, even)), [['-팽팽한 승부 0 대 1'], null]);
  // seen from the other side of the same match
  const e = byHand([2, 5], { ...even, on: 3, own: 30, saves: 1 }, { ...even, on: 8, saves: 1 });
  assert.deepEqual(say({ ...e, me: 1 })[0], ['+상대2 5골', '+점유 70% 대 30%', '+유효 슛 8 대 3']);
  // one that was left, or without statistics, says nothing
  for (const x of [{ ...e, reason: 'left' }, { ...e, stats: null }, { ...e, stats: { men: 'x' } }, { ...e, score: null }]) assert.deepEqual(handReport(x), { facts: [], tip: null });
  // whatever the numbers are: at most three, one of a kind, short, and what is good after a win stands first
  const r = rngOf(31), n = (k) => Math.floor(r() * k);
  for (let i = 0; i < 3000; i++) {
    const mk = () => { const passes = n(60); return { on: n(10), passes, done: n(passes + 1), steals: n(30), saves: n(6), own: n(101) }; }, sc = [n(6), n(6)], x = byHand(sc, mk(), mk(), { me: n(2) }), was = JSON.stringify(x), out = handReport(x), by = sc[x.me] - sc[1 - x.me];
    assert.equal(JSON.stringify(x), was);
    assert.ok(out.facts.length <= 3 && new Set(out.facts.map((f) => f.id)).size === out.facts.length);
    for (const f of out.facts) { assert.ok([...f.text].length <= 18 && f.text === `${f.name} ${f.value}` && !/[.!?]|NaN|undefined/.test(f.text), f.text); const [a, b] = f.value.match(/\d+/g).map(Number); if (['on', 'pass', 'steals', 'own'].includes(f.id)) assert.equal(f.good, a > b); }
    if (by > 0) assert.ok(out.tip === null && out.facts.every((f, k) => f.good || k === out.facts.length - 1));
    if (out.tip) assert.ok([...out.tip.text].length <= 14 && by <= 0);
  }
});

// ---------------------------------------------------------------------------
// The chances of a penalty
// ---------------------------------------------------------------------------
test('pkChance: what the kicks really do, the same for every way', () => {
  assert.deepEqual([pk(0), pk(1), pk(2), pk()], [64, 64, 64, 64]);
  const r = rngOf(11), N = 30000;
  for (const way of [0, 1, 2]) {
    let goals = 0;
    for (let i = 0; i < N; i++) { const s = { lastResult: { total: 10, coins: { record: 0 } }, coins: 100, stats: { penTaken: 0, penGoals: 0, coinsEarned: 0 }, missions: null }; if (L.penalty(s, way, r, at(1)).goal) goals += 1; }
    assert.ok(Math.abs((100 * goals) / N - pk(way)) < 1, `${way}: ${(100 * goals) / N}`);
  }
});
const pk = (way) => L.pkChance(way);

test('penaltyOffer says what the kick then books, to the coin', () => {
  for (let i = 0; i < 40; i++) {
    const r = rngOf(400 + i), s = L.newSave();
    s.coins = i % 4 ? 5e4 : 300;
    L.startDraft(s, '321', at(1));
    while (s.current.slots.some((x) => x === null)) { if (!s.current.roll) L.spin(s, {}, r); const o = s.current.roll.cards.flatMap((id) => L.openSlotsFor(s, id).map((k) => [id, k])); if (!o.length) { s.inv.reroll += 1; L.reroll(s, r, at(1)); } else L.pick(s, ...o[0]); }
    L.finishDraft(s, at(1));
    if (i % 5 === 0) s.coins = i;
    const offer = L.penaltyOffer(s), was = s.coins, x = L.penalty(s, i % 3, r, at(1));
    assert.equal(offer.chance + offer.miss, 100);
    assert.equal(s.coins - was, x.goal ? offer.win : -offer.lose);
    assert.equal(L.penaltyOffer(s), null, 'once a draft');
  }
  for (const j of [null, undefined, {}, { lastResult: 5 }, L.newSave()]) assert.equal(L.penaltyOffer(j), null);
});

test('shootoutOdds: the chance of the whole shootout, from any state of it', () => {
  const s = player(3), r = rngOf(21), now = at(1);
  let res = null;
  for (let i = 0; i < 400 && !(res && res.shootout); i++) { const t = clone(s); G.startCup(t, -1, 't3', r, now); res = G.playCupRound(t, r, now); if (res.shootout) Object.assign(s, t); }
  assert.ok(G.shootout(s));
  for (const [my, op] of [[[], []], [[1], [0]], [[0, 0], [1, 1]], [[1, 1, 0], [1, 0, 0]], [[1, 1, 1, 1], [1, 1, 1, 1]], [[1, 1, 1, 0, 0], [1, 1, 1, 0, 0]], [[0, 1, 0, 1], [1, 1, 0, 1]]]) {
    const t = clone(s);
    t.league.pk.my = my; t.league.pk.op = op;
    const o = G.shootoutOdds(t);
    assert.deepEqual([o.kick, o.theirs], [64, 64]);
    let won = 0;
    const N = 2500;
    for (let i = 0; i < N; i++) if (G.autoShootout(clone(t), r, now).won) won += 1;
    assert.ok(Math.abs((100 * won) / N - o.win) < 3.5, `${my} : ${op} -> ${o.win}, really ${(100 * won) / N}`);
  }
  assert.equal(G.shootoutOdds(L.newSave()), null);
  assert.equal(G.shootoutOdds(null), null);
});

let pass = 0;
for (const [name, fn] of tests) {
  try { await fn(); pass += 1; } catch (err) { console.error(`FAIL ${name}\n`, err); }
}
console.log(`advice.test.js: ${pass}/${tests.length} tests passed`);
process.exit(pass === tests.length ? 0 : 1);
