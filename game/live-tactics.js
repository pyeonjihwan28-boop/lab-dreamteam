// live-tactics.js - how a team is told to play: what can be chosen, what it is called, what it gives and what it costs.
//
// A plan has five parts (AXES) of three steps each, 0 .. 2 with 1 in the middle: { mentality, line, press, width, tempo }.
// It travels and is stored as one number, its code (0 .. 242; PLAN_EVEN = everything in the middle). Nothing in the engine
// reads a plan yet: what every step is worth on the pitch is in MATCH_CONTRACT.md, and live-ai.js is where it goes.
// No imports: the save (logic.js) and the menus use this file too.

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

/* ------------------------------------------------------------------ the computer as opponent */

/**
 * How strong the computer plays in 연습. All three are the same so far: what a step changes (reaction, misjudgement, risk) is
 * for live-ai.js, which finds the place in this list in st.lv.
 */
export const LEVELS = Object.freeze([
  { id: 'easy', name: '쉬움' },
  { id: 'normal', name: '보통' },
  { id: 'hard', name: '어려움' },
]);
export const LEVEL_EVEN = 'normal';
export const isLevel = (id) => LEVELS.some((l) => l.id === id);
