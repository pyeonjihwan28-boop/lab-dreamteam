// walkout.js - the entrance of a player: a card that is new comes out of a spin, or a 스타 / 레전드 out of a pack.
// The user's words of 2026-12-23: "스핀할떄마다 기존에 없는 새로운 카드가 1장이상 나올씨 그 선수 애니메이션 나오게", "여러개 나오면 오버롤
// 가장 높은거 하나만", "등급별로 더 화려하게", "카드 대신 선수 애니메이션 경기 만들떄 사용한 애니메이션 활용", "뒤에 선수 카드 잇고 앞에
// 선수 서있게", "포지션 => 연구실 => 선수 얼굴 이순으로", "나이 뺴". So, for every grade: 포지션, 연구실, his face, and he stands before his
// card. While the clues stand there he is a shape against the light and does what his position does; with the 연구실 the light finds
// his kit. The higher the grade, the more there is of it and the longer it is.
//   rollPick(), walkoutPick()   which one card of a spin, of a pack            walkoutClues()   the two clues
//   walkoutPlan(), filmAt()     when what happens, and how far his movement is: pure, one clock drives all of it
//   walkout-stage.js            the picture (two canvases); walkout-man.js the player in it. Words and card are elements of the page.
// One press goes to the last picture, the next one closes; Escape closes. Nothing plays with reduced motion or 빠른 공개.
import { LABS, POS_NAME, TIERS } from './data.js';
import { esc, cardHTML } from './components.js';
import { shakeOf } from './ui.js';
import { MEANS, ROOM, createStage, layoutOf } from './walkout-stage.js';
import { clipsOf } from './walkout-man.js';

/** Grades that get it from a pack, and in a spin even when the card is owned. */
export const WALKOUT_TIERS = ['star', 'leg'];
export const WALKOUT_NAME = Object.freeze(Object.fromEntries(TIERS.map((t) => [t.id, t.name])));
const RANK = Object.freeze(Object.fromEntries(TIERS.map((t, i) => [t.id, i])));

/* ------------------------------------------------------------------ which card */

/** The one card of a pack that gets it: its highest 스타 / 레전드 (the 레전드 first), or null. */
export function walkoutPick(cards) {
  let best = null;
  for (const c of Array.isArray(cards) ? cards : []) {
    if (!c || !WALKOUT_TIERS.includes(c.tier)) continue;
    if (!best || (c.tier === 'leg' && best.tier !== 'leg') || (c.tier === best.tier && Number(c.ovr) > Number(best.ovr))) best = c;
  }
  return best;
}
/**
 * The one card of a spin that gets it: of those that are not in the 도감 yet and of every 스타 / 레전드 the highest OVR (level: the higher
 * grade, then the first). owned = (card) -> is it in the 도감. Returns { card, fresh (it is new) } or null.
 */
export function rollPick(cards, owned = () => false) {
  let best = null;
  for (const c of Array.isArray(cards) ? cards : []) {
    if (!c || !(c.tier in RANK)) continue;
    const fresh = !owned(c);
    if (!fresh && !WALKOUT_TIERS.includes(c.tier)) continue;
    const d = best ? Number(c.ovr) - Number(best.card.ovr) || RANK[c.tier] - RANK[best.card.tier] : 1;
    if (d > 0) best = { card: c, fresh };
  }
  return best;
}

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
  rook: { lights: 0, pos: 400, lab: 400, dark: 0, act: 0, joy: 0, face: 360, pull: 240, stay: 800 },
  reg: { lights: 0, pos: 480, lab: 550, dark: 0, act: 0, joy: 0, face: 450, pull: 320, stay: 1100 },
  ace: { lights: 260, pos: 460, lab: 580, dark: 0, act: 0, joy: 440, face: 480, pull: 380, stay: 1800 },
  star: { lights: 700, pos: 660, lab: 660, dark: 0, act: 820, joy: 400, face: 580, pull: 460, stay: 3200 },
  leg: { lights: 1000, pos: 840, lab: 840, dark: 760, act: 1080, joy: 540, face: 800, pull: 620, stay: 5200 },
});
/** In a clue the word comes in from both sides and stands at `hit`; it leaves in the last `out` ms. */
export const CLUE_IN = Object.freeze({ hit: 130, out: 90 });
/** The blow: when in his great moment he plays the ball (ms), how long the picture then holds its breath, how fast it goes on. */
const BLOW = Object.freeze({ rook: { hold: 34, on: 1 }, reg: { hold: 50, on: 0.95 }, ace: { hold: 70, on: 0.9 }, star: { at: 330, hold: 90, on: 0.72 }, leg: { at: 400, hold: 130, on: 0.66 } });
const LAMPS = Object.freeze({ rook: [0], reg: [0, 110], ace: [0, 70, 145, 215], star: [80, 230, 380, 530], leg: [90, 230, 370, 510, 650, 790] });

