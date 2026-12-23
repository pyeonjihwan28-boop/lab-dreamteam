// walkout.js - the entrance of a player: a card that is new comes out of a spin, or a 스타 / 레전드 out of a pack.
// The user's words of 2026-12-23: "스핀할떄마다 기존에 없는 새로운 카드가 1장이상 나올씨 그 선수 애니메이션 나오게", "여러개 나오면 오버롤
// 가장 높은거 하나만", "등급별로 더 화려하게", "카드 대신 선수 애니메이션 경기 만들떄 사용한 애니메이션 활용", "뒤에 선수 카드 잇고 앞에
// 선수 서있게", "포지션 => 연구실 => 선수 얼굴 이순으로", "나이 뺴". So, for every grade: 포지션, 연구실, his face, and he stands before his
// card. While the clues stand there he is a shape against the light and does what his position does; with the 연구실 the light finds
// his kit. The higher the grade, the more there is of it and the longer it is.
//   rollPick(), packPick()      which one card of a spin, of a pack            walkoutClues()   the two clues
//   quickly()                   whether he gets the short entrance: what comes again in a draft is shorter, and in packs one after the other
//   walkoutPlan(), filmAt()     when what happens, and how far his movement is: pure, one clock drives all of it
//   walkout-stage.js            the picture (two canvases); walkout-man.js the player in it. Words and card are elements of the page.
// One press goes to the last picture, the next one closes; Escape closes. Nothing plays with reduced motion or 빠른 공개.
import { LABS, POS_NAME, TIERS } from './data.js';
import { esc, cardHTML } from './components.js';
import { shakeOf } from './ui.js';
import { CUT, MEANS, ROOM, createStage, layoutOf } from './walkout-stage.js';
import { clipsOf, moveOf } from './walkout-man.js';

/** Grades that get it from a pack, and in a spin even when the card is owned. */
export const WALKOUT_TIERS = ['star', 'leg'];
export const WALKOUT_NAME = Object.freeze(Object.fromEntries(TIERS.map((t) => [t.id, t.name])));
const RANK = Object.freeze(Object.fromEntries(TIERS.map((t, i) => [t.id, i])));

/* ------------------------------------------------------------------ which card */

/**
 * The one card of a spin that gets it: of those that are not in the 도감 yet and of every 스타 / 레전드 the highest OVR (level: the higher
 * grade, then one the team has a place for, then the first). A 루키 to 에이스 who has come in already in this draft and was not taken lets
 * the others go first. owned, place, seen = (card) -> is it in the 도감, has the team a free place for it, did it come in already.
 * Returns { card, fresh (it is new), place, again } or null.
 */
export function rollPick(cards, owned = () => false, { place = () => true, seen = () => false } = {}) {
  let best = null;
  for (const c of Array.isArray(cards) ? cards : []) {
    if (!c || !(c.tier in RANK)) continue;
    const fresh = !owned(c), high = WALKOUT_TIERS.includes(c.tier);
    if (!fresh && !high) continue;
    const q = { card: c, fresh, place: !!place(c), again: !!seen(c) }, waits = (x) => Number(x.again && !WALKOUT_TIERS.includes(x.card.tier));
    const d = best ? waits(best) - waits(q) || Number(c.ovr) - Number(best.card.ovr) || RANK[c.tier] - RANK[best.card.tier] || Number(q.place) - Number(best.place) : 1;
    if (d > 0) best = q;
  }
  return best;
}
/** So long after a pack the next one belongs to the same row (ms). */
const ROW_MS = 180000;
/**
 * The one card of a pack that gets it (the user's "그리고 팩 깔때도 이런거 다", 2026-12-23): the rule of a spin, new = as the pack says it
 * (its cards are in the 도감 already). pack = [{ id, isNew }], find = (id) -> card. row = { at, low } goes along from pack to pack: in a row of
 * packs the first 루키 or 주전 has his whole entrance and the next ones the short one; a 스타 and a 레전드 always have theirs.
 * Returns { card, fresh, quick } or null.
 */
export function packPick(pack, find, row = {}, now = 0) {
  const l = (Array.isArray(pack) ? pack : []).filter((p) => p && find(p.id));
  if (!(now - row.at < ROW_MS)) row.low = 0;
  row.at = now;
  const best = rollPick(l.map((p) => find(p.id)), (c) => !l.some((p) => p.id === c.id && p.isNew));
  if (!best) return null;
  const quick = quickly(best, row.low);
  if (RANK[best.card.tier] < 2) row.low += 1;
  return { card: best.card, fresh: best.fresh, quick };
}
/**
 * Whether the short entrance is enough (never for a 스타 or 레전드): he came in already in this draft, the team has no place for him, or he
 * is a 루키 or 주전 and not the first of them in this draft (low = how many there were).
 */
