// game/draft.js — the draft screen (SPEC §3.6–3.10, §4.7). Class prefix: dr-.
// Formation picker, the squad reel (styled like the poster's "다음 경기" band),
// the 4-card pack, placing players on the pitch, the result and the bonus penalty.
// The pitch (#dr-pitch) and the panel (#dr-panel) are updated separately so
// animations stay smooth. Namespace imports keep a missing export in another
// module from breaking the whole app at link time.
// Design pillars (docs/00-overview/design-pillars.md):
//  P2 "매 픽이 결정이다" — every placeable card shows what placing it would do (평균 / 케미 change,
//     the final 평점 on the last pick), and a selected card labels each candidate slot with its
//     own chemistry change. Computed with logic.teamStats only, never with hard-coded ratings.
//  P3 "뽑는 손맛" — 스타 / 레전드 reveals get a label, a ring burst and a sound (a legend also
//     trembles face down first); static label only under reduced motion or 빠른 공개.
//  P4 "계속 강해지는 내 팀" — a picked card goes into the 도감 at once (one more copy; the 도감 is the
//     permanent collection), a card new to it wears a small NEW tab on the pitch, and the result
//     says when the team became the 베스트 VII ("베스트 VII 갱신! 평점 86 → 91" + "베스트 VII 보기").
// Spins cost coins (the user's rule of 2026-12-18, logic.SPIN_COST / spinCost): the spin and MOM
// buttons show the price ("스핀 · 10"), "무료 스핀" + a line when the player has fewer coins than it
// (never a dead end), rerolls show none; the picker says the rule once and the result's coin ledger
// shows "스핀 비용" and what the draft left ("이번 판"). Every call is guarded for an older logic.js.

import * as C from './components.js';
import * as A from './art.js';
import * as D from './data.js';
import * as L from './logic.js';
import * as G from './league.js';
import * as TK from './tickets.js';
import { gotTicketsHTML, ticketIcon, ticketPic, ticketsHTML } from './ticket-view.js';
import { playWalkout, rollPick, warmWalkout } from './walkout.js';
import { createReel } from './view/reel.js';
import { calmHands } from './ui.js';
import { gain, gainWords, lineup } from './team-gain.js';

const SLOT_COUNT = 7;
const REEL_MS = 1100;
const REEL_FAST_MS = 250;
const FLIP_STAGGER_MS = 140;
const SVG_NS = 'http://www.w3.org/2000/svg';
// Rare reveals: a short beat after a 스타 / 레전드 turns, and a legend's face-down tremble, all
// taken from one budget so the pack is never held back more than ~0.6 s longer than usual.
const RARE_BEAT_MS = { star: 220, leg: 420 };
const RARE_EXTRA_MAX_MS = 600;
const LEG_CHARGE_MS = 240;
const RARE_FX_MS = 1500;
/** So long after an entrance, or a press that opened the cards, the player's presses do nothing (hold). */
const HOLD_MS = 450, AGAIN_MS = 300;
/** 리롤 comes up where 스핀 was: it takes a finger or the mouse only after they have rested so long (ui.js calmHands). */
const REROLL_REST_MS = 700;
/** Who came in already in this draft (walkout.js). Not saved: a page loaded anew begins anew. */
const came = { of: 0, ids: new Set() };

const esc = (s) => C.esc(s == null ? '' : String(s));
const fmt = (n) => C.fmt(n);
function ic(name, size = 20) {
  try { return A.icon(name, { size }); } catch (err) { return ''; }
}
const formationOf = (id) => D.FORMATIONS[id] || D.FORMATIONS['321'];
const filledCount = (slots) => (slots || []).filter(Boolean).length;
const emptySlots = () => Array(SLOT_COUNT).fill(null);

function formationSummary(fid) {
  const n = { FW: 0, MF: 0, DF: 0 };
  for (const s of formationOf(fid).slots) if (s.pos in n) n[s.pos] += 1;
  return `FW ${n.FW} · MF ${n.MF} · DF ${n.DF}`;
}

function coinSum(coins) {
  const c = coins || {};
  return (c.base || 0) + (c.rating || 0) + (c.chem || 0) + (c.fresh || 0) + (c.record || 0);
}

// Coins a penalty goal adds (§3.9: bonus = total − coins.record, as in logic.penalty): it doubles
// the draft's reward coins; the coins the spins cost (result.spinSpent) do not come into it.
function penaltyPrize(res) {
  const c = res.coins || {};
  const total = Number.isFinite(res.total) ? res.total : coinSum(c);
  return Math.max(0, total - (c.record || 0));
}

// Coins a failed penalty takes back (logic.penalty: half of the same sum, never more than the wallet holds).
function penaltyRisk(res, save) {
  const half = Math.floor(penaltyPrize(res) / 2);
  const have = save && Number.isFinite(save.coins) ? Math.max(0, Math.floor(save.coins)) : half;
  return Math.min(half, have);
}

/* ---------- spin price (the user's rule of 2026-12-18: "스핀한번 하는데도 코인들게") ---------- */

// logic.spinCost(save) -> { cost, short }: what the next spin of the reel (spin button or MOM ticket)
// takes from save.coins; short when the player has fewer coins than that: then there is no spin (it
// was free until the user's "이거 무료 하지마" of 2026-12-19). Rerolls never cost coins. null when this logic.js has no spin price (an older build): no price shown.
function spinPrice(save) {
  if (typeof L.spinCost !== 'function') return null;
  try {
    const r = L.spinCost(save);
    const cost = Math.round(Number(r && r.cost));
    return cost > 0 ? { cost, short: !!(r && r.short) } : null;
  } catch (err) {
    console.error('[draft] spinCost', err);
    return null;
  }
}

// The price of one spin for the rule's own text (the formation picker), 0 when there is none.
function spinCostEach(save) {
  const n = Math.round(Number(L.SPIN_COST));
  if (n > 0 && typeof L.spinCost === 'function') return n;
  const p = spinPrice(save);
  return p ? p.cost : 0;
}