/**
 * When what happens. { tier, steps: [{ k, at, ms, cues }], open, turn, end, walk, face }: k = 'lights' | 'pos' | 'lab' | 'dark' | 'act' | 'joy' |
 * 'face' | 'final', at = ms from the start, cues = [{ at (ms in the step), do, p }] - `do` names a sound or a light of that very moment -,
 * open = when he stands before his card (turn ms into the last step), end = when it closes by itself. brief = the last picture stays as
 * short as a 루키's (the guide of the first draft waits behind it).
 */
export function walkoutPlan(tier, clues = [], { brief = false } = {}) {
  const id = tier in WALKOUT_MS ? tier : 'rook', T = WALKOUT_MS[id], steps = [], lamps = LAMPS[id].map((t, i) => ({ at: t, do: 'lamp', p: i }));
  let at = 0;
  const add = (k, ms, cues) => { if (ms > 0) { steps.push({ k, at, ms, cues: cues.filter((c) => c.at < ms).sort((a, b) => a.at - b.at) }); at += ms; } };
  const early = [...lamps, { at: { rook: 0, reg: 0, ace: 200, star: 560, leg: 860 }[id], do: 'tint', p: 0 }];
  add('lights', T.lights, early);
  clues.forEach((q, i) => add(q.k, T[q.k], [...(T.lights || i ? [] : early), { at: 10, do: 'rush', p: i }, { at: CLUE_IN.hit, do: 'slam', p: i }, ...(q.k === 'lab' && !T.act ? [{ at: CLUE_IN.hit, do: 'hit', p: 0 }] : [])]));
  add('dark', T.dark, [{ at: 0, do: 'dark', p: 0 }, { at: Math.round(T.dark * 0.5), do: 'crack', p: 0 }]);
  add('act', T.act, [{ at: BLOW[id].at || 0, do: 'hit', p: 1 }]);
  add('joy', T.joy, [{ at: 40, do: 'cheer', p: 0 }]);
  add('face', T.face, [{ at: 20, do: 'light', p: 0 }]);
  const open = at + T.pull, stay = brief ? Math.min(T.stay, WALKOUT_MS.rook.stay) : T.stay;
  add('final', T.pull + stay, [{ at: 0, do: 'rise', p: 0 }, { at: T.pull, do: 'burst', p: 0 }, { at: T.pull + Math.min(480, stay * 0.25), do: 'sweep', p: 0 }]);
  const len = (k) => (steps.find((s) => s.k === k) || { ms: 0 }).ms;
  return { tier: id, steps, open, turn: T.pull, end: at, walk: len('lights') + len('pos') + len('lab'), face: T.face };
}
/** How far his movement is, s ms into step i: { clip, t } (walkout-man.js; t = 0 the moment he plays the ball), or null where he only stands. */
export function filmAt(plan, i, s, pos) {
  const st = plan.steps[i], clips = clipsOf(plan.tier, pos), B = BLOW[plan.tier], great = plan.steps.some((q) => q.k === 'act');
  if (!st || ['dark', 'face', 'final'].includes(st.k)) return null;
  if (st.k === 'joy') return { clip: clips.joy, t: 0.12 + s / 1000 };
  const lab = plan.steps.find((q) => q.k === 'lab') || st;
  if (great && st.k !== 'act') return { clip: 'walk', t: (st.at + s - lab.at) / 1000 };
  // up to the ball in its own time, a few still pictures on it, and on a little slower
  const hit = st.k === 'act' ? st.at + B.at : lab.at + CLUE_IN.hit, d = st.at + s - hit;
  return { clip: clips.act, t: d <= 0 ? d / 1000 : (Math.max(0, d - B.hold) / 1000) * B.on };
}