export function quickly(pick, low = 0) {
  if (!pick || WALKOUT_TIERS.includes(pick.card.tier)) return false;
  return pick.again || !pick.place || (RANK[pick.card.tier] < 2 && low > 0);
}

/** An entrance cannot be skipped (the user's "그리고 스킵 안되게"): a press closes it once he has stood before his card this long. */
export const LOOK_MS = 400;
export const closes = (plan, i, s) => i >= plan.steps.length - 1 && s >= plan.turn + LOOK_MS;

/** The clues of a card, in the order they show: [{ k: 'pos' | 'lab', label, big, sub, color }]. */
export function walkoutClues(card) {
  if (!card) return [];
  const out = [];
  if (POS_NAME[card.pos]) out.push({ k: 'pos', label: '포지션', big: card.pos, sub: POS_NAME[card.pos], color: '' });
  const lab = LABS.find((l) => l.code === card.lab);
  if (lab) out.push({ k: 'lab', label: '연구실', big: lab.mark, sub: lab.name, color: lab.color });
  return out;
}

/* ------------------------------------------------------------------ when */

/**
 * How long each part is (ms), by grade: the floodlights strike; the two clues; [star, leg: his great moment, for a 레전드 after a beat of
 * dark]; he is glad; his face; back from it to the last picture (pull); how long that stays by itself (stay).
 */
export const WALKOUT_MS = Object.freeze({
  rook: { lights: 0, pos: 350, lab: 570, dark: 0, act: 0, joy: 0, face: 320, pull: 240, stay: 700 },
  reg: { lights: 0, pos: 440, lab: 600, dark: 0, act: 0, joy: 0, face: 430, pull: 320, stay: 1100 },
  ace: { lights: 260, pos: 460, lab: 600, dark: 0, act: 0, joy: 440, face: 480, pull: 380, stay: 1800 },
  star: { lights: 700, pos: 660, lab: 660, dark: 0, act: 820, joy: 400, face: 580, pull: 460, stay: 3200 },
  leg: { lights: 1000, pos: 840, lab: 840, dark: 760, act: 1080, joy: 540, face: 800, pull: 620, stay: 5200 },
});
/** The short entrance: both clues together, one on each side of him, his face, his card. */
export const QUICK_MS = Object.freeze({ lights: 0, pos: 0, lab: 520, dark: 0, act: 0, joy: 0, face: 180, pull: 200, stay: 700 });
/** In a clue the word comes in from both sides and stands at `hit`; it leaves in the last `out` ms. The plate of the first clue stays with the second. */
export const CLUE_IN = Object.freeze({ hit: 130, out: 90 });
/** The blow: when in his great moment he plays the ball (ms), how long the picture then holds its breath, how fast it goes on. */
const BLOW = Object.freeze({ rook: { hold: 34, on: 1 }, reg: { hold: 50, on: 0.95 }, ace: { hold: 70, on: 0.9 }, star: { at: 330, hold: 90, on: 0.72 }, leg: { at: 400, hold: 130, on: 0.66 } });
const LAMPS = Object.freeze({ rook: [0], reg: [0, 110], ace: [0, 70, 145, 215], star: [80, 230, 380, 530], leg: [90, 230, 370, 510, 650, 790] });

/**
 * When what happens. { tier, steps: [{ k, at, ms, cues }], open, turn, end, walk, face }: k = 'lights' | 'pos' | 'lab' | 'dark' | 'act' | 'joy' |
 * 'face' | 'final', at = ms from the start, cues = [{ at (ms in the step), do, p }] - `do` names a sound or a light of that very moment -,
 * open = when he stands before his card (turn ms into the last step), end = when it closes by itself. A step with `cut` shows him from
 * somewhere else or in another movement: the picture is shut and opened over its first moment (walkout-stage.js CUT). brief = the last
 * picture stays as short as a 루키's (the guide of the first draft waits behind it), quick = the short entrance (루키 to 에이스),
 * move = which of the two movements of his position (walkout-man.js).
 */
