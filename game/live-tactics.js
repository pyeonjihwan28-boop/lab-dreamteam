// live-tactics.js - how a team is told to play: what can be chosen, what it is called, what it gives and what it costs.
//
// A plan has five parts (AXES) of three steps each, 0 .. 2 with 1 in the middle: { mentality, line, press, width, tempo }.
// It travels and is stored as one number, its code (0 .. 242; PLAN_EVEN = everything in the middle). ordersOf() turns a plan and
// a mood into the numbers live-shape.js and live-carry.js play by; MINDS says how well the computer thinks. Every number of
// what the led players want stands here. No imports: the save (logic.js) and the menus use this file too.

/** The parts of a plan in the order of the code's digits; steps = the names of 0, 1, 2; say = what step 0 and 2 give and cost. */
export const AXES = Object.freeze([
  { id: 'mentality', name: '성향', steps: ['수비적', '보통', '공격적'], say: [['두꺼운 뒤쪽', '적은 공격 인원'], ['많은 공격 인원', '얇은 뒤쪽']] },
  { id: 'line', name: '수비 라인', steps: ['낮게', '보통', '높게'], say: [['좁은 뒷공간', '내주는 중원'], ['중원 장악', '넓은 뒷공간']] },
  { id: 'press', name: '압박', steps: ['약하게', '보통', '강하게'], say: [['체력 절약', '늦은 탈취'], ['빠른 탈취', '큰 체력 소모']] },
  { id: 'width', name: '폭', steps: ['좁게', '보통', '넓게'], say: [['촘촘한 중앙', '비는 측면'], ['넓은 패스 길', '비는 중앙']] },
  { id: 'tempo', name: '템포', steps: ['느리게', '보통', '빠르게'], say: [['정확한 패스', '느린 전개'], ['빠른 전개', '잦은 실수']] },
]);

/** So many plans there are, and the one with everything in the middle. */
export const PLAN_CODES = 3 ** AXES.length;
export const PLAN_EVEN = (PLAN_CODES - 1) / 2;

const step = (v) => (v === 0 || v === 2 ? v : 1);
/** { mentality, line, press, width, tempo } -> its code; a part that is missing or strange is in the middle. */
export const planCode = (plan) => AXES.reduce((n, a, i) => n + step(plan && plan[a.id]) * 3 ** i, 0);
/** A code -> its five parts; a strange code is the even plan. */
export function planOf(code) {
  let n = Number.isInteger(code) && code >= 0 && code < PLAN_CODES ? code : PLAN_EVEN;
  const plan = {};
  for (const a of AXES) { plan[a.id] = n % 3; n = Math.floor(n / 3); }
  return plan;
}

const preset = (id, name, gives, costs, parts) => Object.freeze({ id, name, gives, costs, code: planCode(parts) });
/** The five plans with a name, for one press. */
export const PLANS = Object.freeze([
  preset('even', '균형', '고른 공수', '뚜렷한 강점 없음', {}),
  preset('keep', '점유', '긴 공 소유 · 넓은 패스 길', '느린 전개', { width: 2, tempo: 0 }),
  preset('counter', '역습', '좁은 뒷공간 · 빠른 전개', '내주는 중원', { line: 0, press: 0, tempo: 2 }),
  preset('press', '압박', '빠른 탈취 · 중원 장악', '넓은 뒷공간 · 큰 체력 소모', { mentality: 2, line: 2, press: 2 }),
  preset('defend', '수비', '두꺼운 뒤쪽 · 촘촘한 중앙', '적은 공격 인원', { mentality: 0, line: 0, width: 0 }),
]);
/** The named plan with this code, or null. */
export const presetOf = (code) => PLANS.find((p) => p.code === code) || null;

/** In a few words: { name, gives, costs } of any plan. One without a name of its own says its two strongest words. */
export function planSay(code) {
  const p = presetOf(code);
  if (p) return { name: p.name, gives: p.gives, costs: p.costs };
  const plan = planOf(code), said = AXES.filter((a) => plan[a.id] !== 1).map((a) => a.say[plan[a.id] / 2]);
  const words = (k) => said.slice(0, 2).map((s) => s[k]).join(' · ');
  return { name: '직접 짠 전술', gives: words(0), costs: words(1) };
}

/* ------------------------------------------------------------------ the mood of a team */

/** What the score and the clock do to a team by themselves; '' = nothing special. The place in the list travels. */
export const MOODS = Object.freeze(['', 'push', 'hold']);
export const MOOD_NAMES = Object.freeze({ push: '총공격', hold: '지키기' });
/** The last stretch of a match, in which the mood changes (s). */
export const MOOD_S = 30;
/** The mood of a side that is `lead` goals ahead (< 0: behind) with `left` seconds to play. */
export const moodOf = (lead, left) => (left > MOOD_S || lead === 0 ? '' : lead < 0 ? 'push' : 'hold');