/** A word in two halves, one for each side of him: 'GK' -> G | K, '강현' -> 강 | 현. */
export function halves(word) {
  const c = [...String(word)], k = Math.max(1, Math.floor(c.length / 2));
  return c.length < 2 ? [c.join(''), ''] : [c.slice(0, k).join(''), c.slice(k).join('')];
}

/* ------------------------------------------------------------------ what it sounds like */

/** The ball, by his position (snd/sounds.js): [the short and the full movement, the great one]. */
const BALL = { FW: [['shot', 0.62], ['volley', 0.8]], MF: [['finesse', 0.55], ['volley', 0.75]], DF: [['tackle', 0.7], ['header', 0.8]], GK: [['catch', 0.75], ['catch', 0.95]] };
/** Each moment by its name: (rank of the grade 0..4, p, position) -> [[name, options], ...]. The crowd has its own volume. */
export const SOUND = {
  lamp: (r, p) => [['lamp', { power: Math.min(1, 0.16 * r + 0.1 * p) }]],
  tint: (r) => (r < 3 ? [] : [['glow', { power: r > 3 ? 1 : 0.5 }]]),
  rush: (r) => (r < 1 ? [] : [['rush', { power: 0.2 * r }]]),
  slam: (r, p) => [['slam', { power: Math.min(1, 0.12 + 0.17 * r + 0.12 * p) }]],
  hit: (r, p, pos) => { const [n, power] = (BALL[pos] || BALL.FW)[p]; return r ? [[n, { power }], ...(pos === 'DF' && !p ? [['slide']] : []), ...(r > 2 ? [['burst', { power: r > 3 ? 0.8 : 0.45 }]] : []), ...(r > 3 ? [['crowdGoal', { lift: -2 }]] : r > 2 ? [['crowdGoal', { lift: -6 }]] : r > 1 ? [['crowdExtra', {}]] : [])] : [[pos === 'GK' ? 'catch' : pos === 'DF' ? 'tackle' : pos === 'MF' ? 'touch' : 'pass', { power: 0.4 }]]; },
  dark: () => [['blackout']],
  crack: () => [['crack']],
  light: (r) => [['glow', { power: 0.15 + 0.15 * r }]],
  rise: (r) => (r < 3 ? [['flip']] : [['rush', { power: 0.8 }]]),
  burst: (r) => [[['place']], [['place'], ['reveal', { lift: -4 }]], [['burst', { power: 0.3 }], ['reveal']], [['burst', { power: 0.6 }], ['record'], ['crowdExtra', { lift: 3 }]], [['burst', { power: 1 }], ['fanfare'], ['crowdKick', { mine: true, lift: 2 }]]][r],
  sweep: (r) => (r < 2 ? [] : [['shine', { power: 0.25 * r }]]),
};

/* ------------------------------------------------------------------ on the screen */

let playing = false;
/** Whether an entrance is on the screen. */
export function walkoutUp() { return playing; }

const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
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
    if (left.length && !playing) window.setTimeout(next, 60); else window.setTimeout(() => { if (stage) stage.free(); stage = null; }, 400);
  });
  next();
}

/**
 * Plays the entrance of one card and resolves when it is over: 'done' | 'skip' | null (nothing to play: no card, reduced motion,
 * 빠른 공개, no document, or one is already playing). o = { fresh (the card is new: it says so), brief (see walkoutPlan) }.
 */