export function walkoutPlan(tier, clues = [], { brief = false, quick = false, move = 0 } = {}) {
  const id = tier in WALKOUT_MS ? tier : 'rook', q = quick && !WALKOUT_TIERS.includes(id) && clues.length > 1, T = q ? QUICK_MS : WALKOUT_MS[id], steps = [], lamps = LAMPS[id].map((t, i) => ({ at: t, do: 'lamp', p: i }));
  let at = 0;
  const add = (k, ms, cues) => { if (ms > 0) { steps.push({ k, at, ms, cues: cues.filter((c) => c.at < ms).sort((a, b) => a.at - b.at) }); at += ms; } };
  const early = [...lamps, { at: { rook: 0, reg: 0, ace: q ? 60 : 200, star: 560, leg: 860 }[id], do: 'tint', p: 0 }];
  add('lights', T.lights, early);
  (q ? clues.filter((c) => c.k === 'lab') : clues).forEach((c, i) => add(c.k, T[c.k], [...(T.lights || i ? [] : early), { at: 10, do: 'rush', p: i }, { at: CLUE_IN.hit, do: 'slam', p: i }, ...(c.k === 'lab' && !T.act ? [{ at: CLUE_IN.hit, do: 'hit', p: 0 }] : [])]));
  add('dark', T.dark, [{ at: 0, do: 'dark', p: 0 }, { at: Math.round(T.dark * 0.5), do: 'crack', p: 0 }]);
  add('act', T.act, [{ at: BLOW[id].at || 0, do: 'hit', p: 1 }]);
  add('joy', T.joy, [{ at: 40, do: 'cheer', p: 0 }]);
  add('face', T.face, [{ at: 20, do: 'light', p: 0 }]);
  const open = at + T.pull, stay = brief ? Math.min(T.stay, WALKOUT_MS.rook.stay) : T.stay;
  add('final', T.pull + stay, [{ at: 0, do: 'rise', p: 0 }, { at: T.pull, do: 'burst', p: 0 }, { at: T.pull + Math.min(480, stay * 0.25), do: 'sweep', p: 0 }]);
  const len = (k) => (steps.find((s) => s.k === k) || { ms: 0 }).ms;
  steps.forEach((s, i) => { s.cut = i > 0 && (s.k === 'joy' || (s.k === 'act' && steps[i - 1].k !== 'dark')); });
  return { tier: id, quick: q, move, steps, open, turn: T.pull, end: at, walk: len('lights') + len('pos') + len('lab'), face: T.face };
}
/** How far his movement is, s ms into step i: { clip, t } (walkout-man.js; t = 0 the moment he plays the ball), or null where he only stands. */
export function filmAt(plan, i, s, pos) {
  const st = plan.steps[i], clips = clipsOf(plan.tier, pos, plan.move), B = BLOW[plan.tier], great = plan.steps.some((q) => q.k === 'act');
  if (!st || ['dark', 'face', 'final'].includes(st.k)) return null;
  if (st.k === 'joy') return { clip: clips.joy, t: 0.12 + s / 1000 };
  const lab = plan.steps.find((q) => q.k === 'lab') || st;
  if (great && st.k !== 'act') return { clip: 'walk', t: (st.at + s - lab.at) / 1000 };
  // up to the ball in its own time, a few still pictures on it, and on a little slower
  const hit = st.k === 'act' ? st.at + B.at : lab.at + CLUE_IN.hit, d = st.at + s - hit;
  return { clip: clips.act, t: d <= 0 ? d / 1000 : (Math.max(0, d - B.hold) / 1000) * B.on };
}

/** How far the nearest cut is, s ms into step i: < 0 it comes, >= 0 so long ago; or null. */
export function cutAt(plan, i, s) {
  const st = plan.steps[i], next = plan.steps[i + 1];
  if (st.cut && s < CUT.open) return s;
  return next && next.cut && st.ms - s < CUT.shut ? s - st.ms : null;
}

/** A word in two halves, one for each side of him: 'GK' -> G | K, '강현' -> 강 | 현. */
export function halves(word) {
  const c = [...String(word)], k = Math.max(1, Math.floor(c.length / 2));
  return c.length < 2 ? [c.join(''), ''] : [c.slice(0, k).join(''), c.slice(k).join('')];
}

/* ------------------------------------------------------------------ what it sounds like */

