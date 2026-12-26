// growth-bot.js - a simulated player for tests/growth.test.js: drafts, plays the stadiums, opens packs and puts its coins
// into stars, day after day, with the game's own rules (logic.js, league.js) and a seeded random source. It reads the odds
// the screens show, keeps a reserve for the next fees and slips now and then: a player, not a solver.
import { buildDB } from '../game/data.js';
import * as L from '../game/logic.js';
import * as G from '../game/league.js';
import { WEEK_REWARD } from '../game/goal-data.js';

const DB = buildDB();
const rngOf = (seed) => () => { seed = (seed + 0x6d2b79f5) >>> 0; let t = seed; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

function draftOnce(save, now, r) {
  L.startDraft(save, '321', now);
  while (save.current && save.current.slots.some((x) => x === null)) {
    const cur = save.current;
    if (!cur.roll) L.spin(save, { mom: save.inv.mom > 0 }, r);
    const opts = cur.roll.cards.flatMap((id) => L.openSlotsFor(save, id).map((i) => [id, i]));
    if (!opts.length) { if (!L.reroll(save, r, now)) { save.inv.reroll += 1; L.reroll(save, r, now); } continue; }
    const value = ([id, i]) => { const sl = cur.slots.slice(); sl[i] = id; return DB.byId[id].ovr + L.teamStats(cur.formation, sl).chem * 0.12; };
    const best = r() < 0.1 ? opts[Math.floor(r() * opts.length)] : opts.reduce((a, b) => (value(b) > value(a) ? b : a));
    L.pick(save, best[0], best[1]);
  }
  const x = L.finishDraft(save, now);
  L.penalty(save, Math.floor(r() * 3), r, now);
  L.clearResult(save);
  return x;
}

/**
 * plan = { drafts, bx } a day. { days: [{ lv, tr, rating, coins }], reached: { [league]: day }, own: { [league]: [won, played] of the
 * matches at stadiums of the player's own league }, refused: matches that could not be played }.
 */
export function playDays(plan, days, seed, start = new Date(2027, 0, 4)) {
  const r = rngOf(seed), save = L.newSave(start);
  const out = { days: [], reached: { 1: 1 }, own: {}, refused: 0 };
  let want = 250, dirty = true;
  const sync = () => { if (dirty) { L.syncBestXI(save); dirty = false; } };

  const match = (at, team, now, bx, day) => {
    // a match is worth its coins and its 트로피 alike: as many of those as of the prize coins and the fee, before they are put into their unit
    const all = G.stadiumList(save).filter((d) => d.open).map((d) => { const o = G.teamOdds(save, d, team); return { d, win: o.win, v: (o.win * (d.coins - d.fee + d.coins) - o.loss * (d.fee + d.baseFee)) / 100 }; });
    const top = (list) => list.reduce((a, b) => (b.v > a.v ? b : a));
    const dare = all.filter((x) => x.win >= 40);
    if (bx && dare.length) want = top(dare).d.baseFee;
    const can = all.filter((x) => x.d.canPay && x.d.fee <= Math.max(250, save.coins * 0.34));
    if (!can.length) { out.refused += 1; return; }
    const ok = can.filter((x) => x.win >= 40).sort((a, b) => b.v - a.v);
    const go = ok.length ? (ok.length > 1 && r() < 0.15 ? ok[1] : ok[0]) : can.reduce((a, b) => (b.win > a.win ? b : a));
    const lv = save.league.lv, x = G.playStadium(save, at, go.d.id, r, now);
    if (!x.ok) { out.refused += 1; return; }
    if (go.d.lv === lv) { const o = (out.own[lv] ||= [0, 0]); o[1] += 1; if (x.result === 'W') o[0] += 1; }
    for (let k = 2; k <= save.league.lv; k++) out.reached[k] ||= day;
  };
  const open = (now) => { for (let i = save.league.packs.length - 1; i >= 0; i--) if (G.openWinPack(save, i, r, now).ok) dirty = true; };
  /** Stars for the 베스트 VII first (the cheapest OVR), cheap ones for the rest, 레전드 팩 with what is over. */
  const spend = (now) => {
    while (save.inv.pick > 0) { const id = save.bestXI.slots.find((x) => DB.byId[x].tier === 'leg') || save.bestXI.slots[0]; if (!L.usePick(save, id).ok) break; dirty = true; }
    for (let guard = 0, cheap = 0; guard < 300; guard++) {
      sync();
      const mine = [...new Set(save.bestXI.slots)], free = save.coins - want * 4;
      const offer = (id) => { const e = L.enhanceInfo(save, id); return e.next && e.have.copies > e.next.copies ? { id, coins: e.next.coins, worth: (e.gain * e.rate) / e.next.coins } : null; };
      const next = mine.map(offer).filter(Boolean).sort((a, b) => b.worth - a.worth)[0];
      if (next && next.coins <= free) { L.enhance(save, next.id, r, now); dirty = true; continue; }
      const small = cheap < 12 ? L.ownedIds(save).filter((id) => !mine.includes(id)).map(offer).filter((x) => x && x.coins <= save.coins * 0.02)[0] : null;
      if (small) { L.enhance(save, small.id, r, now); dirty = true; cheap += 1; continue; }
      if (next || L.SHOP_ITEMS.find((s) => s.id === 'pack5').price > free) return;   // saving for the next star, or for the next fees
      L.buy(save, 'pack5', r, now); dirty = true;
    }
  };

  for (let day = 1; day <= days; day++) {
    for (let ses = 0; ses < 3; ses++) {
      let t = new Date(start.getFullYear(), start.getMonth(), start.getDate() + day - 1, [12, 18, 21][ses]).getTime();
      const now = () => new Date(t);
      if (ses === 0) L.claimDaily(save, now());
      G.syncSeason(save, now());
      open(now());
      const share = (n) => Math.floor((n * (ses + 1)) / 3) - Math.floor((n * ses) / 3);
      let d = share(plan.drafts), b = share(plan.bx);
      while (d > 0 || b > 0) {
        t += 60000;
        if (d > 0 && (b <= 0 || r() < d / (d + b))) { d -= 1; const x = draftOnce(save, now(), r); dirty = true; match(x.at, x, now(), false, day); }
        else { b -= 1; if (save.bestXI) { sync(); match(G.BESTXI_AT, { formation: save.bestXI.formation, ids: save.bestXI.slots }, now(), true, day); } }
        open(now());
      }
      for (const m of L.missionsToday(save, now())) if (m.done && !m.claimed) L.claimMission(save, m.id, now());
      for (const a of L.achievementList(save)) if (a.done && !a.claimed) L.claimAchievement(save, a.id);
      // 이번 주 도전 (2026-12-23): its ticket every single week, the most it can pay; this player aims at no goal and may not have earned it
      if (ses === 2 && day % 7 === 0) for (const [item, n] of Object.entries(WEEK_REWARD)) save.inv[item] += n;
      if (save.bestXI) spend(now());
    }
    sync();
    out.days.push({ lv: save.league.lv, tr: save.league.tr, rating: L.bestXIView(save).stats.rating, coins: save.coins });
  }
  out.save = save;
  return out;
}