export function playWalkout(app, card, o = {}) {
  if (playing || typeof document === 'undefined' || !card || !(card.tier in RANK)) return Promise.resolve(null);
  if (app && (app.reducedMotion || app.fast === true)) return Promise.resolve(null);
  const clues = walkoutClues(card), plan = walkoutPlan(card.tier, clues, o), steps = plan.steps, lastStep = steps.length - 1;
  const tier = plan.tier, rank = RANK[tier], tierName = WALKOUT_NAME[tier], before = document.activeElement;
  const word = (q) => { const [a, b] = halves(q.big); return `<b class="wo-half is-l">${esc(a)}</b><b class="wo-half is-r">${esc(b)}</b>`; };
  const d = document.createElement('dialog');
  d.className = `wo is-${tier}`;
  d.id = 'walkout';
  d.setAttribute('aria-label', `${tierName} 선수 등장`);
  d.innerHTML = `<div class="wo-stage" id="wo-stage">
      <canvas class="wo-art" id="wo-art" aria-hidden="true"></canvas>
      ${clues.map((q) => `<div class="wo-clue is-${q.k}" aria-hidden="true"${q.color ? ` style="--wo-lab:${esc(q.color)}"` : ''}>
        <p class="wo-bar"><small>${esc(q.label)}</small><span>${esc(q.sub || q.big)}</span></p><div class="wo-word">${word(q)}</div></div>`).join('')}
      <p class="sr-only" id="wo-now" role="status" aria-live="polite"></p>
      <div class="wo-card" id="wo-card" hidden><div class="wo-card-in" id="wo-card-in">${cardHTML(card, { size: 'lg' })}<i class="wo-dim" id="wo-dim"></i><span class="wo-shine" aria-hidden="true"><i></i></span></div></div>
      <canvas class="wo-art wo-front" id="wo-front" aria-hidden="true"></canvas>
      <div class="wo-type" id="wo-type" hidden aria-hidden="true">
        <p class="wo-top">${o.fresh ? '<span class="wo-new">새 카드</span>' : ''}<b class="wo-tier">${esc(tierName)}</b></p>
        <p class="wo-low"><b class="wo-who">${esc(card.name)}</b><span class="wo-ovr"><small>OVR</small>${esc(card.ovr)}</span></p>
      </div>
      <p class="wo-hint" id="wo-hint">눌러서 넘기기</p>
    </div>`;
  const $ = (id) => d.querySelector(id), all = (s) => [...d.querySelectorAll(s)];
  const el = { stage: $('#wo-stage'), clues: all('.wo-clue').map((c) => ({ box: c, l: c.querySelector('.is-l'), r: c.querySelector('.is-r'), bar: c.querySelector('.wo-bar') })), now: $('#wo-now'), card: $('#wo-card'), cardIn: $('#wo-card-in'), dim: $('#wo-dim'), shine: $('.wo-shine i'), type: $('#wo-type'), lines: ['.wo-new', '.wo-tier', '.wo-who', '.wo-ovr'].map((s) => $(s)), hint: $('#wo-hint') };
  let shake = 1;
  try { shake = shakeOf(app && app.save); } catch { /* as usual */ }

  let stage = null, L = null, raf = 0, last = 0, i = -1, s = 0, told = 0, done = false, pressed = false, resolveFn = () => {};
  const p = new Promise((res) => { resolveFn = res; });
  const sfx = (n, x) => { try { if (app && typeof app.sfx === 'function') app.sfx(n, x); } catch { /* no sound */ } };
  const hush = (sec) => { try { if (app && typeof app.hushCrowd === 'function') app.hushCrowd(sec); } catch { /* no sound */ } };

  /** Sizes and places, from the window: the words round him, the card and its lines. */
  const place = () => {
    const w = window.innerWidth || 1366, h = window.innerHeight || 768;
    const fz = parseFloat(window.getComputedStyle(document.documentElement).getPropertyValue('--fz')) || 1;
    L = layoutOf(w, h, { clues: clues.map((q) => Math.max(...halves(q.big).map((x) => x.length))), fz, lamps: MEANS[tier].lamps, wide: ROOM[card.pos] });
    const px = (k, v) => el.stage.style.setProperty(k, `${Math.round(v * 10) / 10}px`), t = L.type;
    px('--wo-cx', L.card.x); px('--wo-cy', L.card.y); px('--wo-cw', L.card.w); px('--wo-by', L.bar); px('--wo-bh', L.barH); px('--wo-hf', L.hero.feet);
    px('--wo-tx', t.x); px('--wo-ax', t.ax || t.x); px('--wo-ay', t.ay); px('--wo-ty', t.by); px('--wo-tw', t.w); px('--wo-ts', t.tier); px('--wo-ns', t.who);
    el.stage.classList.toggle('is-tall', L.tall); el.stage.classList.toggle('is-low', L.side);
    el.clues.forEach((c, n) => { const q = L.words[n]; c.box.style.setProperty('--wo-ws', `${q.size.toFixed(1)}px`); c.box.style.setProperty('--wo-gap', `${q.gap.toFixed(1)}px`); c.box.style.setProperty('--wo-wy', `${q.y.toFixed(1)}px`); });
    if (stage) stage.resize(w, h, L);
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
    const st = steps[n], q = clues.findIndex((c) => c.k === st.k);
    d.dataset.step = st.k;
    el.clues.forEach((c, m) => { c.box.style.visibility = m === q ? 'visible' : 'hidden'; });
    if (q >= 0) el.now.textContent = `${clues[q].label} ${clues[q].sub || clues[q].big}`;
    if (st.k === 'dark') hush(0.12);
    if (st.k === 'final') {
      el.card.hidden = false; el.type.hidden = false;
      el.now.textContent = `${o.fresh ? '새 카드 ' : ''}${tierName} ${card.name} OVR ${card.ovr}`;
      el.hint.textContent = '눌러서 계속';
    }
  };
  /** What a moment of the plan does: its sound, and its light in the picture. */
  const cue = (c) => {
    for (const [n, x] of SOUND[c.do] ? SOUND[c.do](rank, c.p, card.pos) : []) sfx(n, x);
    if (stage) stage.cue(c.do, c.p);
  };
  /** On to the last picture: the lamps that had not struck yet are on now, without their sound. */
  const skip = () => {
    pressed = true;
    if (stage) for (const st of steps) for (const c of st.cues) if (c.do === 'lamp' || c.do === 'tint') stage.cue(c.do, c.p, true);
    if (i < lastStep) { enter(lastStep); s = Math.max(0, plan.turn - 180); } else s = plan.turn;
    while (told < steps[i].cues.length && steps[i].cues[told].at < s) told++;
    paint(0);
  };

  /** Where everything stands `s` ms into step i. */
  const paint = (dt) => {
    const st = steps[i], final = st.k === 'final', q = clues.findIndex((c) => c.k === st.k);
    if (q >= 0) {
      // in from both sides, faster and faster, and it stands: a small step back from the blow, then almost still
      const c = el.clues[q], x = clamp(s / CLUE_IN.hit), far = (1 - x * x) * (L.w * 0.62), after = s - CLUE_IN.hit, rest = after > 0 ? Math.exp(-after / 70) * Math.sin(after / 26) * 9 * L.k : 0;
      const slow = clamp(after / st.ms) * 7 * L.k, gone = clamp((s - st.ms + CLUE_IN.out) / CLUE_IN.out), off = gone * gone * L.w * 0.2, a = (x < 1 ? clamp(x * 3) : 1) * (1 - gone);
      c.l.style.transform = `translate3d(${(-far + rest - slow - off).toFixed(1)}px,0,0) scaleX(${(1 + (x < 1 ? 0.22 * x : 0)).toFixed(3)})`;
      c.r.style.transform = `translate3d(${(far - rest + slow + off).toFixed(1)}px,0,0) scaleX(${(1 + (x < 1 ? 0.22 * x : 0)).toFixed(3)})`;
      c.l.style.opacity = c.r.style.opacity = a.toFixed(3);
      const b = (s - CLUE_IN.hit * 0.4) / 130;
      c.bar.style.opacity = (clamp(b * 2) * (1 - gone)).toFixed(3);
      c.bar.style.transform = `translate3d(-50%,${((1 - outCubic(b)) * -18 * L.k).toFixed(1)}px,0)`;
    }
    if (final) {
      // his card stands up behind him, a dark plate against the light; with the burst the light finds it
      const t = plan.turn, u = clamp(s / t), after = s - t, blow = after > 0 ? Math.exp(-after / 110) : 0, great = rank > 2, open = clamp((after + (great ? 0 : t * 0.45)) / (great ? 150 : 180));
      const up = 1 - (1 - u) ** 3, size = (great ? 1.34 - 0.34 * u * u : 0.94 + 0.06 * up) * (1 + (0.012 + 0.014 * rank) * blow), y = (1 - up) * [7, 9, 20, 0, 0][rank];
      el.cardIn.style.opacity = clamp(u * 2.2).toFixed(3);
      el.cardIn.style.transform = `translate3d(-50%,${(-50 + y).toFixed(2)}%,0) scale(${size.toFixed(4)})`;
      el.dim.style.opacity = (1 - outCubic(open)).toFixed(3);
      const sweepAt = st.cues.find((c) => c.do === 'sweep').at, sw = (s - sweepAt) / 620;
      el.shine.style.opacity = sw > 0 && sw < 1 ? 1 : 0;
      el.shine.style.transform = `translate3d(${(-160 + 330 * clamp(sw)).toFixed(1)}%,0,0) skewX(-20deg)`;
      el.lines.forEach((e, n) => {
        if (!e) return;
        const x = (after - [rank ? 180 : 60, 0, 90, 150][n] * (rank ? 1 : 0.4)) / (rank ? 220 : 130), g = 1 - outCubic(x);
        e.style.opacity = clamp(x * 2.4).toFixed(3); e.style.transform = n === 1 ? `scale(${(1 + g * 0.18 * (1 + rank)).toFixed(3)})` : `translate3d(0,${(g * 18).toFixed(1)}px,0)`;
      });
    }
    // what can be pressed is said where there is time to read it
    el.hint.style.opacity = final ? clamp((s - plan.turn - 200) / 200).toFixed(2) : rank > 1 ? 1 : 0;
    if (stage) {
      let r = { x: 0, y: 0, feet: [] };
      try { r = stage.draw({ k: st.k, s, ms: st.ms, dt, film: filmAt(plan, i, s, card.pos), turn: plan.turn }); } catch (err) { console.error('[walkout] picture', err); stage = null; }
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
    s += dt;
    for (;;) {
      const st = steps[i];
      while (told < st.cues.length && st.cues[told].at <= s) cue(st.cues[told++]);
      if (s < st.ms) break;
      if (i >= lastStep) { finish('done'); return; }
      const more = s - st.ms;
      enter(i + 1);
      s = more;
    }
    paint(dt);
    raf = window.requestAnimationFrame(frame);
  };
  const press = (e) => {
    if (e) { try { e.preventDefault(); } catch { /* ignore */ } }
    if (done) return;
    if (pressed || (i >= lastStep && s >= plan.turn)) finish('skip'); else skip();
  };
  d.addEventListener('click', press);
  d.addEventListener('cancel', (e) => { e.preventDefault(); finish('skip'); });
  d.addEventListener('keydown', (e) => {
    // (a key that is held down is one press)
    if (e.key === 'Enter' || e.key === ' ') { if (e.repeat) e.preventDefault(); else press(e); }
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
  paint(0);
  raf = window.requestAnimationFrame(frame);
  return p;
}