/** The ball, by his movement (walkout-man.js CLIPS): its sound (snd/sounds.js) and how hard. */
const BALL = {
  FW1: ['pass', 0.4], FW3: ['touch', 0.5], MF1: ['touch', 0.4], MF3: ['pass', 0.45], DF1: ['tackle', 0.4], DF3: ['header', 0.45], GK1: ['catch', 0.4], GK3: ['catch', 0.5],
  FW: ['shot', 0.62], FW2: ['finesse', 0.62], MF: ['finesse', 0.6], MF2: ['long', 0.65], DF: ['tackle', 0.7], DF2: ['header', 0.7], GK: ['catch', 0.75], GK2: ['parry', 0.8],
  FW9: ['volley', 0.8], FW8: ['header', 0.85], MF9: ['volley', 0.75], DF9: ['header', 0.8], GK9: ['catch', 0.95],
};
/** Each moment by its name: (rank of the grade 0..4, p, his movement) -> [[name, options], ...]. The crowd has its own volume. */
export const SOUND = {
  lamp: (r, p) => [['lamp', { power: Math.min(1, 0.16 * r + 0.1 * p) }]],
  tint: (r) => (r < 3 ? [] : [['glow', { power: r > 3 ? 1 : 0.5 }]]),
  rush: (r) => (r < 1 ? [] : [['rush', { power: 0.2 * r }]]),
  slam: (r, p) => [['slam', { power: Math.min(1, 0.12 + 0.17 * r + 0.12 * p) }]],
  hit: (r, p, clip) => { const [n, power] = BALL[clip] || BALL.FW; return [[n, { power }], ...(clip === 'DF' ? [['slide']] : []), ...(r > 2 ? [['burst', { power: r > 3 ? 0.8 : 0.45 }]] : []), ...(r > 3 ? [['crowdGoal', { lift: -2 }]] : r > 2 ? [['crowdGoal', { lift: -6 }]] : r > 1 ? [['crowdExtra', {}]] : [])]; },
  dark: () => [['blackout']],
  crack: () => [['crack']],
  light: (r) => [['glow', { power: 0.15 + 0.15 * r }]],
  rise: (r) => (r < 3 ? [['flip']] : [['rush', { power: 0.8 }]]),
  burst: (r) => [[['place']], [['place'], ['reveal', { lift: -4 }]], [['burst', { power: 0.3 }], ['reveal']], [['burst', { power: 0.6 }], ['record'], ['crowdExtra', { lift: 3 }]], [['burst', { power: 1 }], ['fanfare'], ['crowdKick', { mine: true, lift: 2 }]]][r],
  sweep: (r) => (r < 2 ? [] : [['shine', { power: 0.25 * r }]]),
};

/* ------------------------------------------------------------------ on the screen */

let playing = false;
/** The movement each position had last (moveOf): the next man of that position comes in with the other one. */
const moved = {};
/** Whether an entrance is on the screen. */
export function walkoutUp() { return playing; }

const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
/** So long (ms) the first picture waits in the dark for the head of the man, so that he has his face from the first step on (the user's "처음 등장할때부터 얼굴 적용되게"). */
const HEAD_WAIT = 2500;
/** How fast the entrance of a pack goes: a little slower than in the draft, where a spin follows a spin (the user's "팩 애니메이션 좀 느리게", 2026-12-23). */
export const PACK_PACE = 0.74;
const outCubic = (x) => 1 - (1 - clamp(x)) ** 3;

let warmed = false;
/**
 * The first pictures of a page cost a graphics card a good half second: it learns how to paint light. So one small picture of each
 * step is painted out of sight, whenever the page has nothing to do, before anybody waits for it (draft.js, shop.js). Once.
 */