const NOTHING = Object.freeze({ m: 0, l: 0, h: 0, t: 0 });
/**
 * What a plan and a mood ask of a team: metres, seconds and shares. Every step of an axis moves its own line and costs
 * something: MATCH_CONTRACT.md chapter 15 says what a step is worth at least.
 */
export function ordersOf(code, mood = '', own = null) {
  const p = planOf(code), push = mood === 'push' ? 1 : mood === 'hold' ? -1 : 0;
  const e = own || NOTHING, m = Math.max(-1.5, Math.min(1.5, p.mentality - 1 + push + e.m)), l = p.line - 1 + push * 0.6 + e.l, h = Math.max(-1, Math.min(1, p.press - 1 + push * 0.6 + e.h)), w = p.width - 1, t = Math.max(-1, Math.min(1, p.tempo - 1 + push * 0.5 + e.t));
  return {
    m, h, t,
    // with the ball: the block goes up so far (m), so many stay behind it, half the width of the team (m), a run behind their line every so many s, the box is
    // filled from so far out (m)
    up: 8 * m, rest: m > 0.8 ? 1 : m < -0.8 ? 3 : 2, half: 37 + 6 * w, runs: 3.4 - 0.9 * m - 0.6 * t, box: 72 + 12 * m,
    // without it: so many wait up front for the first ball out, the last line up or down (m), from how far up the pitch they press (share of its length), how near the presser goes (m from
    // the ball's side of the man), whether a second one goes along, how far off he still sprints and how long he waits (share), how far goal side of his man a marker stands (m)
    // and how much he leaves his place for him (share), how narrow the block is
    wait: m > 0.8 ? 2 : m < -0.8 ? 0 : 1, line: 8 * l, zone: h > 0.5 ? 0.92 : h < -0.5 ? 0.56 : 0.72, near: h > 0 ? 1.7 - 0.7 * h : 1.7 - 2 * h, twice: h > 0.5, rush: h > 0 ? 1 - 0.3 * h : 1, off: h > 0 ? 4 - 2.4 * h : 4 - 1.2 * h, stick: 0.45 + (h > 0 ? 0.4 : 0.1) * h, tight: 0.86 + 0.09 * w,
    // on the ball: how long he looks first (s), how soon a pass is better than going on, what losing the ball counts, what a shot counts
    settle: 0.62 * (1 - 0.65 * t), urge: 1 + 0.8 * t, fear: 1 - 0.3 * m, greed: 1.25 + 0.2 * m,
  };
}

/* ------------------------------------------------------------------ the computer as opponent */

/**
 * How strong the computer plays in 연습; its place in this list is st.lv. A level is how well it thinks (MINDS), never how fast or how good
 * its players are.
 */
export const LEVELS = Object.freeze([
  { id: 'easy', name: '쉬움' },
  { id: 'normal', name: '보통' },
  { id: 'hard', name: '어려움' },
]);
export const LEVEL_EVEN = 'normal';
export const isLevel = (id) => LEVELS.some((l) => l.id === id);

/**
 * How a head works, by level: it notices what the ball does after react .. react + spread (s), looks again every look s when it has the
 * ball, plays it on after settle times the usual wait, misjudges what an option is worth by err (one gauss, share of it) and its foot by
 * aim (rad), puts `wide` of its shots where it did not mean them, waits patience s at a man before it goes for the ball, stands
 * so much further off (m), is so many times slower to start a run in behind (runs), and goes at them from so far up only (zone, share of the plan's).
 * Only some have: greed (a shot counts so many times as much), trick (what going past a man is worth besides), own (steps added to its plan: a careful, slow
 * side), cover ([within so far of its goal, m; the second man stands so deep behind the first, m]). 보통 has none of them: it plays as it did before 2026-12-27.
 * The two others stand far from it (the owner's "난이도별로 차이 많이 크게").
 */
export const MINDS = Object.freeze([
  { react: 0.5, spread: 0.15, look: 0.5, settle: 3, err: 4, aim: 0.45, wide: 1, patience: 2.2, off: 5, runs: 6, zone: 0.6, greed: 0.5, own: Object.freeze({ m: -1, l: 0, h: 0, t: -1 }) },
  { react: 0.27, spread: 0.1, look: 0.27, settle: 1.2, err: 0.85, aim: 0.06, wide: 0.5, patience: 0.4, off: 0.5, runs: 2, zone: 1 },
  { react: 0.15, spread: 0.05, look: 0.1, settle: 0.7, err: 0.05, aim: 0, wide: 0, patience: 0, off: -0.4, runs: 0.6, zone: 1, greed: 0.8, trick: 0.05, cover: Object.freeze([105, 5]) },
]);
/** The heads of the team-mates of somebody who plays by hand, whatever the level: the best there was until 2026-12-27. */
export const MATES = Object.freeze({ react: 0.18, spread: 0.08, look: 0.17, settle: 1, err: 0.2, aim: 0.02, wide: 0.2, patience: 0.15, off: 0, runs: 1, zone: 1 });