// Coins this result's spins cost (result.spinSpent; a result saved before spins cost coins has none).
function spinSpentOf(res) {
  const n = Number(res && res.spinSpent);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

// "· [coin] 10" after the spin button's label; the hidden word makes it read "스핀 10 코인".
function costTagHTML(cost) {
  return `<span class="dr-cost"><i aria-hidden="true">·</i>${C.coinHTML(cost)}<span class="dr-sr">코인</span></span>`;
}

// Whether a MOM card fits an open slot now. When none does, a MOM ticket would only bring a card that reads
// "자리 없음" (logic.js keeps that fallback, SPEC 3.6), so the MOM button waits and the ticket stays.
function momCardFits(app) {
  return app.db.momCardIds.some((id) => L.openSlotsFor(app.save, id).length > 0);
}

// The positions the MOM cards play ("FW·DF"), for the line that says why the ticket waits.
function momPositions(app) {
  const have = new Set(app.db.momCardIds.map((id) => app.db.byId[id].pos));
  return ['FW', 'MF', 'DF', 'GK'].filter((p) => have.has(p)).join('·');
}

/* ---------- pick-impact preview (P2) ---------- */

const signed = (n) => (n > 0 ? `+${n}` : n < 0 ? `−${Math.abs(n)}` : '±0');
const trend = (n) => (n > 0 ? 'is-up' : n < 0 ? 'is-down' : 'is-zero');

/**
 * What placing `cardId` would do to the live team numbers, or null when it has no open slot.
 * Every open fitting slot is tried on a copy of the slots with logic.teamStats; the best slot gives
 * the highest team rating, then (rating ties are common mid-draft, the chem bonus moves in steps) the
 * highest chemistry, then comes first in openSlotsFor's order.
 * { best, first, last, avg, dAvg, dChem, rating, per:[{ slot, dChem }] }
 */
function pickImpact(save, cardId) {
  const cur = save && save.current;
  if (!cur || !Array.isArray(cur.slots)) return null;
  const open = L.openSlotsFor(save, cardId);
  if (!open.length) return null;
  const before = L.teamStats(cur.formation, cur.slots);
  const per = open.map((slot) => {
    const slots = cur.slots.slice();
    slots[slot] = cardId;
    const st = L.teamStats(cur.formation, slots);
    return { slot, st, dChem: st.chem - before.chem };
  });
  let best = per[0];
  for (const p of per) {
    if (p.st.rating > best.st.rating || (p.st.rating === best.st.rating && p.st.chem > best.st.chem)) best = p;
  }
  return {
    best: best.slot,
    first: before.filled === 0,
    last: before.filled === SLOT_COUNT - 1,
    avg: best.st.avgRounded,
    dAvg: best.st.avgRounded - before.avgRounded,
    dChem: best.dChem,
    rating: best.st.rating,
    per: per.map((p) => ({ slot: p.slot, dChem: p.dChem })),
  };
}

function chipHTML(label, value, cls) {
  return `<span class="dr-chip ${cls}"><span>${esc(label)}</span><b>${esc(value)}</b></span>`;
}

// Two chips under a card: the rounded average (absolute on the first pick: there is no average
// yet) and the chemistry change. The final 평점 of the last pick rides on the card itself (badge).
function impactHTML(imp) {
  if (!imp) return '';
  const avg = imp.first ? chipHTML('평균', imp.avg, 'is-abs') : chipHTML('평균', signed(imp.dAvg), trend(imp.dAvg));
  return `<span class="dr-sr">놓으면 </span>${avg}${chipHTML('케미', signed(imp.dChem), trend(imp.dChem))}`;
}

/* ---------- rare reveal (P3) ---------- */

function rareTier(card) {
  return card && (card.tier === 'star' || card.tier === 'leg') ? card.tier : null;
}

function tierName(id) {
  const t = (D.TIERS || []).find((x) => x.id === id);
  return t ? t.name : id === 'leg' ? '레전드' : '스타';
}

// "스타!" / "레전드!" over the card's top edge; lives inside the card button so it lifts with it.
function tierTagHTML(tier) {
  return `<span class="dr-tier dr-tier--${tier}" aria-hidden="true">${esc(`${tierName(tier)}!`)}</span>`;
}

// Ring burst + sparks behind the card (transform / opacity only).
function burstHTML(tier) {
  const n = tier === 'leg' ? 10 : 6;
  let sparks = '';
  for (let k = 0; k < n; k++) sparks += `<i class="dr-spark" style="--a:${Math.round((360 * k) / n + (tier === 'leg' ? 18 : 30))}deg"></i>`;
  return `<span class="dr-burst dr-burst--${tier}" aria-hidden="true"><i class="dr-bring"></i><i class="dr-bring"></i>${sparks}</span>`;
}

// Puts markup at the end of a button string from cardHTML (o.button), else after it.
function intoButton(html, inner) {
  return html.endsWith('</button>') ? `${html.slice(0, -9)}${inner}</button>` : html + inner;
}

/* ---------- reel items ---------- */

/**
 * 팁 (the user's "여기 밑에 빈공간에 여러 TIP도 바뀌면서 나오게", 2026-12-21): short hints under the draft panel's
 * buttons, one at a time, a new one every DRAFT_TIP_MS and at a press. Each says something the game really does.
 */
export const DRAFT_TIPS = Object.freeze([
  '카드를 누르면 가장 좋은 자리로 자동 배치',
  '같은 연구실 선수를 이어 놓으면 케미 상승',
  '리롤은 드래프트마다 1회 무료',
  '카드 아래 숫자 = 놓았을 때 바뀌는 평균과 케미',
  '평균 OVR과 케미가 높을수록 보상 코인 증가',
  '도감에 없던 새 카드를 고르면 코인 보너스',
  '드래프트 후 보너스 페널티킥 · 골이면 코인 2배, 실패하면 절반',
  '같은 카드를 여러 장 모으면 도감에서 강화 (별 5개까지)',
  '강화한 능력치는 베스트 VII에 적용',
  '가장 강한 팀이 베스트 VII · 온라인 대전과 친선 경기에 출전',
  '드래프트한 팀으로 경기장 리그 출전',
  '이기면 승리 팩 획득 · 높은 등급일수록 여는 데 오래 걸림',
  '카드의 작은 로고 = 플레이스타일 · 직접 조작 경기에서 발동',
  '확률표에서 등급별 확률 확인',
  '로비로 나가도 진행 중인 드래프트는 유지',
  '남는 카드는 거래소에서 판매',
]);
/** 7 s at first; 3 s at the user's "7초보다 훨씬 짧게", 4 s at "TIP 시간 조금만 더 길게" (both 2026-12-21). */
export const DRAFT_TIP_MS = 4000;

const Q_LAB = '<div class="dr-ri dr-ri-q"><span class="dr-qmark" aria-hidden="true">?</span><b>연구실</b></div>';
const Q_ED = '<div class="dr-ri dr-ri-q"><b>경기</b><span class="dr-rt dr-rt-q">?</span></div>';

function labItemHTML(code) {
  const lab = D.LAB[code];
  if (!lab) return Q_LAB;
  return `<div class="dr-ri dr-ri-lab">${A.emblemSVG(code, { size: 26 })}<b>${esc(lab.short)}</b></div>`;
}

function edItemHTML(sq) {
  if (!sq) return Q_ED;
  const rt = sq.edition === 'B'
    ? '<span class="dr-rt dr-rt-B">대회 종합</span>'
    : `<span class="dr-rt dr-rt-${esc(sq.result || 'D')}">${esc(sq.resultText)}</span>`;
  return `<div class="dr-ri dr-ri-ed"><b>${esc(sq.label)}</b>${rt}</div>`;
}

function reelLabelHTML(mom) {
  return mom
    ? '<b class="dr-reel-k">MOM</b><i class="dr-reel-e">TICKET</i>'
    : '<b class="dr-reel-k">스쿼드</b><i class="dr-reel-e">SPIN</i>';
}

const LEGEND_HTML = `<div class="dr-legend" aria-label="케미 연결">
  <span><i class="dr-lg dr-lg-3" aria-hidden="true"></i>같은 스쿼드 +3</span>
  <span><i class="dr-lg dr-lg-2" aria-hidden="true"></i>같은 연구실 +2</span>
  <span><i class="dr-lg dr-lg-1" aria-hidden="true"></i>같은 경기 +1</span>
</div>`;


/**
 * Somebody who has never picked a card: 스핀 glows until it is pressed once, and over his first four cards stands one line. That is all that is
 * explained (2026-12-27, in the place of the tutorial that came by itself); whoever has a card, or has the tutorial open, never sees either.
 */
export const firstEver = (save, coach = false) => !coach && L.ownedCount(save) === 0;

/* ---------- view object ---------- */

let live = null; // the DraftScreen currently mounted
let teamWas = null; // the 베스트 VII before this draft (team-gain.js lineup); not kept over a reload: then the end says what it always said

export const draftView = {
  id: 'draft',
  render(root, params, app) {
    if (live) live.destroy();
    live = new DraftScreen(root, app, params || {});
    live.mount();
  },
  leave(app) {
    if (!live) return;
    const s = live;
    live = null;
    s.leave(app);
  },
};

class DraftScreen {
  constructor(root, app, params) {
    this.root = root;
    this.app = app;
    this.params = params;
    this.alive = true;
    this.mode = 'empty';      // 'empty' | 'draft' | 'result'
    this.busy = null;         // null | 'spin' | 'place'
    this.spinKind = null;     // 'spin' | 'mom' | 'reroll' while busy === 'spin'
    this.run = null;          // token of the running spin sequence
    this.sel = null;          // selected card id (several open slots)
    this.revealed = false;    // the current roll's cards are face up
    this.cheer = { ids: new Set(), fanfare: false, reveal: false }; // rare cards celebrated this roll
    this.res = null;          // Result shown in the result state
    this.shownResult = null;  // save.lastResult object we displayed (cleared on leave)
    this.cardSize = 'md';
    this.timers = new Set();
    this.ticks = new Set();
    this.waiters = new Set();
    this.reelAnims = new Set();
    this.fxAnims = new Set();
    this.raf = 0;
    this.ro = null;
    this.confettiEl = null;
    this.onKey = this.onKey.bind(this);
    this.onClick = this.onClick.bind(this);
    this.onChange = this.onChange.bind(this);
  }

  /* ----- lifecycle ----- */

  mount() {
    this.root.onclick = this.onClick;
    this.root.onchange = this.onChange;
    this.look = (e) => this.onLook(e);
    for (const t of ['pointerover', 'focusin']) this.root.addEventListener(t, this.look);   // (there is no onfocusin)
    document.addEventListener('keydown', this.onKey);
    // the entrance of a spin's player paints itself warm while nobody waits for it (walkout.js)
    try { warmWalkout(this.app, this.app.db.cards[0]); } catch (err) { /* it only starts a little later */ }
    const save = this.app.save;
    const cur = save.current;
    if (cur && Array.isArray(cur.slots) && cur.slots.length === SLOT_COUNT && cur.slots.every(Boolean)) {
      // A full team that was never scored (e.g. a reload between pick and finish).
      const res = L.finishDraft(save, this.app.now());
      this.app.commit();
      this.showResult(res || save.lastResult, false);
      return;
    }
    if (cur) { this.showDraft(); return; }
    if (save.lastResult) { this.showResult(save.lastResult, false); return; }
    this.showEmpty();
  }

  leave(app) {
    const wasResult = this.mode === 'result';
    const shown = this.shownResult;
    this.destroy();
    // Leaving the result state clears it — only if it is still the very result we
    // showed (a replaced save, e.g. remote/import, is never touched here).
    const save = app && app.save;
    if (wasResult && shown && save && save.lastResult === shown) {
      try { L.clearResult(save); app.commit(); } catch (err) { console.error(err); }
    }
  }

  destroy() {
    if (this.tipMq && this.tipMqFn) { try { this.tipMq.removeEventListener('change', this.tipMqFn); } catch (err) { /* ignore */ } this.tipMq = null; }
    if (!this.alive) return;
    this.alive = false;
    this.run = null;
    document.removeEventListener('keydown', this.onKey);
    if (this.root.onclick === this.onClick) this.root.onclick = null;
    if (this.root.onchange === this.onChange) this.root.onchange = null;
    for (const t of ['pointerover', 'focusin']) this.root.removeEventListener(t, this.look);
    for (const t of this.timers) clearTimeout(t);
    for (const t of this.ticks) clearTimeout(t);
    this.timers.clear();
    this.ticks.clear();
    this.flushWaiters();
    for (const a of [...this.reelAnims, ...this.fxAnims]) { try { a.cancel(); } catch (err) { /* gone */ } }
    this.reelAnims.clear();
    this.fxAnims.clear();
    if (this.raf) cancelAnimationFrame(this.raf);
    if (this.ro) { try { this.ro.disconnect(); } catch (err) { /* ignore */ } this.ro = null; }
    if (this.confettiEl) { this.confettiEl.remove(); this.confettiEl = null; }
  }

  /* ----- small helpers ----- */

  $(sel) { return this.root.querySelector(sel); }
  $$(sel) { return [...this.root.querySelectorAll(sel)]; }
  card(id) { return this.app.db.byId[id]; }
  squad(id) { return this.app.db.squadById[id]; }

  later(fn, ms) {
    const t = setTimeout(() => { this.timers.delete(t); if (this.alive) fn(); }, ms);
    this.timers.add(t);
    return t;
  }

  // Resolves after ms, or at once when the running animation is skipped/destroyed.
  sleep(ms) {
    if (!(ms > 0) || !this.alive) return Promise.resolve();
    return new Promise((resolve) => {
      let t = 0;
      const done = () => { clearTimeout(t); this.timers.delete(t); this.waiters.delete(done); resolve(); };
      t = setTimeout(done, ms);
      this.timers.add(t);
      this.waiters.add(done);
    });
  }

  flushWaiters() {
    for (const w of [...this.waiters]) w();
    this.waiters.clear();
  }

  clearTicks() {
    for (const t of this.ticks) clearTimeout(t);
    this.ticks.clear();
  }

  motion() {
    return { reduced: !!this.app.reducedMotion, fast: this.app.fast === true };
  }

  sfx(name) { try { this.app.sfx(name); } catch (err) { /* sound is optional */ } }

  /* ----- state: no draft yet ----- */

  // The shell hands us a fresh `.view` scroll container; it is our layout root.
  setMode(mode) {
    this.mode = mode;
    const cl = this.root.classList;
    cl.add('dr');
    cl.remove('dr--empty', 'dr--draft', 'dr--result');
    cl.add(`dr--${mode}`);
  }

  showEmpty() {
    this.setMode('empty');
    const s = this.app.save.settings;
    const fid = s && D.FORMATIONS[s.formation] ? s.formation : '321';
    this.root.innerHTML = `
      <div class="dr-top"><div class="dr-top-l"><span class="dr-slash" aria-hidden="true">///</span><h1 class="dr-top-h">드림팀 드래프트</h1></div><span class="dr-top-e" aria-hidden="true">DRAFT</span></div>
      <div class="dr-main">
        <div class="dr-pcol"><div class="dr-pbox" id="dr-pitch">${C.pitchHTML(fid, emptySlots(), { db: this.app.db })}</div></div>
        <section class="dr-panel" id="dr-panel" aria-label="드래프트 시작">
          <div class="dr-empty">
            <p class="dr-empty-t">포메이션을 고르면 시작</p>
            <p class="dr-empty-s">7라운드 · 스핀으로 나온 4장 중 1장씩 골라 7인 팀 완성</p>
            <button type="button" class="btn btn-primary btn-lg btn-block" data-act="formation">${ic('play', 22)}<span>포메이션 고르기</span></button>
            <button type="button" class="btn btn-ghost btn-block" data-act="home">${ic('home', 20)}<span>로비로</span></button>
          </div>
          ${this.cupHTML()}
          ${LEGEND_HTML}
        </section>
      </div>`;
    // (a 드래프트 대회 in its play-offs needs no new draft: the picker waits for its button)
    const cup = G.draftCup(this.app.save), playoff = !!cup && !cup.done && !cup.needDraft;
    this.later(() => { if (this.mode === 'empty' && !playoff) openFormationPicker(this.app); }, 0);
  }

  /* ----- state: drafting ----- */

  showDraft() {
    this.setMode('draft');
    const save = this.app.save;
    const cur = save.current;
    this.root.innerHTML = `
      <div class="dr-top" id="dr-top"></div>
      <div class="dr-main">
        <div class="dr-pcol"><div class="dr-pbox" id="dr-pitch"></div></div>
        <section class="dr-panel" id="dr-panel" aria-label="드래프트 진행">
          <div class="dr-reel is-idle" id="dr-reel" role="status" aria-label="스핀 전">
            <div class="dr-reel-lab" id="dr-reel-lab">${reelLabelHTML(false)}</div>
            <div class="dr-reel-band">
              <div class="dr-win" data-win="lab"><div class="dr-rs">${Q_LAB}</div></div>
              <span class="dr-sep" aria-hidden="true"></span>
              <div class="dr-win" data-win="ed"><div class="dr-rs">${Q_ED}</div></div>
            </div>
          </div>
          <div class="dr-acts" id="dr-acts"></div>
          <div class="dr-cards" id="dr-cards" role="group" tabindex="-1" aria-label="이번 라운드 카드"></div>
          <div class="dr-note">
            <div class="dr-hint" id="dr-hint" aria-live="polite"></div>
          </div>
          <div class="dr-foot">
            <span class="dr-foot-gap" aria-hidden="true"></span>
            <button type="button" class="btn btn-ghost btn-sm" data-act="odds">${ic('odds', 18)}<span>확률표</span></button>
            <button type="button" class="btn btn-ghost btn-sm" data-act="home">${ic('home', 18)}<span>로비로</span></button>
            <button type="button" class="btn btn-ghost btn-sm dr-abandon" id="dr-abandon" data-act="abandon">드래프트 포기</button>
          </div>
          <button type="button" class="dr-tip" id="dr-tip" data-act="tip" style="--tip-ms:${DRAFT_TIP_MS}ms">
            <span class="dr-tip-k" aria-hidden="true">TIP</span>
            <span class="dr-sr">팁: </span>
            <span class="dr-tip-t" id="dr-tip-t"></span>
            <span class="dr-sr">, 누르면 다음 팁</span>
            <span class="dr-tip-n" id="dr-tip-n" aria-hidden="true"></span>
          </button>
        </section>
      </div>`;
    this.measureCards();
    this.renderTop();
    this.renderPitch();
    if (cur.roll) {
      this.setReel(cur.roll.squad, { mom: !!cur.roll.mom });
      this.renderCards('now');
    } else {
      this.renderBacks('idle');
    }
    this.renderActs();
    this.renderHint();
    this.observeCards();
    this.placeTip();
    this.startTips();
    // the smallest phones: the page begins where the next step can be pressed
    this.cardsShown = false;
    this.later(() => {   // (the shell puts a new screen at its top first)
      if (this.mode !== 'draft' || this.busy) return;
      if (this.app.save.current && this.app.save.current.roll) this.showCards();
      else this.bringUp(this.$('#dr-reel'), this.$('#dr-acts'), false);
    }, 0);
  }

  /**
   * Where the 팁 stands (the user's "이걸 두 번쨰 이미지의 밑에 빈공간으로 이동", 2026-12-21, with pictures of the 팁 and of
   * the empty space under the pitch): on a wide screen (the two-column layout, 600 px and more) under the pitch, in
   * the pitch's column; on a phone it stays at the end of the panel, where it does not push the cards down.
   */
  placeTip() {
    const tip = this.$('#dr-tip');
    const col = this.$('.dr-pcol');
    const panel = this.$('#dr-panel');
    if (!tip || !col || !panel) return;
    const wide = this.isWide();
    const to = wide ? col : panel;
    if (tip.parentNode !== to) to.appendChild(tip);
    col.classList.toggle('has-tip', wide);
  }

  /** The two-column layout (600 px and more); what stands elsewhere on a phone moves over when that changes. */
  isWide() {
    try {
      if (!this.tipMq && typeof window.matchMedia === 'function') {
        this.tipMq = window.matchMedia('(min-width: 600px)');
        this.tipMqFn = () => { this.placeTip(); this.placeGo(); };
        if (typeof this.tipMq.addEventListener === 'function') this.tipMq.addEventListener('change', this.tipMqFn);
      }
      return !!(this.tipMq && this.tipMq.matches);
    } catch (err) { return false; }
  }

  /** 이 팀으로 경기장 출전: on a phone, upright or on its side, right under the 평점, in the first window; else in the row that stays below. */
  placeGo() {
    const b = this.$('#dr-stadium'), go = this.$('#dr-go'), acts = this.$('.dr-res-acts');
    if (!b || !go || !acts) return;
    let low = false;
    try { low = window.matchMedia('(max-height: 500px)').matches; } catch (err) { /* no such window */ }
    const to = this.isWide() && !low ? acts : go;
    if (b.parentNode !== to) to.prepend(b);
  }

  // 팁: starts at a random one, then the next every DRAFT_TIP_MS (and at a press of the box)
  startTips() {
    if (this.tipT) { clearTimeout(this.tipT); this.timers.delete(this.tipT); this.tipT = 0; }
    this.tipAt = Math.floor(Math.random() * DRAFT_TIPS.length);
    this.showTip(false);
  }

  showTip(next) {
    const el = this.$('#dr-tip-t');
    if (!el) return;
    if (next) this.tipAt = ((this.tipAt | 0) + 1) % DRAFT_TIPS.length;
    el.textContent = DRAFT_TIPS[this.tipAt];
    const n = this.$('#dr-tip-n');
    if (n) n.textContent = `${this.tipAt + 1} / ${DRAFT_TIPS.length}`;
    const box = this.$('#dr-tip');
    if (box && next) { box.classList.remove('is-new'); void box.offsetWidth; box.classList.add('is-new'); }
    if (this.tipT) { clearTimeout(this.tipT); this.timers.delete(this.tipT); }
    this.tipT = this.later(() => { this.tipT = 0; if (this.mode === 'draft') this.showTip(true); }, DRAFT_TIP_MS);
  }

  // Card size follows the width each of the 4 columns gets (md needs ~85 px).
  measureCards() {
    const el = this.$('#dr-cards');
    if (!el) return false;
    // content width: the row has side padding (room for reveal effects) that cards never use
    const cs = getComputedStyle(el);
    const w = el.clientWidth - (parseFloat(cs.paddingLeft) || 0) - (parseFloat(cs.paddingRight) || 0);
    if (!(w > 0)) return false;
    const size = (w - 3 * 8) / 4 >= 84 ? 'md' : 'sm';
    const changed = size !== this.cardSize;
    this.cardSize = size;
    return changed;
  }

  observeCards() {
    const el = this.$('#dr-cards');
    if (!el || typeof ResizeObserver !== 'function') return;
    this.ro = new ResizeObserver(() => {
      if (!this.alive || this.mode !== 'draft') return;
      if (this.measureCards() && !this.busy && this.revealed && this.app.save.current && this.app.save.current.roll) {
        this.renderCards('now');
      }
    });
    this.ro.observe(el);
  }

  /* ----- top strip: formation, round, live stats ----- */

  renderTop({ fid, slots, bump = false } = {}) {
    const top = this.$('#dr-top');
    const cur = this.app.save.current;
    if (!top) return;
    fid = fid || (cur && cur.formation);
    slots = slots || (cur && cur.slots);
    if (!fid || !slots) return;
    const f = formationOf(fid);
    const n = filledCount(slots);
    const st = L.teamStats(fid, slots);
    const round = Math.min(SLOT_COUNT, n + 1);
    const pips = Array.from({ length: SLOT_COUNT }, (_, i) => `<i${i < n ? ' class="on"' : ''}></i>`).join('');
    const charm = cur && cur.charm
      ? `<span class="dr-charm">${ic('charm', 16)}<span>행운 부적</span></span>` : '';
    top.innerHTML = `
      <div class="dr-top-l">
        <span class="dr-slash" aria-hidden="true">///</span>
        <b class="dr-fname">${esc(f.name)}</b>
        ${charm}
      </div>
      <div class="dr-round">
        <span class="dr-pips" aria-hidden="true">${pips}</span>
        <span class="dr-sr">라운드</span>
        <b class="dr-round-n">${round}</b> <span class="dr-round-of">/ ${SLOT_COUNT}</span>
      </div>
      <div class="dr-live${bump ? ' is-bump' : ''}" id="dr-live">평균 <b>${n ? esc(st.avgRounded) : '–'}</b> · 케미 <b>${esc(st.chem)}</b> <em>(+${esc(st.chemBonus)})</em></div>`;
  }

  /* ----- pitch ----- */

  renderPitch(fx = null) {
    const box = this.$('#dr-pitch');
    if (!box) return null;
    const cur = this.app.save.current;
    let fid;
    let slots;
    let interactive = false;
    if (fx && fx.fid) { fid = fx.fid; slots = fx.slots; interactive = !!cur; }
    else if (this.mode === 'draft' && cur) { fid = cur.formation; slots = cur.slots; interactive = true; }
    else if (this.res) { fid = this.res.formation; slots = this.res.ids; }
    else { fid = '321'; slots = emptySlots(); }
    const st = L.teamStats(fid, slots);
    const hl = this.sel && cur ? L.openSlotsFor(this.app.save, this.sel) : [];
    this.looked = null; // the marks of onLook go with the old picture
    box.innerHTML = C.pitchHTML(fid, slots, { db: this.app.db, interactive, highlight: hl, links: st.links })
      + '<div class="dr-fx" aria-hidden="true"></div>';
    box.classList.toggle('is-choosing', hl.length > 0);
    if (hl.length) this.labelSlots(box, this.sel);
    if (interactive && cur) this.markFresh(box, slots, cur.freshIds);
    if (fx && fx.pop != null) this.placeFx(box, fid, fx.pop, st, slots);
    return st;
  }

  // Cards this draft brought into the 도감 for the first time wear a small NEW tab on the pitch
  // (static: it is there under reduced motion too). A card placed twice gets it on both slots.
  markFresh(box, slots, freshIds) {
    const fresh = new Set(Array.isArray(freshIds) ? freshIds : []);
    if (!fresh.size) return;
    (slots || []).forEach((id, i) => {
      if (!id || !fresh.has(id)) return;
      const el = box.querySelector(`.slot[data-slot="${i}"]`);
      if (!el || el.querySelector('.dr-fresh')) return;
      el.classList.add('dr-is-fresh');
      el.insertAdjacentHTML('beforeend', '<span class="dr-fresh" aria-hidden="true">NEW</span>');
      const al = el.getAttribute('aria-label');
      if (al) el.setAttribute('aria-label', `${al}, 도감에 새로 들어온 카드`);
    });
  }

  // A selected card: each glowing slot shows the chemistry change of placing it there (P2).
  labelSlots(box, cardId) {
    const imp = pickImpact(this.app.save, cardId);
    if (!imp) return;
    for (const p of imp.per) {
      const el = box.querySelector(`.slot[data-slot="${p.slot}"]`);
      const ring = el && el.querySelector('.slot-ring');
      if (!ring) continue;
      el.classList.add('dr-has-gain');
      ring.insertAdjacentHTML('beforeend',
        `<span class="dr-sgain ${trend(p.dChem)}" aria-hidden="true"><span>케미</span><b>${esc(signed(p.dChem))}</b></span>`);
      const al = el.getAttribute('aria-label');
      if (al) el.setAttribute('aria-label', `${al}, 케미 ${signed(p.dChem)}`);
    }
  }

  // Pop the new player, ring burst, fade in the new chemistry lines, "케미 +N": the team's chemistry with the new
  // card against without it, the number its chip promised (not the raw points of the new lines, +6 for a +25).
  placeFx(box, fid, slotIdx, st, slots) {
    if (this.app.reducedMotion) return;
    const slotEl = box.querySelector(`[data-slot="${slotIdx}"]`);
    const inner = slotEl && (slotEl.querySelector('.mini') || slotEl.firstElementChild);
    if (inner) inner.classList.add('dr-pop');
    const fresh = (st.links || []).filter((l) => (l.a === slotIdx || l.b === slotIdx) && l.score > 0);
    this.markNewLinks(box, fid, fresh);
    const gain = st.chem - L.teamStats(fid, slots.map((id, i) => (i === slotIdx ? null : id))).chem;
    const pos = formationOf(fid).slots[slotIdx];
    const layer = box.querySelector('.dr-fx');
    if (!layer || !pos) return;
    const at = `left:${pos.x}%;top:${pos.y}%`;
    layer.innerHTML = `<span class="dr-ring" style="${at}"></span>`
      + (gain > 0 ? `<span class="dr-gain" style="${at}">케미 +${gain}</span>` : '');
    this.later(() => { if (layer.isConnected) layer.innerHTML = ''; }, 1500);
  }

  // Finds the chem-line elements (<line class="pitch-link link-N">) of the given
  // links by their end points in the 100×120 pitch space and fades them in.
  markNewLinks(box, fid, links) {
    if (!links.length) return;
    const f = formationOf(fid);
    const pt = (i) => ({ x: f.slots[i].x, y: f.slots[i].y * 1.2 });
    const near = (ax, ay, p) => Math.abs(ax - p.x) < 1.2 && Math.abs(ay - p.y) < 1.2;
    for (const el of box.querySelectorAll('.pitch-links .pitch-link')) {
      if (el.tagName.toLowerCase() !== 'line') continue;
      const x1 = +el.getAttribute('x1'); const y1 = +el.getAttribute('y1');
      const x2 = +el.getAttribute('x2'); const y2 = +el.getAttribute('y2');
      for (const l of links) {
        const pa = pt(l.a); const pb = pt(l.b);
        if ((near(x1, y1, pa) && near(x2, y2, pb)) || (near(x1, y1, pb) && near(x2, y2, pa))) {
          el.classList.add('dr-link-new');
          break;
        }
      }
    }
  }

  /* ----- reel ----- */

  setReelLabel(mom) {
    const lab = this.$('#dr-reel-lab');
    if (lab) lab.innerHTML = reelLabelHTML(mom);
    const reel = this.$('#dr-reel');
    if (reel) reel.classList.toggle('is-mom', !!mom);
  }

  cancelReel() {
    for (const a of this.reelAnims) { try { a.cancel(); } catch (err) { /* gone */ } }
    this.reelAnims.clear();
  }

  // Shows a squad (or "?") at rest in both windows.
  setReel(squadId, { mom = false, idle = false } = {}) {
    const reel = this.$('#dr-reel');
    if (!reel) return;
    const sq = squadId ? this.squad(squadId) : null;
    const sl = reel.querySelector('[data-win="lab"] .dr-rs');
    const se = reel.querySelector('[data-win="ed"] .dr-rs');
    if (sl) sl.innerHTML = sq ? labItemHTML(sq.lab) : Q_LAB;
    if (se) se.innerHTML = edItemHTML(sq);
    this.cancelReel();
    this.reelSquad = sq ? sq.id : null;
    this.setReelLabel(mom);
    reel.classList.remove('is-spinning');
    reel.classList.toggle('is-landed', !!sq && !idle);
    reel.classList.toggle('is-idle', !sq || idle);
    // the 선호 연구실 has come: a ring round its emblem
    const cur = this.app.save.current, fav = !!sq && !!cur && cur.fav === sq.lab;
    reel.classList.toggle('is-fav', fav);
    const lab = sq && D.LAB[sq.lab];
    reel.setAttribute('aria-label', sq && lab
      ? `스핀 결과: ${fav ? '선호 연구실 ' : ''}${lab.name} ${sq.label}${sq.resultText ? ' ' + sq.resultText : ''}` : '스핀 전');
  }

  fillerLabs(n, finalLab) {
    const codes = D.LABS.map((l) => l.code);
    const out = [];
    let prev = null;
    for (let i = 0; i < n; i++) {
      const pool = codes.filter((c) => c !== prev && (i < n - 1 || c !== finalLab));
      prev = pool[Math.floor(Math.random() * pool.length)];
      out.push(labItemHTML(prev));
    }
    return out;
  }

  fillerEds(n, finalSq) {
    const all = this.app.db.squads;
    const out = [];
    let prev = null;
    for (let i = 0; i < n; i++) {
      let s = all[Math.floor(Math.random() * all.length)];
      for (let k = 0; k < 6 && s && (s.label === prev || (i === n - 1 && s.label === finalSq.label)); k++) {
        s = all[Math.floor(Math.random() * all.length)];
      }
      prev = s && s.label;
      out.push(edItemHTML(s));
    }
    return out;
  }

  // Scrolls one window's strip through fillers and lands on finalHTML.
  rollWindow(win, fillers, finalHTML, dur, withTicks) {
    const strip = win && win.querySelector('.dr-rs');
    if (!strip || !strip.animate) return Promise.resolve();
    const first = strip.firstElementChild ? strip.firstElementChild.outerHTML : '';
    // one spare item after the target so the small overshoot never shows a gap
    strip.innerHTML = first + fillers.join('') + finalHTML + fillers[0];
    const h = (strip.firstElementChild && strip.firstElementChild.getBoundingClientRect().height) || 48;
    const n = strip.children.length - 2;
    const dist = n * h;
    let anim;
    try {
      anim = strip.animate([
        { transform: 'translateY(0px)', easing: 'cubic-bezier(.16,.72,.3,1)' },
        { transform: `translateY(${-(dist + h * 0.2)}px)`, offset: 0.88, easing: 'ease-in-out' },
        { transform: `translateY(${-dist}px)` },
      ], { duration: dur, fill: 'forwards' });
    } catch (err) { return Promise.resolve(); }
    this.reelAnims.add(anim);
    if (withTicks) this.scheduleTicks(n, dur * 0.88);
    return anim.finished.then(() => {}, () => {});
  }

  scheduleTicks(n, total) {
    let last = -1e9;
    for (let k = 1; k <= n; k++) {
      const t = (1 - Math.cbrt(1 - k / n)) * total;
      if (t - last < 55) continue;
      last = t;
      const id = setTimeout(() => {
        this.ticks.delete(id);
        if (this.alive && this.busy === 'spin') this.sfx('tick');
      }, t);
      this.ticks.add(id);
    }
  }

  async spinReel(roll, dur, run) {
    const reel = this.$('#dr-reel');
    const sq = this.squad(roll.squad);
    if (!reel || !sq) return;
    this.setReelLabel(!!roll.mom);
    reel.classList.remove('is-landed', 'is-idle', 'is-fav');
    reel.classList.add('is-spinning');
    const long = dur >= 600;
    const p1 = this.rollWindow(reel.querySelector('[data-win="lab"]'), this.fillerLabs(long ? 11 : 4, sq.lab),
      labItemHTML(sq.lab), dur * 0.8, true);
    const p2 = this.rollWindow(reel.querySelector('[data-win="ed"]'), this.fillerEds(long ? 15 : 5, sq),
      edItemHTML(sq), dur, false);
    await p1;
    if (this.run !== run) return;
    if (long) this.sfx('tick');
    await p2;
  }

  /* ----- the 4 cards ----- */

  // Face-down placeholders while no roll is showing (the closed "pack").
  renderBacks(state = 'idle', deal = false) {
    const el = this.$('#dr-cards');
    if (!el) return;
    el.className = `dr-cards is-${state}`;
    let html = '';
    for (let i = 0; i < 4; i++) {
      // the empty .dr-imp keeps the row as tall as with the impact chips, so nothing jumps
      html += `<div class="dr-cs dr-cs-back${deal ? ' is-deal' : ''}" data-i="${i}" style="--i:${i}"><div class="dr-back" aria-hidden="true">${A.cardBackSVG()}</div><div class="dr-imp" aria-hidden="true"></div></div>`;
    }
    el.innerHTML = html;
  }

  // One pack card: the card (+ the rare label inside its button) in .dr-cs-c, and under it the
  // pick-impact chips. The last pick also shows the final team rating on the card ("평점 86").
  cardSlotHTML(id, i) {
    const c = this.card(id);
    if (!c) return `<div class="dr-cs dr-cs-none" data-i="${i}"></div>`;
    const imp = pickImpact(this.app.save, id);
    const dis = !imp;
    const sel = this.sel === id;
    const state = dis ? 'disabled' : sel ? 'selected' : '';
    const tier = rareTier(c);
    const final = !!(imp && imp.last);
    const cls = ['dr-cs', dis && 'is-dis', sel && 'is-sel', c.mom && 'is-mom', tier && `is-rare is-${tier}`, final && 'is-final', !L.has(this.app.save, id) && 'is-fresh']
      .filter(Boolean).join(' ');
    const badge = dis ? '자리 없음' : final ? `평점 ${imp.rating}` : '';
    // a 강화 카드 (2026-12-26): it shows the stars it comes with and the OVR they make
    const roll = this.app.save.current && this.app.save.current.roll, came = roll && Array.isArray(roll.stars) ? (roll.stars[(roll.cards || []).indexOf(id)] | 0) : 0;
    let card = C.cardHTML(c, { size: this.cardSize, button: true, flip: true, state, badge, cls: 'dr-card', enh: came > 0 ? { level: came, ovr: c.ovr + came * L.enhGain(c.id), base: c.ovr } : null });
    if (came > 0) card = intoButton(card, `<span class="dr-startag" aria-hidden="true">강화 ★${came}</span><span class="dr-sr">, 강화 ${came}단계로 나온 카드</span>`);
    // a card that is not in the 도감 yet wears a NEW tab here too (the user's request of 2026-12-20). It stands on the middle of the upper
    // edge, beside "스타!" / "레전드!" where the card has one: the number on the left and the position on the right stay readable
    const fresh = !L.has(this.app.save, id);
    if (fresh || tier) card = intoButton(card, `<span class="dr-tabs" aria-hidden="true">${fresh ? '<span class="dr-newtag">NEW</span>' : ''}${tier ? tierTagHTML(tier) : ''}</span>`);
    if (fresh) card = intoButton(card, '<span class="dr-sr">, 도감에 없는 새 카드</span>');
    if (imp) card = card.replace(/^<button /, `<button aria-describedby="dr-imp-${i}" `);
    return `<div class="${cls}" data-i="${i}" data-card="${esc(id)}" style="--i:${i}">`
      + `<div class="dr-cs-c">${card}</div>`
      + `<div class="dr-imp" id="dr-imp-${i}">${impactHTML(imp)}</div>`
      + '</div>';
  }

  // mode 'now' = face up at once; 'flip' = face down, flipSequence() turns them.
  renderCards(mode = 'now') {
    const el = this.$('#dr-cards');
    const cur = this.app.save.current;
    if (!el || !cur || !cur.roll) return;
    el.className = 'dr-cards is-cards';
    const ids = cur.roll.cards || [];
    let html = '';
    for (let i = 0; i < 4; i++) html += ids[i] ? this.cardSlotHTML(ids[i], i) : `<div class="dr-cs dr-cs-none" data-i="${i}"></div>`;
    el.innerHTML = html;
    if (mode === 'now') {
      for (const w of this.$$('#dr-cards .dr-cs[data-card]')) this.revealOne(w, true);
      this.revealed = true;
    }
  }

  // Turns a card face up; its impact chips (.dr-imp) come with it (is-up).
  revealOne(w, instant) {
    const cardEl = w.querySelector('.card');
    if (!cardEl) return;
    if (instant) {
      cardEl.classList.add('is-instant', 'is-revealed');
      w.classList.add('is-instant', 'is-up');
      void cardEl.offsetWidth; // commit the instant state before transitions come back
      cardEl.classList.remove('is-instant');
      w.classList.remove('is-instant');
    } else {
      cardEl.classList.add('is-revealed');
      w.classList.add('is-up');
    }
  }

  // Selection changed: swap only the affected cards' markup (face up, no flip).
  updateCardStates() {
    for (const w of this.$$('#dr-cards .dr-cs[data-card]')) {
      const id = w.dataset.card;
      const want = this.sel === id;
      if (w.classList.contains('is-sel') === want) continue;
      const tmp = document.createElement('div');
      tmp.innerHTML = this.cardSlotHTML(id, +w.dataset.i);
      const next = tmp.firstElementChild;
      if (!next) continue;
      w.replaceWith(next);
      this.revealOne(next, true);
    }
  }

  cardWrap(id) {
    return this.$$('#dr-cards .dr-cs[data-card]').find((w) => w.dataset.card === id) || null;
  }

  // MOM card: pop, green ring and a "MOM" stamp. On a 스타 / 레전드 card the stamp rises from the
  // card's middle (CSS) so it never collides with the rare label on the top edge, and a legend
  // fanfare already playing for this pack replaces the 'record' jingle.
  momFlourish(w) {
    if (this.app.reducedMotion || !w) return;
    w.classList.remove('is-momfx');
    void w.offsetWidth;
    w.classList.add('is-momfx');
    (w.querySelector('.dr-cs-c') || w).insertAdjacentHTML('beforeend', '<span class="dr-momtag" aria-hidden="true">MOM</span>');
    if (!this.cheer.fanfare) this.sfx('record');
    this.later(() => {
      w.classList.remove('is-momfx');
      const t = w.querySelector('.dr-momtag');
      if (t) t.remove();
    }, 1300);
  }

  resetCheer() {
    this.cheer = { ids: new Set(), fanfare: false, reveal: false };
  }

  // Rare reveal (P3) of one card, once per roll. animate: label pop, ring burst and sparks behind
  // the card (never under reduced motion); otherwise the static label in the markup is all.
  // Sound: 'fanfare' for a legend (one per roll); 'reveal' for a star when no flip played it.
  cheerCard(w, animate) {
    const id = w && w.dataset.card;
    const tier = id ? rareTier(this.card(id)) : null;
    if (!tier || this.cheer.ids.has(id)) return;
    this.cheer.ids.add(id);
    const motion = !!animate && !this.app.reducedMotion;
    if (motion) {
      const box = w.querySelector('.dr-cs-c');
      w.classList.remove('is-rarefx');
      void w.offsetWidth;
      w.classList.add('is-rarefx');
      if (box) box.insertAdjacentHTML('afterbegin', burstHTML(tier));
      this.later(() => {
        w.classList.remove('is-rarefx');
        for (const b of w.querySelectorAll('.dr-burst')) b.remove();
      }, RARE_FX_MS);
    }
    if (tier === 'leg' && !this.cheer.fanfare) {
      this.cheer.fanfare = true;
      if (motion) this.later(() => this.sfx('fanfare'), 170); else this.sfx('fanfare');
    } else if (tier === 'star' && !motion && !this.cheer.fanfare && !this.cheer.reveal) {
      this.cheer.reveal = true;
      this.sfx('reveal');
    }
  }

  // Cards shown at once (빠른 공개, reduced motion, a skipped reveal): the rare ones not celebrated
  // yet get the static treatment; legends first so one fanfare covers the pack.
  cheerRest() {
    const ws = this.$$('#dr-cards .dr-cs.is-rare[data-card]').filter((w) => !this.cheer.ids.has(w.dataset.card));
    ws.sort((a, b) => Number(b.classList.contains('is-leg')) - Number(a.classList.contains('is-leg')));
    for (const w of ws) this.cheerCard(w, false);
  }

  async flipSequence(run) {
    const ws = this.$$('#dr-cards .dr-cs[data-card]');
    let extra = RARE_EXTRA_MAX_MS; // what rare beats may add to the whole sequence
    await this.sleep(90);
    for (const w of ws) {
      if (this.run !== run) return;
      const tier = rareTier(this.card(w.dataset.card));
      if (tier === 'leg' && extra >= LEG_CHARGE_MS) {
        // a legend trembles face down for a moment before it turns
        extra -= LEG_CHARGE_MS;
        w.classList.add('is-charge');
        await this.sleep(LEG_CHARGE_MS);
        w.classList.remove('is-charge');
        if (this.run !== run) return;
      }
      this.revealOne(w, false);
      this.sfx('reveal');
      if (tier) this.cheerCard(w, true);
      if (w.classList.contains('is-mom')) this.later(() => this.momFlourish(w), 260);
      let beat = FLIP_STAGGER_MS;
      if (tier) {
        const b = Math.min(extra, RARE_BEAT_MS[tier] || 0);
        extra -= b;
        beat += b;
      }
      await this.sleep(beat);
    }
    await this.sleep(420);
  }

  /* ----- buttons + hint ----- */

  coached() { return typeof this.app.coachActive === 'function' && !!this.app.coachActive(); }

  renderActs() {
    const el = this.$('#dr-acts');
    if (!el) return;
    const save = this.app.save;
    const cur = save.current;
    if (!cur) { el.innerHTML = ''; return; }
    const spinning = this.busy === 'spin';
    const busy = !!this.busy;
    if (this.sel && !busy) {
      el.innerHTML = '<p class="dr-pickbar" role="status"><i aria-hidden="true">///</i><span>놓을 자리를 고르세요</span></p>'
        + '<button type="button" class="btn btn-ghost dr-cancel" data-act="cancel">취소</button>';
      return;
    }
    const showSpin = (!cur.roll && !spinning) || this.busy === 'place' || (spinning && this.spinKind !== 'reroll');
    if (showSpin) {
      const mom = (save.inv && save.inv.mom) | 0;
      // Every spin costs coins (spinCost), MOM-ticket spins too: "스핀 · [coin] 10". With fewer coins than
      // the price there is no spin: the button stays (pressing it says why) with a line under it.
      // Rerolls show no coin price.
      const price = spinPrice(save);
      const shortSpin = !!(price && price.short) && !spinning;
      let label = '<span class="dr-spin-t">스핀</span>';
      if (spinning) label = '<span class="dr-spin-t">스핀 중</span>';
      else if (price) label += costTagHTML(price.cost);
      // The note goes with the idle spin button only: it never moves the cards while they spin or fly.
      const note = shortSpin && !busy;
      // No MOM card fits an open slot: dimmed, with the reason on its second line; a press explains (doSpin).
      const momWait = mom > 0 && !momCardFits(this.app);
      const momSub = momWait ? '<span class="dr-mom-c is-free">MOM 카드 자리 없음</span>'
        : !price ? ''
          : `<span class="dr-mom-c">${C.coinHTML(price.cost)}<span class="dr-sr">코인</span></span>`;
      el.innerHTML = `<button type="button" id="dr-spin" class="btn btn-primary btn-lg dr-spinbtn${!spinning && !cur.spins && firstEver(save, this.coached()) ? ' is-first' : ''}${spinning ? ' is-spinning' : ''}${shortSpin ? ' is-short' : ''}" data-act="spin"${note ? ' aria-describedby="dr-free"' : ''}${shortSpin ? ' aria-disabled="true"' : ''}${busy ? ' disabled' : ''}>${ic('spin', 24)}${label}</button>`
        + (spinning
          ? '<button type="button" class="btn btn-ghost dr-skip" data-act="skip">바로 공개</button>'
          : mom > 0
            ? `<button type="button" id="dr-mom" class="btn btn-dark dr-mombtn${momSub ? ' has-cost' : ''}" data-act="mom"${momWait ? ' aria-disabled="true"' : ''}${busy ? ' disabled' : ''}><span class="dr-mom-t"><span class="mom-box">MOM</span> 스핀 (${mom})</span>${momSub}</button>`
            : '')
        + (note
          ? `<p class="dr-free dr-short" id="dr-free">${ic('coin', 18)}<span>${esc(`코인이 ${fmt(price.cost)}개 있어야 스핀할 수 있어요. 출석, 미션, 쿠폰이나 경기장 승리로 모아 주세요`)}</span></p>`
          : '');
      return;
    }
    const free = cur.freeRerolls | 0;
    const tix = (save.inv && save.inv.reroll) | 0;
    const label = free > 0 ? `리롤 · 무료 ${free}` : `리롤 · 티켓 ${tix}`;
    const can = !spinning && L.canReroll(save);
    el.innerHTML = `${!spinning && firstEver(save, this.coached()) ? '<p class="dr-pickbar is-first" id="dr-first" role="status"><span>숫자가 클수록 잘해요</span></p>' : ''}<button type="button" id="dr-reroll" class="btn btn-ghost btn-lg dr-rerollbtn${spinning ? ' is-spinning' : ''}" data-act="reroll"${can ? '' : ' disabled'}>${ic('reroll', 22)}<span>${esc(label)}</span></button>`
      + (spinning ? '<button type="button" class="btn btn-ghost dr-skip" data-act="skip">바로 공개</button>' : '');
    // whoever taps on the same place while the reel turns would throw the four cards away unseen, then a ticket too
    if (can) calmHands(this.$('#dr-reroll'), REROLL_REST_MS, { still: true });
  }

  renderHint(text = null) {
    const el = this.$('#dr-hint');
    const cur = this.app.save.current;
    if (!el) return;
    el.classList.remove('is-pick', 'is-warn');
    if (text) { el.innerHTML = `<span>${esc(text)}</span>`; el.classList.add('is-warn'); return; }
    if (!cur) { el.innerHTML = ''; return; }
    if (this.busy === 'spin') { el.innerHTML = '<span>스쿼드를 뽑는 중…</span>'; return; }
    if (this.busy === 'place') { el.innerHTML = ''; return; }
    if (this.sel) {
      const c = this.card(this.sel);
      el.innerHTML = `<span>${esc(c ? `${c.name} (${c.pos} ${c.ovr})` : '')} — 빛나는 자리를 누르세요. 숫자는 오르는 케미</span>`;
      return;
    }
    if (cur.roll) {
      const sq = this.squad(cur.roll.squad);
      const lab = sq && D.LAB[sq.lab];
      const where = sq && lab ? `${lab.short} ${sq.label}${sq.resultText ? ' ' + sq.resultText : ''} · ` : '';
      const anyDis = (cur.roll.cards || []).some((id) => !L.openSlotsFor(this.app.save, id).length);
      const last = filledCount(cur.slots) === SLOT_COUNT - 1;
      const how = last ? ' 카드의 평점 = 그 카드로 마쳤을 때의 팀 평점.' : ' 카드 아래 숫자 = 놓았을 때의 평균과 케미.';
      el.innerHTML = `<span>${esc(where)}카드를 누르면 가장 좋은 자리로 자동 배치${how}${anyDis ? ' 자리 없는 카드는 선택 불가.' : ''}</span>`;
      return;
    }
    // before a spin the hint line stays empty (the user's "이거 삭제" on that line, 2026-12-20): the 스핀 button says it
    el.innerHTML = '';
  }

  /** One line in the hint's place for a moment; where that place is out of the window (a phone), over the page. */
  flashHint(text) {
    const el = this.$('.dr-note'), r = el && el.getBoundingClientRect();
    if (r && r.height > 0) {
      const at = document.elementFromPoint(r.left + r.width / 2, r.top + 10), tag = document.querySelector('.bgm-now'), g = tag && tag.getBoundingClientRect();
      if (!at || !(el.contains(at) || at.contains(el)) || (g && g.height && r.top + 20 > g.top && r.top < g.bottom)) {
        if (performance.now() > (this.saidTill || 0)) this.app.toast(text);   // (a second press does not say it twice)
        this.saidTill = performance.now() + 2000;
        return;
      }
    }
    this.renderHint(text);
    clearTimeout(this.hintT);
    this.hintT = this.later(() => this.renderHint(), 1800);
  }

  /**
   * A press that was meant for what just went away - the entrance of a player (it closes at a press), or the closed cards - is not a pick
   * and no reroll: neither can be undone. So for a moment after it the player's presses do nothing here (as app.recentlyClosed does for
   * the dialogs of the shell). Whoever goes on pressing fast is still going on: each press keeps it up a little longer. A script's click
   * is no slip of the hand.
   */
  hold(ms = HOLD_MS) { this.heldTill = Math.max(this.heldTill || 0, performance.now() + ms); }
  held() { if (performance.now() >= (this.heldTill || 0)) return false; this.hold(AGAIN_MS); return true; }
  /** The page moved up under a finger that taps while waiting: where 스핀 was there is a card now, and it takes no press before the hand has rested. */
  resting() { if (performance.now() >= (this.restTill || 0)) return false; this.restTill = performance.now() + REROLL_REST_MS; return true; }

  /** The four new cards lie there: the focus goes to their box, never to 리롤, where the next space bar would throw them away. */
  focusCards() {
    const ae = document.activeElement, box = this.$('#dr-cards');
    if (box && (!ae || ae === document.body || !ae.isConnected || !this.root.contains(ae) || ae.contains(box))) { try { box.focus({ preventScroll: true }); } catch (err) { /* ignore */ } }
  }

  focusMain() {
    const ae = document.activeElement;
    if (ae && ae !== document.body && ae.isConnected && this.root.contains(ae)) return;
    const b = this.$('#dr-acts button:not([disabled])');
    if (b) { try { b.focus({ preventScroll: true }); } catch (err) { /* ignore */ } }
  }

  /* ----- spin / reroll ----- */

  doSpin(mom = false) {
    if (this.busy === 'spin') { this.finishNow(); return; }
    if (this.busy) return;
    const save = this.app.save;
    const cur = save.current;
    if (!cur || cur.roll) return;
    if (mom && !(((save.inv && save.inv.mom) | 0) > 0)) return;
    if (mom && !momCardFits(this.app)) {
      this.sfx('error');
      this.app.toast(`MOM 카드(${momPositions(this.app)}) 자리가 없어요 · 티켓은 그대로`, { kind: 'bad' });
      return;
    }
    const coinsBefore = Number(save.coins) || 0;
    const price = spinPrice(save);
    if (price && price.short) { this.sfx('error'); this.app.toast(`코인이 모자라요. 스핀 1번에 ${fmt(price.cost)}코인이에요`, { kind: 'bad' }); return; }
    const roll = L.spin(save, { mom });
    if (!roll) { this.sfx('error'); this.app.toast(!cur.spins && !TK.canDraft(save) ? NO_DRAFT_TICKET : '지금은 스핀할 수 없어요', { kind: 'bad' }); return; }
    if ((Number(save.coins) || 0) < coinsBefore) this.sfx('pay'); // the spin's coins leave (ui-sound 'pay')
    this.app.commit();
    this.playRoll(mom ? 'mom' : 'spin');
  }

  doReroll() {
    if (this.busy) return;
    const save = this.app.save;
    if (!save.current || !save.current.roll) return;
    if (!L.canReroll(save)) { this.sfx('error'); this.flashHint('리롤 횟수 없음 · 상점에서 리롤 티켓 구매'); return; }
    const roll = L.reroll(save);
    if (!roll) { this.sfx('error'); return; }
    this.app.commit();
    this.playRoll('reroll');
  }

  async playRoll(kind) {
    const cur = this.app.save.current;
    if (!cur || !cur.roll) return;
    const roll = cur.roll;
    const run = {};
    this.run = run;
    this.busy = 'spin';
    this.spinKind = kind;
    this.sel = null;
    this.revealed = false;
    this.cardsShown = this.moved = false;
    this.resetCheer();
    const { reduced, fast } = this.motion();
    this.due = reduced || fast ? null : this.comer(roll);
    this.renderActs();
    this.renderHint();
    this.renderPitch();
    if (reduced) { this.completeRoll(); return; }
    if (kind === 'reroll') {
      for (const w of this.$$('#dr-cards .dr-cs')) w.classList.add('is-out');
      await this.sleep(fast ? 60 : 170);
      if (this.run !== run) return;
    }
    this.renderBacks('spinning', kind === 'reroll');
    this.sfx('spin');
    await this.spinReel(roll, fast ? REEL_FAST_MS : REEL_MS, run);
    if (this.run !== run) return;
    this.sfx('stop');
    this.setReel(roll.squad, { mom: !!roll.mom });
    if (fast) {
      this.renderCards('now');
      this.cheerRest(); // static rare label + sound (before the MOM flourish, which yields to a fanfare)
      const m = this.$('#dr-cards .dr-cs.is-mom');
      if (m) this.momFlourish(m);
      this.completeRoll();
      return;
    }
    if (await this.entrance(run)) await this.deal(run);
  }

  /** The four cards turn over, and the spin is done. */
  async deal(run) {
    this.renderCards('flip');
    this.showCards();
    await this.flipSequence(run);
    if (this.run !== run) return;
    this.completeRoll();
  }

  // One player of the four comes out first, before his card (walkout.js): the best of those the 도감 has not and of every 스타 and
  // 레전드, owned or not (the user's "스핀할떄마다 기존에 없는 새로운 카드가 1장이상 나올씨 그 선수 애니메이션 나오게", "여러개 나오면
  // 오버롤 가장 높은거 하나만", "스타하고 레전드는 새로운 카드 아니여도 뜰때마다", 2026-12-23). Then the four cards as always.
  comer(roll) {
    const cur = this.app.save.current;
    if (came.of !== cur.startedAt) { came.of = cur.startedAt; came.ids.clear(); }
    try {
      return rollPick((roll.cards || []).map((id) => this.card(id)).filter(Boolean), (c) => L.has(this.app.save, c.id),
        { place: (c) => L.openSlotsFor(this.app.save, c.id).length > 0, seen: (c) => came.ids.has(c.id) });
    } catch (err) { return null; }
  }

  /**
   * Plays the entrance that is due (nothing is, when the roll has nobody for it). Whether the spin goes on after it. While the guide of
   * the first draft is up it goes on by itself sooner.
   */
  async entrance(run) {
    const best = this.due;
    this.due = null;
    if (!best) return this.run === run;
    const guide = this.coached();
    came.ids.add(best.card.id);
    let how = null;
    try { how = await playWalkout(this.app, best.card, { fresh: best.fresh, full: !best.place, brief: guide }); } catch (err) { console.error('[draft] walkout', err); }
    if (how) this.hold();
    if (how && best.card.tier === 'leg') this.cheer.fanfare = true; // it has sounded with him: his card does not play it again
    return this.run === run;
  }

  // Ends the spin sequence now (also used to skip it): reel landed, cards face up.
  completeRoll() {
    const cur = this.app.save.current;
    this.run = null;
    this.clearTicks();
    this.flushWaiters();
    this.busy = null;
    this.spinKind = null;
    if (!cur || !cur.roll) { this.renderActs(); this.renderHint(); return; }
    this.setReel(cur.roll.squad, { mom: !!cur.roll.mom });
    // Reuse the dealt cards only if they are this roll's (a reroll under reduced motion, or a
    // skip during a reroll's fade-out, still shows the previous roll's cards).
    const ws = this.$$('#dr-cards .dr-cs[data-card]');
    const ids = cur.roll.cards || [];
    const current = ws.length === ids.length
      && ws.every((w, i) => w.dataset.card === ids[i] && !w.classList.contains('is-out'));
    if (!current) this.renderCards('now');
    else ws.forEach((w) => this.revealOne(w, true));
    this.revealed = true;
    for (const w of this.$$('#dr-cards .dr-cs.is-charge')) w.classList.remove('is-charge');
    this.cheerRest(); // rare cards that did not get their animated reveal (reduced motion, skipped)
    this.renderActs();
    this.renderHint();
    this.showCards();
    if (this.moved) this.restTill = performance.now() + REROLL_REST_MS;
    this.focusCards();
  }

  /**
   * On a low window the page moves up, just so far that the four cards and the 평균 / 케미 under them stand in it, above the song's tag and
   * the 랩 button (base.css keeps both in the lowest 56 px of a phone). A window with room for all of it does not move.
   */
  showCards() {
    const box = this.$('#dr-cards'), nums = box && box.querySelector('.dr-imp');
    if (!nums || this.cardsShown) return;
    this.cardsShown = true;   // once a spin: whoever moves the page himself afterwards keeps his place
    this.moved = this.bringUp(box, nums, !this.app.reducedMotion) > 0;
  }

  /** Moves the page up until `last` stands in the window, but never so far that the upper edge of `first` leaves it. */
  bringUp(first, last, smooth) {
    let small = false;
    try { small = window.matchMedia('(max-width: 560px), (max-height: 500px)').matches; } catch (err) { /* no such window */ }
    let up = 0;
    for (const el of [this.$('#dr-panel'), this.root]) {
      const v = el.getBoundingClientRect(), b = first.getBoundingClientRect();
      const by = Math.min(last.getBoundingClientRect().bottom - up + (small && el === this.root ? 60 : 8) - v.bottom, b.top - up - v.top);
      const can = Math.min(by, el.scrollHeight - el.clientHeight - el.scrollTop);
      if (!(can > 2)) continue;
      try { el.scrollBy({ top: can, behavior: smooth ? 'smooth' : 'auto' }); } catch (err) { el.scrollTop += can; }
      up += can;
    }
    return up;
  }

  /** A press during the spin: the cards lie open at once. It never picks one too, whoever pressed has not seen them all yet. */
  finishNow() {
    if (this.busy !== 'spin') return;
    if (this.due) {
      // a press ends the turning of the reel only: whoever is due comes in all the same (the user's "그리고 스킵 안되게")
      const roll = this.app.save.current.roll, run = {};
      this.run = run;
      this.clearTicks();
      this.flushWaiters();
      this.setReel(roll.squad, { mom: !!roll.mom });
      this.entrance(run).then((on) => (on ? this.deal(run) : null));
      return;
    }
    this.completeRoll();
    this.hold();
  }

  /* ----- picking ----- */

  onCard(i) {
    if (this.busy === 'spin') { this.finishNow(); return; }
    if (this.busy) return;
    const cur = this.app.save.current;
    if (!cur) return;
    if (!cur.roll) { this.spinFirst(); return; }
    const id = (cur.roll.cards || [])[i];
    if (!id) return;
    const open = L.openSlotsFor(this.app.save, id);
    if (!open.length) { this.sfx('error'); this.flashHint('놓을 자리가 없는 카드예요'); return; }
    // One press places the card (the user's request of 2026-12-20: "그냥 자동으로 넣게 해 누르면", every
    // position): with several open slots it goes to the best one - the highest team rating, then the
    // highest chemistry, then the first (pickImpact). No slot is chosen by hand any more.
    const imp = pickImpact(this.app.save, id);
    const slot = imp && open.includes(imp.best) ? imp.best : open[0];
    this.place(id, slot);
  }

  /** Before the spin there is nothing to pick yet: a press on a closed card or an empty place says what comes first. */
  spinFirst() { this.sfx('error'); this.flashHint('스핀을 누르면 카드가 나와요'); }

  // A card under the mouse, or reached with Tab: the place it would take is lit, the links it would bring there are dashed.
  onLook(e) {
    if (e.pointerType && e.pointerType !== 'mouse') return;
    const el = e.target.closest && e.target.closest('#dr-cards .dr-cs.is-up[data-card]');
    const id = el && !this.busy ? el.dataset.card : null, box = this.$('#dr-pitch'), cur = this.app.save.current;
    if (!box || id === this.looked) return;
    this.looked = id;
    const imp = id && cur ? pickImpact(this.app.save, id) : null;
    C.showPlace(box, imp ? {
      slot: imp.best, now: L.teamStats(cur.formation, cur.slots).links,
      links: L.teamStats(cur.formation, cur.slots.map((x, i) => (i === imp.best ? id : x))).links,
    } : null);
  }

  select(id) {
    if (this.sel === id) return;
    this.sel = id;
    this.sfx('click');
    this.updateCardStates();
    this.renderPitch();
    this.renderActs();
    this.renderHint();
  }

  onSlot(i) {
    if (this.busy) return;
    const cur = this.app.save.current;
    if (!cur) return;
    if (this.sel) {
      if (L.openSlotsFor(this.app.save, this.sel).includes(i)) { this.place(this.sel, i); return; }
      this.sfx('error');
      this.flashHint('초록색으로 빛나는 자리에 놓을 수 있어요.');
      return;
    }
    const id = cur.slots[i];
    if (!id && !cur.roll) { this.spinFirst(); return; }
    // A picked card is in the 도감 from the moment it is picked (logic.pick adds its copy), so its
    // detail always opens on the collected page.
    if (id && L.has(this.app.save, id)) this.app.openModal('card', id);
  }

  async place(cardId, slot) {
    if (this.busy) return;
    const app = this.app;
    const save = app.save;
    const cur = save.current;
    if (!cur || !cur.roll) return;
    const fid = cur.formation;
    const wrap = this.cardWrap(cardId);
    const fromEl = wrap && wrap.querySelector('.card');
    const toEl = this.$(`#dr-pitch [data-slot="${slot}"]`);
    const r = L.pick(save, cardId, slot);
    if (!r || !r.ok) {
      this.sfx('error');
      app.toast((r && r.reason) || '여기에는 놓을 수 없어요', { kind: 'bad' });
      return;
    }
    const slots = cur.slots.slice();
    const result = r.complete ? L.finishDraft(save, app.now()) : null;
    app.commit();
    if (result) { this.better = gain(teamWas, lineup(app.save)); teamWas = null; }
    this.sel = null;
    this.busy = 'place';
    this.revealed = false;
    this.renderActs();
    this.renderHint();
    let flight = null;
    try { flight = app.fly(fromEl, toEl); } catch (err) { flight = null; }
    for (const w of this.$$('#dr-cards .dr-cs')) w.classList.add(w === wrap ? 'is-flying' : 'is-out');
    try { await flight; } catch (err) { /* animation only */ }
    if (!this.alive) return;
    this.sfx('place');
    this.renderPitch({ fid, slots, pop: slot });
    this.renderTop({ fid, slots, bump: true });
    if (result) {
      await this.sleep(app.reducedMotion ? 0 : 750);
      if (!this.alive) return;
      this.showResult(save.lastResult || result, true);
      return;
    }
    this.busy = null;
    // No roll any more: the reel goes back to "?" (as after a reload), never announcing the old squad.
    this.setReel(null, { idle: true });
    this.renderBacks('idle');
    this.renderActs();
    this.renderHint();
    this.focusMain();
  }

  /* ----- input ----- */

  onClick(ev) {
    if (!this.alive) return;
    const t = ev.target;
    if (!(t instanceof Element)) return;
    if (ev.isTrusted && this.mode === 'draft' && ((ev.detail > 0 && this.resting()) || this.held())) return;   // (detail 0: a key on the card that has the focus)
    const actEl = t.closest('[data-act]');
    if (actEl && this.root.contains(actEl)) {
      if (actEl.disabled) return;
      switch (actEl.dataset.act) {
        case 'spin': this.doSpin(false); return;
        case 'mom': this.doSpin(true); return;
        case 'reroll': this.doReroll(); return;
        case 'skip': this.finishNow(); return;
        case 'cancel': this.select(null); return;
        case 'tip': this.showTip(true); return;
        case 'odds': this.app.openModal('odds', this.app.save.current && this.app.save.current.charm ? 'charm' : 'base'); return;
        case 'home': this.app.go('lobby'); return;
        case 'abandon': this.doAbandon(); return;
        case 'formation': openFormationPicker(this.app); return;
        case 'penalty': this.openPenalty(); return;
        case 'again': this.doAgain(); return;
        case 'stadium': this.doStadium(); return;
        case 'bestxi': this.sfx('click'); this.app.go('bestxi'); return;
        case 'dc-start': this.cupStart(); return;
        case 'dc-play': this.cupPlay(); return;
        case 'dc-enh': this.cupEnh(actEl.dataset.id); return;
        case 'dc-quit': this.cupQuit(); return;
        default: return;
      }
    }
    if (this.mode === 'result') {
      const nc = t.closest('.dr-new [data-id]');
      if (nc) { this.app.openModal('card', nc.dataset.id); return; }
      const rs = t.closest('#dr-pitch [data-slot]');
      const id = rs && this.res && (this.res.ids || [])[+rs.dataset.slot];
      if (id) this.app.openModal('card', id);
      return;
    }
    if (this.mode !== 'draft') return;
    const cs = t.closest('#dr-cards .dr-cs');
    if (cs) {
      if (this.busy === 'spin') { this.finishNow(); return; }
      if (cs.dataset.card || cs.classList.contains('dr-cs-back')) this.onCard(+cs.dataset.i);
      return;
    }
    const slot = t.closest('#dr-pitch [data-slot]');
    if (slot) { this.onSlot(+slot.dataset.slot); return; }
    if (this.busy === 'spin' && t.closest('#dr-reel')) this.finishNow();
  }

  /** Nothing on this screen is a switch any more (빠른 공개 stood here until 2026-12-20). */
  onChange() {}

  onKey(ev) {
    if (!this.alive || this.mode !== 'draft') return;
    if (ev.defaultPrevented || ev.ctrlKey || ev.metaKey || ev.altKey || ev.isComposing) return;
    if (document.querySelector('dialog[open]')) return;
    const tg = ev.target;
    if (tg && (/^(INPUT|TEXTAREA|SELECT)$/.test(tg.tagName) || tg.isContentEditable)) return;
    const k = ev.key || '';
    const code = ev.code || '';
    if (ev.isTrusted && /^([1-4srSR ]|Enter)$/.test(k) && this.held()) { ev.preventDefault(); return; }
    if (k === ' ' && tg === this.$('#dr-cards')) ev.preventDefault(); // (the page would scroll)
    let idx = -1;
    let m = /^(?:Digit|Numpad)([1-4])$/.exec(code);
    if (m) idx = +m[1] - 1;
    else if (/^[1-4]$/.test(k)) idx = +k - 1;
    if (idx >= 0) {
      ev.preventDefault();
      // While the reel still spins or the cards turn a number key only reveals the roll, like a click on the closed pack
      // (onCard): it never takes a card unseen.
      this.onCard(idx);
      return;
    }
    if (code === 'KeyS' || k === 's' || k === 'S') {
      ev.preventDefault();
      if (this.busy === 'spin') this.finishNow(); else this.doSpin(false);
      return;
    }
    if (code === 'KeyR' || k === 'r' || k === 'R') { ev.preventDefault(); this.doReroll(); return; }
    if (k === 'Escape' || k === 'Esc') {
      if (this.sel) { ev.preventDefault(); this.select(null); }
      else if (this.busy === 'spin') { ev.preventDefault(); this.finishNow(); }
    }
  }

  async doAbandon() {
    if (this.busy === 'spin') this.finishNow();
    if (this.busy) return;
    const ok = await this.app.confirm({
      title: '드래프트를 포기할까요?',
      // logic.abandonDraft refunds nothing: the coins already paid for spins (current.spinSpent) stay spent
      text: !this.app.save.current.spins ? '아직 스핀하지 않아서 드래프트 티켓은 그대로 있어요.' : '고른 카드는 도감에 남지만 이 팀은 기록도 보상도 없어요. 쓴 코인과 부적·티켓은 돌아오지 않아요.',
      ok: '포기하기',
      cancel: '계속하기',
      danger: true,
    });
    if (!ok || !this.alive || !this.app.save.current) return;
    L.abandonDraft(this.app.save);
    this.app.commit();
    this.app.go('lobby');
  }

  /* ----- state: result ----- */

  showResult(res, fresh) {
    if (!res) { this.showEmpty(); return; }
    this.setMode('result');
    this.res = res;
    this.shownResult = this.app.save.lastResult === res ? res : null;
    this.busy = null;
    this.sel = null;
    if (this.ro) { try { this.ro.disconnect(); } catch (err) { /* ignore */ } this.ro = null; }
    const animate = fresh && !this.app.reducedMotion;
    this.bxIntro = animate; // the 베스트 VII notice slides in once, after the rating count-up
    this.root.innerHTML = `
      <div class="dr-hero" id="dr-hero">${this.heroHTML(res, animate)}</div>
      <div class="dr-go" id="dr-go"></div>
      <div class="dr-main">
        <div class="dr-pcol"><div class="dr-pbox" id="dr-pitch"></div></div>
        <section class="dr-panel dr-res" id="dr-panel" aria-label="드래프트 결과"></section>
      </div>`;
    this.renderPitch();
    this.renderResultPanel();
    this.root.scrollTop = 0;   // the draft may have stood further down; the result begins with its title and the 평점
    if (fresh) this.celebrate(res);
  }

  heroHTML(res, animate) {
    const f = formationOf(res.formation);
    const nNew = (res.newIds || []).length;
    const moms = res.moms | 0;
    const bits = [esc(f.name), `새 카드 ${nNew}장`];
    if (moms) bits.push(`MOM 카드 ${moms}장`);
    const start = animate ? Math.min(Math.round(res.avg), res.rating) : res.rating;
    const prev = res.isBest && res.prevBest != null ? `<span class="dr-best-prev">이전 최고 ${esc(res.prevBest)}</span>` : '';
    return `<div class="dr-hero-bg" aria-hidden="true">${A.brushSVG({ w: 600, h: 200, color: '#121212' })}</div>
      <div class="dr-hero-l">
        <span class="dr-kicker" aria-hidden="true">/// FULL TIME</span>
        <h1 class="dr-hero-t">드림팀 완성</h1>
        <div class="dr-hero-band">${bits.map((b) => `<span>${b}</span>`).join('')}</div>
        ${res.tickets ? `<div class="dr-hero-tk">${gotTicketsHTML(res.tickets, 62)}</div>` : ''}
      </div>
      <div class="dr-hero-r">
        ${res.isBest ? `<div class="dr-best${animate ? '' : ' is-in'}" id="dr-best">${ic('trophy', 18)}<span>새 최고 기록!</span>${prev}</div>` : ''}
        <span class="dr-hero-k">팀 평점</span>
        <b class="dr-rating" id="dr-rating" aria-label="팀 평점 ${esc(res.rating)}">${esc(start)}</b>
      </div>`;
  }

  // P4: this team became the 베스트 VII. "베스트 VII 갱신! 평점 86 → 91" (bestXIFrom → rating), "새 베스트
  // XI! 평점 84" for the first one (bestXIFrom 0); a result saved before bestXIFrom existed shows the
  // rating alone. One compact band at the top of the panel with a "베스트 VII 보기" button. Cards of a draft go into the
  // 도감 one by one and may make the 베스트 VII stronger without this team becoming it: then the band says who came in for
  // whom (this.better, team-gain.js; 2026-12-27: it happened in silence).
  bestXINoticeHTML(res) {
    const g = this.better;
    if (!res || (res.bestXI !== true && !g)) return '';
    const rating = Number(res.rating) || 0;
    const from = Number(res.bestXIFrom);
    const known = Number.isFinite(from) && from >= 0 && res.bestXIFrom != null;
    const first = known && from === 0;
    const title = first ? '새 베스트 VII!' : res.bestXI === true ? '베스트 VII 갱신!' : '내 베스트 VII가 세졌어요';
    const w = g && !first ? gainWords(g) : null;
    const fig = w ? `<span>${esc(w.men)}</span>${w.team ? `<span>${esc(w.team)}</span>` : ''}` : known && !first && from !== rating
      ? `평점 <i>${esc(from)}</i><em aria-hidden="true">→</em><span class="dr-sr">에서</span><b>${esc(rating)}</b>`
      : `평점 <b>${esc(rating)}</b>`;
    const anim = this.bxIntro ? ' is-anim' : '';
    this.bxIntro = false;
    return `<div class="dr-bx${anim}" id="dr-bx">
        <span class="dr-bx-ic" aria-hidden="true">${ic('star', 22)}</span>
        <p class="dr-bx-t"><b class="dr-bx-h">${esc(title)}</b><span class="dr-bx-r${w ? ' is-men' : ''}">${fig}</span></p>
        <button type="button" id="dr-bestxi" class="btn btn-dark btn-sm dr-bx-go" data-act="bestxi"${w ? ' aria-label="베스트 VII 보기"' : ''}><span>${w ? '<span class="dr-bx-w">베스트 VII </span>' : '베스트 VII '}보기</span>${ic('chev-right', 18)}</button>
      </div>`;
  }

  renderResultPanel() {
    const el = this.$('#dr-panel');
    const res = this.res;
    if (!el || !res) return;
    const c = res.coins || {};
    const pen = res.penalty;
    const penBonus = pen && pen.goal ? (pen.bonus | 0) : 0;
    // a failed kick halves the draft's coins (2026-12-21): what it took back
    const penLoss = pen && !pen.goal ? (pen.loss | 0) : 0;
    const grand = coinSum(c) + penBonus - penLoss;
    const nNew = (res.newIds || []).length;
    const row = (label, v, cls = '') => `<li class="${cls}${v ? '' : ' is-zero'}"><span>${esc(label)}</span><b>+${fmt(v || 0)}</b></li>`;
    // The spins were paid during the draft (result.spinSpent): the ledger reads like a receipt -
    // 보상 합계 (rewards, + a penalty goal), 스핀 비용 −70, 이번 판 = what this draft left in the wallet.
    // Nothing of it without a spin cost (free spins only, or a result from before spins cost coins).
    const spent = spinSpentOf(res);
    const net = grand - spent;
    const costRows = spent
      ? `<li class="is-cost"><span>스핀 비용</span><b>−${fmt(spent)}</b></li>
          <li class="is-net${net < 0 ? ' is-minus' : ''}"><span>이번 판</span><b>${ic('coin', 24)}<span>${net < 0 ? '−' : '+'}${fmt(Math.abs(net))}</span></b></li>`
      : '';

    let pk;
    if (!pen) {
      pk = `<div class="dr-pkbox">
          <div class="dr-pkbox-t"><b>골을 넣으면 이번 드래프트 코인이 2배, 실패하면 절반!</b><span>한 번만 찰 수 있어요 · 성공하면 +${fmt(penaltyPrize(res))} · 실패하면 −${fmt(penaltyRisk(res, this.app.save))}</span></div>
          <button type="button" id="dr-penalty" class="btn btn-primary" data-act="penalty">${ic('play', 20)}<span>보너스 페널티킥</span></button>
        </div>`;
    } else {
      const what = pen.goal ? '골!' : pen.miss ? '빗나갔어요' : '막혔어요';
      const sub = pen.goal ? `코인 2배 성공 · +${fmt(penBonus)}` : penLoss ? `코인이 절반이 됐어요 · −${fmt(penLoss)}` : '코인은 그대로예요';
      pk = `<div class="dr-pkbox is-done${pen.goal ? ' is-goal' : ''}"><div class="dr-pkbox-t"><b>페널티킥 ${esc(what)}</b><span>${esc(sub)}</span></div></div>`;
    }

    const newCards = nNew
      ? `<div class="dr-newgrid">${res.newIds.map((id) => {
        const cd = this.card(id);
        return cd ? `<div class="dr-nc">${C.cardHTML(cd, { size: 'xs', button: true, state: 'new' })}</div>` : '';
      }).join('')}</div>`
      : '<p class="dr-none">새 카드 없음 · 고른 카드는 도감에 한 장씩 추가</p>';

    const go = this.$('#dr-go');
    if (go) go.textContent = '';   // the button comes anew with the panel
    el.innerHTML = `
      ${this.bestXINoticeHTML(res)}
      <div class="dr-stats">
        <div class="dr-stat"><span>평균 OVR</span><b>${esc(Math.round(res.avg))}</b></div>
        <div class="dr-stat"><span>케미</span><b>${esc(res.chem)}<em>(+${esc(res.chemBonus)})</em></b></div>
      </div>
      ${pk}
      <section class="dr-sec" aria-label="코인 보상">
        <h2 class="dr-h"><span>코인 보상</span><i aria-hidden="true">COINS</i></h2>
        <ul class="dr-ledger${spent ? ' has-cost' : ''}">
          ${row('기본', c.base)}
          ${row('평점 보너스', c.rating)}
          ${row('케미 보너스', c.chem)}
          ${row(`새 카드 ${nNew}장`, c.fresh)}
          ${row('최고 기록 보너스', c.record)}
          ${penBonus ? row('페널티킥 보너스', penBonus, 'is-pen') : ''}
          ${penLoss ? `<li class="is-pen is-lost"><span>페널티킥 실패</span><b>−${fmt(penLoss)}</b></li>` : ''}
          <li class="is-total"><span>${spent ? '보상 합계' : '합계'}</span><b>${C.coinHTML(grand)}</b></li>
          ${costRows}
          ${res.tickets ? `<li class="is-tk"><span>티켓</span><b class="tk-row">${gotTicketsHTML(res.tickets)}</b></li>` : ''}
        </ul>
      </section>
      ${this.cupHTML()}
      <section class="dr-sec dr-new" aria-label="새로 모은 카드">
        <h2 class="dr-h"><span>새로 모은 카드 ${nNew}장</span><i aria-hidden="true">NEW</i></h2>
        ${newCards}
      </section>
      <div class="dr-res-acts">
        <button type="button" id="dr-stadium" class="btn btn-primary btn-lg" data-act="stadium">${ic('stadium', 22)}<span>이 팀으로 경기장 출전</span></button>
        <button type="button" id="dr-again" class="btn btn-ghost" data-act="again">${ic('spin', 20)}<span>다시 드래프트</span></button>
        <button type="button" class="btn btn-ghost" data-act="home">${ic('home', 20)}<span>로비로</span></button>
      </div>`;
    this.placeGo();
  }

  async celebrate(res) {
    this.sfx('fanfare');
    const reduced = !!this.app.reducedMotion;
    const el = this.$('#dr-rating');
    if (el && !reduced) {
      await this.sleep(250);
      if (!this.alive) return;
      await this.countUp(el, Math.min(Math.round(res.avg), res.rating), res.rating, 900);
      if (!this.alive) return;
      el.classList.add('is-pop');
    }
    if (res.isBest) {
      const b = this.$('#dr-best');
      if (b) b.classList.add('is-in');
      this.sfx('record');
      if (!reduced) this.confetti();
    }
  }

  countUp(el, from, to, ms) {
    return new Promise((resolve) => {
      if (from >= to) { el.textContent = String(to); resolve(); return; }
      const t0 = performance.now();
      let shown = from;
      const step = (now) => {
        if (!this.alive || !el.isConnected) { resolve(); return; }
        const k = Math.min(1, (now - t0) / ms);
        const v = Math.round(from + (to - from) * (1 - Math.pow(1 - k, 3)));
        if (v !== shown) { shown = v; el.textContent = String(v); this.sfx('tick'); }
        if (k < 1) this.raf = requestAnimationFrame(step);
        else { el.textContent = String(to); resolve(); }
      };
      this.raf = requestAnimationFrame(step);
      this.later(() => { el.textContent = String(to); resolve(); }, ms + 600); // hidden tabs pause rAF
    });
  }

  // Light confetti in green / paper; transform + opacity only.
  confetti() {
    if (this.app.reducedMotion || this.confettiEl) return;
    const layer = document.createElement('div');
    layer.className = 'dr-confetti';
    layer.setAttribute('aria-hidden', 'true');
    const colors = ['#1ed760', '#ffffff'];
    const bits = [];
    for (let i = 0; i < 38; i++) {
      const p = document.createElement('i');
      p.style.left = `${(Math.random() * 100).toFixed(1)}%`;
      p.style.background = colors[i % colors.length];
      if (i % 3 === 0) p.style.height = '6px';
      layer.appendChild(p);
      bits.push(p);
    }
    this.root.appendChild(layer);
    this.confettiEl = layer;
    for (const p of bits) {
      const dx = (Math.random() - 0.5) * 220;
      const rot = (Math.random() - 0.5) * 900;
      try {
        const a = p.animate([
          { transform: 'translate(0, -24px) rotate(0deg)', opacity: 1 },
          { transform: `translate(${dx * 0.6}px, 45vh) rotate(${rot * 0.6}deg)`, opacity: 1, offset: 0.6 },
          { transform: `translate(${dx}px, 92vh) rotate(${rot}deg)`, opacity: 0 },
        ], { duration: 1700 + Math.random() * 1100, delay: Math.random() * 300, easing: 'cubic-bezier(.25,.6,.45,1)', fill: 'both' });
        this.fxAnims.add(a);
      } catch (err) { /* no WAAPI: skip */ }
    }
    this.later(() => { layer.remove(); if (this.confettiEl === layer) this.confettiEl = null; this.fxAnims.clear(); }, 3400);
  }

  doAgain() {
    openFormationPicker(this.app);
  }

  /* ----- 드래프트 대회 (league.js startDraftCup; 2026-12-26, the owner: "기존의 드래프트는 뽑고 한번 붙으면 끝이지만 이제는 한 판을 하는 느낌") ----- */

  /** The 대회 on the result and on the empty screen: the offer after a draft, or the run with its table, the next match and the 판 안 강화 of its team. */
  cupHTML() {
    const save = this.app.save, v = G.draftCup(save), res = this.mode === 'result' ? this.res : null;
    const head = '<h2 class="dr-h"><span>드래프트 대회</span><i aria-hidden="true">CUP</i></h2>';
    const place = ['', '우승', '준우승', '3위', '4위'];
    if (!v || v.done) {
      if (!res) return v ? `<section class="dr-sec dr-cup" id="dr-dcup" aria-label="드래프트 대회">${head}<p class="dr-cup-t">지난 대회 <b>${esc(place[v.place] || '')}</b> · 받은 상금 ${C.coinHTML(v.won)} · 새로 드래프트하면 다시 시작할 수 있어요</p></section>` : '';
      return `<section class="dr-sec dr-cup" id="dr-dcup" aria-label="드래프트 대회">${head}
        ${v ? `<p class="dr-cup-t">지난 대회 <b>${esc(place[v.place] || '')}</b> · 받은 상금 ${C.coinHTML(v.won)}</p>` : ''}
        <p class="dr-cup-t">이 팀으로 대회를 시작해요. 선호 연구실이 아닌 세 연구실과 예선 세 경기를 하고, 경기마다 새로 드래프트한 팀으로 나가요. 예선 뒤에는 3·4위전, 2·3위전, 결승으로 우승팀을 정해요. 이기면 경기마다 코인을 받고, 그 코인으로 이번 대회 동안 카드를 강화할 수 있어요.</p>
        <button type="button" id="dr-dcup-start" class="btn btn-primary btn-block" data-act="dc-start">${ic('play', 20)}<span>대회 시작</span></button>
      </section>`;
    }
    const table = `<table class="dr-cup-table"><thead><tr><th>순위</th><th>팀</th><th>경기</th><th>승점</th><th>득실</th></tr></thead><tbody>${v.table.map((t, i) => `<tr class="${t.id === -1 ? 'is-me' : ''}"><td>${i + 1}</td><td>${esc(t.name)}</td><td>${t.p}</td><td><b>${t.pts}</b></td><td>${t.gf - t.ga > 0 ? '+' : ''}${t.gf - t.ga}</td></tr>`).join('')}</tbody></table>`;
    const played = [...v.days.filter((d) => Number.isFinite(d.mine.gf)).map((d) => `예선 ${d.no}차전 ${d.mine.gf} : ${d.mine.ga} ${d.mine.opp}`), ...v.steps.map((p) => `${p.name} ${p.a} ${p.ga} : ${p.gb} ${p.b}`)];
    const team = v.team ? `<ul class="dr-cup-team" aria-label="이번 경기 팀과 판 안 강화">${v.team.cards.map((c) => {
      const cd = this.card(c.id);
      return cd ? `<li><span class="dr-cup-nm">${esc(cd.name)} <small>${esc(cd.pos)}</small></span><span class="dr-cup-st">${c.stars ? `★${c.stars}` : '강화 없음'}</span>${c.cost ? `<button type="button" class="btn btn-ghost btn-sm" data-act="dc-enh" data-id="${esc(c.id)}">★+1 · ${fmt(c.cost)}</button>` : '<span class="dr-cup-max">' + (c.stars >= L.ENH_MAX ? '최대' : '') + '</span>'}</li>` : '';
    }).join('')}</ul><p class="dr-cup-s">판 안 강화는 이번 대회에서만 적용돼요 · 별 하나마다 값이 2배 · 팀 경기력 <b>${esc(v.team.power)}</b></p>` : '';
    const next = v.needDraft
      ? `<p class="dr-cup-t" id="dr-dcup-need">다음 경기 <b>${esc(v.next ? `${v.next.name} · ${v.next.opp.short}` : '')}</b>은 새로 드래프트한 팀으로 해요</p>`
      : v.next ? `<button type="button" id="dr-dcup-play" class="btn btn-primary btn-block" data-act="dc-play">${ic('play', 20)}<span>${esc(`${v.next.name} · ${v.next.opp.short} (전력 ${v.next.opp.power}) 경기 시작`)}</span></button>` : '';
    return `<section class="dr-sec dr-cup" id="dr-dcup" aria-label="드래프트 대회">${head}
      <p class="dr-cup-t">${v.fav && D.LAB[v.fav] ? `선호 연구실 <b>${esc(D.LAB[v.fav].short)}</b> · ` : ''}지금까지 받은 상금 ${C.coinHTML(v.won)}</p>
      ${table}
      ${played.length ? `<p class="dr-cup-s">${esc(played.join(' · '))}</p>` : ''}
      ${!v.group && res && v.team && res.ids.join() !== v.team.ids.join() ? '<p class="dr-cup-s">순위 결정전은 예선 3차전에 나간 팀으로 해요</p>' : ''}
      ${team}
      ${next}
      <button type="button" class="btn btn-ghost btn-sm dr-cup-quit" data-act="dc-quit">대회 포기</button>
    </section>`;
  }

  /** The 대회 section is drawn again where it stands. */
  cupRedraw() {
    const el = this.$('#dr-dcup');
    if (el) el.outerHTML = this.cupHTML() || '<span id="dr-dcup" hidden></span>';
  }

  cupStart() {
    const app = this.app, r = G.startDraftCup(app.save, Math.random);
    if (!r.ok) { this.sfx('error'); app.toast(r.reason, { kind: 'bad' }); return; }
    this.sfx('click'); app.commit(); this.cupRedraw();
  }

  cupEnh(id) {
    const app = this.app, r = G.draftCupEnhance(app.save, id);
    if (!r.ok) { this.sfx('error'); app.toast(r.reason, { kind: 'bad' }); return; }
    this.sfx('record'); app.commit(); this.cupRedraw();
  }

  async cupQuit() {
    const app = this.app;
    const ok = await app.confirm({ title: '드래프트 대회를 포기할까요?', text: '지금까지 받은 상금은 그대로예요. 판 안 강화는 사라져요.', ok: '포기', cancel: '계속하기' });
    if (!ok || !this.root.isConnected) return;
    G.quitDraftCup(app.save); app.commit(); this.cupRedraw();
  }

  /** The next match of the 대회: automatic, shown on the match screen of the 경기장 with its 주요 장면. */
  cupPlay() {
    if (this.busy) return;
    const app = this.app, res = G.playDraftCup(app.save, Math.random);
    if (!res.ok) { this.sfx('error'); app.toast(res.reason, { kind: 'bad' }); this.cupRedraw(); return; }
    app.commit();
    app.go('stadium', { film: res });
  }

  // 이 팀으로 경기장 출전 (the 경기장 리그, DEC-0016; it replaced the 9경기 시뮬레이션 on 2026-12-19): leaving
  // this way is like 로비로 - leave() clears the result we showed; finishDraft already put the team in
  // save.history, so the stadium view finds it there by its `at` (one 출전 per finished draft).
  doStadium() {
    const res = this.res;
    if (!res) return;
    this.sfx('click');
    this.app.go('stadium', { at: res.at });
  }

  /* ----- penalty (app.dialog with goalSceneSVG) ----- */

  openPenalty() {
    const app = this.app;
    const res = app.save.lastResult;
    if (!res || res.penalty) { this.renderResultPanel(); this.focusNext(); return; }
    const body = document.createElement('div');
    body.className = 'dr-pk';
    body.innerHTML = `
      <p class="dr-pk-lead">골을 넣으면 이번 드래프트 코인이 2배, 실패하면 절반!</p>
      <p class="dr-pk-sub">성공하면 <b>+${fmt(penaltyPrize(res))}</b> 코인 · 실패하면 <b>−${fmt(penaltyRisk(res, app.save))}</b> 코인 · 방향을 골라 한 번 차요</p>
      <div class="dr-pk-scene">${A.goalSceneSVG()}</div>
      <div class="dr-pk-aim" role="group" aria-label="슛 방향">
        <button type="button" id="pk-0" class="btn btn-primary" data-aim="0">${ic('chev-left', 18)}<span>왼쪽</span></button>
        <button type="button" id="pk-1" class="btn btn-primary" data-aim="1"><span>가운데</span></button>
        <button type="button" id="pk-2" class="btn btn-primary" data-aim="2"><span>오른쪽</span>${ic('chev-right', 18)}</button>
      </div>
      <div class="dr-pk-out" id="pk-out" aria-live="polite"></div>`;
    // (2026-12-26, the owner's "이것도 3D로": the kick is seen through the kicker's eyes on the pitch of the matches - view/reel.js, as the 승부차기 of a match is.
    //  His drafted seven against a lab none of them is from. Where no picture can be drawn, or motion is reduced, the flat goal stays)
    const scene = body.querySelector('.dr-pk-scene');
    let film = null;
    if (!app.reducedMotion && scene) {
      try {
        const mine = res.ids.map((id) => this.card(id)).filter(Boolean), labs = new Set(mine.map((c) => c.lab));
        const sq = app.db.squads.find((s) => !labs.has(this.card(s.cardIds[0]).lab)) || app.db.squads[0], theirs = sq.cardIds.slice(0, 7).map((id) => this.card(id));
        if (mine.length === 7 && theirs.length === 7) {
          scene.innerHTML = ''; scene.classList.add('is-film');
          film = createReel({ box: scene, home: { name: '드림팀', players: mine, formation: res.formation }, away: { name: '상대', players: theirs, lab: theirs[0].lab, formation: res.formation }, venue: 'final', cup: true, sfx: (name) => this.sfx(name), reduced: () => false });
          if (film && film.eyes) film.stand(0, 0); else { if (film) film.destroy(); film = null; }
        }
      } catch (err) { console.error('[draft] penalty film', err); if (film) { try { film.destroy(); } catch (e) { /* ignore */ } } film = null; }
      if (!film) { scene.classList.remove('is-film'); scene.innerHTML = A.goalSceneSVG(); }
    }
    body.pkFilm = film;
    prepGoalScene(body);
    let taken = false;
    body.addEventListener('click', (ev) => {
      const b = ev.target instanceof Element ? ev.target.closest('[data-aim]') : null;
      if (!b || taken) return;
      taken = true;
      this.shoot(body, +b.dataset.aim);
    });
    const p = app.dialog({
      title: '보너스 페널티킥',
      en: 'PENALTY',
      body,
      wide: true,
      actions: [{ label: '나중에', kind: 'ghost', value: 'later', id: 'pk-later' }],
    });
    Promise.resolve(p).then(() => {
      if (body.pkFilm) { try { body.pkFilm.destroy(); } catch (err) { /* ignore */ } body.pkFilm = null; }
      if (!this.alive || this.mode !== 'result') return;
      this.renderResultPanel();
      this.focusNext();
    });
  }

  // The panel was built anew under the penalty dialog, so the button that opened it is gone and the browser drops
  // the focus to <body>. The next step takes it: the kick while it is still open, else 경기장 출전. The view moves only
  // when that button is out of sight: for the kick its whole box to the top, clear of the sticky result buttons.
  focusNext() {
    const kick = this.$('#dr-penalty');
    const b = kick || this.$('#dr-stadium');
    if (!b) return;
    try {
      b.focus({ preventScroll: true });
      const r = b.getBoundingClientRect();
      const seen = (y) => b.contains(document.elementFromPoint(r.left + r.width / 2, y));
      if (seen(r.top + 2) && seen(r.bottom - 2)) return;
      if (kick) this.$('.dr-pkbox').scrollIntoView({ block: 'start' });
      else b.scrollIntoView({ block: 'nearest' });
    } catch (err) { /* only a convenience */ }
  }

  async shoot(body, aim) {
    const app = this.app;
    const out = L.penalty(app.save, aim);
    body.querySelectorAll('[data-aim]').forEach((b) => {
      b.disabled = true;
      if (+b.dataset.aim === aim) b.classList.add('is-aim');
    });
    if (!out) { app.toast('이미 페널티킥을 찼어요', { kind: 'bad' }); return; }
    app.commit();
    if (this.alive && this.mode === 'result') this.renderResultPanel();
    this.sfx('click');
    const reduced = !!app.reducedMotion;
    if (body.pkFilm) { try { await body.pkFilm.kick({ aim, dive: out.dive, goal: out.goal, miss: out.miss }, false); } catch (err) { console.error('[draft] penalty film', err); } }
    else { animateShot(body, aim, out, reduced); await new Promise((r) => setTimeout(r, reduced ? 0 : 900)); }
    this.sfx(out.goal ? 'goal' : out.miss ? 'miss' : 'save');
    const o = body.querySelector('#pk-out');
    if (o) {
      const head = out.goal ? '골!' : out.miss ? '빗나갔어요' : '막혔어요';
      const lost = out.loss ? `코인 ${fmt(out.loss)}개를 잃었어요.` : '코인은 그대로예요.';
      const sub = out.goal ? `코인 2배! ${C.coinHTML(out.bonus)} 추가` : out.miss ? `공이 골대를 벗어났어요. ${lost}` : `키퍼가 방향을 읽었어요. ${lost}`;
      o.className = `dr-pk-out is-in${out.goal ? ' is-goal' : ''}`;
      o.innerHTML = `<b>${head}</b><span>${sub}</span>`;
    }
    if (out.goal) setTimeout(() => this.sfx('coin'), reduced ? 0 : 320);
    const dlg = body.closest('dialog');
    const later = dlg && dlg.querySelector('#pk-later');
    if (later) {
      later.textContent = '확인';
      later.id = 'pk-ok';
      later.classList.remove('btn-ghost');
      later.classList.add('btn-primary');
      try { later.focus({ preventScroll: true }); } catch (err) { /* ignore */ }
    }
  }
}

/* ---------- penalty scene helpers ---------- */

const GEOM_FALLBACK = {
  goal: { x0: 66, x1: 234, y0: 52, y1: 118 },
  ball: { x: 150, y: 176, r: 9.5 },
  keeper: { x: 150, y: 90, w: 66, h: 60 },
  aims: [{ x: 98, y: 76 }, { x: 150, y: 68 }, { x: 202, y: 76 }],
};

// Wrap #pk-keeper / #pk-ball in our own groups so our transforms never fight theirs.
function prepGoalScene(body) {
  for (const id of ['pk-keeper', 'pk-ball']) {
    const g = body.querySelector(`#${id}`);
    if (!g || !g.parentNode) continue;
    const w = document.createElementNS(SVG_NS, 'g');
    w.setAttribute('class', `dr-pk-mv dr-pk-mv-${id === 'pk-ball' ? 'ball' : 'keeper'}`);
    g.parentNode.insertBefore(w, g);
    w.appendChild(g);
  }
}

function animateShot(body, aim, out, reduced) {
  const G = A.GOAL_GEOM || GEOM_FALLBACK;
  const ball = body.querySelector('.dr-pk-mv-ball');
  const keeper = body.querySelector('.dr-pk-mv-keeper');
  const goal = G.goal || GEOM_FALLBACK.goal;
  const b0 = G.ball || GEOM_FALLBACK.ball;
  const aims = G.aims || GEOM_FALLBACK.aims;
  const gw = goal.x1 - goal.x0;
  const gh = goal.y1 - goal.y0;
  let tx = (aims[aim] || aims[1]).x;
  let ty = (aims[aim] || aims[1]).y;
  if (out.goal && aim !== 1) { tx = aim === 0 ? goal.x0 + gw * 0.11 : goal.x1 - gw * 0.11; ty = goal.y0 + gh * 0.3; }
  if (out.miss) { tx = aim === 0 ? goal.x0 - 20 : goal.x1 + 20; ty = goal.y0 - 6; }
  const dx = tx - b0.x;
  const dy = ty - b0.y;
  const saved = !out.goal && !out.miss;
  const kdx = [-gw * 0.3, 0, gw * 0.3][out.dive] || 0;
  const krot = [-68, 0, 68][out.dive] || 0;
  const kEnd = `translate(${kdx}px, ${out.dive === 1 ? -7 : 10}px) rotate(${krot}deg)`;
  let bFrames;
  if (saved) {
    const sx = dx * 0.84;
    const sy = dy * 0.84;
    const bounce = aim === 0 ? 26 : aim === 2 ? -26 : 0;
    bFrames = [
      { transform: 'translate(0px, 0px) scale(1)' },
      { transform: `translate(${sx}px, ${sy}px) scale(.62)`, offset: 0.62 },
      { transform: `translate(${sx + bounce}px, ${sy + 46}px) scale(.7)` },
    ];
  } else {
    bFrames = [
      { transform: 'translate(0px, 0px) scale(1)' },
      { transform: `translate(${dx}px, ${dy}px) scale(.56)` },
    ];
  }
  if (reduced) {
    if (ball) ball.style.transform = bFrames[bFrames.length - 1].transform;
    if (keeper) keeper.style.transform = kEnd;
    return;
  }
  try {
    if (ball) ball.animate(bFrames, { duration: 820, easing: 'cubic-bezier(.2,.7,.35,1)', fill: 'forwards' });
    if (keeper) keeper.animate([{ transform: 'translate(0px, 0px) rotate(0deg)' }, { transform: kEnd }],
      { duration: 560, delay: 140, easing: 'cubic-bezier(.2,.8,.3,1)', fill: 'forwards' });
  } catch (err) {
    if (ball) ball.style.transform = bFrames[bFrames.length - 1].transform;
    if (keeper) keeper.style.transform = kEnd;
  }
}

/* ---------- formation picker (modal) ---------- */

/** What to do without a 드래프트 티켓 (tickets.js): a match always brings the next one. */
const NO_DRAFT_TICKET = '경기장에서 1경기 하면 드래프트 티켓 1장';
async function noTicketDialog(app) {
  const v = await app.dialog({
    title: '드래프트 티켓이 없어요', en: 'TICKET',
    body: `<p class="tk-none">${ticketPic('d', 150)}</p><p class="dlg-text">${NO_DRAFT_TICKET} · 져도 받아요</p><p class="tk-row is-mid">${ticketsHTML(app.save)}</p>`,
    actions: [{ label: '닫기', kind: 'ghost', value: null }, { label: '경기장 가기', kind: 'primary', value: 'go', id: 'dr-tk-go' }],
  });
  if (v === 'go') app.go('stadium', { tab: 'stadium' });
  return false;
}

// tag: "추천", "지난번", both ("추천 · 지난번") or ''
function formationOptionHTML(app, fid, on, tag) {
  const f = formationOf(fid);
  return `<button type="button" class="dr-fopt" id="dr-f-${esc(fid)}" data-formation="${esc(fid)}" aria-pressed="${on ? 'true' : 'false'}" aria-label="${esc(`${f.name} 포메이션, ${formationSummary(fid)}${tag ? `, ${tag}` : ''}`)}">
    <span class="dr-fopt-pitch">${C.pitchHTML(fid, emptySlots(), { db: app.db, compact: true })}</span>
    <span class="dr-fopt-name">${esc(f.name)}</span>
    <span class="dr-fopt-sub">${esc(formationSummary(fid))}</span>
    ${tag ? `<span class="dr-fopt-tag">${esc(tag)}</span>` : ''}
  </button>`;
}

/**
 * 선호 연구실 (2026-12-26, the owner: "포메이션 선택하는 건 같고 그 다음에 선호 연구실 선택"): asked after the formation; its good cards and 강화 카드 come more often. A lab's code, or null.
 * Every lab is its highest card (data.js topCard; 2026-12-27, the owner: "각 연구실 대표를 카드로 보여줘서 연구실 선택하게"). One press on a card chooses, as the names did.
 */
async function askFav(app) {
  if (L.LEGACY_RULES || typeof app.dialog !== 'function') return null;
  const last = app.save && app.save.settings ? app.save.settings.favLab : null;
  const body = document.createElement('div');
  body.className = 'dr-lpick';
  body.innerHTML = `<p class="dr-lpick-t">고른 연구실은 <b>★ 카드</b>가 두 배로, <b>센 카드</b>도 더 자주 나와요</p>
    <div class="dr-lopts" role="group" aria-label="연구실">${D.LABS.map((lab) => {
    const c = D.topCard(lab.code), was = lab.code === last;
    return `<button type="button" class="dr-lopt" id="dr-l-${esc(lab.code)}" data-lab="${esc(lab.code)}" aria-pressed="${was}" aria-label="${esc(lab.name)}${was ? ', 지난번' : ''}">
      <span class="dr-lopt-c" aria-hidden="true">${c ? C.cardHTML(c, { size: 'sm' }) : ''}</span>
      <span class="dr-lopt-n">${esc(lab.short)}</span>${was ? '<span class="dr-fopt-tag">지난번</span>' : ''}
    </button>`;
  }).join('')}</div>`;
  try {
    const p = app.dialog({
      title: '선호 연구실', en: 'FAVOURITE LAB', body,
      actions: [{ label: '고르지 않기', kind: 'ghost', value: 'none', id: 'dr-l-none' }],
      onOpen: () => { (body.querySelector('.dr-lopt[aria-pressed="true"]') || body.querySelector('.dr-lopt')).focus({ preventScroll: true }); },
    });
    body.addEventListener('click', (ev) => { const b = ev.target instanceof Element ? ev.target.closest('.dr-lopt') : null; if (b) p.close(b.dataset.lab); });
    const v = await p;
    return typeof v === 'string' && D.LAB[v] ? v : null;
  } catch (err) { console.error('[draft] fav', err); return null; }
}

function startWith(app, fid, fav = null) {
  try {
    const save = app.save;
    if (save.current) { app.go('draft'); return true; }
    // (inside a 드래프트 대회 the 선호 연구실 is the run's)
    const run = G.draftCup(save);
    if (run && !run.done && run.fav) fav = run.fav;
    teamWas = lineup(save);
    if (save.lastResult) L.clearResult(save);
    L.startDraft(save, fid, undefined, { fav });
    if (fav && save.settings) save.settings.favLab = fav;
    if (!save.current) throw new Error('startDraft did not start a draft');
    if (typeof L.setSetting !== 'function' || !L.setSetting(save, 'formation', fid)) {
      if (save.settings) save.settings.formation = fid;
    }
    try { app.sfx('click'); } catch (err) { /* optional */ }
    app.commit();
    app.go('draft');
    return true;
  } catch (err) {
    console.error('[draft] start', err);
    app.toast('드래프트를 시작하지 못했어요', { kind: 'bad' });
    return false;
  }
}

/**
 * Modal with one compact empty pitch per formation (3-2-1 / 3-1-2 / 2-3-1 / 2-2-2); the last used
 * one (save.settings.formation) is pre-selected and focused. Choosing one starts
 * the draft and opens the draft view. Resolves true when a draft was started.
 */
export function openFormationPicker(app) {
  const save = app.save;
  if (save.current) { app.go('draft'); return Promise.resolve(false); }
  if (!TK.canDraft(save)) return noTicketDialog(app);
  const s = save.settings || {};
  const remembered = D.FORMATIONS[s.formation] ? s.formation : '321';
  // a formation other than the default is only remembered from a draft, one given up included
  const played = ((save.stats && save.stats.drafts) | 0) > 0 || remembered !== '321';
  // SPEC 4.7: 3-2-1 is always "추천", the last one used "지난번"; it may be both
  const tagOf = (fid) => [fid === '321' && '추천', played && fid === remembered && '지난번'].filter(Boolean).join(' · ');
  const charm = (save.inv && save.inv.charm) | 0;
  // The spin price, said once before a draft starts (the spin button shows it on every spin).
  const each = spinCostEach(save);
  const coinsNow = Math.max(0, Math.floor(Number(save.coins) || 0));
  const body = document.createElement('div');
  body.className = 'dr-fpick';
  body.innerHTML = `
    <p class="dr-fpick-lead">7명이 설 자리 고르기 · 선으로 이어진 자리에 같은 스쿼드·연구실 선수를 놓으면 케미 상승</p>
    <div class="dr-fopts" role="group" aria-label="포메이션">
      ${D.FORMATION_IDS.map((fid) => formationOptionHTML(app, fid, fid === remembered, tagOf(fid))).join('')}
    </div>
    ${each > 0 ? `<p class="dr-fpick-cost">${ic('coin', 18)}<span>${esc(`스핀 1번에 ${fmt(each)}코인 · 한 판 ${fmt(each * SLOT_COUNT)}코인`)}${coinsNow < each * SLOT_COUNT ? ` <span class="dr-nowrap dr-fpick-short">(지금 코인으로는 스핀 ${fmt(Math.floor(coinsNow / each))}번)</span>` : ''}</span></p>` : ''}
    ${TK.freeDraft(save) ? '' : `<p class="dr-fpick-note is-tk">${ticketIcon('d', 18)}<span>드래프트 티켓 1장 사용 (보유 ${esc(TK.shown(TK.count(save, 'd')))}장)</span></p>`}
    ${charm > 0 ? `<p class="dr-fpick-note">${ic('charm', 18)}<span>행운 부적 1장 자동 사용 (보유 ${charm}장) · 강한 스쿼드 확률 상승</span></p>` : ''}`;
  let chosen = null;
  const p = app.dialog({
    title: '포메이션 선택',
    en: 'FORMATION',
    body,
    actions: [{ label: '취소', kind: 'ghost', value: null, id: 'dr-f-cancel' }],
    onOpen: (d) => {
      const b = d && d.querySelector('.dr-fopt[aria-pressed="true"]');
      if (b) { try { b.focus(); } catch (err) { /* ignore */ } }
    },
  });
  body.addEventListener('click', (ev) => {
    const b = ev.target instanceof Element ? ev.target.closest('.dr-fopt[data-formation]') : null;
    if (!b || chosen) return;
    chosen = b.dataset.formation;
    if (p && typeof p.close === 'function') p.close(chosen);
    else {
      const d = body.closest('dialog');
      if (d) d.close();
    }
  });
  return Promise.resolve(p).then((v) => {
    const fid = chosen || (typeof v === 'string' && D.FORMATIONS[v] ? v : null);
    if (!fid) return false;
    const run = G.draftCup(app.save);
    if (app.save.current || (run && !run.done && run.fav)) return startWith(app, fid);
    return askFav(app).then((fav) => startWith(app, fid, fav));
  });
}