export function warmWalkout(app, card) {
  if (warmed || playing || typeof document === 'undefined' || !card || (app && (app.reducedMotion || app.fast === true))) return;
  warmed = true;
  const idle = window.requestIdleCallback ? (f) => window.requestIdleCallback(f, { timeout: 1500 }) : (f) => window.setTimeout(f, 200);
  const c = { ...card, tier: 'leg' }, plan = walkoutPlan('leg', walkoutClues(c)), a = document.createElement('canvas'), b = document.createElement('canvas'), at = { lights: 0.9, lab: 0.6, dark: 0.8, act: 0.45, joy: 0.5, face: 0.4, final: 0.2 };
  let stage = null, left = Object.keys(at);
  // the card and the words are elements of the page: they are drawn once at their real size too, as good as unseen
  const w = window.innerWidth || 1366, h = window.innerHeight || 768, L = layoutOf(w, h, { lamps: MEANS.leg.lamps }), box = document.createElement('div');
  box.className = `wo is-ace${L.tall ? ' is-tall' : ''}`; box.setAttribute('aria-hidden', 'true'); box.setAttribute('inert', '');
  box.style.cssText = `display:block;z-index:9;background:none;pointer-events:none;opacity:.012;--wo-cx:${L.card.x}px;--wo-cy:${L.card.y}px;--wo-cw:${L.card.w}px;--wo-ts:${L.type.tier}px;--wo-tx:${L.type.x}px;--wo-ay:${L.type.ay}px;--wo-tw:${L.type.w}px;--wo-ws:${L.words[0].size}px;--wo-wy:${L.words[0].y}px;--wo-gap:${L.words[0].gap}px;--wo-by:${L.bar}px;--wo-bh:${L.barH}px`;
  box.innerHTML = `<canvas class="wo-art"></canvas><div class="wo-word"><b class="wo-half is-l" style="opacity:1">G</b><b class="wo-half is-r" style="opacity:1">K</b></div><div class="wo-bars"><p class="wo-bar" style="opacity:1"><small>포지션</small><span>골키퍼</span></p></div><div class="wo-card-in" style="opacity:.9;transform:translate3d(-50%,-50%,0) scale(1.01)">${cardHTML(card, { size: 'lg' })}<i class="wo-dim" style="opacity:.5"></i></div><canvas class="wo-art"></canvas><div class="wo-type"><p class="wo-top"><span class="wo-tags" style="opacity:.9"><span class="wo-new">새 카드</span></span><b class="wo-tier" style="opacity:.9;transform:scale(1.1)">에이스</b></p></div><p class="wo-hint" style="opacity:.9">눌러서 계속</p>`;
  const page = () => idle(() => {
    if (playing) return;
    try {
      for (const x of box.querySelectorAll('canvas')) { x.width = w; x.height = h; const q = x.getContext('2d'), f = q.createLinearGradient(0, 0, w, h); f.addColorStop(0, 'rgba(255,255,255,0)'); f.addColorStop(1, '#fff'); q.globalCompositeOperation = 'lighter'; q.fillStyle = f; q.beginPath(); q.arc(w / 2, h / 2, h / 3, 0, 7); q.fill(); }
      document.body.appendChild(box);
    } catch { /* it only starts a little later */ }
    window.setTimeout(() => box.remove(), 500);
  });
  const next = () => idle(() => {
    try {
      if (!stage) { stage = createStage(a, b, { tier: 'leg', card: c, plan }); stage.resize(320, 200, layoutOf(320, 200, { lamps: MEANS.leg.lamps })); }
      else {
        const k = left.shift(), i = plan.steps.findIndex((s) => s.k === k), st = plan.steps[i], s = st.ms * at[k];
        for (const q of st.cues) stage.cue(q.do, q.p);
        stage.draw({ k, s, ms: st.ms, dt: 60, film: filmAt(plan, i, s, c.pos), turn: plan.turn });
        // (made into a picture, so that it is painted now)
        if (window.createImageBitmap) for (const x of [a, b]) window.createImageBitmap(x).then((p) => p.close(), () => {});
      }
    } catch { left = []; }
    if (left.length && !playing) window.setTimeout(next, 60); else { if (!playing) page(); window.setTimeout(() => { if (stage) stage.free(); stage = null; }, 400); }
  });
  next();
}

/**
 * Plays the entrance of one card and resolves when it is over: 'done' | 'skip' | null (nothing to play: no card, reduced motion,
 * 빠른 공개, no document, or one is already playing). o = { fresh (the card is new: it says so), full (the team has no place for him: it
 * says so), brief, quick (see walkoutPlan), pace (1 = as in the draft; PACK_PACE) }.
 */
export function playWalkout(app, card, o = {}) {
  if (playing || typeof document === 'undefined' || !card || !(card.tier in RANK)) return Promise.resolve(null);
  if (app && (app.reducedMotion || app.fast === true)) return Promise.resolve(null);
  const clues = walkoutClues(card), move = moved[card.pos] = moveOf(card, moved[card.pos]), plan = walkoutPlan(card.tier, clues, { brief: o.brief, quick: o.quick, move }), clip = clipsOf(card.tier, card.pos, move).act, steps = plan.steps, lastStep = steps.length - 1;
  const tier = plan.tier, rank = RANK[tier], pace = o.pace > 0 ? o.pace : 1, tierName = WALKOUT_NAME[tier], before = document.activeElement;
  // the words round him: one after the other, or in the short entrance both at once, 포지션 on his left and 연구실 on his right
  const words = plan.quick ? [{ k: 'lab', l: clues[0].big, r: clues[1].big, color: clues[1].color, both: true }] : clues.map((q) => { const [l, r] = halves(q.big); return { k: q.k, l, r, color: q.color }; });
  // (his card and its lines are there from the start, unseen: painted in the dark of the first pictures, not when he comes to them)
  const d = document.createElement('dialog');
  d.className = `wo is-${tier}`;
  d.id = 'walkout';
  d.setAttribute('aria-label', `${tierName} 선수 등장`);
  d.innerHTML = `<div class="wo-stage" id="wo-stage">
      <canvas class="wo-art" id="wo-art" aria-hidden="true"></canvas>
      ${words.map((q) => `<div class="wo-clue is-${q.k}${q.both ? ' is-both' : ''}" aria-hidden="true"${q.color ? ` style="--wo-lab:${esc(q.color)}"` : ''}><div class="wo-word"><b class="wo-half is-l">${esc(q.l)}</b><b class="wo-half is-r">${esc(q.r)}</b></div></div>`).join('')}
      <div class="wo-bars" aria-hidden="true">${clues.map((q) => `<p class="wo-bar"><small>${esc(q.label)}</small><span>${esc(q.sub || q.big)}</span></p>`).join('')}</div>
      <p class="sr-only" id="wo-now" role="status" aria-live="polite"></p>
      <div class="wo-card" id="wo-card" aria-hidden="true"><div class="wo-card-in" id="wo-card-in">${cardHTML(card, { size: 'lg' })}<i class="wo-dim" id="wo-dim"></i></div></div>
      <canvas class="wo-art wo-front" id="wo-front" aria-hidden="true"></canvas>
      <div class="wo-type" id="wo-type" aria-hidden="true">
        <p class="wo-top"><span class="wo-tags">${o.fresh ? '<span class="wo-new">새 카드</span>' : ''}${o.full ? '<span class="wo-new is-full">자리 없음</span>' : ''}</span><b class="wo-tier">${esc(tierName)}</b></p>
      </div>
      <p class="wo-hint" id="wo-hint">눌러서 계속</p>
    </div>`;
  const $ = (id) => d.querySelector(id), all = (s) => [...d.querySelectorAll(s)];
  const el = { stage: $('#wo-stage'), clues: all('.wo-clue').map((c) => ({ box: c, l: c.querySelector('.is-l'), r: c.querySelector('.is-r') })), bars: all('.wo-bar').map((b) => ({ b, dx: 0 })), now: $('#wo-now'), card: $('#wo-card'), cardIn: $('#wo-card-in'), dim: $('#wo-dim'), lines: ['.wo-tags', '.wo-tier'].map((s) => $(s)), hint: $('#wo-hint') };
  let shake = 1;
  try { shake = shakeOf(app && app.save); } catch { /* as usual */ }

  let stage = null, L = null, raf = 0, last = 0, waited = 0, i = -1, s = 0, told = 0, done = false, resolveFn = () => {};
  const p = new Promise((res) => { resolveFn = res; });
  const sfx = (n, x) => { try { if (app && typeof app.sfx === 'function') app.sfx(n, x); } catch { /* no sound */ } };
  const hush = (sec) => { try { if (app && typeof app.hushCrowd === 'function') app.hushCrowd(sec); } catch { /* no sound */ } };

  /** Sizes and places, from the window: the words round him, the card and its lines. */
  const place = () => {
    const w = window.innerWidth || 1366, h = window.innerHeight || 768;
    const fz = parseFloat(window.getComputedStyle(document.documentElement).getPropertyValue('--fz')) || 1;
    L = layoutOf(w, h, { clues: words.map((q) => Math.max(q.l.length, q.r.length)), fz, lamps: MEANS[tier].lamps, wide: ROOM[card.pos] });
    const px = (k, v) => el.stage.style.setProperty(k, `${Math.round(v * 10) / 10}px`), t = L.type;
    px('--wo-cx', L.card.x); px('--wo-cy', L.card.y); px('--wo-cw', L.card.w); px('--wo-by', L.bar); px('--wo-bh', L.barH); px('--wo-hf', L.hero.feet);
    px('--wo-tx', t.x); px('--wo-ay', t.ay); px('--wo-tw', t.w); px('--wo-ts', t.tier);
    el.stage.classList.toggle('is-tall', L.tall); el.stage.classList.toggle('is-low', L.side);
    el.clues.forEach((c, n) => { const q = L.words[n]; c.box.style.setProperty('--wo-ws', `${q.size.toFixed(1)}px`); c.box.style.setProperty('--wo-gap', `${q.gap.toFixed(1)}px`); c.box.style.setProperty('--wo-wy', `${q.y.toFixed(1)}px`); });
    // the first plate stands in the middle until the second one comes beside it
    const half = el.bars.length > 1 && !L.tall ? (el.bars[1].b.offsetWidth + 8) / 2 : 0;
    if (el.bars.length > 1) el.bars[0].dx = half;
    if (!stage) return;
    stage.resize(w, h, L);
    // the gap between the letters goes where his head is while they stand
    try {
      el.clues.forEach((c, n) => {
        const st = steps.findIndex((x) => x.k === words[n].k), a = CLUE_IN.hit, b = steps[st].ms - CLUE_IN.out, x = stage.beside([0.1, 0.5, 0.9].map((q) => filmAt(plan, st, a + (b - a) * q, card.pos))), reach = L.words[n].reach;
        c.box.style.setProperty('--wo-dx', `${clamp(x, -reach, reach).toFixed(1)}px`);
      });
    } catch (err) { console.error('[walkout] words', err); }
  };

  const finish = (how) => {
    if (done) return;
    done = true;
    window.cancelAnimationFrame(raf);
    window.removeEventListener('resize', place);
    playing = false;
    if (how === 'skip') hush(0.7);
    if (stage) stage.free();
    try { if (d.open && typeof d.close === 'function') d.close(); } catch { /* ignore */ }
    try { d.remove(); } catch { /* ignore */ }
    try { if (before && before.isConnected && before !== document.body) before.focus({ preventScroll: true }); } catch { /* it has gone */ }
    resolveFn(how);
  };

  /** A step begins: what is there at once. */
  const enter = (n) => {
    i = n; s = 0; told = 0;
    const st = steps[n], q = words.findIndex((c) => c.k === st.k);
    d.dataset.step = st.k;
    el.clues.forEach((c, m) => { c.box.style.visibility = m === q ? 'visible' : 'hidden'; });
    if (q >= 0) el.now.textContent = (words[q].both ? clues : [clues[q]]).map((c) => `${c.label} ${c.sub || c.big}`).join(' · ');
    if (st.k === 'dark') hush(0.12);
    if (st.k === 'final') {
      el.card.removeAttribute('aria-hidden');
      el.now.textContent = `${o.fresh ? '새 카드 ' : ''}${tierName} ${card.name} OVR ${card.ovr}${o.full ? ' 자리 없음' : ''}`;
    }
  };
  /** What a moment of the plan does: its sound, and its light in the picture. */
  const cue = (c) => {
    for (const [n, x] of SOUND[c.do] ? SOUND[c.do](rank, c.p, clip) : []) sfx(n, x);
    if (stage) stage.cue(c.do, c.p);
  };
  /** Where everything stands `s` ms into step i. */
  const paint = (dt) => {
    const st = steps[i], final = st.k === 'final', q = words.findIndex((c) => c.k === st.k);
    if (q >= 0) {
      // in from both sides, faster and faster, and it stands: a small step back from the blow, then almost still
      const c = el.clues[q], x = clamp(s / CLUE_IN.hit), far = (1 - x * x) * (L.w * 0.62), after = s - CLUE_IN.hit, rest = after > 0 ? Math.exp(-after / 70) * Math.sin(after / 26) * 9 * L.k : 0;
      const slow = clamp(after / st.ms) * 7 * L.k, gone = clamp((s - st.ms + CLUE_IN.out) / CLUE_IN.out), off = gone * gone * L.w * 0.2, a = (x < 1 ? clamp(x * 3) : 1) * (1 - gone);
      c.l.style.transform = `translate3d(${(-far + rest - slow - off).toFixed(1)}px,0,0) scaleX(${(1 + (x < 1 ? 0.22 * x : 0)).toFixed(3)})`;
      c.r.style.transform = `translate3d(${(far - rest + slow + off).toFixed(1)}px,0,0) scaleX(${(1 + (x < 1 ? 0.22 * x : 0)).toFixed(3)})`;
      c.l.style.opacity = c.r.style.opacity = a.toFixed(3);
    }
    // the plates: the first stays while the second comes, so that both are read together; they go with the last word
    el.bars.forEach((p, n) => {
      const both = q >= 0 && words[q].both, here = q >= 0 && (both || n <= q), old = !both && n < q, b = old ? 1 : (s - CLUE_IN.hit * 0.4 - (both ? 60 * n : 0)) / 130;
      const gone = q === words.length - 1 ? clamp((s - st.ms + CLUE_IN.out) / CLUE_IN.out) : 0, x = p.dx * (both || old ? 1 - (both ? 1 : outCubic(s / 170)) : 1);
      p.b.style.opacity = here ? (clamp(b * 2) * (1 - gone)).toFixed(3) : 0;
      if (here) p.b.style.transform = `translate3d(${x.toFixed(1)}px,${((1 - outCubic(b)) * -18 * L.k).toFixed(1)}px,0)`;
    });
    if (final) {
      // his card stands up behind him, a dark plate against the light; with the burst the light finds it
      const t = plan.turn, u = clamp(s / t), after = s - t, blow = after > 0 ? Math.exp(-after / 110) : 0, great = rank > 2, open = clamp((after + (great ? 0 : t * 0.45)) / (great ? 150 : 180));
      const up = 1 - (1 - u) ** 3, size = (great ? 1.34 - 0.34 * u * u : 0.94 + 0.06 * up) * (1 + (0.012 + 0.014 * rank) * blow), y = (1 - up) * [7, 9, 20, 0, 0][rank];
      el.cardIn.style.opacity = clamp(u * 2.2).toFixed(3);
      el.cardIn.style.transform = `translate3d(-50%,${(-50 + y).toFixed(2)}%,0) scale(${size.toFixed(4)})`;
      el.dim.style.opacity = (1 - outCubic(open)).toFixed(3);
      el.lines.forEach((e, n) => {
        if (!e) return;
        const x = (after - (n ? 0 : rank ? 180 : 24)) / (rank ? 220 : 130), g = 1 - outCubic(x);
        e.style.opacity = clamp(x * 2.4).toFixed(3); e.style.transform = n === 1 ? `scale(${(1 + g * 0.18 * (1 + rank)).toFixed(3)})` : `translate3d(0,${(g * 18).toFixed(1)}px,0)`;
      });
    }
    // what can be pressed is said where there is time to read it
    el.hint.style.opacity = final ? clamp((s - plan.turn - LOOK_MS + 200) / 200).toFixed(2) : 0;
    if (stage) {
      let r = { x: 0, y: 0, feet: [] };
      try { r = stage.draw({ k: st.k, s, ms: st.ms, dt, film: filmAt(plan, i, s, card.pos), turn: plan.turn, cut: cutAt(plan, i, s) }); } catch (err) { console.error('[walkout] picture', err); stage = null; }
      el.stage.style.transform = shake && (r.x || r.y) ? `translate3d(${(r.x * shake).toFixed(1)}px,${(r.y * shake).toFixed(1)}px,0)` : '';
      for (const f of r.feet) sfx('step', { power: f });
      if (r.net) sfx('net', { power: 0.5 + 0.12 * rank });
    }
  };

  const frame = (now) => {
    if (done) return;
    // (a page that was out of sight, or a first picture that took its time, does not jump over what it missed)
    const dt = Math.min(100, Math.max(0, now - last));
    last = now;
    if (waited >= 0) {
      if (stage && stage.waits() && (waited += dt) < HEAD_WAIT) { raf = window.requestAnimationFrame(frame); return; }
      if (waited > 0) { waited = -1; if (stage) stage.dress(); place(); paint(0); raf = window.requestAnimationFrame(frame); return; }
      waited = -1;
    }
    const go = dt * pace;
    s += go;
    for (;;) {
      const st = steps[i];
      while (told < st.cues.length && st.cues[told].at <= s) cue(st.cues[told++]);
      if (s < st.ms) break;
      if (i >= lastStep) { finish('done'); return; }
      const more = s - st.ms;
      enter(i + 1);
      s = more;
    }
    paint(go);
    raf = window.requestAnimationFrame(frame);
  };
  const press = (e) => {
    if (e) { try { e.preventDefault(); } catch { /* ignore */ } }
    if (!done && closes(plan, i, s)) finish('skip');
  };
  d.addEventListener('click', press);
  d.addEventListener('cancel', press);
  // (a browser may shut a dialog at the second Escape or the phone's back without asking: he stays until he has come in)
  d.addEventListener('close', () => { if (!done) { try { d.showModal(); } catch { d.setAttribute('open', ''); } } });
  d.addEventListener('keydown', (e) => {
    // (a key that is held down is one press)
    if (e.key === 'Enter' || e.key === ' ' || e.key === 'Escape') { if (e.repeat) e.preventDefault(); else press(e); }
  });
  playing = true;
  try { if (app && typeof app.sfxWarm === 'function') app.sfxWarm(); } catch { /* no sound */ }
  document.body.appendChild(d);
  try { d.showModal(); } catch { d.setAttribute('open', ''); }
  try { stage = createStage($('#wo-art'), $('#wo-front'), { tier, card, plan }); } catch (err) { console.error('[walkout] picture', err); stage = null; }
  place();
  window.addEventListener('resize', place);
  enter(0);
  last = window.performance.now();
  if (stage && stage.waits()) waited = 1; else paint(0);
  raf = window.requestAnimationFrame(frame);
  return p;
}
