"""End-to-end test for 연구실 드림팀 (SPEC section 7), run in the system Edge (Playwright, headless).

Serves the project root on a free localhost port (same approach as tests/shoot.py) and plays the
game like a person would:

  * three full passes with prefers-reduced-motion: reduce (animations are instant), at
    390x844 (data-theme="light"), 720x900 (data-theme="dark") and 1366x860 (no attribute):
    lobby (incl. the 대회 현황 numbers from SPEC 3.4), daily reward, codes (LABCUP twice, MOM),
    odds (the weighted draw of SPEC 3.6 recomputed here from the DB: higher grades come up less
    often; the first-spin note; the 카드 팩 확률 dialog = logic.packOdds), formation picker, a full
    7-pick draft (spin, first enabled card, first highlighted slot when asked, one reroll; the same
    card placed twice - SPEC 3.6 - when a pack offers a card that is on the pitch, else forced
    through the save from pick 4; the first spin forced through the real logic with a seeded
    Math.random so its pack holds a 레전드: the static "레전드!" label; the pick-impact chips of every
    pack recomputed from logic.teamStats, the "평점 N" band on the last pick; every pick adds one copy
    of the picked card to the 도감 at once, only that card; every spin costs logic.SPIN_COST coins -
    the header drops by it at once, the price is on the spin and MOM buttons - and a reroll costs
    none), result (the 베스트 XI notice, 도감 copies = the cards' counts in the team, the coin ledger's
    스핀 비용 = result.spinSpent and 이번 판), 결과 복사 (clipboard fallback), bonus penalty, 다시
    드래프트, a paid MOM-ticket spin, lobby, 도감 (filters, search, pages, card detail, "보유 N장" /
    "미보유" under every card of the grid and in its label), shop (4
    items + 5 graded packs, the pack odds dialog, every price = logic.SHOP_ITEMS - the MOM 티켓's too -,
    reroll1 and a seeded 루키 팩 holding a card already in
    the 도감 and a 스타/레전드: no coins back, one more copy, NEW / ×N, the rarity label), records (the
    베스트 XI band: goal line with logic's rewardText, the goal ladder, 베스트 XI 복사, 베스트 XI로 9경기;
    플레이 데이터 checked against counts
    kept here, its copy text), the 베스트 XI screen (#tile-bestxi, swap a slot with a drafted card, the
    베스트 XI's practice 9경기 forced through a seeded Math.random: the screen and 결과 복사 equal
    sim.cupPractice / cupShareText), 9경기 시뮬레이션 from the 대회 현황 link (all at once under reduced
    motion), missions (the 20 achievements of logic in order, claims), settings (backup text, bad code, restore), reload
    with a card waiting for its slot (coins / 도감 / the showing roll persist, the selection does
    not), a free spin with fewer coins than SPIN_COST (무료 스핀 and its line, the coins stay; the
    lobby says so), abandoning the draft, 처음부터 다시 (reset), 오늘의 스카우트 (a new card and a card already in
    the 도감, once per card per day) and a result that replaced a weaker 베스트 XI ("베스트 XI 갱신!
    평점 A → B", 베스트 XI 보기, the goal rewards claimed on the band)
  * the 9경기 시뮬레이션 (SPEC 3.19) with normal motion at 390x844, 720x900 and 1366x860: #tile-cup ->
    setup (rest preselected, the dream mode's empty state) -> 남은 경기 예측 revealed match by match ->
    결과 바로 보기 -> final (결과 복사 only once the banner is up, its text = sim.cupShareText of the
    seeded run); 9경기 새로 and 다시 시뮬레이션; a draft (same card twice) -> #dr-cup -> the official
    dream run (no coins before the reveal ends, CUP_PRIZES once, the stored cup on screen) -> 다시
    시뮬레이션 (practice, no coins) -> records [data-cup] replays the same cup for 0 coins, and the
    베스트 XI band's 9경기 button plays the 베스트 XI (at -1, practice); leaving mid-reveal (a practice
    run writes nothing, an official run is paid once on the way out); every cup screen checked
    against its own rules (pairings, scores vs scorers, table, stepladder, places) and for sideways
    overflow
  * one short pass with normal motion at 1366x860 that runs the spin reel, card flips, the MOM
    flourish, a seeded spin with a 레전드 (the ring burst, then the label stays), skip, a number key
    during the reel spin (reveals only, never takes an unseen card), an animated reroll with a
    reload during its flips, a reroll skipped during its fade-out, a 빠른 공개 MOM spin and reroll,
    fly() with a reload during it, a reload during a spin and with no roll, the result count-up,
    confetti and the 베스트 XI notice, the penalty animation (and a reload after it), an animated
    seeded pack reveal (a 레전드 and a copy) and the same card placed again as the 7th pick (the
    result screen after its flight): no errors, and the reel, the cards and save.current.roll
    always agree
  * a seeded fuzz pass (normal motion): random spins, MOM spins, rerolls, skips, keys, clicks,
    빠른 공개 toggles and reloads, with the same agreement check whenever the screen is at rest
  * a pixel comparison of the lobby, the formation picker and the draft under data-theme none /
    light / dark (one palette for all) at 390, 720 and 1366 wide
  * the 거래소 (card trading, SPEC 3.20) at 390x844, 720x900 and 1366x860, each with reduced and with
    normal motion: three players (separate browser contexts, so separate saves and trade locks) and
    single-purpose viewers over ONE fake cloud kept here (TradeCloud) behind a window.claude shim. A
    listing is one card for an asking price, its 강화 stars shown like the 도감 card and going with it
    (the user's decisions of 2026-12-18; "강화한 카드는 다르게 분류해서 해결해": the sell picker's 강화 카드 and
    일반 카드 sections, each with its own search, the bank's reasons on refused items): 거래소에 팔기 from the
    도감 card detail (the user's decision of 2026-12-19: its 강화 카드 / 일반 사본 button opens the sell dialog on
    the price step with that item, once; a 베스트 XI card's last copy is refused there with logic's reason; with
    the market offline it lands on the offline panel plus one line and no dialog), A sells its ★2 강화
    카드 (B, at ★1, buys it and ends at ★2; A is paid and its level is 0), a 일반 사본 of a ★3 card (A keeps
    ★3), the market's 전체 / 강화 카드 / 일반 카드 tabs, an older card ⇄ card document still shown and
    accepted, a cancel that returns the card and its ★1, a lost race, one trading tab (and a tab back in
    view that must not write an older save over an escrowed listing), a buyer with too few coins, a sale
    paid at boot exactly once, expiry with the store's and the page's clock moved past 3 days, read-only,
    offline, a store that never answers, no platform; every screen is checked for overflow, text >= 13
    px, controls >= 44 px and, under reduced motion, no animation.
    The full passes above also open the 거래소 without the platform ("claude.ai 전용")
  * 정점 재조정 (DEC-0014) at 390x844, 720x900 and 1366x860, each with reduced and with normal motion, on saves
    built through logic.js (the 베스트 XI = the best card per position at ★5 in the formation that rates highest,
    stars added until it reaches the bx105 goal): the goal ladder and "다음 목표" with logic's rewardText, claiming
    item goals (MOM 티켓 / 카드 선택권 into the save and the header chips, coins only from the coin goals), the
    MOM 티켓 price and its odds link in the shop, a 레전드 that is not in the 도감 brought in with the 카드 선택권
    (DEC-0014's 사본 교환 was removed by the user's decision of 2026-12-19: no exchange panel anywhere), 거래소에
    팔기 in the card detail (= logic.tradeSellInfo: a card at ★2 with 3 copies shows its 강화 카드 and 2 일반 사본,
    강화 카드 팔기 closes the detail and opens the 거래소; the last copy of a 베스트 XI card is refused with logic's
    reason; an unowned card has no such section), the peak (★5): the
    last goals, the 칭호 on the band / the lobby tile / 미션, the 베스트 XI formation change (every option's rating
    = logic.bestXIFormationPreview, the preview pitch, apply = setBestXIFormation, the stars kept), the 20
    achievements, and a save whose 도감 lacks midfielders (the refusal "도감에 미드필더 카드가 없어요"); every
    screen checked for overflow, text >= 13 px and controls >= 44 px in the new parts, no animation there under
    reduced motion

The players' real positions (SPEC 3.4) are typed in again here; ratings are never typed in (the user
keeps tuning them in game/data.js): anything that depends on an OVR is read from the game.

Fails on any console error, page error, native dialog, popup or download; on sideways overflow
(document scrollWidth > innerWidth, or content wider than the view / an open dialog); and on any
failed check. A console error that comes from the Google Fonts hosts (no network) is reported as
a warning only. Screenshots: tests/shots/e2e-<step>-<w>.png (e2e-FAIL-<step>-<w>.png on failure).

Usage (from anywhere):
  python -I tests/e2e.py                  # everything, about 11-12 minutes
  python -I tests/e2e.py --only 390       # one pass: 390 | 720 | 1366 | motion | fuzz | themes | cup | cup390 | cup720 | cup1366
                                          #   | trade (all six 거래소 passes) | trade390 | trade720 | trade1366 (reduced + normal)
                                          #   | peak (all six DEC-0014 passes) | peak390 | peak720 | peak1366 (reduced + normal)
  python -I tests/e2e.py --headed --slow 150
"""
import argparse
import collections
import copy
import datetime
import functools
import io
import json
import math
import os
import random
import re
import sys
import threading
import time
import traceback
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHOTS = os.path.join(ROOT, "tests", "shots")
SAVE_KEY = "lab-dreamteam-save-v1"
FONT_HOSTS = ("fonts.googleapis.com", "fonts.gstatic.com")


class Handler(SimpleHTTPRequestHandler):
    extensions_map = {
        **SimpleHTTPRequestHandler.extensions_map,
        ".js": "text/javascript",
        ".mjs": "text/javascript",
        ".css": "text/css",
        ".svg": "image/svg+xml",
        ".json": "application/json",
    }

    def log_message(self, *args):
        pass

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()


# ---------------------------------------------------------------------------------------------
# SPEC 3.4, typed in again (independent of game/data.js)
# ---------------------------------------------------------------------------------------------

STANDINGS = [
    ["1", "강승환·현지우", "2", "1", "1", "0", "+6", "4"],
    ["2", "신동호·육민정", "2", "1", "1", "0", "+1", "4"],
    ["3", "김광호·이상문", "2", "1", "0", "1", "-3", "3"],
    ["4", "박재현·박남규", "2", "0", "0", "2", "-4", "0"],
]
TABLE_HEAD = ["순위", "팀", "경기", "승", "무", "패", "득실", "승점"]
RESULTS = {
    "01": ({"강승환·현지우": 6, "김광호·이상문": 0}, "천서준"),
    "02": ({"박재현·박남규": 1, "신동호·육민정": 2}, "김규승"),
    "03": ({"신동호·육민정": 1, "강승환·현지우": 1}, "남경모"),
    "04": ({"박재현·박남규": 2, "김광호·이상문": 5}, "편지환"),
}
SCORERS = [("1위", ["천서준"], 4), ("공동 2위", ["이석진", "김현빈"], 3), ("3위", ["편지환"], 2)]
NEXT = [("05", "미정", ["강승환·현지우", "박재현·박남규"]), ("06", "미정", ["김광호·이상문", "신동호·육민정"])]
KNOCKOUT = [["3·4위전", "미정"], ["2·3위전", "미정"], ["결승전", "미정"]]
AS_OF = "포스터 기준 · 12/15(화) 경기까지"
MOM_CARD = {"KH01": "KH01-0", "SY02": "SY02-1", "KH03": "KH03-5", "KL04": "KL04-1"}
# picker order (FORMATION_IDS); 3-2-1 is the default: every real lab plays 1 GK + 3 DF
FORMATIONS = ["321", "312", "231", "222"]
FORMATION_NAME = {"321": "3-2-1", "312": "3-1-2", "231": "2-3-1", "222": "2-2-2"}
DEFAULT_FORMATION = "321"
# the players' real positions (SPEC 3.4, given by the user on 2026-12-17), member idx 0-6 per lab
REAL_POS = {
    "KH": ["FW", "MF", "GK", "DF", "MF", "DF", "DF"],
    "SY": ["MF", "DF", "FW", "GK", "DF", "DF", "FW"],
    "KL": ["FW", "FW", "GK", "DF", "DF", "DF", "MF"],
    "PP": ["DF", "MF", "MF", "DF", "FW", "DF", "GK"],
}
# 9경기 시뮬레이션 (SPEC 3.19): group pairings as on the poster, the stepladder knockout, the prizes
LAB_NAME = {"KH": "강승환·현지우", "SY": "신동호·육민정", "KL": "김광호·이상문", "PP": "박재현·박남규"}
CUP_GROUP = [("01", "KH", "KL"), ("02", "PP", "SY"), ("03", "SY", "KH"), ("04", "PP", "KL"), ("05", "KH", "PP"), ("06", "KL", "SY")]
CUP_KO = ["3·4위전", "2·3위전", "결승전"]
CUP_PRIZES = {1: 250, 2: 150, 3: 100, 4: 60}
CUP_PLACE = {1: "우승", 2: "2위", 3: "3위", 4: "4위"}  # as the records show a stored place (SPEC 4.8)
# the odds modal's notes: SPEC 3.17 (updated 2026-12-18 with the weighted draw) and the SPEC 0 line
ODDS_NOTE = "카드 4장은 뽑힌 스쿼드 7명 중에서 나오고, 등급이 높을수록 덜 나와요. 한 번에 같은 카드가 두 장 나오지는 않아요."
FUN_LINE = "포지션과 능력치는 대회 기록(골·MOM·결과)을 바탕으로 재미로 정한 값이에요."
# SPEC 3.17 (2026-12-18): the spin odds are those of the first spin; the fit guarantee lifts the last picks a little
ODDS_FIRST = "첫 스핀 기준이에요. 진행 보장 때문에 마지막 한두 픽은 높은 등급이 조금 더 나올 수 있어요."
# SPEC 3.11: 4 items, then the 5 graded card packs (루키 팩 … 레전드 팩); a pack's guaranteed card is of grade g-1 or
# better (0-based: 루키 0 … 레전드 4), the other two of grade g-2 or better
SHOP_ITEMS = ["reroll1", "reroll5", "charm", "mom"]
PACKS = ["pack1", "pack2", "pack3", "pack4", "pack5"]
# SPEC 3.14 / 3.19 / 3.12b: the 20 achievements in their order (ids are permanent save keys); the 베스트 XI goals are
# logic.BEST_XI_GOAL_IDS (DEC-0014 added 97 · 100 · 105 · 110 · 115 · 119, rewarded with items and the 칭호 below)
BX_GOALS = ["bx85", "bx90", "bx95", "bx97", "bx100", "bx105", "bx110", "bx115", "bx119"]
ACHIEVEMENTS = ["first", "r82", "r86", "r90", "chem100", "alb30", "alb60", "albAll", "mom4", "squad7", "cupWin"] + BX_GOALS
PEAK_TITLE = "정점의 감독"  # DEC-0014: the 칭호 of the last goal (bx119), the user's decision of 2026-12-18
MF_MISSING = "도감에 미드필더 카드가 없어요"  # the formation change's refusal, worded as in the user's decision
# the rarity flourish (pillar P3): the label a 스타 / 레전드 card wears in the draft pack and in a pack reveal
RARE_LABEL = {"star": "스타!", "leg": "레전드!"}
BEST_XI = "베스트 XI"  # how the cup names the 베스트 XI when it plays (at -1, practice only)

# ---------------------------------------------------------------------------------------------
# page-side snippets
# ---------------------------------------------------------------------------------------------

JS_SAVE = "() => { try { return JSON.parse(localStorage.getItem('%s') || 'null'); } catch (e) { return null; } }" % SAVE_KEY

JS_FILLED = """() => {
  try {
    const s = JSON.parse(localStorage.getItem('%s') || 'null');
    if (!s) return -1;
    if (s.current) return s.current.slots.filter(Boolean).length;
    return s.lastResult ? 7 : -1;
  } catch (e) { return -1; }
}""" % SAVE_KEY

JS_CARDS_UP = """() => {
  const c = [...document.querySelectorAll('#dr-cards .dr-cs[data-card] .card')];
  return c.length > 0 && c.every((e) => e.classList.contains('is-revealed'));
}"""

JS_ROLL_DONE = """() => {
  if (!document.querySelector('#dr-reroll') || document.querySelector('[data-act="skip"]')) return false;
  const c = [...document.querySelectorAll('#dr-cards .dr-cs[data-card] .card')];
  return c.length > 0 && c.every((e) => e.classList.contains('is-revealed'));
}"""

# the roll's cards are turning over: some face up, some still face down
JS_FLIPPING = """() => {
  const c = [...document.querySelectorAll('#dr-cards .dr-cs[data-card]:not(.is-out) .card')];
  const up = c.filter((e) => e.classList.contains('is-revealed')).length;
  return c.length > 1 && up >= 1 && up < c.length;
}"""

# index of a card on screen with 2 or more open slots of its position (-1 if none)
JS_MULTI_SLOT = """() => {
  const open = [...document.querySelectorAll('#dr-pitch .slot:not(.is-filled)')].map((e) => e.dataset.pos);
  return [...document.querySelectorAll('#dr-cards .dr-cs[data-card] .card')].findIndex((c) => {
    const pos = (c.querySelector('.card-front .card-pos') || {}).textContent;
    return !c.disabled && open.filter((p) => p === (pos || '').trim()).length >= 2;
  });
}"""

# The draft screen at rest against save.current.roll: the 4 cards (ids, faces, all face up, none
# fading out), both reel windows (lab short name / edition + result), the reel state and MOM label,
# and the hint all name the saved roll; with no roll the reel is idle on "?" and the pack is closed.
# Also the real positions (argument: REAL_POS): every card face shows its player's real position,
# and every pitch slot shows the saved card, which fits that slot.
JS_ROLL_VIEW = """async (realPos) => {
  const D = await import('/game/data.js');
  const db = D.buildDB();
  const s = JSON.parse(localStorage.getItem('%s') || 'null');
  const cur = s && s.current;
  const q = (x) => document.querySelector(x);
  const T = (el) => (el ? el.textContent.replace(/\\s+/g, ' ').trim() : '');
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const real = (id) => { const m = /^([A-Z]{2})[0-9B]+-(\\d)$/.exec(id || ''); return m ? (realPos[m[1]] || [])[+m[2]] : undefined; };
  const errs = [];
  if (!cur) return { errs: ['no draft in progress'], roll: null };
  const reel = q('#dr-reel');
  if (!reel) return { errs: ['no reel on screen'], roll: cur.roll };
  const f = D.FORMATIONS[cur.formation];
  cur.slots.forEach((id, i) => {
    const el = q(`#dr-pitch .slot[data-slot="${i}"]`);
    const shown = el && el.querySelector('.mini') ? el.querySelector('.mini').dataset.id : null;
    if (shown !== id) errs.push(`pitch slot ${i} shows ${shown}, saved ${id}`);
    if (el && el.dataset.pos !== f.slots[i].pos) errs.push(`pitch slot ${i} is ${el.dataset.pos}, formation says ${f.slots[i].pos}`);
    if (id && real(id) !== f.slots[i].pos) errs.push(`${id} (${real(id)}) stands in a ${f.slots[i].pos} slot`);
  });
  const wraps = [...document.querySelectorAll('#dr-cards .dr-cs[data-card]')];
  const dom = wraps.map((w) => w.dataset.card);
  const items = (win) => reel.querySelectorAll(`[data-win="${win}"] .dr-ri`).length;
  const labTxt = T(reel.querySelector('[data-win="lab"] .dr-ri b'));
  if (cur.roll) {
    const sq = db.squadById[cur.roll.squad];
    const lab = D.LAB[sq.lab];
    if (!same(dom, cur.roll.cards)) errs.push(`cards on screen ${dom} != saved roll ${cur.roll.cards}`);
    const faces = wraps.map((w) => (w.querySelector('.card') || {}).dataset?.id);
    if (!same(faces, cur.roll.cards)) errs.push(`card faces ${faces} != saved roll`);
    for (const w of wraps) {
      const pos = T(w.querySelector('.card-front .card-pos'));
      if (pos !== real(w.dataset.card) || pos !== db.byId[w.dataset.card].pos) errs.push(`${w.dataset.card} shows ${pos}, real position ${real(w.dataset.card)}`);
      const open = cur.slots.some((id, i) => id === null && f.slots[i].pos === pos);
      const off = !!w.querySelector('.card[disabled]');
      if (open === off) errs.push(`${w.dataset.card} (${pos}) is ${off ? 'disabled' : 'enabled'} with${open ? '' : 'out'} an open ${pos} slot`);
    }
    if (wraps.some((w) => w.classList.contains('is-out'))) errs.push('a card of the roll is still fading out');
    if (!wraps.every((w) => w.querySelector('.card.is-revealed'))) errs.push('not every card is face up');
    if (items('lab') !== 1 || items('ed') !== 1) errs.push('the reel did not land on one item');
    const edTxt = T(reel.querySelector('[data-win="ed"] .dr-ri')).replace(/\\s+/g, '');
    const wantEd = (sq.label + (sq.edition === 'B' ? '대회 종합' : sq.resultText)).replace(/\\s+/g, '');
    if (labTxt !== lab.short) errs.push(`reel says ${labTxt}, roll is ${sq.id} (${lab.short})`);
    if (edTxt !== wantEd) errs.push(`reel says ${edTxt}, roll is ${sq.id} (${wantEd})`);
    if (!reel.classList.contains('is-landed') || /is-idle|is-spinning/.test(reel.className)) errs.push(`reel state "${reel.className}"`);
    if (reel.classList.contains('is-mom') !== !!cur.roll.mom) errs.push(`reel MOM label ${reel.classList.contains('is-mom')} but roll.mom ${cur.roll.mom}`);
    const al = reel.getAttribute('aria-label') || '';
    if (!al.includes(lab.name) || !al.includes(sq.label)) errs.push(`reel aria-label "${al}"`);
    const hint = T(q('#dr-hint'));
    const selW = wraps.find((w) => w.classList.contains('is-sel'));
    if (selW) {
      // a card is selected and waits for a slot: the hint names it, the open slots of its position glow
      const c = db.byId[selW.dataset.card];
      if (!hint.startsWith(`${c.name} (${c.pos} ${c.ovr})`)) errs.push(`hint "${hint}" with ${c.id} selected`);
      const hl = [...document.querySelectorAll('#dr-pitch .slot.is-hl')].map((e) => +e.dataset.slot);
      const want = cur.slots.map((id, i) => (id === null && f.slots[i].pos === c.pos ? i : -1)).filter((i) => i >= 0);
      if (!same(hl, want) || want.length < 2) errs.push(`highlighted slots ${hl} with ${c.id} selected, open ${c.pos} slots ${want}`);
      if (!q('#dr-acts .dr-pickbar')) errs.push('no "놓을 자리를 고르세요" bar with a card selected');
    } else if (!hint.startsWith(`${lab.short} ${sq.label}`)) errs.push(`hint "${hint}" for ${sq.id}`);
  } else {
    if (dom.length) errs.push(`no roll saved but cards on screen ${dom}`);
    if (!reel.classList.contains('is-idle') || reel.classList.contains('is-spinning')) errs.push(`reel should be idle: "${reel.className}"`);
    if (labTxt !== '연구실' || items('lab') !== 1) errs.push(`reel should show "?" without a roll, shows "${labTxt}"`);
    if (!q('#dr-spin')) errs.push('no spin button without a roll');
  }
  const filled = cur.slots.filter(Boolean).length;
  const rn = T(q('#dr-top .dr-round-n'));
  if (rn !== String(Math.min(7, filled + 1))) errs.push(`round ${rn} with ${filled} players placed`);
  return { errs, roll: cur.roll };
}""" % SAVE_KEY

JS_CUP = """() => {
  const T = (el) => (el ? el.textContent.replace(/\\s+/g, ' ').trim() : null);
  const vis = (el) => !!el && getComputedStyle(el).display !== 'none' && el.getClientRects().length > 0;
  const rows = [...document.querySelectorAll('.lb-table tbody tr')].map((tr) => ({
    cells: [...tr.cells].map(T), team: T(tr.querySelector('.lb-team > span:last-child')), vis: [...tr.cells].map(vis),
  }));
  const head = [...document.querySelectorAll('.lb-table thead th')].map((th) => ({ t: T(th), vis: vis(th) }));
  const results = [...document.querySelectorAll('.lb-results > li')].map((li) => ({
    no: T(li.querySelector('.lb-r-no')), a: T(li.querySelector('.lb-r-a')), b: T(li.querySelector('.lb-r-b')),
    sc: T(li.querySelector('.lb-r-sc')), mom: T(li.querySelector('.lb-r-mom b')), box: T(li.querySelector('.mom-box')),
  }));
  const scorers = [...document.querySelectorAll('.lb-scorers > li')].map((li) => ({
    rk: T(li.querySelector('.lb-s-rk')), names: [...li.querySelectorAll('.lb-s-nm > span')].map(T), g: T(li.querySelector('.lb-s-g')),
  }));
  const next = [...document.querySelectorAll('.lb-next > li')].map((li) => ({
    no: T(li.querySelector('.lb-n-no')), date: T(li.querySelector('.lb-n-date')), teams: [...li.querySelectorAll('.lb-n-vs > span')].map(T),
  }));
  const ko = [...document.querySelectorAll('.lb-ko > li')].map((li) => [...li.children].map(T));
  return {
    rows, head, results, scorers, next, ko,
    meta: T(document.querySelector('.lb-meta')), note: T(document.querySelector('.lb-note')),
    band: T(document.querySelector('.lb-band')),
  };
}"""

JS_OVERFLOW = """() => {
  const de = document.documentElement;
  const r = { doc: [de.scrollWidth, window.innerWidth], body: [document.body.scrollWidth, window.innerWidth] };
  const seen = new Set();
  r.dupIds = [];
  for (const e of document.querySelectorAll('[id]')) {
    if (seen.has(e.id) && !r.dupIds.includes(e.id)) r.dupIds.push(e.id);
    seen.add(e.id);
  }
  const v = document.querySelector('#view > .view');
  if (v) r.view = [v.scrollWidth, v.clientWidth];
  r.dialogs = [...document.querySelectorAll('dialog[open]')].map((d) => {
    const b = d.querySelector('.dlg-body');
    const rect = d.getBoundingClientRect();
    return { body: b ? [b.scrollWidth, b.clientWidth] : null, left: rect.left, right: rect.right };
  });
  return r;
}"""

# Elements that stick out past the right edge of `sel` (not clipped by an overflow container).
JS_OFFENDERS = """(sel) => {
  const root = document.querySelector(sel);
  if (!root) return [];
  const R = root.getBoundingClientRect();
  const out = [];
  for (const el of root.querySelectorAll('*')) {
    const r = el.getBoundingClientRect();
    if (!r.width || r.right <= R.right + 1) continue;
    let p = el.parentElement;
    let clipped = false;
    while (p && p !== root) {
      if (getComputedStyle(p).overflowX !== 'visible') { clipped = true; break; }
      p = p.parentElement;
    }
    if (clipped) continue;
    const cls = typeof el.className === 'string' && el.className.trim() ? '.' + el.className.trim().split(/\\s+/).join('.') : '';
    out.push(`${el.tagName.toLowerCase()}${el.id ? '#' + el.id : ''}${cls} right=${Math.round(r.right)} (edge ${Math.round(R.right)})`);
    if (out.length >= 6) break;
  }
  return out;
}"""

JS_LOGIC = """async ([what, arg]) => {
  const L = await import('/game/logic.js');
  const D = await import('/game/data.js');
  const s = JSON.parse(localStorage.getItem('%s') || 'null');
  if (what === 'share') return L.shareText(s.lastResult);
  if (what === 'owned') return L.ownedCount(s);
  if (what === 'odds') return Object.fromEntries(['base', 'charm', 'mom'].map((m) => [m, L.oddsTable(m).map((r) => [r.tier, r.pct])]));
  if (what === 'import') { const x = L.importCode(arg); return x ? { coins: x.coins, owned: L.ownedCount(x), rev: x.rev, sound: x.settings.sound, copies: x.copies } : null; }
  if (what === 'featured') return L.featured(new Date());
  if (what === 'featuredStatus') return L.featuredStatus(s, new Date());
  if (what === 'buyFeaturedAgain') { const c = JSON.parse(JSON.stringify(s)); const r = L.buyFeatured(c, arg, new Date()); return { r, coins: c.coins, copies: L.copiesOf(c, arg) }; }
  if (what === 'has') return L.has(s, arg);
  if (what === 'copies') return L.ownedIds(s).map((id) => [id, L.copiesOf(s, id)]);
  if (what === 'totalCopies') return L.totalCopies(s);
  if (what === 'metricsText') return L.metricsText(s, new Date());
  if (what === 'spinCost') return { each: L.SPIN_COST, next: L.spinCost(s) };
  if (what === 'items') return L.SHOP_ITEMS.map((it) => ({ id: it.id, name: it.name, price: it.price, pack: it.pack || 0, desc: it.desc }));
  if (what === 'cands') return L.bestXICandidates(s, arg).map((c) => ({ id: c.id, rating: c.rating, delta: c.delta, copies: c.copies }));
  if (what === 'bx') {
    const v = L.bestXIView(s);
    const g = L.bestXIGoals(s);
    const db = D.buildDB();
    const pos = { FW: 0, MF: 0, DF: 0, GK: 0 };
    for (const id of L.ownedIds(s)) pos[db.byId[id].pos] += 1;
    return {
      view: v && { formation: v.formation, name: D.FORMATIONS[v.formation].name, slots: v.slots, rating: v.stats.rating,
                   avg: Math.round(v.stats.avg), chem: v.stats.chem, chemBonus: v.stats.chemBonus },
      rating: g.rating, goals: g.goals, next: g.next, share: L.shareBestXIText(s),
      owned: L.ownedCount(s), total: L.totalCopies(s), pos,
    };
  }
  // DEC-0014: the achievements with their reward fields, the goal ids, the 칭호 and the formation previews; 거래소에
  // 팔기 (2026-12-19, in place of DEC-0014's 사본 교환, whose API must be gone): logic.tradeSellInfo of a card
  if (what === 'ach') return { rows: L.achievementList(s), goalIds: L.BEST_XI_GOAL_IDS, title: L.titleOf(s) };
  if (what === 'sell') return { info: L.tradeSellInfo(s, arg), xchApi: Object.keys(L).filter((k) => /exch/i.test(k)) };
  if (what === 'previews') {
    return Object.fromEntries(D.FORMATION_IDS.map((f) => {
      const p = L.bestXIFormationPreview(s, f);
      return [f, { ok: p.ok, slots: p.slots, rating: p.ok ? p.stats.rating : null, avg: p.ok ? Math.round(p.stats.avg) : null,
                   chem: p.ok ? p.stats.chem : null, chemBonus: p.ok ? p.stats.chemBonus : null, reason: p.reason, name: D.FORMATIONS[f].name }];
    }));
  }
  return null;
}""" % SAVE_KEY

# Math.random seeded (mulberry32 from data.js) for one click, so a spin / pack / cup goes through the real
# logic with a known rng; JS_UNSEED puts the browser's back.
JS_SEED = """async (seed) => {
  const D = await import('/game/data.js');
  if (!window.__e2eRandom) window.__e2eRandom = Math.random;
  Math.random = D.mulberry32(seed);
}"""
JS_UNSEED = "() => { if (window.__e2eRandom) { Math.random = window.__e2eRandom; window.__e2eRandom = null; } }"

# A seed whose spin (logic.spin on the saved draft, mulberry32(seed)) shows a 레전드 card - with a 스타 as well
# when one is found in the first 30,000 seeds - and that roll.
JS_FIND_SPIN = """async (key) => {
  const L = await import('/game/logic.js');
  const D = await import('/game/data.js');
  const db = D.buildDB();
  const base = JSON.parse(localStorage.getItem(key) || 'null');
  if (!base || !base.current || base.current.roll) return null;
  let first = null;
  for (let seed = 1; seed <= 400000; seed++) {
    const s = { ...base, inv: { ...base.inv }, current: { ...base.current, slots: base.current.slots.slice() } };
    const r = L.spin(s, {}, D.mulberry32(seed));
    if (!r) return null;
    const tiers = r.cards.map((id) => db.byId[id].tier);
    if (!tiers.includes('leg')) continue;
    if (tiers.includes('star')) return { seed, roll: r };
    if (!first) first = { seed, roll: r };
    if (seed > 30000) return first;
  }
  return first;
}"""

# A seed whose card pack (logic.drawPack(grade, mulberry32(seed))) holds a card already in the saved 도감
# and a 스타 or 레전드 card (a 레전드 when `leg`), and its cards in pack order.
JS_FIND_PACK = """async ([key, grade, leg]) => {
  const L = await import('/game/logic.js');
  const D = await import('/game/data.js');
  const db = D.buildDB();
  const s = JSON.parse(localStorage.getItem(key) || 'null');
  for (let seed = 1; seed <= 400000; seed++) {
    const ids = L.drawPack(grade, D.mulberry32(seed));
    const rare = ids.filter((id) => (leg ? ['leg'] : ['star', 'leg']).includes(db.byId[id].tier));
    if (rare.length && ids.some((id) => L.isOwned(s, id))) return { seed, ids, tiers: ids.map((id) => db.byId[id].tier) };
  }
  return null;
}"""

# The cup a seeded practice run gives (sim.cupPractice on the saved game, mulberry32(seed)): the 9 rows as
# [team a, team b, goals a, goals b] (DT named as the cup names it), the places and the 결과 복사 text.
JS_PREDICT_CUP = """async ([key, mode, at, replaced, seed]) => {
  const S = await import('/game/sim.js');
  const D = await import('/game/data.js');
  const s = JSON.parse(localStorage.getItem(key) || 'null');
  const bestXI = mode === 'dream' && at === -1;
  const r = S.cupPractice(s, { mode, at, replaced }, D.mulberry32(seed));
  if (!r) return null;
  const nm = (c) => (c === 'DT' ? (bestXI ? '베스트 XI' : '드림팀') : D.LAB[c].short);
  return {
    rows: r.cup.matches.map((m) => [nm(m.teams[0]), nm(m.teams[1]), m.goals[m.teams[0]], m.goals[m.teams[1]]]),
    places: r.cup.places.map(nm), place: r.cup.dreamPlace, replaced: r.cup.replaced,
    text: S.cupShareText(r.cup, { kind: 'practice', bestXI }),
  };
}"""

# The pick-impact preview (pillar P2) recomputed from the saved draft with logic.teamStats: for every card on
# offer that fits an open slot, the best slot (highest team rating, then chemistry, then the first in
# openSlotsFor's order) gives the chips "평균" (the rounded average: absolute on the first pick, else its change)
# and "케미" (the chemistry change), signed with U+2212; on the last pick the card wears "평점 N" (the final team
# rating). A card with no open slot has no chips and says "자리 없음".
JS_IMPACT = """async (key) => {
  const L = await import('/game/logic.js');
  const s = JSON.parse(localStorage.getItem(key) || 'null');
  const cur = s && s.current;
  if (!cur || !cur.roll) return { errs: ['no roll to check'] };
  const T = (e) => (e ? e.textContent.replace(/\\s+/g, ' ').trim() : '');
  const sg = (n) => (n > 0 ? `+${n}` : n < 0 ? `\\u2212${-n}` : '\\u00b10');
  const before = L.teamStats(cur.formation, cur.slots);
  const filled = cur.slots.filter(Boolean).length;
  const errs = [];
  let finals = 0;
  for (const w of document.querySelectorAll('#dr-cards .dr-cs[data-card]')) {
    const id = w.dataset.card;
    const chips = [...w.querySelectorAll('.dr-imp .dr-chip')].map((c) => [T(c.querySelector('span')), T(c.querySelector('b'))]);
    const badge = T(w.querySelector('.card-badge'));
    const open = L.openSlotsFor(s, id);
    if (!open.length) {
      if (chips.length || badge !== '자리 없음' || !w.querySelector('.card[disabled]')) errs.push(`${id}: no open slot, chips ${JSON.stringify(chips)} badge "${badge}"`);
      continue;
    }
    let best = null;
    for (const i of open) {
      const sl = cur.slots.slice();
      sl[i] = id;
      const st = L.teamStats(cur.formation, sl);
      if (!best || st.rating > best.rating || (st.rating === best.rating && st.chem > best.chem)) best = st;
    }
    const want = [['평균', filled === 0 ? String(best.avgRounded) : sg(best.avgRounded - before.avgRounded)], ['케미', sg(best.chem - before.chem)]];
    if (JSON.stringify(chips) !== JSON.stringify(want)) errs.push(`${id}: chips ${JSON.stringify(chips)}, want ${JSON.stringify(want)}`);
    if (filled === 6) {
      finals += 1;
      if (badge !== `평점 ${best.rating}` || !w.classList.contains('is-final')) errs.push(`${id}: last pick badge "${badge}", want "평점 ${best.rating}"`);
    } else if (badge) errs.push(`${id}: badge "${badge}" before the last pick`);
  }
  return { errs, filled, finals };
}"""

# What a pick is measured against (playtest H1, SPEC 3.13b), from data.js: the highest OVR among the saved
# roll's cards that fit an open slot, every roll card's OVR; and the 도감 copies of the roll's cards as the
# game holds them (logic.migrate of the stored save: a page loaded from a hand-written save has migrated it).
JS_PICK_INFO = """async (key) => {
  const D = await import('/game/data.js');
  const L = await import('/game/logic.js');
  const db = D.buildDB();
  const raw = JSON.parse(localStorage.getItem(key) || 'null');
  const s = L.migrate(raw);
  const cur = s && s.current;
  if (!cur || !cur.roll) return null;
  const f = D.FORMATIONS[cur.formation];
  const open = new Set(cur.slots.map((id, i) => (id ? null : f.slots[i].pos)).filter(Boolean));
  const fit = cur.roll.cards.map((id) => db.byId[id]).filter((c) => open.has(c.pos));
  const copies = s.copies || {};
  return {
    top: Math.max(...fit.map((c) => c.ovr)),
    ovr: Object.fromEntries(cur.roll.cards.map((id) => [id, db.byId[id].ovr])),
    copies: Object.fromEntries(cur.roll.cards.map((id) => [id, copies[id] || 0])),
  };
}"""

# The rare labels of the pack on screen: [card id, grade, label text or null, ring bursts now on screen].
JS_RARE = """async () => {
  const D = await import('/game/data.js');
  const db = D.buildDB();
  return [...document.querySelectorAll('#dr-cards .dr-cs[data-card]')].map((w) => {
    const t = w.querySelector('.dr-tier');
    const inBtn = !!(t && t.closest('button.card'));
    return [w.dataset.card, db.byId[w.dataset.card].tier, t ? t.textContent.trim() : null, w.querySelectorAll('.dr-burst').length, inBtn];
  });
}"""

# The reveal dialog of a card pack / 오늘의 스카우트: per card its id, grade, NEW badge, ×N sticker, note and
# rarity label, whether it is face up, and (reduced motion) whether any ring or label still animates.
JS_REVEAL = """() => {
  const d = [...document.querySelectorAll('dialog[open]')].pop();
  if (!d) return null;
  const T = (e) => (e ? e.textContent.replace(/\\s+/g, ' ').trim() : null);
  const shown = (e) => !!e && getComputedStyle(e).display !== 'none';
  return {
    done: !!d.querySelector('.mt-reveal.is-done'),
    sum: T(d.querySelector('.mt-reveal-sum')),
    title: T(d.querySelector('.dlg-head h2')),
    acts: [...d.querySelectorAll('.dlg-actions button')].map(T),
    cards: [...d.querySelectorAll('.mt-reveal-slot')].map((s) => ({
      id: s.querySelector('.card') && s.querySelector('.card').dataset.id, tier: s.dataset.tier,
      isNew: !!s.querySelector('.card-badge--new'), copies: T(s.querySelector('.mt-reveal-card > .mt-copies')),
      note: T(s.querySelector('.mt-reveal-note')), burst: T(s.querySelector('.mt-reveal-burst')),
      rings: [...s.querySelectorAll('.mt-reveal-ring, .mt-reveal-glow')].filter(shown).length,
      moving: [...s.querySelectorAll('.mt-reveal-ring, .mt-reveal-glow, .mt-reveal-burst')].some((e) => shown(e) && e.getAnimations().some((a) => a.playState === 'running')),
      up: !!s.querySelector('.flip.is-revealed') || !!s.querySelector('.card.is-revealed'),
    })),
  };
}"""

# The 카드 팩 확률 dialog as shown, and what it must show (logic.packOdds of the selected grade: tiers 레전드 ->
# 루키 that come out of the pack, "12.3%" / "<0.1%" / "–" per column, the pack's name / price / description).
JS_PACK_ODDS_VIEW = """() => {
  const d = [...document.querySelectorAll('dialog[open]')].pop();
  if (!d || !d.querySelector('.mt-pkodds')) return null;
  const T = (e) => (e ? e.textContent.replace(/\\s+/g, ' ').trim() : '');
  const on = d.querySelector('input[name="pack-odds"]:checked');
  return {
    grade: on ? Number(on.value) : 0,
    segs: [...d.querySelectorAll('input[name="pack-odds"]')].map((i) => T(i.closest('label'))),
    head: [...d.querySelectorAll('.mt-pkodds-t thead th')].map(T),
    rows: [...d.querySelectorAll('.mt-pkodds-t tbody tr')].map((tr) => ({ tier: T(tr.querySelector('.tier-badge')),
      cells: [...tr.querySelectorAll('td')].map((td) => T(td.querySelector('.mt-pkodds-p'))) })),
    desc: T(d.querySelector('.mt-pkodds-desc')),
  };
}"""
JS_PACK_ODDS_WANT = """async (g) => {
  const L = await import('/game/logic.js');
  const D = await import('/game/data.js');
  const o = L.packOdds(g);
  const f = (p) => { const v = p * 100; return v > 0 ? (v < 0.05 ? '<0.1%' : `${v.toFixed(1)}%`) : '–'; };
  const G = Object.fromEntries(o.guaranteed.map((r) => [r.tier, r.p]));
  const O = Object.fromEntries(o.others.map((r) => [r.tier, r.p]));
  const it = L.SHOP_ITEMS.find((x) => x.pack === g);
  return {
    rows: D.TIERS.slice().reverse().filter((t) => G[t.id] > 0 || O[t.id] > 0).map((t) => ({ tier: t.name, cells: [f(G[t.id]), f(O[t.id])] })),
    p: D.TIERS.map((t) => [G[t.id], O[t.id]]),
    name: it.name, price: it.price, desc: it.desc,
  };
}"""

# One more copy of a card in the saved 도감 (logic.addCopy on the migrated save), written back.
JS_ADD_COPY = """async ([key, id]) => {
  const L = await import('/game/logic.js');
  const s = L.migrate(JSON.parse(localStorage.getItem(key) || 'null'));
  const r = L.addCopy(s, id);
  localStorage.setItem(key, JSON.stringify(s));
  return r;
}"""

# A 3-2-1 one pick from the end, written to the save (the rest kept): the strongest card of each position
# in its slot (from data.js), the FW slot open, a pack of the strongest FW's squad offering him; and as the
# 베스트 XI the weakest team of 3-2-1 (its cards put into the 도감). Returns both ratings (logic.teamStats).
JS_PREP_BX_RESULT = """async (key) => {
  const L = await import('/game/logic.js');
  const D = await import('/game/data.js');
  const db = D.buildDB();
  const s = L.migrate(JSON.parse(localStorage.getItem(key) || 'null')) || L.newSave();
  const f = D.FORMATIONS['321'];
  const byOvr = db.cards.slice().sort((a, b) => (b.ovr - a.ovr) || (a.id < b.id ? -1 : 1));
  const top = (pos) => byOvr.find((c) => c.pos === pos).id;
  const low = (pos) => byOvr.slice().reverse().find((c) => c.pos === pos).id;
  const weak = f.slots.map((x) => low(x.pos));
  for (const id of weak) L.addCopy(s, id);
  s.bestXI = { formation: '321', slots: weak, at: 1 };
  L.startDraft(s, '321', new Date());
  const strong = f.slots.map((x) => top(x.pos));
  s.current.slots = strong.slice();
  s.current.slots[0] = null;
  const sq = db.squadById[db.byId[strong[0]].squad];
  s.current.roll = { squad: sq.id, cards: [strong[0], ...sq.cardIds.filter((x) => x !== strong[0]).slice(0, 3)], mom: false };
  s.current.spins = 6;
  localStorage.setItem(key, JSON.stringify(s));
  return { from: L.teamStats('321', weak).rating, to: L.teamStats('321', strong).rating, fw: strong[0], strong };
}"""

# layout from offset* (a hovered option is lifted 2 px by a transform; that is not layout)
JS_PICKER = """() => [...document.querySelectorAll('dialog[open] .dr-fopt')].map((b) => {
  const r = b.getBoundingClientRect();
  const T = (sel) => (b.querySelector(sel)?.textContent || '').replace(/\\s+/g, ' ').trim();
  return { id: b.id, name: T('.dr-fopt-name'), sub: T('.dr-fopt-sub'), pressed: b.getAttribute('aria-pressed'),
           top: b.offsetTop, left: b.offsetLeft, w: b.offsetWidth, h: b.offsetHeight,
           vis: r.left >= -0.5 && r.right <= innerWidth + 0.5 && b.querySelectorAll('.pitch .slot').length === 7 };
})"""
PICKER_SUB = {"321": "FW 1 · MF 2 · DF 3", "312": "FW 2 · MF 1 · DF 3", "231": "FW 1 · MF 3 · DF 2", "222": "FW 2 · MF 2 · DF 2"}

# the draft screen is at rest: no reel spinning, no card flying or fading, a next step on offer
JS_AT_REST = """() => !document.querySelector('[data-act="skip"]') && !document.querySelector('#dr-reel.is-spinning')
  && !document.querySelector('.dr-cs.is-flying, .dr-cs.is-out')
  && !!(document.querySelector('#dr-spin:not([disabled])') || document.querySelector('#dr-reroll')
        || document.querySelector('.dr-pickbar') || document.querySelector('#dr-again') || document.querySelector('#btn-start'))"""

# a fresh save with plenty of coins, reroll tickets and MOM tickets (for the fuzz pass)
JS_RICH_SAVE = """async (key) => {
  const L = await import('/game/logic.js');
  const s = L.newSave();
  s.coins = 99999;
  s.inv = { reroll: 400, charm: 0, mom: 200 };
  localStorage.setItem(key, JSON.stringify(s));
}"""

JS_TIER_COUNTS = """async () => {
  const D = await import('/game/data.js');
  const db = D.buildDB();
  const n = {};
  for (const c of db.cards) n[c.tier] = (n[c.tier] || 0) + 1;
  return [n, db.total];
}"""

# What the odds table is made of (SPEC 3.6 / 3.17): the grades in order with their draw weights (TIER_WEIGHT,
# tuned in data.js) and every squad's strength and cards (grade, MOM flag).
JS_ODDS_DB = """async () => {
  const D = await import('/game/data.js');
  const db = D.buildDB();
  return {
    tiers: D.TIERS.map((t) => [t.id, t.name, D.TIER_WEIGHT[t.id]]),
    squads: db.squads.map((s) => ({ id: s.id, strength: s.strength, mom: !!s.mom,
      cards: s.cardIds.map((id) => [db.byId[id].tier, !!db.byId[id].mom]) })),
  };
}"""

# The cup view (9경기 시뮬레이션) as shown: the 9 result rows (teams, score, PK / 실제 결과 note, MOM,
# winner, the number of scorer minutes per side), the 리그 순위 table, the final places, the banner.
JS_CUP_VIEW = """() => {
  const T = (el) => (el ? el.textContent.replace(/\\s+/g, ' ').trim() : null);
  const mins = (el) => (el ? el.querySelectorAll('.cup-g i').length : 0);
  const rows = [...document.querySelectorAll('.cup-rows .cup-r')].map((li) => ({
    i: +li.dataset.i, no: T(li.querySelector('.cup-r-no')), ko: li.classList.contains('cup-r--ko'),
    real: li.classList.contains('is-real'), done: li.classList.contains('is-done'), live: li.classList.contains('is-live'),
    a: T(li.querySelector('.cup-r-a .cup-tm-n')), b: T(li.querySelector('.cup-r-b .cup-tm-n')),
    ga: T(li.querySelector('.cup-r-ga')), gb: T(li.querySelector('.cup-r-gb')),
    pk: T(li.querySelector('.cup-r-pk:not(.cup-r-real)')), realTag: T(li.querySelector('.cup-r-real')),
    mom: T(li.querySelector('.cup-r-mom b')), win: T(li.querySelector('.cup-r-t.is-win .cup-tm-n')),
    sa: mins(li.querySelector('.cup-r-sa')), sb: mins(li.querySelector('.cup-r-sb')),
  }));
  const table = [...document.querySelectorAll('#cup-table tbody tr')].map((tr) => ({ team: T(tr.querySelector('.cup-tm-n')), cells: [...tr.cells].map(T) }));
  const places = [...document.querySelectorAll('.cup-places > li')].map((li) => [T(li.querySelector('.cup-pl-n')), T(li.querySelector('.cup-tm-n')), T(li.querySelector('.cup-pl-w'))]);
  const sk = document.querySelector('#cup-skip');
  return {
    rows, table, places,
    banner: T(document.querySelector('.cup-ban-t')), prize: T(document.querySelector('.cup-prize')),
    chips: [...document.querySelectorAll('.cup-chip')].map(T),
    skip: sk ? sk.getBoundingClientRect().height : 0, live: !!document.querySelector('.cup-live'),
    title: T(document.querySelector('.view-head h1')), en: T(document.querySelector('.view-head .en')),
  };
}"""

# The cup of a finished team as sim.js computes it from what is saved: the lab sim.defaultReplaced
# picks, the stored official cup, and that cup replayed from its seed (rows: teams + score).
JS_SIM = """async ([key, at]) => {
  const S = await import('/game/sim.js');
  const L = await import('/game/logic.js');
  const s = JSON.parse(localStorage.getItem(key) || 'null');
  const h = s && s.history.find((x) => x.at === at);
  if (!h) return null;
  const out = { def: S.defaultReplaced(h.ids), cup: h.cup || null };
  if (h.cup) {
    const { chemBonus } = L.teamStats(h.formation, h.ids);
    const r = S.simulateCup({ mode: 'dream', dream: h.ids, replaced: h.cup.replaced, seed: h.cup.seed, chemBonus });
    const nm = (c) => (c === 'DT' ? '드림팀' : r.teams[c].short);
    out.place = r.dreamPlace;
    out.rows = r.matches.map((m) => [nm(m.teams[0]), nm(m.teams[1]), m.goals[m.teams[0]], m.goals[m.teams[1]]]);
    out.places = r.places.map(nm);
    // 결과 복사 of that cup: as the official run, and as a replay of the stored record
    out.textOfficial = S.cupShareText(r, { kind: 'official' });
    out.textReplay = S.cupShareText(r, { kind: 'replay', record: h.cup });
  }
  return out;
}"""

# The cup setup's schedule (조별예선 일정): number, teams, the real score (rest mode) and the 실제 tag.
JS_CUP_SCHED = """() => {
  const T = (el) => (el ? el.textContent.replace(/\\s+/g, '').trim() : null);
  return [...document.querySelectorAll('.cup-sd > li')].map((li) => ({
    no: T(li.querySelector('.cup-sd-no')), a: T(li.querySelector('.cup-sd-a .cup-tm-n')), b: T(li.querySelector('.cup-sd-b .cup-tm-n')),
    sc: T(li.querySelector('.cup-sd-sc')), real: li.classList.contains('is-real'),
  }));
}"""

# SPEC 3.6 (the user's rule from 2026-12-17): the same card may be used several times in one team.
# A card on offer in the pack (#dr-cards, enabled) that already stands on the pitch (#dr-pitch): the chance
# to place the same card again. Pack and pitch cards both carry data-id, so every selector is scoped.
JS_REPEAT_OFFER = """() => {
  const onPitch = new Set([...document.querySelectorAll('#dr-pitch .slot.is-filled .mini')].map((m) => m.dataset.id));
  const c = [...document.querySelectorAll('#dr-cards .dr-cs[data-card] .card:not([disabled])')].find((el) => onPitch.has(el.dataset.id));
  return c ? c.dataset.id : null;
}"""

# The chance forced through the save: the showing pack becomes 4 cards of the squad of a placed card whose
# position still has an open slot, that card first (a valid pack: 4 different cards of one squad, one
# fits). After a reload the draft shows it like a spin would. Returns the card id, or null when no placed
# card has an open slot of its position.
JS_FORCE_REPEAT = """async (key) => {
  const D = await import('/game/data.js');
  const db = D.buildDB();
  const s = JSON.parse(localStorage.getItem(key) || 'null');
  const cur = s && s.current;
  if (!cur || !cur.roll) return null;
  const f = D.FORMATIONS[cur.formation];
  const open = new Set(cur.slots.map((id, i) => (id ? null : f.slots[i].pos)).filter(Boolean));
  const id = cur.slots.find((x) => x && open.has(db.byId[x].pos));
  if (!id) return null;
  const sq = db.byId[id].squad;
  cur.roll = { squad: sq, cards: [id, ...db.squadById[sq].cardIds.filter((x) => x !== id).slice(0, 3)], mom: false };
  localStorage.setItem(key, JSON.stringify(s));
  return id;
}"""

# A 3-1-2 one pick from the end, written to the save (the rest of the save kept): 천서준 01 (FW) in slot 0, the
# other FW slot open, and a KH01 pack that offers him again (4 different cards of one squad, he fits).
JS_LAST_PICK_REPEAT = """async (key) => {
  const L = await import('/game/logic.js');
  const s = L.migrate(JSON.parse(localStorage.getItem(key) || 'null')) || L.newSave();
  L.startDraft(s, '312');
  s.current.slots = ['KH01-0', null, 'KL01-6', 'KL01-4', 'SY02-1', 'SY02-5', 'KL01-2'];
  s.current.roll = { squad: 'KH01', cards: ['KH01-1', 'KH01-0', 'KH01-2', 'KH01-3'], mom: false };
  s.current.spins = 6;
  localStorage.setItem(key, JSON.stringify(s));
}"""

# The 도감 grid on screen (SPEC 3.12, 2026-12-18): per cell its card id, owned or not, the card's aria-label,
# the caption under it (.mt-alb-own; 'many' if a cell had more than one), whether the caption is hidden from
# screen readers (the label says the same), any ×N corner sticker, and the tops of the cell and its caption.
JS_ALBUM_CELLS = """() => [...document.querySelectorAll('#mt-alb-grid .mt-alb-cell')].map((c) => {
  const b = c.querySelector('[data-id]');
  const o = c.querySelectorAll('.mt-alb-own');
  const r = o.length ? o[0].getBoundingClientRect() : null;
  return { id: b.dataset.id, owned: !b.classList.contains('card--unowned'), label: b.getAttribute('aria-label') || '',
           own: o.length === 1 ? o[0].textContent.replace(/\\s+/g, ' ').trim() : (o.length ? 'many' : null),
           hidden: o.length === 1 && o[0].getAttribute('aria-hidden') === 'true', sticker: !!c.querySelector('.mt-copies'),
           top: Math.round(c.getBoundingClientRect().top), capTop: r ? r.top : null, capH: r ? r.height : 0,
           oneLine: o.length === 1 && o[0].scrollWidth <= o[0].clientWidth + 1 };
})"""
JS_RAW_SAVE = "(k) => localStorage.getItem(k)"
JS_TOAST = "(t) => [...document.querySelectorAll('.toast')].some((e) => e.textContent.includes(t))"
CUP_VIEW_PLACE = {1: "우승", 2: "준우승", 3: "3위", 4: "4위"}  # the cup view's final places (cup.js)

# ----- 정점 재조정 (DEC-0014) -----

# Saves for the DEC-0014 pass, built with logic.js and written to localStorage (nothing typed in: every card, OVR,
# grade and reward comes from data.js / logic.js). The 베스트 XI = per position the card with the highest OVR at ★ENH_MAX
# (ties: card order) in the formation whose all-★ENH_MAX lineup rates highest (ties: FORMATION_IDS order).
#   'mid'  every card in the 도감 once except a 루키 (the highest-OVR one: the unowned card of 거래소에 팔기) and the two
#          레전드 cards that are not in the 베스트 XI (the first is the 카드 선택권 target); the next 루키 (sellT, never in
#          the 베스트 XI) at ★2 with 3 copies (거래소에 팔기: its 강화 카드 and 2 일반 사본); the 베스트 XI cards one copy
#          each (their last copies cannot be sold); stars added one at a time (the card with the fewest first, slot
#          order) until the 베스트 XI reaches bx105's target; bx85 / bx90 claimed; coins = the MOM 티켓 price + 500.
#          (DEC-0014's 사본 교환, which needed spare copies here, was removed by the user's decision of 2026-12-19.)
#   'peak' the stored save with every 베스트 XI card at ★ENH_MAX (the formation's peak)
#   'nomf' the stored save without its midfielders in the 도감 (an odd save: the 베스트 XI keeps its own)
JS_PEAK_SEED = """async ([key, stage]) => {
  const L = await import('/game/logic.js');
  const D = await import('/game/data.js');
  const db = D.buildDB();
  const now = new Date();
  const MAX = L.ENH_MAX;
  const order = (a, b) => db.cards.indexOf(a) - db.cards.indexOf(b);
  const top = {};
  for (const c of db.cards) { const v = c.ovr + MAX * L.enhGain(c.id); if (!top[c.pos] || v > top[c.pos].v) top[c.pos] = { id: c.id, v }; }
  const lineupOf = (f) => D.FORMATIONS[f].slots.map((sl) => top[sl.pos].id);
  let F = null, peak = -1;
  for (const f of D.FORMATION_IDS) {
    const t = L.newSave(now);
    for (const id of new Set(lineupOf(f))) { L.addCopy(t, id); t.enh[id] = MAX; }
    t.bestXI = { formation: f, slots: lineupOf(f), at: 1 };
    const r = L.bestXIView(t).stats.rating;
    if (r > peak) { peak = r; F = f; }
  }
  const slots = lineupOf(F);
  const mine = [...new Set(slots)];
  const rooks = db.cards.filter((c) => c.tier === 'rook' && !mine.includes(c.id)).sort((a, b) => (b.ovr - a.ovr) || order(a, b));
  const legT = db.cards.filter((c) => c.tier === 'leg' && !mine.includes(c.id)).map((c) => c.id);
  const info = { F, peak, slots, rookT: rooks[0].id, sellT: rooks[1].id, legT, momPrice: L.SHOP_ITEMS.find((x) => x.id === 'mom').price };
  if (legT.length < 2 || rooks.length < 2) return { err: 'need 2 레전드 and 2 루키 cards outside the 베스트 XI', info };
  let s;
  if (stage === 'mid') {
    s = L.newSave(now);
    for (const c of db.cards) if (c.id !== info.rookT && !legT.includes(c.id)) L.addCopy(s, c.id);
    s.newIds = [];
    s.copies[info.sellT] = 3;
    s.enh[info.sellT] = 2;
    s.bestXI = { formation: F, slots: slots.slice(), at: now.getTime() - 3600e3 };
    const want = L.achievementList(s).find((a) => a.id === 'bx105').target;
    for (let guard = 0; L.bestXIView(s).stats.rating < want && guard < 100; guard++) {
      const id = mine.reduce((b, x) => ((s.enh[x] || 0) < (s.enh[b] || 0) ? x : b), mine[0]);
      s.enh[id] = (s.enh[id] || 0) + 1;
    }
    for (const id of ['bx85', 'bx90']) L.claimAchievement(s, id);
    s.coins = info.momPrice + 500;
  } else {
    s = L.migrate(JSON.parse(localStorage.getItem(key) || 'null'));
    if (!s) return { err: 'no stored save', info };
    if (stage === 'peak') for (const id of mine) s.enh[id] = MAX;
    if (stage === 'nomf') {
      const mfs = (f) => D.FORMATIONS[f].slots.filter((sl) => sl.pos === 'MF').length;
      const fmin = D.FORMATION_IDS.reduce((b, f) => (mfs(f) < mfs(b) ? f : b));
      s.bestXI = { formation: fmin, slots: lineupOf(fmin), at: s.bestXI ? s.bestXI.at : now.getTime() };
      for (const c of db.cards) {
        if (c.pos !== 'MF' || !L.isOwned(s, c.id)) continue;
        const bit = 1 << Number(c.id.split('-')[1]);
        s.owned[c.squad] &= ~bit;
        if (!s.owned[c.squad]) delete s.owned[c.squad];
        delete s.copies[c.id];
        delete s.enh[c.id];
      }
      s.newIds = s.newIds.filter((id) => db.byId[id].pos !== 'MF');
    }
  }
  const m = L.migrate(JSON.parse(JSON.stringify(s)));
  localStorage.setItem(key, JSON.stringify(m));
  info.rating = L.bestXIView(m).stats.rating;
  info.enh = m.enh;
  return info;
}"""

# name / label / OVR / grade (tier id and name) / position of every card, in card order (data.js)
JS_CARD_INFO = """async () => {
  const D = await import('/game/data.js');
  const db = D.buildDB();
  const tn = Object.fromEntries(D.TIERS.map((t) => [t.id, t.name]));
  return db.cards.map((c) => ({ id: c.id, name: c.name, label: c.label, ovr: c.ovr, tier: c.tier, tierName: tn[c.tier], pos: c.pos }));
}"""

# The DEC-0014 parts on screen (the 베스트 XI band's 칭호 / formation line / goals and ladder, the formation dialog, the
# card detail's 카드 선택권 panel and - since 2026-12-19, in place of the 사본 교환 - its 거래소에 팔기 section, the shop's
# MOM odds link, the 칭호 badges, the 베스트 XI tile): no text under 13 px, no control under 44 px and, under reduced
# motion, no running animation there (cards, pitches and screen-reader text left out: their own rules are checked
# elsewhere).
JS_PEAK_SCREEN = """(reduced) => {
  const out = { small: [], tiny: [], moving: [] };
  const scopes = [...document.querySelectorAll('.mt-bx-top, .mt-bx-line, .mt-bx-goal, dialog[open] .mt-bxf, dialog[open] .mt-sell,'
    + ' dialog[open] .mt-pick, dialog[open] .mt-cd-new, .mt-item-odds, .title-badge, #tile-bestxi, .mt-mis.has-items')];
  const skip = '.card, .pitch, .mini, .sr-only, .mt-sr, svg';
  const done = new Set();
  for (const sc of scopes) {
    for (const el of [sc, ...sc.querySelectorAll('*')]) {
      if (done.has(el)) continue;
      done.add(el);
      if (el.closest(skip)) continue;
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden') continue;
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height) continue;
      const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
      if (own && parseFloat(cs.fontSize) < 13) out.small.push((el.className || el.tagName) + ' ' + cs.fontSize + ' "' + el.textContent.trim().slice(0, 30) + '"');
      if (el.matches('button, select, input:not([type=checkbox]):not([type=radio])') && r.height < 43.5) {
        out.tiny.push((el.id || el.className || el.tagName) + ' ' + Math.round(r.width) + 'x' + Math.round(r.height));
      }
    }
  }
  for (const a of document.getAnimations()) {
    if (a.playState !== 'running' || (typeof CSSTransition !== 'undefined' && a instanceof CSSTransition)) continue;
    const t = a.effect && a.effect.target;
    if (!t || !scopes.some((s) => s.contains(t))) continue;
    if (reduced) out.moving.push((a.animationName || 'animation') + ' on ' + (t.className || t.tagName));
  }
  return out;
}"""

# The 베스트 XI band's goal ladder: [{ cls, t, sr }] per goal, in order.
JS_LADDER = """() => [...document.querySelectorAll('.mt-bx .mt-bxl .mt-bxl-i')].map((li) => ({
  cls: ['is-got', 'is-ready', 'is-next', 'is-locked'].filter((c) => li.classList.contains(c)),
  t: (li.querySelector('.mt-bxl-t') || {}).textContent || '',
  sr: ((li.querySelector('.mt-sr') || {}).textContent || '').replace(/\\s+/g, ' ').trim(),
}))"""

# The 베스트 XI formation dialog: the options and the preview pitch.
JS_BXF = """() => ({
  opts: [...document.querySelectorAll('dialog[open] [data-bxf]')].map((b) => ({
    id: b.dataset.bxf, pressed: b.getAttribute('aria-pressed'), cur: b.classList.contains('is-cur'), no: b.classList.contains('is-no'),
    r: ((b.querySelector('.mt-bxf-r') || {}).textContent || '').replace(/\\s+/g, ' ').trim(),
    b: parseInt(((b.querySelector('.mt-bxf-r b') || {}).textContent || ''), 10),
  })),
  slots: [...document.querySelectorAll('dialog[open] #bxf-prev .pitch [data-slot]')].map((e) => (e.querySelector('.mini') || {}).dataset?.id || null),
  to: parseInt(((document.querySelector('dialog[open] #bxf-prev .mt-bxf-to') || {}).textContent || ''), 10),
  why: ((document.querySelector('dialog[open] #bxf-why') || {}).textContent || '').replace(/\\s+/g, ' ').trim(),
  head: ((document.querySelector('dialog[open] #bxf-prev .mt-bxf-h') || {}).textContent || '').replace(/\\s+/g, ' ').trim(),
  go: (() => { const g = document.querySelector('dialog[open] #bxf-go'); return g ? { disabled: g.disabled, text: g.textContent.trim() } : null; })(),
})"""


def theme_script(theme):
    return (
        "(() => { const set = () => { if (document.documentElement) document.documentElement.setAttribute('data-theme', '%s'); };"
        " set(); document.addEventListener('readystatechange', set); })();" % theme
    )


def norm(s):
    return re.sub(r"\s+", " ", (s or "").replace("−", "-")).strip()


def num(s):
    m = re.search(r"-?\d[\d,]*", s or "")
    return int(m.group(0).replace(",", "")) if m else None


def reward_sum(rows):
    """What achievement rows of logic give together (DEC-0014): coins (`reward`), MOM 티켓 / 카드 선택권
    (`rewardItems`) and the 칭호 (`rewardTitle`, each once)."""
    out = {"coins": 0, "mom": 0, "pick": 0, "titles": []}
    for r in rows:
        out["coins"] += r["reward"]
        out["mom"] += r["rewardItems"]["mom"]
        out["pick"] += r["rewardItems"]["pick"]
        if r["rewardTitle"] and r["rewardTitle"] not in out["titles"]:
            out["titles"].append(r["rewardTitle"])
    return out


def reward_words(r, plus=True, titles=True):
    """Those rewards in the words of logic's rewardText ("+300 코인 · MOM 티켓 2장 · 카드 선택권 3장 · 칭호 정점의 감독")."""
    parts = ([f"{'+' if plus else ''}{r['coins']:,} 코인"] if r["coins"] else []) + ([f"MOM 티켓 {r['mom']}장"] if r["mom"] else []) \
        + ([f"카드 선택권 {r['pick']}장"] if r["pick"] else []) + ([f"칭호 {t}" for t in r["titles"]] if titles else [])
    return " · ".join(parts)


def person_of(card_id):
    """'KH01-0' -> 'KH0' (lab code + member idx): the same person in every edition."""
    squad, idx = card_id.rsplit("-", 1)
    return squad[:2] + idx


def shown_chance(weights, k):
    """SPEC 3.6 (2026-12-18): k cards drawn one by one without replacement, each draw taking a remaining
    card with chance weight / (sum of the remaining weights). The exact chance that each card is among the
    k, by a dynamic programme over the drawn sets (independent of logic.js)."""
    n = len(weights)
    total = sum(weights)
    layer = {0: 1.0}
    for _ in range(min(k, n)):
        nxt = {}
        for mask, pr in layer.items():
            rest = total - sum(w for i, w in enumerate(weights) if mask >> i & 1)
            for j in range(n):
                if not mask >> j & 1:
                    nxt[mask | 1 << j] = nxt.get(mask | 1 << j, 0.0) + pr * weights[j] / rest
        layer = nxt
    return [sum(pr for mask, pr in layer.items() if mask >> i & 1) for i in range(n)]


def odds_from_db(data, mode):
    """Per-card grade shares (%) of a spin in `mode` (SPEC 3.17) from JS_ODDS_DB: squad weights (uniform,
    charm exp((strength - 78) / 2), or the 4 MOM squads with their MOM card always shown) x each card's
    chance to be among the 4 shown, / 4."""
    weight = {t: w for t, _name, w in data["tiers"]}
    squads = [s for s in data["squads"] if s["mom"]] if mode == "mom" else data["squads"]
    sw = [math.exp((s["strength"] - 78) / 2) if mode == "charm" else 1.0 for s in squads]
    acc = {t: 0.0 for t, _name, _w in data["tiers"]}
    for s, w in zip(squads, sw):
        tiers = [c[0] for c in s["cards"]]
        if mode == "mom":
            m = next(i for i, c in enumerate(s["cards"]) if c[1])
            rest = [i for i in range(len(tiers)) if i != m]
            pi = dict(zip(rest, shown_chance([weight[tiers[i]] for i in rest], 3)))
            pi[m] = 1.0
        else:
            pi = dict(enumerate(shown_chance([weight[t] for t in tiers], 4)))
        for i, t in enumerate(tiers):
            acc[t] += w / sum(sw) * pi[i] / 4
    return {t: 100 * x for t, x in acc.items()}


class Fail(AssertionError):
    pass


def check(cond, msg):
    if not cond:
        raise Fail(msg)


# ---------------------------------------------------------------------------------------------
# one browser context = one pass
# ---------------------------------------------------------------------------------------------


class Run:
    def __init__(self, browser, url, w, h, theme, reduced, name, slow=0):
        self.url = url
        self.w = w
        self.h = h
        self.theme = theme
        self.reduced = reduced
        self.name = name
        self.errors = []
        self.warnings = []
        self.shots = []
        self.notes = []
        # playtest data H1 (SPEC 3.13b) counted here, independently of logic.js: picks made through the UI
        # and those of a card below the highest OVR on offer that fitted an open slot
        self.picks = 0
        self.non_top = 0
        self.ctx = browser.new_context(
            viewport={"width": w, "height": h},
            reduced_motion="reduce" if reduced else "no-preference",
            color_scheme="dark" if theme == "dark" else "light",
        )
        if theme in ("light", "dark"):
            self.ctx.add_init_script(theme_script(theme))
        self.page = self.ctx.new_page()
        self.page.set_default_timeout(15000)
        p = self.page
        p.on("console", self._on_console)
        p.on("pageerror", lambda e: self._err(f"pageerror: {e}"))
        p.on("dialog", self._on_native_dialog)
        p.on("popup", lambda _p: self._err("a popup window was opened"))
        p.on("download", lambda _d: self._err("a download was started"))
        self.slow = slow

    # ----- error capture -----

    def _err(self, text):
        self.errors.append(text)
        print(f"    [{self.name}] ERROR {text}")

    def _on_console(self, m):
        if m.type != "error":
            return
        loc = (m.location or {}).get("url", "") or ""
        if any(h in loc for h in FONT_HOSTS) or any(h in m.text for h in FONT_HOSTS):
            self.warnings.append(f"font host unreachable: {m.text}")
            print(f"    [{self.name}] WARN {m.text}")
            return
        self._err(f"console.error: {m.text} {loc}")

    def _on_native_dialog(self, d):
        self._err(f"native {d.type}() dialog: {d.message}")
        try:
            d.dismiss()
        except Exception:
            pass

    # ----- helpers -----

    def save(self):
        return self.page.evaluate(JS_SAVE)

    def logic(self, what, arg=None):
        return self.page.evaluate(JS_LOGIC, [what, arg])

    def coins(self):
        return num(self.page.locator("#hdr-coins-n").inner_text())

    def spin_cost(self):
        """logic.SPIN_COST (SPEC 3.6, the user's rule of 2026-12-18): the coins one spin of the reel costs. Read
        from the game, never typed in; logic.spinCost of the saved game must agree with it."""
        r = self.logic("spinCost")
        cost = r["each"]
        check(isinstance(cost, int) and cost > 0 and r["next"]["cost"] == cost, f"logic.SPIN_COST / spinCost: {r}")
        s = self.save()  # None before the first commit of a fresh page
        if s is not None:
            check(r["next"]["free"] == (s["coins"] < cost), f"spinCost(save).free {r['next']} with {s['coins']} coins")
        return cost

    def spin_ui_ok(self, label):
        """The idle spin button and the MOM button show what the next spin costs (logic.spinCost): '스핀 · [coin]
        SPIN_COST' while the player can pay, else '무료 스핀' with the line under it (#dr-free, the button's
        description) saying why - never a dead end. The reroll button shows no coin price."""
        p = self.page
        cost = self.spin_cost()
        coins = self.save()["coins"]
        free = coins < cost
        btn = p.locator("#dr-spin")
        check(btn.count() == 1 and btn.is_enabled(), f"{label}: an enabled spin button")
        t = norm(btn.locator(".dr-spin-t").inner_text())
        price = btn.locator(".dr-cost .coin-n")
        note = p.locator("#dr-free")
        if free:
            check(t == "무료 스핀" and price.count() == 0, f"{label}: {coins} coins (< {cost}): spin button {norm(btn.inner_text())!r}")
            check(note.count() == 1 and note.is_visible() and norm(note.inner_text()) == f"코인이 {cost} 미만이라 이번 스핀은 무료예요"
                  and btn.get_attribute("aria-describedby") == "dr-free", f"{label}: the free-spin line ({note.count()})")
        else:
            check(t == "스핀" and price.count() == 1 and num(price.inner_text()) == cost, f"{label}: {coins} coins: spin button {norm(btn.inner_text())!r}, price {cost}")
            check(note.count() == 0 and btn.get_attribute("aria-describedby") is None, f"{label}: no free-spin line while the player can pay")
        mom = p.locator("#dr-mom")
        if mom.count():
            mc = mom.locator(".dr-mom-c")
            ok = mc.count() == 1 and (norm(mc.inner_text()) == "무료" if free else num(mc.locator(".coin-n").inner_text()) == cost)
            check(ok, f"{label}: MOM button price {norm(mom.inner_text())!r} ({coins} coins)")
        check(p.locator("#dr-reroll .coin").count() == 0, f"{label}: a reroll shows no coin price")
        return free

    def spun(self, before, label):
        """After one spin of the reel from `before` (the save just before it; SPEC 3.6): a spin costs SPIN_COST, a
        MOM-ticket spin too, unless the player had fewer coins (then it is free). The saved coins and the header
        dropped by the price at once, current.spinSpent grew by it and current.spins by one."""
        cost = self.spin_cost()
        paid = cost if before["coins"] >= cost else 0
        s = self.save()
        b, cur = before["current"], s["current"]
        check(s["coins"] == before["coins"] - paid, f"{label}: coins {before['coins']} -> {s['coins']}, the spin costs {paid}")
        check(cur["spinSpent"] == b["spinSpent"] + paid and cur["spins"] == b["spins"] + 1,
              f"{label}: spinSpent {b['spinSpent']} -> {cur['spinSpent']} (+{paid}), spins {b['spins']} -> {cur['spins']}")
        check(self.coins() == s["coins"], f"{label}: header coins {self.coins()} != saved {s['coins']}")
        return paid

    def ledger_ok(self, r, label):
        """The result's coin ledger (SPEC 3.8 / 4.7) against result `r`: the total row = the reward + a penalty goal;
        with result.spinSpent > 0 it reads 보상 합계, then 스핀 비용 −spinSpent and 이번 판 = the two together (what
        the draft left in the wallet); a result whose spins were all free keeps the plain 합계 row."""
        p = self.page
        led = p.locator(".dr-ledger")
        pen = r.get("penalty") or {}
        grand = r["total"] + (pen.get("bonus", 0) if pen.get("goal") else 0)
        spent = r.get("spinSpent") or 0
        tot = led.locator(".is-total")
        check(num(tot.locator(".coin-n").inner_text()) == grand, f"{label}: ledger total {tot.inner_text()!r}, want {grand}")
        cost, net = led.locator(".is-cost"), led.locator(".is-net")
        if spent:
            n = grand - spent
            want_net = f"{'+' if n >= 0 else '-'}{abs(n):,}"
            check(norm(tot.locator("span").first.inner_text()) == "보상 합계" and led.get_attribute("class").split().count("has-cost") == 1,
                  f"{label}: the reward row {norm(tot.inner_text())!r}")
            check(cost.count() == 1 and norm(cost.locator("span").first.inner_text()) == "스핀 비용"
                  and norm(cost.locator("b").inner_text()) == f"-{spent:,}", f"{label}: 스핀 비용 row {norm(cost.inner_text()) if cost.count() else None!r}, want -{spent}")
            check(net.count() == 1 and norm(net.locator("span").first.inner_text()) == "이번 판"
                  and norm(net.locator("b").inner_text()) == want_net, f"{label}: 이번 판 row {norm(net.inner_text()) if net.count() else None!r}, want {want_net}")
        else:
            check(norm(tot.locator("span").first.inner_text()) == "합계" and cost.count() == 0 and net.count() == 0,
                  f"{label}: no spin cost, plain 합계 ledger ({norm(led.inner_text())!r})")
        return spent

    def album_cells_ok(self, copies, label):
        """Every card of the 도감 grid on screen says how many copies the 도감 holds, right under it (the user's
        request of 2026-12-18, "보유 장수도 도감에서 바로 표시되게 각 카드별"): "보유 N장" for a card in the 도감
        (`copies`: {id: n}; N >= 1, 1 included), "미보유" for the rest. An owned card's aria-label ends with
        ", 도감에 N장", an unowned one's starts with "미보유 카드" (so the caption itself is aria-hidden); no ×N
        corner sticker in the grid; one line, at the same height in every cell of a row. Returns {id: caption}."""
        cells = self.page.evaluate(JS_ALBUM_CELLS)
        check(cells, f"{label}: no cards in the grid")
        rows = {}
        for c in cells:
            cid, n = c["id"], copies.get(c["id"], 0)
            check(c["owned"] == (n > 0), f"{label}: {cid} drawn {'owned' if c['owned'] else 'unowned'} with {n} copies")
            check(not c["sticker"], f"{label}: {cid} wears a ×N sticker in the grid")
            check(c["hidden"] and c["oneLine"] and c["capH"] > 0, f"{label}: {cid}: caption hidden {c['hidden']}, one line {c['oneLine']}, height {c['capH']}")
            if n:
                check(c["own"] == f"보유 {n}장" and c["label"].endswith(f", 도감에 {n}장"),
                      f"{label}: {cid} ({n} copies): caption {c['own']!r}, aria-label {c['label']!r}")
            else:
                check(c["own"] == "미보유" and c["label"].startswith("미보유 카드") and "도감에" not in c["label"],
                      f"{label}: {cid} (not in the 도감): caption {c['own']!r}, aria-label {c['label']!r}")
            rows.setdefault(c["top"], []).append(c["capTop"])
        for top, caps in rows.items():
            check(max(caps) - min(caps) <= 1, f"{label}: captions of the row at {top} are not level: {caps}")
        return {c["id"]: c["own"] for c in cells}

    def shot(self, step, toasts=False):
        """Screenshot to tests/shots/e2e-<step>-<w>.png. The run is fast, so toasts from earlier steps
        are hidden (visibility only, for the picture) unless `toasts` is True."""
        path = os.path.join(SHOTS, f"e2e-{step}-{self.w}.png")
        # transition: none, because the reduced-motion rule gives every property a .01ms transition
        hide = "#toasts, #toasts * { visibility: hidden !important; transition: none !important; }"
        if not toasts:
            self.page.evaluate(
                "css => new Promise((done) => { const s = document.createElement('style'); s.id = 'e2e-hide'; s.textContent = css;"
                " document.head.appendChild(s); requestAnimationFrame(() => requestAnimationFrame(done)); })",
                hide,
            )
        try:
            self.page.screenshot(path=path)
        finally:
            if not toasts:
                self.page.evaluate("() => { const s = document.getElementById('e2e-hide'); if (s) s.remove(); }")
        self.shots.append(path)
        return path

    def pause(self):
        if self.slow:
            self.page.wait_for_timeout(self.slow)

    def no_overflow(self, label):
        r = self.page.evaluate(JS_OVERFLOW)
        problems = []
        if r["doc"][0] > r["doc"][1]:
            problems.append(f"document scrollWidth {r['doc'][0]} > innerWidth {r['doc'][1]}")
        if r.get("view") and r["view"][0] > r["view"][1] + 1:
            offenders = self.page.evaluate(JS_OFFENDERS, "#view > .view")
            problems.append(f"view content {r['view'][0]} wider than the view {r['view'][1]}: {offenders}")
        for i, d in enumerate(r["dialogs"]):
            if d["left"] < -0.5 or d["right"] > r["doc"][1] + 0.5:
                problems.append(f"dialog {i} sticks out: left {d['left']:.1f} right {d['right']:.1f}")
            if d["body"] and d["body"][0] > d["body"][1] + 1:
                offenders = self.page.evaluate(JS_OFFENDERS, "dialog[open]:last-of-type .dlg-body")
                problems.append(f"dialog {i} body content {d['body'][0]} wider than {d['body'][1]}: {offenders}")
        check(not problems, f"sideways overflow in {label}: " + "; ".join(problems))
        check(not r["dupIds"], f"duplicate element ids in {label}: {r['dupIds'][:8]}")

    def wait_view(self, view_id, sel=""):
        self.page.wait_for_selector(f'#view > .view[data-view="{view_id}"] {sel}'.strip())

    def top_dialog(self):
        return self.page.locator("dialog[open]").last

    def dialog_count(self):
        return self.page.locator("dialog[open]").count()

    def close_dialog(self, label=None):
        check(self.dialog_count() > 0, "no dialog is open")
        d = self.top_dialog()
        el = d.element_handle()
        if label:
            d.locator(".dlg-actions button", has_text=label).click()
        else:
            d.locator("[data-dlg-x]").first.click()
        # Wait for THIS dialog to close. Counting open dialogs is not enough: a chained confirm
        # (처음부터 다시 -> 마지막 확인, 영입하기 -> reveal) opens the next one right away.
        self.page.wait_for_function("d => !d.isConnected || !d.open", arg=el)
        el.dispose()

    def inv_chip(self, key, want):
        """Header inventory chip: shows `want`, hidden at 0; on a crowded header the shell may hide all chips (is-tight)."""
        chip = self.page.locator(f'#hdr [data-inv="{key}"]')
        hidden_attr = chip.get_attribute("hidden") is not None
        if want == 0:
            check(hidden_attr, f"header {key} chip should be hidden at 0")
            return
        check(not hidden_attr and chip.text_content().strip() == str(want), f"header {key} chip should show {want}")
        if not chip.is_visible():
            check(self.page.locator("#hdr.is-tight").count() == 1, f"header {key} chip invisible without is-tight")

    def lobby_ready(self):
        self.wait_view("lobby", "#btn-start")

    def go_home_from_view(self):
        self.page.locator('#view > .view .view-head [data-act="home"]').click()
        self.lobby_ready()

    def fonts_ready(self):
        self.page.evaluate("() => document.fonts && document.fonts.ready.then(() => true)")

    def shot_at(self, sel, step):
        """Scroll `sel` to the top of its scroll container, screenshot, then scroll the view back up."""
        self.page.evaluate("(s) => { const e = document.querySelector(s); if (e) e.scrollIntoView({ block: 'start' }); }", sel)
        self.shot(step)
        self.page.evaluate("() => { const v = document.querySelector('#view > .view'); if (v) v.scrollTop = 0; }")

    def copied(self, click):
        """Run `click` (a copy button) with the clipboard write captured: a stub records the text and resolves, so
        the app shows its "복사했어요" toast (the blocked-clipboard fallback is covered by s_share). Returns the text."""
        p = self.page
        n = p.evaluate(
            "() => { if (!window.__copied) { window.__copied = [];"
            " navigator.clipboard.writeText = (t) => { window.__copied.push(String(t)); return Promise.resolve(); }; }"
            " return window.__copied.length; }"
        )
        click()
        p.wait_for_function("n => window.__copied.length > n", arg=n, timeout=8000)
        p.wait_for_function("() => [...document.querySelectorAll('.toast')].some((t) => t.textContent.includes('복사했어요'))", timeout=8000)
        return p.evaluate("() => window.__copied[window.__copied.length - 1]")

    def seeded_click(self, sel, seed, warm):
        """Click `sel` with Math.random seeded (mulberry32(seed)) so the spin / pack / cup it starts goes through
        the real logic with a known rng. The first gesture of a page builds the sound's noise buffer from
        Math.random, so a harmless element (`warm`) is clicked first."""
        p = self.page
        p.locator(warm).first.click()
        p.evaluate(JS_SEED, seed)
        try:
            p.locator(sel).click()
        finally:
            p.evaluate(JS_UNSEED)

    def impact_ok(self, when):
        """The pick-impact chips (and the last pick's "평점 N") of the pack on screen = logic.teamStats (JS_IMPACT)."""
        r = self.page.evaluate(JS_IMPACT, SAVE_KEY)
        check(not r["errs"], f"pick-impact preview {when}: " + "; ".join(r["errs"]))
        return r

    def pick_info(self):
        return self.page.evaluate(JS_PICK_INFO, SAVE_KEY)

    def picked(self, info, cid):
        """After a pick through the UI: the picked card - and only it - has one more copy in the 도감 at once
        (SPEC 3.12, the user's rule of 2026-12-18), and H1 is counted here."""
        after = dict(self.logic("copies"))
        for x, n in info["copies"].items():
            want = n + 1 if x == cid else n
            check(after.get(x, 0) == want, f"pick {cid}: {x} has {after.get(x, 0)} copies in the 도감, want {want} (only the picked card gains one)")
        self.picks += 1
        if info["ovr"][cid] < info["top"]:
            self.non_top += 1

    def pack_odds_ok(self, grade, label):
        """The open 카드 팩 확률 dialog shows logic.packOdds(grade) for that pack; the floors of SPEC 3.11 hold
        (guaranteed card: grade g-1 or better, the other two: g-2 or better; each column sums to 1)."""
        p = self.page
        p.wait_for_function("g => { const i = document.querySelector('dialog[open] input[name=\"pack-odds\"]:checked'); return i && +i.value === g; }", arg=grade)
        got = p.evaluate(JS_PACK_ODDS_VIEW)
        want = p.evaluate(JS_PACK_ODDS_WANT, grade)
        check(got and got["grade"] == grade, f"{label}: pack odds dialog for grade {grade}: {got}")
        check(got["segs"] == [n.replace(" 팩", "") for n in ("루키 팩", "주전 팩", "에이스 팩", "스타 팩", "레전드 팩")], f"{label}: pack choices {got['segs']}")
        check(got["head"] == ["등급", "확정 1장", "나머지 2장"], f"{label}: pack odds head {got['head']}")
        check(got["rows"] == want["rows"], f"{label}: pack {grade} odds {got['rows']} != logic.packOdds {want['rows']}")
        check(want["name"] in got["desc"] and f"{want['price']:,}" in got["desc"] and want["desc"] in got["desc"], f"{label}: pack odds text {got['desc']!r}")
        g_sum = sum(a for a, _b in want["p"])
        o_sum = sum(b for _a, b in want["p"])
        check(abs(g_sum - 1) < 1e-9 and abs(o_sum - 1) < 1e-9, f"{label}: pack {grade} odds sum to {g_sum} / {o_sum}")
        for i, (pg, po) in enumerate(want["p"]):
            if i < grade - 1:
                check(pg == 0, f"{label}: pack {grade}: a guaranteed card of grade {i} below the floor ({pg})")
            if i < grade - 2:
                check(po == 0, f"{label}: pack {grade}: another card of grade {i} below the floor ({po})")
        if grade == 5:
            check(want["p"][4][0] == 1, f"{label}: the 레전드 팩 guarantees a 레전드 ({want['p'][4][0]})")
        return got

    def reveal_ok(self, label, before, ids):
        """A pack / scout reveal at rest (JS_REVEAL) against the 도감 before (`before`: {id: copies}) and the cards
        drawn (`ids`, in reveal order): a card new to the 도감 says NEW, one already there "×N" with N its copies
        now, every card one more copy, a 스타 / 레전드 its label; under reduced motion nothing bursts."""
        p = self.page
        p.wait_for_selector("dialog[open] .mt-reveal.is-done")
        v = p.evaluate(JS_REVEAL)
        check([c["id"] for c in v["cards"]] == ids, f"{label}: reveal shows {[c['id'] for c in v['cards']]}, drawn {ids}")
        after = dict(self.logic("copies"))
        for c in v["cards"]:
            had = before.get(c["id"], 0)
            n = had + ids.count(c["id"])
            check(after.get(c["id"], 0) == n, f"{label}: {c['id']} has {after.get(c['id'], 0)} copies, want {n}")
            check(c["up"], f"{label}: {c['id']} is not face up")
            if had == 0:
                check(c["isNew"] and c["copies"] is None, f"{label}: {c['id']} is new to the 도감: NEW, no ×N ({c})")
            else:
                check(not c["isNew"] and c["copies"] == f"×{n}", f"{label}: {c['id']} was in the 도감 ({had}): ×{n}, not NEW ({c})")
            check(c["burst"] == RARE_LABEL.get(c["tier"]), f"{label}: {c['id']} ({c['tier']}) rarity label {c['burst']!r}")
            if self.reduced:
                check(c["rings"] == 0 and not c["moving"], f"{label}: {c['id']}: a ring or label moves under reduced motion ({c})")
        return v

    # ----- reduced-motion full pass -----

    def full_pass(self, formation, formation2, aim):
        steps = [
            ("lobby", self.s_lobby),
            ("trade-none", self.s_trade_none),
            ("daily", self.s_daily),
            ("codes", self.s_codes),
            ("odds", self.s_odds),
            ("picker", lambda: self.s_picker(formation)),
            ("draft", self.s_draft),
            ("result", self.s_result),
            ("share", self.s_share),
            ("penalty", lambda: self.s_penalty(aim)),
            ("again+mom", lambda: self.s_again(formation, formation2)),
            ("album", self.s_album),
            ("shop", self.s_shop),
            ("records", self.s_records),
            ("bestxi", self.s_bestxi),
            ("cup", self.s_cup_instant),
            ("missions", self.s_missions),
            ("settings", self.s_settings),
            ("reload", self.s_reload),
            ("free-spin", self.s_free_spin),
            ("abandon", self.s_abandon),
            ("reset", self.s_reset),
            ("scout", self.s_scout),
            ("bx-result", self.s_bx_result),
        ]
        return self.run_steps(steps)

    def run_steps(self, steps):
        for name, fn in steps:
            t0 = time.time()
            before = len(self.errors)
            try:
                fn()
                self.pause()
                if len(self.errors) > before:
                    raise Fail("errors during the step: " + " | ".join(self.errors[before:]))
            except Exception as e:  # noqa: BLE001 - report and stop this pass
                path = os.path.join(SHOTS, f"e2e-FAIL-{name}-{self.w}.png")
                try:
                    self.page.screenshot(path=path)
                except Exception:
                    path = "(no screenshot)"
                msg = str(e).splitlines()[0] if str(e) else type(e).__name__
                print(f"  FAIL {self.name} / {name} ({time.time() - t0:.1f}s): {msg}")
                if not isinstance(e, Fail):
                    traceback.print_exc()
                print(f"       screenshot: {path}")
                return f"{name}: {msg}"
            print(f"  ok   {self.name} / {name} ({time.time() - t0:.1f}s)")
        if self.errors:
            return "console/page errors: " + " | ".join(self.errors)
        return None

    def s_lobby(self):
        p = self.page
        p.goto(self.url, wait_until="networkidle")
        self.lobby_ready()
        self.fonts_ready()
        got_theme = p.evaluate("() => document.documentElement.getAttribute('data-theme')")
        want_theme = None if self.theme == "none" else self.theme
        check(got_theme == want_theme, f"data-theme is {got_theme!r}, want {want_theme!r}")
        check(p.title() == "연구실 드림팀", f"title {p.title()!r}")
        check(self.coins() == 300, f"starting coins {self.coins()} != 300")
        check(norm(p.locator("#btn-start").inner_text()) == "드림팀 드래프트", "CTA text")
        # beside the draft button: what a spin costs (logic.SPIN_COST, the user's rule of 2026-12-18)
        sub = p.locator(".lb-cta-sub")
        check(sub.is_visible() and norm(sub.inner_text()) == f"스핀 1번에 {self.spin_cost()}코인", f"lobby spin price line {sub.inner_text()!r}")
        for t in ("bestxi", "album", "trade", "cup", "shop", "records", "missions", "daily", "codes", "odds"):
            check(p.locator(f"#tile-{t}").count() == 1, f"#tile-{t} missing")
        check(num(p.locator("#tile-album .lb-big").inner_text()) == 0, "도감 tile should show 0")
        # the 베스트 XI tile (SPEC 3.12b) before the first draft: no team, no rating
        bx_tile = norm(p.locator("#tile-bestxi").inner_text())
        check("베스트 XI" in bx_tile and "첫 드래프트를 마치면 생겨요" in bx_tile and p.locator("#tile-bestxi .lb-big").count() == 0, f"#tile-bestxi {bx_tile!r}")
        d = p.evaluate(JS_CUP)
        check(re.sub(r"\s*/\s*", " / ", norm(d["band"])) == "4개 연구실 / 28명 / 카드 84장", f"stats band {d['band']!r}")
        # STANDINGS
        check([h["t"] for h in d["head"]] == TABLE_HEAD, f"standings head {[h['t'] for h in d['head']]}")
        got = [[norm(r["cells"][0]), norm(r["team"])] + [norm(c) for c in r["cells"][2:]] for r in d["rows"]]
        check(got == STANDINGS, f"standings {got}")
        must = [0, 1, 2, 6, 7]  # rank, team, 경기, 득실, 승점 stay on phones
        for r in d["rows"]:
            check(all(r["vis"][i] for i in must), f"standings column hidden: {r['vis']}")
        if self.w >= 1200:
            check(all(h["vis"] for h in d["head"]), "all standings columns should show on desktop")
        # RESULTS
        check(len(d["results"]) == 4, f"{len(d['results'])} results")
        for r in d["results"]:
            want, mom = RESULTS[r["no"]]
            m = re.match(r"(\d+)\s*:\s*(\d+)$", norm(r["sc"]))
            check(m, f"score text {r['sc']!r}")
            check({r["a"]: int(m.group(1)), r["b"]: int(m.group(2))} == want, f"result {r}")
            check(r["mom"] == mom and r["box"] == "MOM", f"MOM of {r['no']}: {r['mom']} / {r['box']}")
        # SCORERS
        got = [(norm(s["rk"]), s["names"], num(s["g"])) for s in d["scorers"]]
        check(got == SCORERS, f"scorers {got}")
        # NEXT + KNOCKOUT
        got = [(n["no"], n["date"], n["teams"]) for n in d["next"]]
        check(got == NEXT, f"next matches {got}")
        check(d["ko"] == KNOCKOUT, f"knockout {d['ko']}")
        meta = norm(d["meta"])
        for part in ("연구실 대항 축구대회", "4개 팀 / 28명 / 9경기", AS_OF):
            check(part in meta, f"{part!r} not in {meta!r}")
        check("승 3" in d["note"] and "골득실" in d["note"], f"points rule {d['note']!r}")
        self.no_overflow("lobby")
        self.shot("lobby")
        self.shot_at(".lb-cup", "cup")
        self.shot_at(".lb-sc" if self.w < 740 else ".lb-green", "cup-next")

    def s_trade_none(self):
        """The 거래소 without the platform (this pass has no window.claude, like the one-file build opened from disk,
        SPEC 1 / 3.20): the tile says "claude.ai 전용", the screen explains it with nothing to press but 로비로, and
        the rest of this pass goes on as before."""
        p = self.page
        tile = p.locator("#tile-trade")
        check(norm(tile.locator(".trd-chip").inner_text()) == "claude.ai 전용" and "claude.ai에서 동료와 거래" in norm(tile.inner_text()),
              f"#tile-trade without the platform: {norm(tile.inner_text())!r}")
        tile.click()
        self.wait_view("trade", ".trd-state")
        st = norm(p.locator(".trd-state").inner_text())
        check("claude.ai에서 열어야 거래할 수 있어요" in st and "나머지 게임은 그대로 할 수 있어요." in st, f"no-platform panel {st!r}")
        check(p.locator("#view [data-act='new'], #view [data-act='accept'], #view [data-act='retry'], #view [data-act='force'], #trd-market-list").count() == 0,
              "no trade controls without the platform")
        check(norm(p.locator(".trd-band-st").inner_text()).endswith("claude.ai 전용"), "the band's chip")
        self.no_overflow("거래소 (no platform)")
        self.shot("trade-none")
        self.go_home_from_view()
        check(self.save()["trade"] == {"v": 1, "entries": []} if self.save() else True, "the save's trade journal stays empty")

    def s_daily(self):
        p = self.page
        c0 = self.coins()
        check(p.locator("#tile-daily .dot").count() == 1, "출석 tile should show a dot")
        p.locator("#tile-daily").click()
        p.wait_for_selector("dialog[open] #daily-claim")
        check(p.locator("dialog[open] .mt-day").count() == 7, "7-day strip")
        self.no_overflow("daily modal")
        self.shot("daily")
        p.locator("#daily-claim").click()
        p.wait_for_function("() => document.querySelector('#daily-claim').disabled")
        s = self.save()
        check(s["coins"] == c0 + 100 and s["daily"]["streak"] == 1, f"daily: coins {s['coins']} streak {s['daily']}")
        check(self.coins() == c0 + 100, "header coins after the daily reward")
        self.close_dialog("닫기")
        check(p.locator("#tile-daily .dot").count() == 0, "출석 dot should be gone")

    def s_codes(self):
        p = self.page
        c0 = self.coins()
        if p.locator("#lob-more").is_visible():
            p.locator("#lob-more").click()  # a phone keeps the small links behind 더 보기
        p.locator("#tile-codes").click()
        p.wait_for_selector("dialog[open] #code-input")
        check("LABCUP" in p.locator("dialog[open] .mt-codes-hint").inner_text(), "code hint")
        msg = p.locator("#mt-code-msg")
        p.locator("#code-input").fill(" labcup ")
        p.locator("#code-go").click()
        check(norm(msg.inner_text()) == "코인 500개를 받았어요", f"LABCUP: {msg.inner_text()!r}")
        check(self.save()["coins"] == c0 + 500, "LABCUP should add 500 coins")
        p.locator("#code-input").fill("LABCUP")
        p.locator("#code-input").press("Enter")
        check(norm(msg.inner_text()) == "이미 사용한 코드예요", f"LABCUP twice: {msg.inner_text()!r}")
        check(self.save()["coins"] == c0 + 500, "a used code must not pay again")
        p.locator("#code-input").fill("NOPE")
        p.locator("#code-go").click()
        check(norm(msg.inner_text()) == "없는 코드예요", f"unknown code: {msg.inner_text()!r}")
        p.locator("#code-input").fill("mom")
        p.locator("#code-go").click()
        check(norm(msg.inner_text()) == "MOM 티켓 1장을 받았어요", f"MOM: {msg.inner_text()!r}")
        s = self.save()
        check(s["inv"]["mom"] == 1 and s["codes"] == ["LABCUP", "MOM"], f"inv {s['inv']} codes {s['codes']}")
        self.inv_chip("mom", 1)
        self.no_overflow("codes modal")
        self.shot("codes")
        self.close_dialog("닫기")
        check(self.coins() == c0 + 500, "header coins after LABCUP")

    def s_odds(self):
        """확률표: the bars (레전드 at the top down to 루키) show logic.oddsTable, which must equal the weighted
        draw of SPEC 3.6 recomputed here from the DB; plain and charm spins show every higher grade less often
        (the user's rule from 2026-12-18); the SPEC 3.17 notes."""
        p = self.page
        if p.locator("#lob-more").is_visible():
            p.locator("#lob-more").click()  # a phone keeps the small links behind 더 보기
        p.locator("#tile-odds").click()
        p.wait_for_selector("dialog[open] #odds-base")
        exp = self.logic("odds")
        data = p.evaluate(JS_ODDS_DB)
        counts, total = p.evaluate(JS_TIER_COUNTS)
        names = [name for _t, name, _w in data["tiers"]]
        for mode in ("base", "charm", "mom"):
            if mode != "base":
                p.locator(f"#odds-{mode}").check()
            ours = odds_from_db(data, mode)
            for tier, pct in exp[mode]:
                check(abs(pct - round(ours[tier], 1)) < 0.051, f"odds {mode} {tier}: logic {pct} vs {ours[tier]:.3f} from the DB")
            got = p.evaluate("""() => [...document.querySelectorAll('dialog[open] .mt-odds-row')].map((li) => [
                (li.querySelector('.mt-odds-t') || {}).textContent || '', (li.querySelector('.mt-odds-p') || {}).textContent || ''])""")
            rows = [norm(pct) for _label, pct in got]
            want = [f"{pct:.1f}%" for _tier, pct in reversed(exp[mode])]
            check(rows == want, f"odds {mode}: {rows} != {want}")
            check(all(name in norm(label) for (label, _pct), name in zip(got, reversed(names))), f"odds rows 레전드 -> 루키: {got}")
            if mode in ("base", "charm"):
                vals = [float(r.rstrip("%")) for r in rows]
                check(all(a < b for a, b in zip(vals, vals[1:])), f"odds {mode}: every higher grade should come up less often: {rows} (레전드 -> 루키)")
            if mode == "base":
                # against the old uniform draw (the grade's share of the 84 cards): 루키 more often, 레전드 less
                base = dict(exp["base"])
                check(base["rook"] > 100 * counts["rook"] / total and base["leg"] < 100 * counts["leg"] / total,
                      f"base odds {base} vs card shares {counts}")
                self.no_overflow("odds modal")
                self.shot("odds")
        txt = norm(p.locator("dialog[open] .dlg-body").inner_text())
        check(ODDS_NOTE in txt, f"odds note (SPEC 3.17) missing: {txt!r}")
        check(FUN_LINE in txt, "odds: the SPEC 0 line")
        check(ODDS_FIRST in txt, f"odds: the first-spin note (SPEC 3.17) missing: {txt!r}")
        # 카드 팩 확률 보기: the pack odds dialog opens on top (루키 팩 first), logic.packOdds per grade
        p.locator('dialog[open] [data-act="pack-odds"]').click()
        p.wait_for_function("() => document.querySelectorAll('dialog[open]').length === 2")
        self.pack_odds_ok(1, "odds -> 카드 팩 확률")
        p.locator("dialog[open] #pack-odds-5").last.check()
        self.pack_odds_ok(5, "odds -> 카드 팩 확률 (레전드 팩)")
        self.no_overflow("pack odds over the odds modal")
        self.close_dialog()
        check(self.dialog_count() == 1, "closing the pack odds leaves the odds modal open")
        self.close_dialog()

    def picker_ok(self, pressed, tag):
        """The open formation picker: the 4 formations in FORMATION_IDS order with their line-up, `pressed`
        pre-selected with `tag`, one row of 4 when the dialog has room (>= 600 px wide screens), 2 x 2 on
        phones, no overlap, no sideways overflow."""
        p = self.page
        opts = p.evaluate(JS_PICKER)
        check([o["id"] for o in opts] == [f"dr-f-{f}" for f in FORMATIONS], f"picker options {[o['id'] for o in opts]}")
        check([o["name"] for o in opts] == [FORMATION_NAME[f] for f in FORMATIONS], f"picker names {[o['name'] for o in opts]}")
        check([o["sub"] for o in opts] == [PICKER_SUB[f] for f in FORMATIONS], f"picker line-ups {[o['sub'] for o in opts]}")
        check([o["pressed"] for o in opts] == [str(f == pressed).lower() for f in FORMATIONS], f"{pressed} should be pre-selected: {opts}")
        check(tag in p.locator(f"#dr-f-{pressed}").inner_text(), f"'{tag}' tag on {pressed}")
        check(all(o["w"] >= 44 and o["h"] >= 44 and o["vis"] for o in opts), f"option sizes {opts}")
        tops = [o["top"] for o in opts]
        if self.w >= 600:
            check(max(tops) - min(tops) <= 1, f"4 formations in one row at {self.w}: tops {tops}")
        else:
            check(abs(tops[0] - tops[1]) <= 1 and abs(tops[2] - tops[3]) <= 1 and tops[2] >= tops[0] + opts[0]["h"]
                  and abs(opts[0]["left"] - opts[2]["left"]) <= 1, f"2 x 2 formations at {self.w}: {opts}")
        for a, b in ((0, 1), (1, 2), (2, 3), (0, 2), (1, 3)):
            A, B = opts[a], opts[b]
            apart = A["left"] + A["w"] <= B["left"] + 1 or B["left"] + B["w"] <= A["left"] + 1 or A["top"] + A["h"] <= B["top"] + 1 or B["top"] + B["h"] <= A["top"] + 1
            check(apart, f"formation options {A['id']} and {B['id']} overlap")
        self.no_overflow("formation picker")

    def s_picker(self, fid):
        p = self.page
        p.locator("#btn-start").click()
        p.wait_for_selector(f"dialog[open] #dr-f-{DEFAULT_FORMATION}")
        self.picker_ok(DEFAULT_FORMATION, "추천")
        # the spin price, said once before a draft starts: SPIN_COST a spin, 7 spins a draft, free when short
        cost = self.spin_cost()
        note = norm(p.locator("dialog[open] .dr-fpick-cost").inner_text())
        check(note == f"스핀 1번에 {cost:,}코인 · 한 판 {7 * cost:,}코인 (코인이 모자라면 무료)", f"picker spin price note {note!r}")
        self.shot("picker")
        p.locator(f"#dr-f-{fid}").click()
        self.wait_view("draft", "#dr-spin")
        s = self.save()
        check(s["current"] and s["current"]["formation"] == fid, f"draft started with {s.get('current')}")
        check(s["settings"]["formation"] == fid, "settings.formation")
        # starting a draft costs nothing; its spins will (current.spinSpent counts what they cost)
        check(s["current"]["spinSpent"] == 0 and s["current"]["spins"] == 0, f"a new draft: spinSpent {s['current'].get('spinSpent')}")
        self.draft_coins0 = s["coins"]
        check(not self.spin_ui_ok("draft start"), "the first draft can pay for its spins")
        check(norm(p.locator("#dr-top .dr-fname").inner_text()) == FORMATION_NAME[fid], "formation name in the strip")
        check(norm(p.locator("#dr-top .dr-round-n").inner_text()) == "1", "round 1")
        check(p.locator("#dr-fast").count() == 1 and p.locator('#dr-panel [data-act="odds"]').count() == 1, "panel controls")
        check(p.locator("#dr-mom").is_visible(), "#dr-mom should show with a MOM ticket")
        self.no_overflow("draft start")
        self.shot("draft-start")

    def roll_ok(self, when, want_roll=True):
        """The draft screen at rest agrees with save.current.roll: the 4 cards, both reel windows, the
        reel state / MOM label, the hint and the round (idle "?" reel and a closed pack without a roll).
        Returns the roll."""
        r = self.page.evaluate(JS_ROLL_VIEW, REAL_POS)
        check(not r["errs"], f"draft screen vs saved roll {when}: " + "; ".join(r["errs"]))
        if want_roll is not None:
            check(bool(r["roll"]) == want_roll, f"{when}: a roll should{'' if want_roll else ' not'} be showing")
        return r["roll"]

    def pick_first(self, shot_choose):
        """Click the first enabled card, then the first highlighted slot when asked. Returns True if a slot was chosen."""
        p = self.page
        self.roll_ok("before a pick")
        n = p.evaluate(JS_FILLED)
        info = self.pick_info()
        card = p.locator("#dr-cards .card:not([disabled])").first
        cid = card.get_attribute("data-id")
        card.click()
        chose = False
        hl = p.locator("#dr-pitch .slot.is-hl")
        if hl.count() > 0:
            chose = True
            check("놓을 자리를 고르세요" in p.locator("#dr-acts").inner_text(), "pick bar text")
            # each glowing slot is labelled with its own chemistry change (pillar P2)
            gains = p.locator("#dr-pitch .slot.is-hl .dr-sgain")
            check(gains.count() == hl.count(), f"{hl.count()} candidate slots but {gains.count()} chemistry labels")
            if shot_choose:
                self.no_overflow("choosing a slot")
                self.shot("draft-choose")
            hl.first.click()
        p.wait_for_function(f"() => ({JS_FILLED})() >= {n + 1}")
        s = self.save()
        ids = s["current"]["slots"] if s["current"] else s["lastResult"]["ids"]
        check(cid in ids, f"{cid} was not placed: {ids}")
        self.picked(info, cid)
        if s["current"]:
            # placed (after the fly animation with motion): the pack closes and the reel goes idle
            p.wait_for_selector("#dr-spin:not([disabled])")
            self.roll_ok("after a pick", want_roll=False)
        return chose

    def pick_again(self, cid):
        """Place `cid`, a card that already stands on the pitch, once more (SPEC 3.6): the pack's card is
        enabled, it lands in an open slot of its position, and the pitch then shows it in every slot it
        holds. Returns True if a slot had to be chosen."""
        p = self.page
        n = p.evaluate(JS_FILLED)
        had = self.save()["current"]["slots"].count(cid)
        check(had >= 1, f"{cid} is not on the pitch")
        info = self.pick_info()
        card = p.locator(f'#dr-cards .dr-cs[data-card="{cid}"] .card')
        check(card.count() == 1 and card.is_enabled(), f"{cid} is on the pitch and has an open slot: the pack must let it be picked again")
        card.click()
        chose = False
        hl = p.locator("#dr-pitch .slot.is-hl")
        if hl.count() > 0:
            chose = True
            hl.first.click()
        p.wait_for_function(f"() => ({JS_FILLED})() >= {n + 1}")
        s = self.save()
        ids = s["current"]["slots"] if s["current"] else s["lastResult"]["ids"]
        check(ids.count(cid) == had + 1, f"{cid} should stand in {had + 1} slots: {ids}")
        self.picked(info, cid)  # the same card picked again: one more copy in the 도감
        if s["current"]:
            p.wait_for_selector("#dr-spin:not([disabled])")
            self.roll_ok("after placing the same card again", want_roll=False)
        else:
            # the 7th pick: the save is final at once, the pitch follows after the card's flight (motion on)
            self.wait_view("draft", "#dr-again")
        on_pitch = p.locator(f'#dr-pitch .slot .mini[data-id="{cid}"]').count()
        check(on_pitch == had + 1, f"the pitch shows {cid} in {on_pitch} slots, saved {had + 1}")
        return chose

    def try_repeat(self, rnd, force_from):
        """SPEC 3.6: take the chance to place a card that is already on the pitch when the pack on screen
        offers one; from round `force_from` on (0-based), force it through the save when no pack did. A
        placed card with an open slot of its position always exists in one of the rounds 4-7 (every
        formation has only two one-slot positions). Returns the card id placed again, or None."""
        p = self.page
        cid = p.evaluate(JS_REPEAT_OFFER)
        how = "offered by a spin"
        if not cid and rnd >= force_from:
            cid = p.evaluate(JS_FORCE_REPEAT, SAVE_KEY)
            if cid:
                how = "forced through the save"
                p.reload(wait_until="networkidle")
                self.wait_view("draft", f'#dr-cards .dr-cs[data-card="{cid}"]')
                self.fonts_ready()
                self.roll_ok("with a pack holding a card that is on the pitch (written to the save)")
                self.impact_ok("for a pack written to the save")
        if not cid:
            return None
        self.pick_again(cid)
        self.notes.append(f"same card twice: {cid} ({how}, pick {rnd + 1})")
        return cid

    def legend_spin(self):
        """The next spin forced through the real logic with a seeded Math.random (JS_FIND_SPIN): its pack holds a
        레전드 card (and a 스타 when one was found). The saved roll must be exactly the predicted one. Returns it."""
        p = self.page
        found = p.evaluate(JS_FIND_SPIN, SAVE_KEY)
        check(found, "no seed gives a spin with a 레전드 card")
        self.seeded_click("#dr-spin", found["seed"], "#dr-top .dr-fname")
        p.wait_for_function(JS_ROLL_DONE, timeout=8000)
        roll = self.roll_ok("after the seeded 레전드 spin")
        check(roll == found["roll"], f"the seeded spin gave {roll}, logic.spin with that seed {found['roll']}"
                                     " (did something else draw from Math.random first?)")
        return roll

    def rare_ok(self, when):
        """Pillar P3: every 스타 / 레전드 card of the pack on screen wears its label inside its card button (it lifts
        with the card), the others none; under reduced motion no ring bursts. Returns the rare grades shown."""
        rows = self.page.evaluate(JS_RARE)
        for cid, tier, label, bursts, in_btn in rows:
            check(label == RARE_LABEL.get(tier), f"{when}: {cid} ({tier}) label {label!r}")
            check(label is None or in_btn, f"{when}: {cid}'s label is not inside its card button")
            if self.reduced:
                check(bursts == 0, f"{when}: a ring burst under reduced motion on {cid}")
        return [tier for _cid, tier, label, _b, _i in rows if label]

    def s_draft(self):
        p = self.page
        shot_choose = True
        same = None
        offered = 0
        self.roll_ok("before the first spin", want_roll=False)
        for rnd in range(7):
            # every spin costs SPIN_COST (the user's rule of 2026-12-18): the button says so, and the header
            # drops by it the moment the reel starts (this draft can always pay: 900 coins at the start)
            self.spin_ui_ok(f"before spin {rnd + 1}")
            before = self.save()
            if rnd == 0:
                # the first pack holds a 레전드 (seeded spin through the real logic): its static label
                roll = self.legend_spin()
                rare = self.rare_ok("a pack with a 레전드 (reduced motion)")
                check("leg" in rare, f"no 레전드 label on screen: {rare}")
                self.notes.append(f"seeded first pack {roll['squad']}: {', '.join(RARE_LABEL[t] for t in rare)}")
            else:
                p.locator("#dr-spin").click()
                p.wait_for_function(JS_ROLL_DONE)
                roll = self.roll_ok(f"after spin {rnd + 1}")
                self.rare_ok(f"spin {rnd + 1}")
            check(self.spun(before, f"spin {rnd + 1}") == self.spin_cost(), f"spin {rnd + 1} should be paid")
            # SPEC 3.6: nothing on the team is excluded - a pack is 4 different cards of the rolled squad
            check(len(roll["cards"]) == 4 and len(set(roll["cards"])) == 4 and not roll["mom"], f"roll {roll}")
            team = self.save()["current"]["slots"]
            if {person_of(c) for c in roll["cards"]} & {person_of(c) for c in team if c}:
                offered += 1
            # pillar P2: what placing each card would do, and the final 평점 on the last pick
            imp = self.impact_ok(f"after spin {rnd + 1}")
            if rnd == 6 and imp["finals"]:
                self.no_overflow("the last pick's cards")
                self.shot("draft-last")
            if rnd == 0:
                self.no_overflow("draft cards")
                self.shot("draft-cards")
                check(norm(p.locator("#dr-reroll").inner_text()) == "리롤 · 무료 1", "free reroll label")
                s0 = self.save()
                p.locator("#dr-reroll").click()
                p.wait_for_function(JS_ROLL_DONE)
                self.roll_ok("after the free reroll")
                self.impact_ok("after the free reroll")
                self.rare_ok("after the free reroll")
                s = self.save()
                check(s["stats"]["rerolls"] == 1 and s["current"]["freeRerolls"] == 0 and s["current"]["spins"] == 2,
                      f"after reroll: stats {s['stats']['rerolls']} free {s['current']['freeRerolls']} spins {s['current']['spins']}")
                # a reroll costs no coins (it uses the free reroll or a ticket), though the player could pay
                check(s["coins"] == s0["coins"] and s["current"]["spinSpent"] == s0["current"]["spinSpent"] and self.coins() == s["coins"],
                      f"a reroll costs no coins: {s0['coins']} -> {s['coins']}, spinSpent {s0['current']['spinSpent']} -> {s['current']['spinSpent']}")
                check(s["current"]["sawLegend"] is True, "a pack showed a 레전드: current.sawLegend (playtest H4)")
                rr = p.locator("#dr-reroll")
                check(rr.is_disabled() and "티켓 0" in rr.inner_text(), "reroll should be disabled with 티켓 0")
            if rnd == 2:
                # 확률표 from the draft panel
                p.locator('#dr-panel [data-act="odds"]').click()
                p.wait_for_selector("dialog[open] #odds-base:checked")
                self.no_overflow("odds from the draft")
                self.close_dialog()
                # a picked card is in the 도감 from the moment it is picked (SPEC 3.12): its pitch slot opens the
                # collected detail with its copies, and every card new to the 도감 in this draft wears a NEW tab
                s = self.save()
                cur = s["current"]
                fresh = set(cur.get("freshIds") or [])
                tabs = p.evaluate("() => [...document.querySelectorAll('#dr-pitch .slot')].map((e) => !!e.querySelector('.dr-fresh'))")
                check(tabs == [bool(x) and x in fresh for x in cur["slots"]], f"NEW tabs {tabs} for slots {cur['slots']}, fresh {sorted(fresh)}")
                check(fresh == {x for x in cur["slots"] if x}, f"the first draft: every placed card is new to the 도감 ({sorted(fresh)})")
                i = next(k for k, x in enumerate(cur["slots"]) if x)
                cid = cur["slots"][i]
                p.locator(f'#dr-pitch .slot[data-slot="{i}"]').click()
                p.wait_for_selector("dialog[open] .mt-cd:not(.is-unowned) .mt-cd-name")
                check(p.locator("dialog[open] .mt-cd-big").get_attribute("data-id") == cid, f"detail of the placed card {cid}")
                n = dict(self.logic("copies")).get(cid, 0)
                check(n == cur["slots"].count(cid) and norm(p.locator("dialog[open] .mt-cd-copies").inner_text()) == f"{n}장",
                      f"{cid}: 도감 {n}장 (placed {cur['slots'].count(cid)} times), detail says {p.locator('dialog[open] .mt-cd-copies').inner_text()!r}")
                self.no_overflow("card detail from the draft pitch")
                self.shot("draft-detail")
                self.close_dialog("닫기")
                self.roll_ok("after the odds modal and a pitch click")
            # the same card twice (SPEC 3.6): taken when a pack offers it, forced through the save from pick 4
            again = self.try_repeat(rnd, force_from=3) if same is None and rnd >= 1 else None
            if again:
                same = again
            elif self.pick_first(shot_choose):
                shot_choose = False
            if rnd == 3:
                self.shot("draft-mid")
        check(shot_choose is False, "no slot choice happened in 7 picks")
        check(same is not None, "the same card was never placed twice")
        self.notes.append(f"packs with a player already on the team: {offered} of 7")
        self.wait_view("draft", "#dr-again")
        ids = self.save()["lastResult"]["ids"]
        check(ids.count(same) >= 2, f"the finished team keeps {same} twice: {ids}")
        check(p.locator(f'#dr-pitch .slot .mini[data-id="{same}"]').count() == ids.count(same), f"the result pitch shows {same} twice")
        # the 도감 = every picked card, the same card as more copies (it started empty): copies = counts in the team
        got = dict(self.logic("copies"))
        check(got == dict(collections.Counter(ids)), f"도감 copies {got} != the team's card counts {dict(collections.Counter(ids))}")
        check(self.logic("totalCopies") == 7, "7 picks, 7 copies")
        self.shot_at("#dr-pitch", "draft-repeat")

    def s_result(self):
        p = self.page
        s = self.save()
        r = s["lastResult"]
        check(r and s["current"] is None, "finishDraft should set lastResult and clear current")
        p.wait_for_function("n => document.querySelector('#dr-rating').textContent.trim() === String(n)", arg=r["rating"])
        c = r["coins"]
        check(c["base"] == 40 and c["rating"] == max(0, r["rating"] - 72) * 6 and c["chem"] == r["chemBonus"] * 10
              and c["fresh"] == len(r["newIds"]) * 6 and c["record"] == 100 and r["isBest"], f"rewards {c} for {r}")
        check(r["total"] == sum(c.values()), "total")
        check(num(p.locator(".dr-ledger .is-total .coin-n").inner_text()) == r["total"], "ledger total")
        # the spins were paid during the draft (SPEC 3.6 / 3.8): 7 spins at SPIN_COST (the reroll was free) =
        # result.spinSpent, outside the reward; the ledger reads 보상 합계, 스핀 비용 −spinSpent, 이번 판 +net
        spent = r.get("spinSpent")
        check(spent == 7 * self.spin_cost(), f"result.spinSpent {spent}: 7 paid spins at {self.spin_cost()}")
        check(s["coins"] == self.draft_coins0 - spent + r["total"],
              f"coins {self.draft_coins0} -> {s['coins']}: -{spent} for the spins, +{r['total']} reward")
        self.ledger_ok(r, "result")
        # the first draft: every different card is new to the 도감, once (the card placed twice counts once)
        fresh = list(dict.fromkeys(r["ids"]))
        self.first_owned = len(fresh)
        check(len(fresh) < 7, f"the team should hold a card twice: {r['ids']}")
        check(r["newIds"] == fresh and p.locator(".dr-new .card").count() == len(fresh), f"{len(fresh)} new 도감 cards: {r['newIds']}")
        check(f"새 카드 {len(fresh)}장" in p.locator(".dr-ledger").inner_text(), "ledger: 새 카드 n장")
        check(norm(p.locator(".dr-new .dr-h span").first.inner_text()) == f"새로 모은 카드 {len(fresh)}장", "heading 새로 모은 카드 n장")
        check(p.locator("#dr-best").count() == 1, "새 최고 기록 banner")
        check(s["best"]["rating"] == r["rating"] and len(s["history"]) == 1 and s["stats"]["drafts"] == 1, "best/history/stats")
        check(self.coins() == s["coins"], "header coins = saved coins")
        check(self.logic("owned") == len(fresh), f"{len(fresh)} cards in the 도감")
        for sel in ("#dr-penalty", "#dr-share", "#dr-again", '.dr-res [data-act="home"]'):
            check(p.locator(sel).count() == 1, f"{sel} missing")
        # the first draft is the first 베스트 XI (SPEC 3.12b): the result says so, with its rating
        check(r["bestXI"] is True and r.get("bestXIFrom") == 0 and s["bestXI"]["slots"] == r["ids"], f"result.bestXI {r.get('bestXI')} / {r.get('bestXIFrom')}")
        check(norm(p.locator("#dr-bx .dr-bx-h").inner_text()) == "새 베스트 XI!" and norm(p.locator("#dr-bx .dr-bx-r b").inner_text()) == str(r["rating"]),
              f"베스트 XI notice {p.locator('#dr-bx').inner_text()!r}")
        check(p.locator("#dr-bx #dr-bestxi").count() == 1 and "베스트 XI 보기" in p.locator("#dr-bestxi").inner_text(), "베스트 XI 보기 button")
        self.no_overflow("result")
        self.shot("result")
        p.locator("#dr-again").scroll_into_view_if_needed()
        self.shot("result-actions")
        # the drafted cards are in the 도감 now: their details open from the pitch and the NEW row
        gk = r["ids"][6]
        p.locator('#dr-pitch [data-slot="6"]').click()
        p.wait_for_selector("dialog[open] .mt-cd:not(.is-unowned) .mt-cd-name")
        check(p.locator("dialog[open] .mt-cd-big").get_attribute("data-id") == gk, "card detail from the result pitch")
        self.close_dialog("닫기")
        # the card placed twice: 2 copies in the 도감, said on its detail ("2장" and the ×2 sticker)
        dup = next(x for x in r["ids"] if r["ids"].count(x) > 1)
        n = r["ids"].count(dup)
        p.locator(f'#dr-pitch [data-slot="{r["ids"].index(dup)}"]').click()
        p.wait_for_selector("dialog[open] .mt-cd:not(.is-unowned) .mt-cd-name")
        check(p.locator("dialog[open] .mt-cd-big").get_attribute("data-id") == dup, "detail of the card placed twice")
        check(norm(p.locator("dialog[open] .mt-cd-copies").inner_text()) == f"{n}장", f"{dup}: the detail says {p.locator('dialog[open] .mt-cd-copies').inner_text()!r}, {n} copies")
        sticker = p.locator("dialog[open] .mt-cd-card .mt-copies")
        check(sticker.count() == 1 and sticker.text_content().strip() == f"×{n}", f"{dup}: ×{n} sticker on the big card ({sticker.count()})")
        self.no_overflow("detail of a card with copies")
        self.shot("result-copies")
        self.close_dialog("닫기")
        first_new = p.locator(".dr-new .card").first
        nid = first_new.get_attribute("data-id")
        first_new.click()
        p.wait_for_selector("dialog[open] .mt-cd:not(.is-unowned) .mt-cd-name")
        check(p.locator("dialog[open] .mt-cd-big").get_attribute("data-id") == nid, "card detail from the NEW row")
        self.no_overflow("card detail from the result")
        self.close_dialog("닫기")
        check(nid not in self.save()["newIds"], "opening a detail clears its NEW badge")

    def s_share(self):
        p = self.page
        want = self.logic("share")
        lines = want.split("\n")
        check(lines[0].startswith("[연구실 드림팀] 팀 평점 ") and lines[-1] == "/// LAB FOOTBALL CUP", f"share text {want!r}")
        check(len(lines) == 6 and [ln.split(" ")[0] for ln in lines[1:5]] == ["FW", "MF", "DF", "GK"], f"share lines {lines}")
        forced = False
        p.locator("#dr-share").click()
        p.wait_for_function(
            "() => !!document.querySelector('dialog[open] #copy-fallback')"
            " || [...document.querySelectorAll('.toast')].some((t) => t.textContent.includes('복사했어요'))",
            timeout=8000,
        )
        if not p.locator("dialog[open] #copy-fallback").count():
            # the browser allowed the write (success toast): force the fallback path once as well
            self.notes.append("clipboard write allowed; fallback forced once")
            p.evaluate("() => { navigator.clipboard.writeText = () => Promise.reject(new DOMException('blocked', 'NotAllowedError')); }")
            forced = True
            p.locator("#dr-share").click()
            p.wait_for_selector("dialog[open] #copy-fallback", timeout=8000)
        ta = p.locator("dialog[open] #copy-fallback")
        check(ta.count() == 1, "the copy fallback did not appear")
        check(ta.input_value() == want, "fallback text != shareText(result)")
        check("복사가 막혔어요. 직접 복사해 주세요" in self.top_dialog().inner_text(), "fallback message")
        sel = p.evaluate("() => { const t = document.querySelector('#copy-fallback'); return [t.readOnly, t.selectionStart, t.selectionEnd, t.value.length]; }")
        check(sel[0] and sel[1] == 0 and sel[2] == sel[3], f"fallback text should be readonly and selected: {sel}")
        self.no_overflow("copy fallback")
        self.shot("share")
        self.close_dialog("닫기")
        if forced:
            print(f"    [{self.name}] note: clipboard write was allowed; the fallback was forced once")

    def s_penalty(self, aim):
        p = self.page
        s0 = self.save()
        r = s0["lastResult"]
        p.locator("#dr-penalty").click()
        p.wait_for_selector("dialog[open] #pk-2")
        check("골을 넣으면 이번 드래프트 코인이 2배!" in self.top_dialog().inner_text(), "penalty lead text")
        check(p.locator("dialog[open] #pk-keeper").count() == 1 and p.locator("dialog[open] #pk-ball").count() == 1, "goal scene groups")
        self.no_overflow("penalty")
        self.shot("penalty")
        p.locator(f"#pk-{aim}").click()
        p.wait_for_selector("dialog[open] #pk-ok")
        out = norm(p.locator("#pk-out b").inner_text())
        s = self.save()
        pen = s["lastResult"]["penalty"]
        check(pen and pen["aim"] == aim, f"penalty saved {pen}")
        want_out = "골!" if pen["goal"] else "빗나갔어요" if pen["miss"] else "막혔어요"
        check(out == want_out, f"penalty text {out!r} != {want_out!r}")
        if pen["goal"]:
            check(pen["bonus"] == r["total"] - r["coins"]["record"] and s["coins"] == s0["coins"] + pen["bonus"], f"goal bonus {pen}")
        else:
            check(s["coins"] == s0["coins"] and pen["bonus"] == 0, "no coins without a goal")
        check(s["stats"]["penTaken"] == 1, "stats.penTaken")
        self.no_overflow("penalty result")
        self.shot("penalty-out")
        p.locator("#pk-ok").click()
        p.wait_for_function("() => !document.querySelector('dialog[open]')")
        check(p.locator("#dr-penalty").count() == 0 and p.locator(".dr-pkbox.is-done").count() == 1, "penalty box should be done")
        check(self.coins() == s["coins"], "header coins after the penalty")
        # the bonus doubles the reward only (total - record): the spin cost stays as it was in the ledger
        check(s["lastResult"]["spinSpent"] == r["spinSpent"], "the penalty leaves result.spinSpent alone")
        self.ledger_ok(s["lastResult"], "result after the penalty")
        self.notes.append(f"penalty aim {aim}: {out}")

    def s_again(self, f1, f2):
        p = self.page
        p.locator("#dr-again").click()
        p.wait_for_selector("dialog[open] #dr-f-222")
        self.picker_ok(f1, "지난번")  # the last formation is pre-selected
        self.shot("picker-again")
        p.locator(f"#dr-f-{f2}").click()
        self.wait_view("draft", "#dr-spin")
        s = self.save()
        check(s["lastResult"] is None and s["current"]["formation"] == f2, "again should start a new draft")
        # abandon -> cancel keeps the draft
        p.locator("#dr-abandon").click()
        p.wait_for_selector("dialog[open] .dlg-text")
        ab = norm(self.top_dialog().inner_text())
        # picked cards are 도감 cards from the moment they are picked: abandoning keeps them (no team, no coins)
        check("포기" in ab and "도감에 그대로 남지만" in ab and "코인 보상도 받지 않아요" in ab and "스핀에 쓴 코인" in ab, f"abandon confirm {ab!r}")
        self.no_overflow("abandon confirm")
        self.close_dialog("계속하기")
        check(self.save()["current"] is not None, "계속하기 must keep the draft")
        # MOM-ticket spin: it uses the ticket and costs SPIN_COST like every spin (SPEC 3.6)
        check(not self.spin_ui_ok("a new draft with a MOM ticket"), "this draft can pay for its spins")
        mom = p.locator("#dr-mom")
        check("(1)" in mom.inner_text(), f"MOM button {mom.inner_text()!r}")
        before = self.save()
        mom.click()
        p.wait_for_function(JS_ROLL_DONE)
        roll = self.roll_ok("after the MOM ticket spin")
        check(self.spun(before, "the MOM-ticket spin") == self.spin_cost(), "a MOM-ticket spin is paid too")
        s = self.save()
        check(roll["mom"] and roll["squad"] in MOM_CARD, f"MOM roll {roll}")
        mc = MOM_CARD[roll["squad"]]
        check(mc in roll["cards"], f"the MOM card {mc} is missing from {roll['cards']}")
        check(p.locator(f'#dr-cards .dr-cs.is-mom[data-card="{mc}"] .card.card--mom').count() == 1, "MOM card on screen")
        check("MOM" in p.locator("#dr-reel-lab").inner_text(), "reel label MOM")
        check(s["inv"]["mom"] == 0, "MOM ticket used")
        self.inv_chip("mom", 0)
        self.notes.append(f"MOM spin: {roll['squad']} with {mc}")
        self.no_overflow("MOM spin")
        self.shot("momspin")
        p.locator('#dr-panel [data-act="home"]').click()
        self.lobby_ready()
        check(norm(p.locator("#btn-start").inner_text()) == "이어하기 (0/7)", f"CTA {p.locator('#btn-start').inner_text()!r}")
        check(num(p.locator("#tile-album .lb-big").inner_text()) == self.first_owned, f"도감 tile {self.first_owned}")
        check(str(s["best"]["rating"]) in p.locator("#tile-records").inner_text(), "records tile best rating")
        # the 베스트 XI tile: its team rating and the 도감 cards that can go into it
        bx = self.logic("bx")
        check(num(p.locator("#tile-bestxi .lb-big").inner_text()) == bx["rating"] == s["best"]["rating"], f"#tile-bestxi rating, 베스트 XI {bx['rating']}")
        check(f"도감 카드 {bx['owned']}장" in norm(p.locator("#tile-bestxi").inner_text()), f"#tile-bestxi {p.locator('#tile-bestxi').inner_text()!r}")

    def s_album(self):
        p = self.page
        grid = p.locator("#mt-alb-grid .card")
        p.locator("#tile-album").click()
        self.wait_view("album", "#mt-alb-grid .card")
        for i in ("alb-lab", "alb-edition", "alb-pos", "alb-tier", "alb-q", "alb-owned", "alb-sort", "alb-prev", "alb-next"):
            check(p.locator(f"#{i}").count() == 1, f"#{i}")
        owned = self.logic("owned")
        check(grid.count() == 48, f"page 1 shows {grid.count()} cards")
        cnt = norm(p.locator("#mt-alb-count").inner_text())
        check("84" in cnt and f"보유 {owned}" in cnt, f"count line {cnt!r}")
        # drafted cards whose detail was not opened yet keep their NEW badge (checked on the 보유만 page below)
        new_ids = self.save()["newIds"]
        if not new_ids:
            self.notes.append("album: every drafted card's detail was opened before, no NEW badge left")
        check("재미로 정한 값이에요" in p.locator(".mt-fun").inner_text(), "album fun line")
        # the 도감 is the permanent collection (SPEC 3.12): distinct cards (수집 n/84) and every copy (카드 총 m장)
        copies = dict(self.logic("copies"))
        total = sum(copies.values())
        band = re.sub(r"\s+", "", p.locator("#mt-alb-band .mt-fig").inner_text())
        check(band == f"수집{owned}/84{math.floor(owned / 84 * 100 + 0.5)}%", f"album band {band!r}")
        tot = norm(p.locator("#mt-alb-band .mt-alb-total").inner_text())
        check(f"카드 총 {total}장" in tot and (f"같은 카드 사본 {total - owned}장 포함" in tot) == (total > owned), f"album total line {tot!r} ({total} copies of {owned} cards)")
        check("모두 도감에 쌓이고" in p.locator(".mt-alb-how").inner_text(), "album: how cards come in")
        self.no_overflow("album")
        self.shot("album")
        # every card of the grid says how many copies the 도감 holds, right under it ("보유 N장" / "미보유")
        self.album_cells_ok(copies, "도감 page 1")
        self.shot_at(".mt-alb-tools", "album-grid")
        # 보유만: every collected card on one page - exactly the 도감 - each with "보유 N장" (1 included)
        p.locator("#alb-owned").check()
        p.wait_for_function("n => document.querySelectorAll('#mt-alb-grid .card').length === n", arg=owned)
        tags = self.album_cells_ok(copies, "보유만")
        check(set(tags) == set(copies), f"보유만 shows {sorted(tags)}, the 도감 holds {sorted(copies)}")
        check(any(n >= 2 for n in copies.values()), f"the 도감 should hold a card twice by now: {copies}")
        shown_new = p.evaluate("() => [...document.querySelectorAll('#mt-alb-grid .card.is-new')].map((c) => c.dataset.id)")
        check(sorted(shown_new) == sorted(new_ids), f"NEW badges on {sorted(shown_new)}, save.newIds {sorted(new_ids)}")
        self.shot("album-copies")
        p.locator("#alb-owned").uncheck()
        p.wait_for_function("() => document.querySelectorAll('#mt-alb-grid .card').length === 48")
        p.locator("#alb-lab").select_option("KH")
        p.wait_for_function("() => document.querySelectorAll('#mt-alb-grid .card').length === 21")
        # real positions: 강승환·현지우 has 1 FW, 2 MF, 3 DF and 1 GK, each in 3 editions
        for pos in ("FW", "MF", "DF", "GK"):
            want = 3 * REAL_POS["KH"].count(pos)
            p.locator("#alb-pos").select_option(pos)
            p.wait_for_function("n => document.querySelectorAll('#mt-alb-grid .card').length === n", arg=want)
            shown = p.evaluate("() => [...document.querySelectorAll('#mt-alb-grid .card .card-pos')].map((e) => e.textContent.trim())")
            check(shown == [pos] * want, f"KH {pos} filter shows positions {shown}")
        self.no_overflow("album filtered by lab and position")
        self.shot("album-filter")
        p.locator('[data-act="alb-reset"]').first.click()
        p.wait_for_function("() => document.querySelectorAll('#mt-alb-grid .card').length === 48")
        p.locator("#alb-q").fill("천서준")
        p.wait_for_function("() => document.querySelectorAll('#mt-alb-grid .card').length === 3")
        p.locator("#alb-q").fill("")
        p.wait_for_function("() => document.querySelectorAll('#mt-alb-grid .card').length === 48")
        p.locator("#alb-next").click()
        p.wait_for_function("() => document.querySelector('#mt-alb-page').textContent.trim() === '2 / 2'")
        check(grid.count() == 36, f"page 2 shows {grid.count()} cards")
        self.album_cells_ok(copies, "도감 page 2")
        self.no_overflow("album page 2")
        self.shot("album-p2")
        p.locator("#alb-prev").click()
        p.wait_for_function("() => document.querySelector('#mt-alb-page').textContent.trim() === '1 / 2'")
        p.locator("#alb-owned").check()
        p.wait_for_function("n => document.querySelectorAll('#mt-alb-grid .card').length === n", arg=owned)
        first = p.locator("#mt-alb-grid .card").first
        cid = first.get_attribute("data-id")
        first.click()
        p.wait_for_selector("dialog[open] .mt-cd .mt-cd-name")
        name = norm(p.locator("dialog[open] .mt-cd-name").inner_text())
        check(name and name in first.get_attribute("aria-label"), f"detail name {name!r}")
        check(p.locator("dialog[open] .mt-cd-ed").count() == 3, "the person's 3 editions")
        check(cid not in (self.save()["newIds"] or []), "opening a detail should clear its NEW badge")
        self.no_overflow("card detail")
        self.shot("card")
        self.close_dialog("닫기")
        p.locator("#alb-owned").uncheck()
        p.wait_for_function("() => document.querySelectorAll('#mt-alb-grid .card').length === 48")
        p.locator("#mt-alb-grid .card.card--unowned").first.click()
        p.wait_for_selector("dialog[open] .mt-cd.is-unowned")
        self.no_overflow("unowned card detail")
        self.shot("card-unowned")
        self.close_dialog("닫기")
        self.go_home_from_view()
        check(self.save()["newIds"] == [], "leaving the 도감 clears the NEW badges")

    def buy_seeded_pack(self, item, leg, label):
        """Buy card pack `item` through the shop with Math.random seeded so that it holds a card already in the
        도감 and a 스타/레전드 (a 레전드 when `leg`): the real logic.buy draws it (the cards must be the predicted
        ones). SPEC 3.11 / 3.12 (2026-12-18): the price is paid, no coins come back, every card is one more copy.
        Leaves the reveal dialog open; returns (found, coins before, the reveal)."""
        p = self.page
        grade = PACKS.index(item) + 1
        found = p.evaluate(JS_FIND_PACK, [SAVE_KEY, grade, leg])
        check(found, f"no seed gives a {item} with a copy and a rare card")
        before = dict(self.logic("copies"))
        s0 = self.save()
        price = next(it["price"] for it in self.logic("items") if it["id"] == item)
        check(s0["coins"] >= price and p.locator(f'[data-buy="{item}"]').is_enabled(), f"{item}: {s0['coins']} coins for {price}")
        self.seeded_click(f'[data-buy="{item}"]', found["seed"], ".view-head h1")
        p.locator("dialog[open] .mt-reveal-slot").nth(2).wait_for()
        if not self.reduced and leg:
            # the 레전드 turns with its label, two rings and a glow (the sequence waits for it)
            p.wait_for_selector("dialog[open] .mt-reveal-slot.is-leg.is-shown .mt-reveal-ring.is-2", timeout=8000)
            p.wait_for_timeout(260)
            self.shot("motion-pack-legend")
        v = self.reveal_ok(label, before, found["ids"])
        s1 = self.save()
        check(s1["coins"] == s0["coins"] - price, f"{item}: coins {s0['coins']} -> {s1['coins']}, price {price}, nothing back for copies")
        check(s1["stats"]["packs"] == s0["stats"]["packs"] + 1, "stats.packs")
        pg = s1["metrics"]["packsByGrade"]
        check(pg[grade - 1] == s0["metrics"]["packsByGrade"][grade - 1] + 1 and sum(pg) == sum(s0["metrics"]["packsByGrade"]) + 1,
              f"metrics.packsByGrade {s0['metrics']['packsByGrade']} -> {pg}")
        dups = sum(1 for x in found["ids"] if before.get(x, 0) > 0)
        fresh = 3 - dups
        want = (f"새 카드 {fresh}장이 모두 도감에 들어갔어요." if not dups
                else f"{dups}장 모두 도감에 있던 카드라서 한 장씩 더 쌓였어요." if not fresh
                else f"새 카드 {fresh}장 · {dups}장은 도감에 한 장 더 쌓였어요.")
        check(v["sum"] == want, f"{label}: summary {v['sum']!r}, want {want!r}")
        for c in v["cards"]:
            n = before.get(c["id"], 0) + 1
            check(c["note"] == ("새 카드" if n == 1 else f"한 장 더 · ×{n}"), f"{label}: note {c['note']!r} for {c['id']} ({n} copies)")
        self.notes.append(f"{item} (seed {found['seed']}): {found['ids']} {found['tiers']}, {dups} already in the 도감")
        return found, s0, v

    def shop_prices_ok(self, label):
        """Every price in the shop = logic.SHOP_ITEMS (never typed in here; the MOM 티켓's 1,500 of DEC-0014 included):
        the button's price, its label ("<name> <price> 코인에 사기" / "… · 코인 부족") and its state (disabled exactly
        when the coins are short); the MOM 티켓 row shows how many the player holds and its odds link. Returns the items."""
        p = self.page
        items = {it["id"]: it for it in self.logic("items")}
        s = self.save()
        coins = s["coins"]
        shown = p.evaluate("() => [...document.querySelectorAll('[data-buy]')].map((b) => [b.dataset.buy,"
                           " (b.querySelector('.mt-buy-p .coin-n') || {}).textContent || '', b.disabled, b.getAttribute('aria-label') || ''])")
        check(sorted(x[0] for x in shown) == sorted(items), f"{label}: shop buttons {[x[0] for x in shown]}")
        for bid, price, disabled, aria in shown:
            it = items[bid]
            ok = coins >= it["price"]
            check(num(price) == it["price"] and disabled == (not ok), f"{label}: {bid} shows {price!r} (disabled {disabled}), logic {it['price']} with {coins} coins")
            check(norm(aria) == f"{it['name']} {it['price']:,} 코인{'에 사기' if ok else ' · 코인 부족'}", f"{label}: {bid} label {aria!r}")
        mom = p.locator('.mt-item:has([data-buy="mom"])')
        own = norm(mom.locator(".mt-item-own").inner_text()) if mom.locator(".mt-item-own").count() else ""
        check(own == f"보유 {s['inv']['mom']}", f"{label}: MOM 티켓 보유 {own!r}, save {s['inv']['mom']}")
        check(mom.locator('.mt-item-odds[data-odds-mode="mom"]').count() == 1, f"{label}: the MOM 티켓 odds link")
        return items

    def s_shop(self):
        p = self.page
        p.locator("#tile-shop").click()
        self.wait_view("shop", '[data-buy="reroll1"]')
        # SPEC 3.11: 4 items, the 5 graded packs (루키 팩 … 레전드 팩) and 3 오늘의 스카우트 cards
        items = self.logic("items")
        check([it["id"] for it in items] == SHOP_ITEMS + PACKS, f"logic.SHOP_ITEMS {[it['id'] for it in items]}")
        buys = p.evaluate("() => [...document.querySelectorAll('[data-buy]')].map((b) => b.dataset.buy)")
        check(sorted(buys) == sorted(SHOP_ITEMS + PACKS) and p.locator("[data-feat]").count() == 3, f"shop buttons {buys} / featured")
        packs = p.evaluate("() => [...document.querySelectorAll('.mt-pack')].map((li) => [li.querySelector('.mt-pack-name').textContent.trim(),"
                           " li.querySelector('[data-buy]').dataset.buy, li.querySelector('[data-odds-pack]').dataset.oddsPack,"
                           " li.querySelector('[data-odds-pack]').getBoundingClientRect().height])")
        want = [[it["name"], it["id"], str(it["pack"])] for it in items if it["pack"]]
        check([x[:3] for x in packs] == want and [x["name"] for x in items if x["pack"]] == ["루키 팩", "주전 팩", "에이스 팩", "스타 팩", "레전드 팩"],
              f"pack tiles {packs}")
        check(all(x[3] >= 44 for x in packs), f"확률 buttons under 44 px: {packs}")
        check("이미 있는 카드는 사본으로 한 장 더 쌓여요" in p.locator(".mt-packs-sec").inner_text(), "packs: copies, no refunds")
        prices = self.shop_prices_ok("shop")
        self.no_overflow("shop")
        self.shot("shop")
        self.shot_at(".mt-packs-sec", "shop-packs")
        # the 카드 팩 확률 dialog from a pack tile (pillar P3: no hidden odds)
        p.locator('[data-odds-pack="3"]').click()
        self.pack_odds_ok(3, "shop -> 에이스 팩 확률")
        self.no_overflow("pack odds")
        self.shot("pack-odds")
        p.locator("dialog[open] #pack-odds-4").check()
        self.pack_odds_ok(4, "shop -> 스타 팩 확률")
        self.close_dialog()
        s0 = self.save()
        p.locator('[data-buy="reroll1"]').click()
        p.wait_for_function("c => JSON.parse(localStorage.getItem('%s')).coins === c" % SAVE_KEY, arg=s0["coins"] - prices["reroll1"]["price"])
        s1 = self.save()
        check(s1["inv"]["reroll"] == s0["inv"]["reroll"] + 1, "reroll1 adds a ticket")
        self.inv_chip("reroll", s1["inv"]["reroll"])
        found, _s, _v = self.buy_seeded_pack("pack1", False, "루키 팩 (seeded)")
        self.no_overflow("pack reveal")
        self.shot("pack")
        self.close_dialog("확인")
        s2 = self.save()
        check(self.coins() == s2["coins"], "header coins after the pack")
        if self.w < 900:
            self.shot_at(".mt-feat-sec", "shop-scout")
        self.go_home_from_view()

    def bx_band_ok(self, label):
        """The 베스트 XI band (기록실 and the 베스트 XI screen, SPEC 3.12b): the current 베스트 XI's rating / 평균 /
        케미 / formation (logic.bestXIView), its 7 players as swap buttons, the next goal from logic.bestXIGoals
        with its rewardText (or 모든 목표 달성), the goal ladder (every goal of logic.BEST_XI_GOAL_IDS: received /
        ready / next / locked, its reward words), a claim button exactly when a reached goal is unclaimed (its label
        = what those goals give together: coins, MOM 티켓, 카드 선택권, 칭호), 베스트 XI 복사 and "베스트 XI로
        9경기" ([data-cup="-1"], practice). Returns logic's 베스트 XI state."""
        p = self.page
        bx = self.logic("bx")
        v = bx["view"]
        check(v, f"{label}: no 베스트 XI")
        check(num(p.locator(".mt-bx .mt-big").inner_text()) == v["rating"], f"{label}: band rating {p.locator('.mt-bx .mt-big').inner_text()!r}, 베스트 XI {v['rating']}")
        slant = norm(p.locator(".mt-bx .mt-slant").first.inner_text())
        check(f"평균 {v['avg']}" in slant and f"케미 {v['chem']} (+{v['chemBonus']})" in slant and v["name"] in slant, f"{label}: band line {slant!r} for {v}")
        shown = p.evaluate("() => [...document.querySelectorAll('.mt-bx .pitch [data-slot]')].map((e) => [e.tagName, (e.querySelector('.mini') || {}).dataset?.id || null])")
        check([x[0] for x in shown] == ["BUTTON"] * 7 and [x[1] for x in shown] == v["slots"], f"{label}: band pitch {shown} vs {v['slots']}")
        goal = norm(p.locator(".mt-bx .mt-bx-goal").inner_text())
        nxt = bx["next"]
        check([g["id"] for g in bx["goals"]] == BX_GOALS and all(g["rewardText"] for g in bx["goals"]), f"{label}: logic's goals {[g['id'] for g in bx['goals']]}")
        if nxt:
            check(f"다음 목표: 평점 {nxt['target']} · {nxt['rewardText']}" in goal and f"{max(0, nxt['target'] - bx['rating'])}점 남음" in goal,
                  f"{label}: goal line {goal!r} for {nxt}")
        else:
            check("모든 목표 달성" in goal, f"{label}: goal line {goal!r} with every goal reached")
        # the ladder: one step per goal, in order, in its state, with its reward for screen readers
        ladder = p.evaluate(JS_LADDER)
        check(len(ladder) == len(bx["goals"]), f"{label}: ladder of {len(ladder)} steps for {len(bx['goals'])} goals")
        for g, li in zip(bx["goals"], ladder):
            state = "is-got" if g["claimed"] else "is-ready" if g["done"] else "is-next" if nxt and g["id"] == nxt["id"] else "is-locked"
            check(li["cls"] == [state] and num(li["t"]) == g["target"] and g["rewardText"] in li["sr"],
                  f"{label}: ladder step {g['id']} {li} (want {state}, {g['target']}, {g['rewardText']!r})")
        ready = [g for g in bx["goals"] if g["done"] and not g["claimed"]]
        btn = p.locator('.mt-bx [data-act="bx-claim"]')
        check(btn.count() == (1 if ready else 0), f"{label}: claim button with {len(ready)} goals ready")
        if ready:
            want = reward_sum(ready)
            aria = norm(btn.get_attribute("aria-label"))
            check(aria == f"베스트 XI 목표 {len(ready)}개 달성 보상 받기: {reward_words(want, plus=False)}", f"{label}: claim button label {aria!r} for {want}")
            txt = norm(btn.inner_text())
            parts = ([f"{want['coins']:,}"] if want["coins"] else []) + ([f"MOM {want['mom']}장"] if want["mom"] else []) \
                + ([f"선택권 {want['pick']}장"] if want["pick"] else []) + (["칭호"] if want["titles"] else [])
            check(all(x in txt for x in parts), f"{label}: claim button {txt!r}, want {parts}")
        cup = p.locator('.mt-bx .mt-cup-go[data-cup="-1"]')
        check(cup.count() == 1 and norm(cup.inner_text()) == "베스트 XI로 9경기", f"{label}: 베스트 XI로 9경기 button")
        check(p.locator(".mt-bx [data-cup]").count() == 1, f"{label}: the band's only 9경기 button is the 베스트 XI's")
        check(norm(p.locator(".mt-bx .mt-bx-prac").inner_text()) == "9경기는 연습 경기라 코인이 없어요", f"{label}: practice note")
        check(p.locator(".mt-bx #bx-copy").count() == 1, f"{label}: 베스트 XI 복사")
        return bx

    def s_records(self):
        p = self.page
        s = self.save()
        p.locator("#tile-records").click()
        self.wait_view("records", ".mt-best")
        # the 베스트 XI band comes first (SPEC 3.13); with one draft it is that team
        check(p.locator(".mt-wrap > .mt-bx").count() == 1 and p.evaluate(
            "() => { const b = document.querySelector('.mt-wrap > .mt-bx'), c = document.querySelector('.mt-rec-cols');"
            " return !!(b && c && (b.compareDocumentPosition(c) & Node.DOCUMENT_POSITION_FOLLOWING)); }"), "기록실: the 베스트 XI band before the rest")
        bx = self.bx_band_ok("기록실")
        check(bx["view"]["slots"] == s["best"]["ids"] and bx["rating"] == s["best"]["rating"], "기록실: the 베스트 XI = the only draft so far")
        check(norm(p.locator(".mt-best .mt-cup-res").inner_text()) == f"최고 드래프트 기록 {s['best']['rating']}", f"best draft line {p.locator('.mt-best .mt-cup-res').inner_text()!r}")
        at = s["history"][0]["at"]
        check(p.locator(f'.mt-hist-cup[data-cup="{at}"]').count() == 1, "the draft's own 9경기 button is on its history row")
        check(p.locator(".mt-hist-row").count() == len(s["history"]) == 1, "history rows")
        check(p.locator(".mt-stat").count() == 6, "6 stats tiles")
        check(p.locator(".mt-ab .slot.is-filled").count() >= 1, "도감 베스트 7 pitch")
        self.no_overflow("records")
        self.shot("records")
        # 베스트 XI 복사 (pillar P5): logic.shareBestXIText
        text = self.copied(lambda: p.locator("#bx-copy").click())
        check(text == bx["share"], f"베스트 XI 복사: {text!r} != {bx['share']!r}")
        lines = text.split("\n")
        v = bx["view"]
        check(lines[0] == f"[연구실 드림팀] 베스트 XI 팀 평점 {v['rating']} · 평균 {v['avg']} · 케미 {v['chem']} (+{v['chemBonus']}) · {v['name']}"
              and lines[-1] == "/// LAB FOOTBALL CUP", f"베스트 XI share text {lines}")
        p.locator(".mt-hist-row").first.click()
        p.wait_for_selector("dialog[open] .mt-team .pitch")
        self.no_overflow("history dialog")
        self.close_dialog("닫기")
        p.evaluate("() => document.querySelector('.mt-rec-side').scrollIntoView({ block: 'start' })")
        self.shot("records-side")
        # 플레이 데이터 (SPEC 3.13b): one row per hypothesis, the numbers this test counted itself
        m = s["metrics"]
        check(m["picks"] == self.picks == 7 and m["nonTopPicks"] == self.non_top, f"H1: metrics {m['picks']} / {m['nonTopPicks']}, counted here {self.picks} / {self.non_top}")
        check(m["drafts"] == 1 and m["timedDrafts"] == 1 and m["draftMs"] > 0 and m["draftsSawLegend"] == 1, f"H3 / H4 metrics {m}")
        check(m["bestXISwaps"] == 0 and m["activeDays"] == 1 and m["packsByGrade"] == [1, 0, 0, 0, 0] and m["cupOfficial"] == 0 and m["cupPractice"] == 0, f"H5-H7 metrics {m}")
        rows = p.evaluate("() => [...document.querySelectorAll('.mt-play-sec .mt-play-row')].map((li) => [li.querySelector('.mt-play-h').textContent.trim(),"
                          " li.querySelector('.mt-play-v').textContent.replace(/\\s+/g, ''), (li.querySelector('.mt-play-sub') || {}).textContent || ''])")
        check([r[0] for r in rows] == ["H1", "H3", "H4", "H5", "H6", "H7"], f"플레이 데이터 rows {[r[0] for r in rows]}")
        h1 = math.floor(self.non_top / self.picks * 100 + 0.5)
        check(rows[0][1] == f"{h1}%" and norm(rows[0][2]) == f"픽 7번 중 {self.non_top}번 · 리롤 판당 1.0회", f"H1 row {rows[0]}")
        check(norm(rows[1][2]) == "시간을 잰 판 1번", f"H3 row {rows[1]}")
        check(rows[2][1] == "100%" and norm(rows[2][2]) == "1판 중 1판", f"H4 row {rows[2]} (the seeded first pack showed a 레전드)")
        check(rows[3][1] == "0번·1일" and rows[4][1] == "1팩" and rows[5][1] == "0공식/0연습", f"H5-H7 rows {rows[3:]}")
        text = self.copied(lambda: p.locator("#play-copy").click())
        check(text == self.logic("metricsText"), f"플레이 데이터 복사: {text!r}")
        lines = text.split("\n")
        check(lines[0] == f"[연구실 드림팀] 플레이 데이터 · {datetime.date.today().isoformat()}" and lines[-1] == "/// 연구실 드림팀 플레이 데이터"
              and lines[1] == f"H1 고민한 픽 비율: {h1}% (픽 7번 중 {self.non_top}번 · 리롤 판당 1.0회)"
              and lines[3] == "H4 레전드를 본 판 비율: 100% (1판 중 1판)"
              and lines[5] == "H6 팩 구매 (등급별): 1팩 (루키 1 · 주전 0 · 에이스 0 · 스타 0 · 레전드 0)"
              and lines[6] == "H7 9경기 실행 (공식/연습): 공식 0번 · 연습 0번", f"플레이 데이터 text {lines}")
        self.no_overflow("records, 플레이 데이터")
        self.shot_at(".mt-play-sec", "records-play")
        self.go_home_from_view()

    def s_bestxi(self):
        """The 베스트 XI screen from the lobby tile (SPEC 3.12b): the band and the 도감 section; a slot swapped for a
        drafted card through the swap dialog (logic.bestXICandidates, best first; the same card may stand in two
        slots); then "베스트 XI로 9경기": the cup with the 베스트 XI selected (at -1), a practice run forced
        through a seeded Math.random - the screen and 결과 복사 equal sim.cupPractice / cupShareText - that
        writes nothing."""
        p = self.page
        p.locator("#tile-bestxi").click()
        self.wait_view("bestxi", ".mt-bx")
        check(norm(p.locator(".view-head h1").inner_text()) == "베스트 XI" and norm(p.locator(".view-head .en").inner_text()) == "BEST XI", "베스트 XI view head")
        bx = self.bx_band_ok("베스트 XI screen")
        fig = norm(p.locator(".mt-bxc-fig").inner_text())
        check(f"수집 {bx['owned']}/84" in fig and f"카드 총 {bx['total']}장" in fig, f"도감 section {fig!r}")
        pos = p.evaluate("() => Object.fromEntries([...document.querySelectorAll('.mt-bxc-pos li')].map((li) => [li.querySelector('.mt-pos').textContent.trim(), parseInt(li.querySelector('em').textContent, 10)]))")
        check(pos == bx["pos"], f"도감 cards by position {pos} != {bx['pos']}")
        check(p.locator('.mt-bxc [data-act="album"]').count() == 1 and p.locator('.mt-bxc [data-act="shop"]').count() == 1, "도감 보기 / 상점 가기")
        self.no_overflow("베스트 XI screen")
        self.shot("bestxi")
        # a slot whose candidates include a card of the drafted team standing in another slot
        drafted = self.save()["history"][0]["ids"]
        slots = bx["view"]["slots"]
        pick = None
        for i in range(7):
            cands = self.logic("cands", i)
            c = next((x for x in cands if x["id"] in drafted and x["id"] != slots[i]), None)
            if c:
                pick = (i, c, cands)
                break
        check(pick, f"no 베스트 XI slot can take another drafted card: {slots}")
        i, c, cands = pick
        p.locator(f'.mt-bx .pitch [data-slot="{i}"]').click()
        p.wait_for_selector("dialog[open] .mt-swap")
        listed = p.evaluate("() => [...document.querySelectorAll('dialog[open] [data-bx-pick]')].map((b) => [b.dataset.bxPick,"
                            " parseInt(b.querySelector('.mt-swap-r b').textContent, 10), !!b.querySelector('.mt-swap-also')])")
        check([x[0] for x in listed] == [x["id"] for x in cands] and [x[1] for x in listed] == [x["rating"] for x in cands],
              f"swap list {listed} != logic.bestXICandidates {[(x['id'], x['rating']) for x in cands]}")
        check(all(also == (cid in slots) for cid, _r, also in listed), f"'다른 자리에도 있어요' marks {listed} (slots {slots})")
        self.no_overflow("베스트 XI swap dialog")
        self.shot("bestxi-swap")
        before = bx["rating"]
        p.locator(f'dialog[open] [data-bx-pick="{c["id"]}"]').click()
        p.wait_for_function("([k, i, id]) => JSON.parse(localStorage.getItem(k)).bestXI.slots[i] === id", arg=[SAVE_KEY, i, c["id"]])
        p.wait_for_function(JS_TOAST, arg=f"베스트 XI 팀 평점 {before} → {c['rating']}", timeout=5000)
        s = self.save()
        check(s["metrics"]["bestXISwaps"] == 1 and s["best"]["ids"] == drafted, f"a swap counts once ({s['metrics']['bestXISwaps']}) and leaves the drafted record alone")
        bx = self.bx_band_ok("베스트 XI screen after a swap")
        check(bx["rating"] == c["rating"] and bx["view"]["slots"].count(c["id"]) == slots.count(c["id"]) + 1, f"after the swap: {bx['view']}")
        self.notes.append(f"베스트 XI slot {i} -> {c['id']} (drafted card), rating {before} -> {c['rating']}")
        # 베스트 XI로 9경기: the cup with the 베스트 XI (at -1), a practice run
        p.locator('.mt-bx .mt-cup-go[data-cup="-1"]').click()
        self.wait_view("cup", "#cup-start")
        rep = self.bestxi_setup_ok("from the 베스트 XI screen", bx)
        self.no_overflow("cup setup with the 베스트 XI")
        self.shot("cup-bestxi-setup")
        self.bestxi_run(rep, "베스트 XI practice (reduced motion)")
        self.shot("cup-bestxi-final")
        self.go_home_from_view()

    def bestxi_setup_ok(self, label, bx):
        """The cup setup with the 베스트 XI selected: dream mode, #cup-team = 'bestxi', the practice status line,
        the start label, its rating and lineup (with the swaps), and 베스트 XI named in 3 group matches. Returns
        the lab it replaces (sim.defaultReplaced, preselected)."""
        p = self.page
        check(p.locator("#cup-mode-dream").is_checked() and p.locator("#cup-team").input_value() == "bestxi", f"{label}: #cup-team {p.locator('#cup-team').input_value()!r}")
        st = norm(p.locator(".cup-status").inner_text())
        check(p.locator(".cup-status.is-bestxi").count() == 1 and "베스트 XI 출전" in st and "연습 경기라 코인은 없어요" in st, f"{label}: status {st!r}")
        check(norm(p.locator("#cup-start").inner_text()) == "베스트 XI로 연습 시작", f"{label}: start label {p.locator('#cup-start').inner_text()!r}")
        check(re.sub(r"\s+", "", p.locator(".cup-team-r").inner_text()) == f"{bx['rating']}베스트XI평점", f"{label}: rating {p.locator('.cup-team-r').inner_text()!r}")
        ids = p.evaluate("() => [...document.querySelectorAll('.cup-team-pitch .slot')].map((e) => (e.querySelector('.mini') || {}).dataset?.id || null)")
        check(ids == bx["view"]["slots"], f"{label}: the setup pitch {ids} != the 베스트 XI {bx['view']['slots']}")
        sched = p.evaluate(JS_CUP_SCHED)
        check(sum(BEST_XI.replace(" ", "") in (x["a"], x["b"]) for x in sched) == 3, f"{label}: 베스트 XI in 3 group matches: {sched}")
        rep = p.evaluate("() => (document.querySelector('input[name=\"cup-rep\"]:checked') || {}).value || null")
        want = p.evaluate("async (ids) => (await import('/game/sim.js')).defaultReplaced(ids)", bx["view"]["slots"])
        check(rep == want, f"{label}: lab {rep} preselected, sim.defaultReplaced says {want}")
        return rep

    def bestxi_run(self, rep, label, skip=False):
        """#cup-start with a seeded Math.random: the 베스트 XI's practice run must show exactly sim.cupPractice
        (at -1) of that seed, call the team 베스트 XI (never 드림팀), pay and store nothing; 결과 복사 then copies
        sim.cupShareText of that cup."""
        p = self.page
        raw0 = p.evaluate(JS_RAW_SAVE, SAVE_KEY)
        coins0 = self.coins()
        seed = 9000 + self.w
        want = p.evaluate(JS_PREDICT_CUP, [SAVE_KEY, "dream", -1, rep, seed])
        self.seeded_click("#cup-start", seed, ".view-head h1")
        if skip:
            p.wait_for_selector("#cup-skip")
            check(p.locator("#cup-copy").count() == 0, f"{label}: no 결과 복사 while the matches are revealed")
            p.locator("#cup-skip").click()
        p.wait_for_selector(".cup-ban-t")
        v = self.cup_ok(label, "dream", rep, dt=BEST_XI)
        check(self.run_rows() == want["rows"], f"{label}: the screen {self.run_rows()} != sim.cupPractice {want['rows']}")
        check(v["chips"][0] == "베스트 XI 출전" and "연습 경기" in v["chips"], f"{label}: chips {v['chips']}")
        check(v["prize"].startswith(f"{BEST_XI} {CUP_VIEW_PLACE[want['place']]}") and v["prize"].endswith("연습 경기 · 코인 없음"), f"{label}: prize line {v['prize']!r}")
        text = self.copied(lambda: p.locator("#cup-copy").click())
        check(text == want["text"], f"{label}: 결과 복사 {text!r} != sim.cupShareText {want['text']!r}")
        first = text.split("\n")[0]
        check(first.startswith(f"[연구실 드림팀] 9경기 시뮬레이션 · {BEST_XI} ") and first.endswith("· 연습 경기") and "드림팀 " not in first.split("·", 1)[1],
              f"{label}: first line {first!r}")
        check(p.evaluate(JS_RAW_SAVE, SAVE_KEY) == raw0 and self.coins() == coins0, f"{label}: a 베스트 XI run pays and stores nothing")
        self.no_overflow(f"cup final ({label})")
        self.notes.append(f"{label}: 베스트 XI {CUP_VIEW_PLACE[want['place']]} replacing {rep}")
        return v

    def s_cup_instant(self):
        """9경기 시뮬레이션 under reduced motion: the 대회 현황 link (#lb-cup-sim) runs 남은 경기 예측 at once -
        every match shown, no LIVE board, no skip button - and a practice run writes nothing."""
        p = self.page
        raw0 = p.evaluate(JS_RAW_SAVE, SAVE_KEY)
        coins0 = self.coins()
        p.locator("#lb-cup-sim").click()
        self.wait_view("cup", ".cup-ban-t")
        check(p.locator("#cup-skip").count() == 0 and p.locator(".cup-live").count() == 0, "reduced motion: no LIVE board, no skip")
        self.cup_ok("rest under reduced motion", "rest")
        self.no_overflow("cup (reduced motion)")
        self.shot("cup-instant")
        self.shot_at("#cup-table", "cup-instant-table")
        self.go_home_from_view()
        check(p.evaluate(JS_RAW_SAVE, SAVE_KEY) == raw0 and self.coins() == coins0, "a practice run writes nothing")

    def cup_ok(self, label, mode, replaced=None, dt="드림팀"):
        """The finished cup screen (after the reveal or a skip): the 9 result rows in play order with the
        poster's pairings (the dream team - `dt`: 드림팀, or 베스트 XI - in the replaced lab's place), 01-04 as
        실제 결과 in `rest` only, every simulated score backed by as many scorer minutes and a MOM, PK only
        after a knockout draw, the 리그 순위 table recomputed from the 6 group rows, the stepladder (3rd v 4th
        -> 2nd v winner -> 1st v winner), the final places, the banner and its 결과 복사 button. Returns the
        screen (JS_CUP_VIEW)."""
        v = self.page.evaluate(JS_CUP_VIEW)

        def name(code):
            return dt if mode == "dream" and code == replaced else LAB_NAME[code]

        rows = v["rows"]
        check([r["i"] for r in rows] == list(range(9)), f"{label}: rows {[r['i'] for r in rows]}")
        check(all(r["done"] and not r["live"] for r in rows), f"{label}: every match finished")
        check([r["no"] for r in rows] == [g[0] for g in CUP_GROUP] + CUP_KO, f"{label}: match labels {[r['no'] for r in rows]}")
        check([r["ko"] for r in rows] == [False] * 6 + [True] * 3, f"{label}: group / knockout rows")
        for k, (no, a, b) in enumerate(CUP_GROUP):
            r = rows[k]
            check((r["a"], r["b"]) == (name(a), name(b)), f"{label}: {no} is {r['a']} v {r['b']}, want {name(a)} v {name(b)}")
            real = mode == "rest" and no in RESULTS
            check(r["real"] == real and (r["realTag"] == "실제 결과") == real, f"{label}: {no} real {r['real']} / tag {r['realTag']!r}")
            if real:
                want, mom = RESULTS[no]
                check({r["a"]: int(r["ga"]), r["b"]: int(r["gb"])} == want and r["mom"] == mom, f"{label}: real {no} shows {r}")
        for r in rows:
            ga, gb = int(r["ga"]), int(r["gb"])
            if not r["real"]:
                check((r["sa"], r["sb"]) == (ga, gb), f"{label}: {r['no']} {ga}:{gb} with scorer minutes {r['sa']} / {r['sb']}")
                check(bool(r["mom"]), f"{label}: {r['no']} has no MOM")
            if not r["ko"]:
                check(r["pk"] is None, f"{label}: PK in the group ({r['no']})")
                check(r["win"] == (r["a"] if ga > gb else r["b"] if gb > ga else None), f"{label}: winner of {r['no']} is {r['win']}")
                continue
            check(r["win"] in (r["a"], r["b"]), f"{label}: {r['no']} has no winner")
            if ga != gb:
                check(r["pk"] is None and r["win"] == (r["a"] if ga > gb else r["b"]), f"{label}: {r['no']} {ga}:{gb} PK {r['pk']} winner {r['win']}")
            else:
                m = re.match(r"PK (\d+):(\d+)", norm(r["pk"]))
                check(m, f"{label}: a knockout draw needs a shootout ({r['no']} {ga}:{gb}, {r['pk']!r})")
                pa, pb = int(m.group(1)), int(m.group(2))
                if pa != pb:
                    check(r["win"] == (r["a"] if pa > pb else r["b"]), f"{label}: {r['no']} PK {pa}:{pb} winner {r['win']}")
                else:
                    check("동전 던지기" in r["pk"], f"{label}: level shootout without the coin flip note: {r['pk']!r}")
        # 리그 순위 from the 6 group rows
        tab = {}
        for r in rows[:6]:
            ga, gb = int(r["ga"]), int(r["gb"])
            for me, gf, ga_ in ((r["a"], ga, gb), (r["b"], gb, ga)):
                t = tab.setdefault(me, {"p": 0, "w": 0, "d": 0, "l": 0, "gf": 0, "ga": 0})
                t["p"] += 1
                t["gf"] += gf
                t["ga"] += ga_
                t["w" if gf > ga_ else "l" if gf < ga_ else "d"] += 1
        check(len(v["table"]) == 4 and {t["team"] for t in v["table"]} == set(tab), f"{label}: table teams {[t['team'] for t in v['table']]}")
        prev = None
        for i, t in enumerate(v["table"]):
            e = tab[t["team"]]
            want = [str(i + 1), str(e["p"]), str(e["w"]), str(e["d"]), str(e["l"]), str(e["gf"]), str(e["ga"]),
                    "%+d" % (e["gf"] - e["ga"]) if e["gf"] != e["ga"] else "0", str(3 * e["w"] + e["d"])]
            got = [norm(c) for c in [t["cells"][0]] + t["cells"][2:]]
            check(got == want, f"{label}: table row {t['team']}: {got}, from the results {want}")
            key = (3 * e["w"] + e["d"], e["gf"] - e["ga"], e["gf"])
            check(prev is None or prev >= key, f"{label}: table order (pts, gd, gf) {prev} before {key}")
            prev = key
        # the stepladder and the final places
        order = [t["team"] for t in v["table"]]
        m34, m23, mf = rows[6], rows[7], rows[8]

        def loser(m):
            return m["b"] if m["win"] == m["a"] else m["a"]

        check((m34["a"], m34["b"]) == (order[2], order[3]), f"{label}: 3·4위전 {m34['a']} v {m34['b']}, table {order}")
        check((m23["a"], m23["b"]) == (order[1], m34["win"]), f"{label}: 2·3위전 {m23['a']} v {m23['b']}")
        check((mf["a"], mf["b"]) == (order[0], m23["win"]), f"{label}: 결승전 {mf['a']} v {mf['b']}")
        places = [mf["win"], loser(mf), loser(m23), loser(m34)]
        check(v["places"] == [[str(i + 1), places[i], CUP_VIEW_PLACE[i + 1]] for i in range(4)], f"{label}: places {v['places']}, want {places}")
        champ = places[0]
        check(norm(v["banner"]) == (f"{dt} 우승!" if champ == dt else f"우승 {champ}"), f"{label}: banner {v['banner']!r} for {champ}")
        check(v["title"] == "9경기 시뮬레이션" and v["en"] == "CUP SIMULATION", f"{label}: view head {v['title']!r} / {v['en']!r}")
        check(not v["live"] and v["skip"] == 0, f"{label}: the LIVE board is gone at the end")
        if mode == "dream":
            check(v["prize"] and (f"{dt} 우승" if champ == dt else f"{dt} ") in v["prize"], f"{label}: prize line {v['prize']!r}")
            other = "드림팀" if dt == BEST_XI else BEST_XI
            check(all(other not in (r["a"], r["b"]) for r in rows) and other not in (v["banner"] or ""), f"{label}: {other} on a {dt} run")
        else:
            check(v["prize"] is None, f"{label}: no prize line outside the dream mode")
        # 결과 복사 (pillar P5) sits on the banner once the result is out
        check(self.page.locator(".cup-ban #cup-copy").count() == 1 and norm(self.page.locator("#cup-copy").inner_text()) == "결과 복사",
              f"{label}: 결과 복사 on the banner")
        return v

    def achievements_ok(self, label):
        """미션 > 업적 (SPEC 3.14): logic.achievementList in order - the SPEC 3.14 ten, cupWin (SPEC 3.19) and the 베스트
        XI goals of logic.BEST_XI_GOAL_IDS (SPEC 3.12b, DEC-0014) = ACHIEVEMENTS -, each row with its reward (coins, or
        DEC-0014's items and 칭호: the words of logic's rewardText) and its state; the earned 칭호 (logic.titleOf) in
        the 업적 line. Returns logic's rows."""
        p = self.page
        a = self.logic("ach")
        rows = a["rows"]
        check([r["id"] for r in rows] == ACHIEVEMENTS and a["goalIds"] == BX_GOALS, f"{label}: logic's achievements {[r['id'] for r in rows]} / goals {a['goalIds']}")
        shown = p.evaluate("""() => [...document.querySelectorAll('[data-claim-a]')].map((b) => {
          const li = b.closest('.mt-mis');
          return { id: b.dataset.claimA, disabled: b.disabled, aria: b.getAttribute('aria-label') || '',
                   rw: ((li && li.querySelector('.mt-mis-rw')) || {}).textContent || '', items: !!(li && li.classList.contains('has-items')) };
        })""")
        check([x["id"] for x in shown] == ACHIEVEMENTS, f"{label}: {len(shown)} achievements on screen {[x['id'] for x in shown]}")
        for r, x in zip(rows, shown):
            items = bool(r["rewardItems"]["mom"] or r["rewardItems"]["pick"] or r["rewardTitle"])
            words = r["rewardText"].lstrip("+")
            check(r["rewardText"] and words in norm(x["aria"]) and x["disabled"] == (not (r["done"] and not r["claimed"])) and x["items"] == items,
                  f"{label}: {r['id']} row {x} for {r['rewardText']!r} (done {r['done']}, claimed {r['claimed']})")
            if items:
                rw = norm(x["rw"])
                want = reward_sum([r])
                for part in ([f"MOM 티켓 {want['mom']}장"] if want["mom"] else []) + ([f"카드 선택권 {want['pick']}장"] if want["pick"] else []) \
                        + [f"칭호 {t}" for t in want["titles"]]:
                    check(part in rw, f"{label}: {r['id']} shows {rw!r}, want {part!r}")
            else:
                check(num(x["rw"]) == r["reward"], f"{label}: {r['id']} shows {x['rw']!r}, want {r['reward']} coins")
        badge = p.locator(".mt-mis-title .title-badge-t")
        if a["title"]:
            check(badge.count() == 1 and norm(badge.inner_text()) == a["title"], f"{label}: the 칭호 {a['title']!r} in the 업적 line")
        else:
            check(p.locator(".mt-mis-title").count() == 0, f"{label}: a 칭호 badge without a 칭호")
        return rows

    def s_missions(self):
        p = self.page
        p.locator("#tile-missions").click()
        self.wait_view("missions", ".mt-mis-list")
        # 20 achievements: the SPEC 3.14 ten, cupWin (SPEC 3.19) and the 9 베스트 XI goals (SPEC 3.12b, DEC-0014)
        n_m = p.locator("[data-claim-m]").count()
        check(n_m == 3, f"3 missions (got {n_m})")
        self.achievements_ok("missions")
        self.no_overflow("missions")
        self.shot("missions")
        first = p.locator('[data-claim-a="first"]')
        check(first.is_enabled(), "첫 드래프트 완료 should be claimable")
        c0 = self.save()["coins"]
        first.click()
        p.wait_for_function("c => JSON.parse(localStorage.getItem('%s')).coins === c" % SAVE_KEY, arg=c0 + 100)
        check(p.locator('[data-claim-a="first"]').is_disabled(), "claimed achievement button disabled")
        more = p.locator("[data-claim-m]:not([disabled]), [data-claim-a]:not([disabled])").count()
        if more:
            p.locator('[data-act="claim-all"]').click()
            p.wait_for_function("() => !document.querySelector('[data-claim-m]:not([disabled]), [data-claim-a]:not([disabled])')")
        s = self.save()
        check("first" in s["ach"]["claimed"], "achievement claimed")
        check(p.locator("#hdr-claim").is_hidden(), "header claim badge should be gone")
        self.notes.append(f"missions: claimed first + {more} more")
        self.shot("missions-claimed")
        if self.w < 900:
            self.shot_at("#mt-ach-h", "missions-ach")
        self.go_home_from_view()

    def s_settings(self):
        p = self.page
        p.locator("#btn-settings").click()
        p.wait_for_selector("dialog[open] #set-backup-text")
        for i in ("set-sound", "set-fast", "set-backup-copy", "set-backup-text", "set-restore-text", "set-restore-btn", "set-reset"):
            check(p.locator(f"#{i}").count() == 1, f"#{i}")
        code = p.locator("#set-backup-text").input_value()
        check(code.startswith("LDT1."), f"backup code {code[:12]!r}")
        s0 = self.save()
        info = self.logic("import", code)
        check(info and info["coins"] == s0["coins"] and info["owned"] == self.logic("owned") and info["copies"] == s0["copies"], f"backup decodes to {info}")
        check("이 기기에 저장됨" in p.locator("#set-status").inner_text(), "save status (local)")
        self.no_overflow("settings")
        self.shot("settings")
        # 백업 코드 복사 -> clipboard or the fallback dialog on top of settings
        p.locator("#set-backup-copy").click()
        p.wait_for_function(
            "() => document.querySelectorAll('dialog[open]').length > 1"
            " || [...document.querySelectorAll('.toast')].some((t) => t.textContent.includes('복사했어요'))",
            timeout=8000,
        )
        if self.dialog_count() > 1:
            check(p.locator("dialog[open] #copy-fallback").input_value() == code, "backup fallback text")
            self.no_overflow("backup copy fallback")
            self.close_dialog("닫기")
        # a bad code is refused with a message
        p.locator("#set-restore-text").fill("LDT1.this-is-not-a-backup")
        p.locator("#set-restore-btn").click()
        check("읽을 수 없어요" in p.locator("#set-restore-msg").inner_text(), "bad backup message")
        # change something, then restore the code taken above
        p.locator("#set-sound").uncheck()
        p.wait_for_function("() => JSON.parse(localStorage.getItem('%s')).settings.sound === false" % SAVE_KEY)
        check(p.locator("#btn-sound").get_attribute("aria-pressed") == "false", "#btn-sound follows the setting")
        p.locator("#set-restore-text").fill(code)
        p.locator("#set-restore-btn").click()
        p.wait_for_function("() => document.querySelectorAll('dialog[open]').length === 2")
        self.no_overflow("restore confirm")
        self.close_dialog("불러오기")
        p.wait_for_function("() => !document.querySelector('dialog[open]')")
        p.wait_for_function("() => [...document.querySelectorAll('.toast')].some((t) => t.textContent.includes('백업을 불러왔어요'))")
        s = self.save()
        check(s["settings"]["sound"] is True and s["coins"] == s0["coins"], f"restored save: sound {s['settings']['sound']} coins {s['coins']}")
        check(s["rev"] > s0["rev"], "rev only grows")
        check(p.locator("#btn-sound").get_attribute("aria-pressed") == "true", "#btn-sound after restore")
        self.lobby_ready()

    def s_reload(self):
        p = self.page
        s0 = self.save()
        owned = self.logic("owned")
        roll = s0["current"]["roll"]["cards"]
        # back to the draft (이어하기); a card with several open slots waits for its slot, then a reload
        check(norm(p.locator("#btn-start").inner_text()) == "이어하기 (0/7)", "CTA with the draft in progress")
        p.locator("#btn-start").click()
        self.wait_view("draft", "#dr-cards .dr-cs[data-card]")
        self.roll_ok("back in the draft from the lobby")
        multi = p.evaluate(JS_MULTI_SLOT)
        if multi >= 0:
            p.locator("#dr-cards .dr-cs[data-card] .card").nth(multi).click()
            p.wait_for_selector("#dr-pitch .slot.is-hl")
            self.roll_ok("with a card waiting for its slot")
        self.notes.append(f"reload {'with a card selected' if multi >= 0 else 'with the roll showing'}")
        p.reload(wait_until="networkidle")
        self.wait_view("draft", "#dr-cards .dr-cs[data-card]")
        self.fonts_ready()
        dom = p.evaluate("() => [...document.querySelectorAll('#dr-cards .dr-cs[data-card]')].map((e) => e.dataset.card)")
        check(dom == roll, f"after reload the roll shows {dom}, saved {roll}")
        back = self.roll_ok("after reload")
        check(p.locator("#dr-cards .dr-cs.is-sel").count() == 0 and p.locator("#dr-pitch .slot.is-hl").count() == 0,
              "a selection does not survive a reload")
        check(back["squad"] == s0["current"]["roll"]["squad"] and back["mom"] == s0["current"]["roll"]["mom"], "the same roll after reload")
        check(self.coins() == s0["coins"], f"coins after reload {self.coins()} != {s0['coins']}")
        self.inv_chip("reroll", s0["inv"]["reroll"])
        self.no_overflow("draft after reload")
        self.shot("reload")
        p.locator('#dr-panel [data-act="home"]').click()
        self.lobby_ready()
        check(num(p.locator("#tile-album .lb-big").inner_text()) == owned, "도감 count after reload")

    def s_free_spin(self):
        """No dead end (SPEC 3.6, 2026-12-18): with fewer coins than logic.SPIN_COST a spin is free - the button
        reads 무료 스핀 with the line under it, the coins stay and current.spinSpent does not grow - and the
        lobby's line beside the draft button says spins are free. The draft in progress (its MOM roll showing)
        gets one pick through the UI, then the save is given SPIN_COST - 1 coins (localStorage, then a reload)."""
        p = self.page
        cost = self.spin_cost()
        p.locator("#btn-start").click()
        self.wait_view("draft", "#dr-cards .dr-cs[data-card]")
        self.pick_first(False)
        check(not self.spin_ui_ok("before the coins run short"), "the draft could still pay here")
        s = self.save()
        s["coins"] = cost - 1
        p.evaluate("(s) => localStorage.setItem('%s', JSON.stringify(s))" % SAVE_KEY, s)
        p.reload(wait_until="networkidle")
        self.wait_view("draft", "#dr-spin:not([disabled])")
        self.fonts_ready()
        check(self.coins() == cost - 1, f"coins from the edited save: {self.coins()}")
        check(self.spin_ui_ok("fewer coins than a spin costs"), "a spin must be free below SPIN_COST")
        self.no_overflow("draft with a free spin")
        self.shot("draft-free")
        before = self.save()
        p.locator("#dr-spin").click()
        p.wait_for_function(JS_ROLL_DONE)
        self.roll_ok("after a free spin")
        check(self.spun(before, "a free spin") == 0 and self.save()["coins"] == cost - 1, "a free spin keeps the coins")
        p.locator('#dr-panel [data-act="home"]').click()
        self.lobby_ready()
        sub = p.locator(".lb-cta-sub")
        check(sub.is_visible() and norm(sub.inner_text()) == f"코인 {cost} 미만 · 스핀 무료", f"lobby line with {cost - 1} coins: {sub.inner_text()!r}")
        self.notes.append(f"free spin with {cost - 1} coins (SPIN_COST {cost})")

    def s_abandon(self):
        p = self.page
        p.locator("#btn-start").click()
        self.wait_view("draft", "#dr-abandon")
        p.locator("#dr-abandon").click()
        p.wait_for_selector("dialog[open] .dlg-text")
        self.close_dialog("포기하기")
        self.lobby_ready()
        check(self.save()["current"] is None, "abandon clears the draft")
        check(norm(p.locator("#btn-start").inner_text()) == "드림팀 드래프트", "CTA after abandon")

    def s_reset(self):
        p = self.page
        s0 = self.save()
        p.locator("#btn-settings").click()
        p.wait_for_selector("dialog[open] #set-reset")
        p.locator("#set-reset").click()
        p.wait_for_function("() => document.querySelectorAll('dialog[open]').length === 2")
        self.close_dialog("취소")
        check(self.save()["coins"] == s0["coins"], "cancel keeps the save")
        p.locator("#set-reset").click()
        p.wait_for_function("() => document.querySelectorAll('dialog[open]').length === 2")
        self.close_dialog("다음")
        p.wait_for_function("() => document.querySelectorAll('dialog[open]').length === 2")
        check("되돌릴 수 없어요" in self.top_dialog().inner_text(), "second reset confirmation")
        self.no_overflow("reset confirmation")
        self.close_dialog("모두 지우기")
        p.wait_for_function("() => !document.querySelector('dialog[open]')")
        self.lobby_ready()
        s = self.save()
        check(s["coins"] == 300 and s["owned"] == {} and s["copies"] == {} and s["codes"] == [] and s["best"] is None and s["bestXI"] is None,
              "reset gives a fresh save")
        check(s["rev"] > s0["rev"], "rev only grows after a reset")
        check(self.coins() == 300 and num(p.locator("#tile-album .lb-big").inner_text()) == 0, "lobby after reset")

    def scout_buy(self, f, had, label):
        """Buy 오늘의 스카우트 card `f` ({id, price}) that has `had` copies in the 도감: the confirm says what it
        adds, the reveal shows NEW (a new card) or ×N, the 도감 gains one copy, the price is paid, and the card
        cannot be bought again today (영입 완료, 오늘 데려옴)."""
        p = self.page
        c0 = self.save()["coins"]
        btn = p.locator(f'[data-feat="{f["id"]}"]')
        st = norm(p.locator(f'.mt-feat-item:has([data-feat="{f["id"]}"]) .mt-feat-st').inner_text())
        check(st == (f"도감 ×{had}" if had else "새 카드"), f"{label}: status {st!r} with {had} copies")
        check(btn.is_enabled(), f"{label}: an affordable featured card can be bought")
        btn.click()
        p.wait_for_selector("dialog[open] .dlg-text")
        txt = norm(self.top_dialog().inner_text())
        check("영입할까요" in txt and (f"도감에 한 장 더 쌓여요 (지금 {had}장)." if had else "도감에 새 카드로 들어가요.") in txt, f"{label}: confirm {txt!r}")
        self.no_overflow("scout confirm")
        if not had:
            self.shot("scout-confirm")
        self.close_dialog("영입하기")
        v = self.reveal_ok(label, {f["id"]: had}, [f["id"]])
        note = "새 카드 · 도감에 들어갔어요" if not had else f"도감 ×{had + 1} · 한 장 더"
        check(v["cards"][0]["note"] == note, f"{label}: reveal note {v['cards'][0]['note']!r}")
        self.no_overflow("scout reveal")
        self.shot("scout-reveal" if not had else "scout-reveal-copy")
        s2 = self.save()
        check(s2["coins"] == c0 - f["price"] and f["id"] in s2["scout"]["ids"] and s2["scout"]["date"] == datetime.date.today().isoformat(),
              f"{label}: coins {c0} -> {s2['coins']} (price {f['price']}), scout {s2['scout']}")
        self.close_dialog("확인")
        check(btn.is_disabled() and "영입 완료" in norm(btn.inner_text()), f"{label}: bought today: {btn.inner_text()!r}")
        check(p.locator(f'.mt-feat-item.is-bought:has([data-feat="{f["id"]}"]) .card-badge').inner_text().strip() == "오늘 데려옴", f"{label}: 오늘 데려옴 badge")
        check(self.coins() == s2["coins"], "header coins after the scout")
        self.notes.append(f"scout: {f['id']} for {f['price']} ({had} -> {had + 1} copies)")

    def s_scout(self):
        """오늘의 스카우트 (SPEC 3.11): a new card, and a card already in the 도감 (one more copy), each once per day.
        A fresh save cannot afford one (1,500+), so this test gives the save coins first and puts the second
        featured card into the 도감 (written to localStorage through logic, then a reload)."""
        p = self.page
        feats = self.logic("featured")
        check(len(feats) == 3 and len({f["id"].split("-")[0][:2] + f["id"].split("-")[1] for f in feats}) == 3, f"featured {feats}")
        p.evaluate(JS_ADD_COPY, [SAVE_KEY, feats[1]["id"]])
        s = self.save()
        s["coins"] = 60000
        p.evaluate("(s) => localStorage.setItem('%s', JSON.stringify(s))" % SAVE_KEY, s)
        p.reload(wait_until="networkidle")
        self.lobby_ready()
        check(self.coins() == 60000, "coins from the edited save")
        p.locator("#tile-shop").click()
        self.wait_view("shop", "[data-feat]")
        st = self.logic("featuredStatus")
        check([x["id"] for x in st] == [f["id"] for f in feats] and [x["copies"] for x in st] == [0, 1, 0] and not any(x["bought"] for x in st),
              f"featuredStatus {st}")
        self.scout_buy(feats[0], 0, "오늘의 스카우트 (new card)")
        self.scout_buy(feats[1], 1, "오늘의 스카우트 (a card in the 도감)")
        # once per card per day: after a reload both stay bought, the third can still be bought; logic refuses a second buy
        p.reload(wait_until="networkidle")
        self.lobby_ready()
        p.locator("#tile-shop").click()
        self.wait_view("shop", "[data-feat]")
        state = [(p.locator(f'[data-feat="{f["id"]}"]').is_disabled(), norm(p.locator(f'[data-feat="{f["id"]}"]').inner_text())) for f in feats]
        check(state[0] == (True, "영입 완료") and state[1] == (True, "영입 완료") and not state[2][0], f"after a reload: {state}")
        again = self.logic("buyFeaturedAgain", feats[0]["id"])
        check(again["r"] == {"ok": False, "reason": "오늘 이미 데려왔어요"} and again["copies"] == 1 and again["coins"] == self.save()["coins"], f"buying twice a day: {again}")
        check(dict(self.logic("copies"))[feats[1]["id"]] == 2, "the card already in the 도감 has 2 copies now")
        self.no_overflow("shop after the scout")
        self.shot_at(".mt-feat-sec", "shop-scout-bought")
        self.go_home_from_view()

    def s_bx_result(self):
        """A draft that beats the 베스트 XI (SPEC 3.12b, DEC-0009): a 3-2-1 one pick from the end (the strongest
        card of each position) with the weakest 3-2-1 as the 베스트 XI, written to the save. The 7th pick makes
        it the 베스트 XI: the result says "베스트 XI 갱신! 평점 A → B" (A, B from logic.teamStats), 베스트 XI 보기
        opens the screen with B, and the goals it reached are claimed on the band (coins once, then gone)."""
        p = self.page
        prep = p.evaluate(JS_PREP_BX_RESULT, SAVE_KEY)
        check(prep["to"] > prep["from"], f"prepared teams {prep}")
        p.reload(wait_until="networkidle")
        self.wait_view("draft", f'#dr-cards .dr-cs[data-card="{prep["fw"]}"]')
        self.fonts_ready()
        self.roll_ok("the last pick of a team stronger than the 베스트 XI")
        imp = self.impact_ok("the last pick of a strong team")
        check(imp["finals"] >= 1, "the last pick shows its final 평점")
        self.shot("draft-last-strong")
        p.locator(f'#dr-cards .dr-cs[data-card="{prep["fw"]}"] .card').click()
        self.wait_view("draft", "#dr-again")
        r = self.save()["lastResult"]
        check(r["ids"] == prep["strong"] and r["rating"] == prep["to"], f"result {r['ids']} {r['rating']} vs {prep}")
        check(r["bestXI"] is True and r["bestXIFrom"] == prep["from"], f"result.bestXI {r['bestXI']} from {r.get('bestXIFrom')}, want {prep['from']}")
        p.wait_for_function("n => document.querySelector('#dr-rating').textContent.trim() === String(n)", arg=r["rating"])
        # its spins were never paid (the draft was written to the save): no spin cost, the plain 합계 ledger
        check(r.get("spinSpent") == 0, f"result.spinSpent {r.get('spinSpent')} of a draft without paid spins")
        self.ledger_ok(r, "a result without a spin cost")
        check(norm(p.locator("#dr-bx .dr-bx-h").inner_text()) == "베스트 XI 갱신!", f"notice {p.locator('#dr-bx').inner_text()!r}")
        check(num(p.locator("#dr-bx .dr-bx-r i").inner_text()) == prep["from"] and num(p.locator("#dr-bx .dr-bx-r b").inner_text()) == prep["to"],
              f"notice numbers {p.locator('#dr-bx .dr-bx-r').inner_text()!r}, want {prep['from']} -> {prep['to']}")
        self.no_overflow("result that replaced the 베스트 XI")
        self.shot("result-bestxi")
        p.locator("#dr-bestxi").click()
        self.wait_view("bestxi", ".mt-bx")
        check(self.save()["lastResult"] is None, "베스트 XI 보기 leaves the result (like 로비로)")
        bx = self.bx_band_ok("베스트 XI after the result")
        check(bx["rating"] == prep["to"] and bx["view"]["slots"] == prep["strong"], f"the new 베스트 XI {bx['view']}")
        ready = [g for g in bx["goals"] if g["done"] and not g["claimed"]]
        check(ready and ready[0]["id"] == "bx85", f"a 베스트 XI of {bx['rating']} reached its goals: {bx['goals']}")
        self.shot("bestxi-goal")
        ready, want = self.claim_goals("베스트 XI after the result")
        self.no_overflow("베스트 XI after the claim")
        self.shot("bestxi-claimed")
        self.notes.append(f"베스트 XI {prep['from']} -> {prep['to']}, goals claimed: {[g['id'] for g in ready]} ({reward_words(want)})")
        self.go_home_from_view()

    def claim_goals(self, label):
        """달성 보상 받기 on the 베스트 XI band (SPEC 3.12b, DEC-0014): every reached goal is claimed once - the coins of the
        coin goals (earned: stats.coinsEarned too), the MOM 티켓 / 카드 선택권 of the item goals into save.inv and the
        header chips, the 칭호 into save.titles -, the toasts say what came in ("베스트 XI 목표 보상 …", "칭호 획득! …")
        and nothing is left to claim. Returns (the rows claimed, what they gave together)."""
        p = self.page
        bx = self.logic("bx")
        ready = [g for g in bx["goals"] if g["done"] and not g["claimed"]]
        check(ready, f"{label}: no 베스트 XI goal to claim")
        want = reward_sum(ready)
        s0 = self.save()
        p.locator('.mt-bx [data-act="bx-claim"]').click()
        p.wait_for_function("([k, ids]) => { const s = JSON.parse(localStorage.getItem(k)); return ids.every((i) => s.ach.claimed.includes(i)); }",
                            arg=[SAVE_KEY, [g["id"] for g in ready]])
        s = self.save()
        check(s["coins"] == s0["coins"] + want["coins"] and s["stats"]["coinsEarned"] == s0["stats"]["coinsEarned"] + want["coins"],
              f"{label}: coins {s0['coins']} -> {s['coins']} (earned {s0['stats']['coinsEarned']} -> {s['stats']['coinsEarned']}), the goals give {want['coins']}")
        check(s["inv"]["mom"] == s0["inv"]["mom"] + want["mom"] and s["inv"]["pick"] == s0["inv"]["pick"] + want["pick"],
              f"{label}: inventory {s0['inv']} -> {s['inv']}, the goals give MOM {want['mom']} · 선택권 {want['pick']}")
        check(s["titles"] == s0["titles"] + [t for t in want["titles"] if t not in s0["titles"]], f"{label}: titles {s0['titles']} -> {s['titles']}")
        check(self.coins() == s["coins"], f"{label}: header coins {self.coins()} != saved {s['coins']}")
        self.inv_chip("mom", s["inv"]["mom"])
        self.inv_chip("pick", s["inv"]["pick"])
        words = reward_words(want, titles=False)
        toast = f"베스트 XI 목표 보상 {words}" if words else "베스트 XI 목표 보상"
        p.wait_for_function(JS_TOAST, arg=toast, timeout=5000)
        for t in want["titles"]:
            p.wait_for_function(JS_TOAST, arg=f"칭호 획득! {t}", timeout=5000)
        bx = self.bx_band_ok(f"{label}, claimed")
        check(not any(g["done"] and not g["claimed"] for g in bx["goals"]) and p.locator('[data-act="bx-claim"]').count() == 0, f"{label}: nothing left to claim")
        return ready, want

    # ----- normal motion pass -----

    def motion_pass(self):
        steps = [
            ("load", self.m_load),
            ("draft", self.m_draft),
            ("result", self.m_result),
            ("penalty", self.m_penalty),
            ("pack", self.m_pack),
            ("repeat-last", self.m_repeat_last),
        ]
        return self.run_steps(steps)

    def m_load(self):
        p = self.page
        p.goto(self.url, wait_until="networkidle")
        self.lobby_ready()
        check(not p.evaluate("() => matchMedia('(prefers-reduced-motion: reduce)').matches"), "motion should be on")
        if p.locator("#lob-more").is_visible():
            p.locator("#lob-more").click()  # a phone keeps the small links behind 더 보기
        p.locator("#tile-codes").click()
        p.wait_for_selector("dialog[open] #code-input")
        for code, msg in (("MOM", "MOM 티켓 1장을 받았어요"), ("HATTRICK", "리롤 티켓 3장을 받았어요"), ("LABCUP", "코인 500개를 받았어요")):
            p.locator("#code-input").fill(code)
            p.locator("#code-go").click()
            check(norm(p.locator("#mt-code-msg").inner_text()) == msg, f"code {code}")
        self.close_dialog("닫기")
        # a reroll ticket and a second MOM ticket (one MOM spin animated, one with 빠른 공개). The MOM 티켓 costs more than
        # a fresh save has (1,500 since DEC-0014; read from logic), so the save gets that price in coins first.
        items = {it["id"]: it for it in self.logic("items")}
        need = items["reroll1"]["price"] + items["mom"]["price"]
        s = self.save()
        s["coins"] += items["mom"]["price"]
        p.evaluate("(s) => localStorage.setItem('%s', JSON.stringify(s))" % SAVE_KEY, s)
        p.reload(wait_until="networkidle")
        self.lobby_ready()
        check(self.coins() == s["coins"] >= need, f"coins {self.coins()} for a reroll ticket and a MOM 티켓 ({need})")
        p.locator("#tile-shop").click()
        self.wait_view("shop", '[data-buy="reroll1"]')
        self.shop_prices_ok("shop (normal motion)")
        c0 = self.save()["coins"]
        p.locator('[data-buy="reroll1"]').click()
        p.wait_for_function("() => JSON.parse(localStorage.getItem('%s')).inv.reroll === 4" % SAVE_KEY)
        p.wait_for_timeout(500)   # the shop drops a press within 450 ms of a purchase (a double click's second)
        p.locator('[data-buy="mom"]').click()
        p.wait_for_function("() => JSON.parse(localStorage.getItem('%s')).inv.mom === 2" % SAVE_KEY)
        check(self.save()["coins"] == c0 - need, f"coins {c0} -> {self.save()['coins']} for a reroll ticket and a MOM 티켓 ({need})")
        self.go_home_from_view()
        p.locator("#btn-start").click()
        p.wait_for_selector("dialog[open] #dr-f-222")
        p.locator("#dr-f-222").click()
        self.wait_view("draft", "#dr-spin")

    def m_draft(self):
        """Every way a roll can be interrupted; after each one the reel, the cards and the saved roll agree."""
        p = self.page
        self.roll_ok("before the first spin", want_roll=False)
        for rnd in range(7):
            if rnd == 1:
                # MOM ticket: reel, flips and the MOM flourish
                p.locator("#dr-mom").click()
                p.wait_for_selector("#dr-cards .dr-cs.is-momfx", timeout=6000)
                self.shot("motion-mom")
                p.wait_for_function(JS_ROLL_DONE, timeout=8000)
                roll = self.roll_ok("after an animated MOM spin")
                check(roll["mom"] and MOM_CARD[roll["squad"]] in roll["cards"], f"MOM roll {roll}")
            elif rnd == 3:
                # click a card while the 4 cards are still flipping: the reveal ends and nothing is taken (draft.js hold: a
                # press meant for the entrance or the closed cards is not a pick); a press half a second later takes it
                n = p.evaluate(JS_FILLED)
                p.locator("#dr-spin").click()
                card = p.locator("#dr-cards .dr-cs[data-card] .card:not([disabled])").first
                card.wait_for(timeout=6000)
                cid = card.get_attribute("data-id")
                flipping = p.locator('[data-act="skip"]').count() == 1
                if flipping:
                    card.click()
                    p.wait_for_function(JS_ROLL_DONE, timeout=8000)
                    check(p.evaluate(JS_FILLED) == n, "a press during the flips took a card")
                    p.wait_for_timeout(500)
                card.click()
                if p.locator("#dr-pitch .slot.is-hl").count():
                    p.locator("#dr-pitch .slot.is-hl").first.click()
                p.wait_for_timeout(120)
                self.shot("motion-fly")
                p.wait_for_function(f"() => ({JS_FILLED})() >= {n + 1}")
                check(cid in self.save()["current"]["slots"], f"{cid} was not placed")
                self.notes.append(f"card clicked first {'during' if flipping else 'after'} the flips")
            elif rnd == 5:
                # 빠른 공개: short reel, cards at once - a MOM ticket spin, then a reroll (never a MOM spin)
                p.locator("#dr-fast").check()
                p.wait_for_function("() => JSON.parse(localStorage.getItem('%s')).settings.fast === true" % SAVE_KEY)
                p.locator("#dr-mom").click()
                p.wait_for_function(JS_ROLL_DONE, timeout=8000)
                roll = self.roll_ok("after a fast MOM spin")
                mc = MOM_CARD.get(roll["squad"])
                # the MOM card is always in the pack, even when it (or its player) is on the team already (SPEC 3.6)
                check(roll["mom"] and mc and mc in roll["cards"], f"fast MOM roll {roll}")
                check(self.save()["inv"]["mom"] == 0, "both MOM tickets used")
                p.locator("#dr-reroll").click()
                p.wait_for_function(JS_ROLL_DONE, timeout=8000)
                roll = self.roll_ok("after a fast reroll of a MOM spin")
                check(not roll["mom"], "a reroll is never a MOM spin")
                p.locator("#dr-fast").uncheck()
                p.wait_for_function("() => JSON.parse(localStorage.getItem('%s')).settings.fast === false" % SAVE_KEY)
            elif rnd == 6:
                # reload while the reel spins: the saved roll comes back, reel and cards included
                p.locator("#dr-spin").click()
                p.wait_for_timeout(300)
                check(p.locator("#dr-reel.is-spinning").count() == 1, "the reel should be spinning")
                p.reload(wait_until="networkidle")
                self.wait_view("draft", "#dr-cards .dr-cs[data-card]")
                self.roll_ok("after a reload during a spin")
                # reroll, then skip while the reel spins (the pack is closed by then)
                p.locator("#dr-reroll").click()
                p.wait_for_selector("#dr-reel.is-spinning")
                p.locator('[data-act="skip"]').click()
                p.wait_for_function(JS_ROLL_DONE, timeout=8000)
                p.wait_for_timeout(500)
                self.roll_ok("after a reroll skipped while the reel spins")
            else:
                n = p.evaluate(JS_FILLED)
                if rnd == 0:
                    # the first spin forced through the real logic with a seeded Math.random: a pack with a 레전드
                    found = p.evaluate(JS_FIND_SPIN, SAVE_KEY)
                    check(found, "no seed gives a spin with a 레전드 card")
                    self.seeded_click("#dr-spin", found["seed"], "#dr-top .dr-fname")
                    p.wait_for_timeout(350)
                    check(p.locator("#dr-reel.is-spinning").count() == 1, "the reel should be spinning")
                    self.shot("motion-spin")
                    # pillar P3: the 레전드 turns with its label, a ring burst and sparks (transform / opacity)
                    p.wait_for_selector("#dr-cards .dr-cs.is-leg.is-rarefx .dr-burst", timeout=8000)
                    p.wait_for_timeout(200)
                    self.shot("motion-legend")
                    p.wait_for_function(JS_ROLL_DONE, timeout=8000)
                    roll = self.roll_ok("after the seeded 레전드 spin (motion)")
                    check(roll == found["roll"], f"the seeded spin gave {roll}, logic.spin with that seed {found['roll']}")
                    p.wait_for_function("() => !document.querySelector('#dr-cards .dr-burst')", timeout=5000)
                    rare = self.rare_ok("after the 레전드 reveal (motion)")
                    check("leg" in rare, f"the 레전드 label stays after its burst: {rare}")
                    self.impact_ok("after an animated spin")
                    self.notes.append(f"seeded 레전드 spin {roll['squad']}: {', '.join(RARE_LABEL[t] for t in rare)}")
                else:
                    p.locator("#dr-spin").click()
                if rnd == 2:
                    # a number key while the reel spins only reveals the roll (like a click on the closed
                    # pack): it never takes - or selects - a card nobody has seen yet
                    p.wait_for_timeout(150)
                    check(p.locator("#dr-reel.is-spinning").count() == 1 and p.locator("#dr-cards .dr-cs-back").count() == 4,
                          "the pack should be closed while the reel spins")
                    p.keyboard.press("1")
                    p.wait_for_function(JS_ROLL_DONE, timeout=8000)
                    check(p.evaluate(JS_FILLED) == n and p.locator("#dr-cards .dr-cs.is-sel").count() == 0,
                          "the key '1' during the reel spin took or selected an unseen card")
                    p.wait_for_timeout(500)
                p.wait_for_function(JS_ROLL_DONE, timeout=8000)
                self.roll_ok(f"after animated spin {rnd + 1}{' (revealed by the key 1)' if rnd == 2 else ''}")
            if rnd == 0:
                # an animated reroll, and a reload while its new cards are still turning over: the saved
                # (new) roll comes back face up, with the same reel
                p.locator("#dr-reroll").click()
                flipping = True
                try:
                    p.wait_for_function(JS_FLIPPING, timeout=4000)
                except Exception:
                    flipping = False
                if flipping:
                    p.reload(wait_until="networkidle")
                    self.wait_view("draft", "#dr-cards .dr-cs[data-card]")
                p.wait_for_function(JS_ROLL_DONE, timeout=8000)
                check(self.save()["stats"]["rerolls"] == 1, "animated reroll")
                self.roll_ok("after an animated reroll" + (" and a reload during its flips" if flipping else ""))
                self.notes.append(f"reload {'during' if flipping else 'after'} the reroll's flips")
            if rnd == 4:
                # reroll with a ticket and skip at once, while the old cards are still fading out
                s0 = self.save()
                p.locator("#dr-reroll").click()
                p.locator('[data-act="skip"]').click()
                p.wait_for_function(JS_ROLL_DONE, timeout=8000)
                p.wait_for_timeout(500)
                s1 = self.save()
                check(s1["stats"]["rerolls"] == 2 and s1["inv"]["reroll"] == s0["inv"]["reroll"] - 1, "ticket reroll")
                # the ticket is the reroll's price: no coins (SPEC 3.6)
                check(s1["coins"] == s0["coins"] and s1["current"]["spinSpent"] == s0["current"]["spinSpent"],
                      f"a ticket reroll costs no coins: {s0['coins']} -> {s1['coins']}")
                self.roll_ok("after a reroll skipped during the fade-out")
                # pick, then reload while the card still flies to the pitch
                self.pick_and_reload()
            elif rnd != 3:
                self.pick_first(False)
            if rnd < 6:
                p.wait_for_selector("#dr-spin:not([disabled])")
                self.roll_ok(f"after animated pick {rnd + 1}", want_roll=False)
            if rnd == 2:
                # reload with no roll showing: idle reel, closed pack, the same pitch
                p.reload(wait_until="networkidle")
                self.wait_view("draft", "#dr-spin:not([disabled])")
                self.roll_ok("after a reload with no roll", want_roll=False)
        check(self.save()["stats"]["rerolls"] == 4, "4 rerolls in the motion draft")
        self.wait_view("draft", "#dr-again")

    def pick_and_reload(self):
        """Pick the first enabled card (and the first highlighted slot), then reload at once, while the card
        still flies to the pitch: the pick was saved before the animation, so it is on the pitch after the
        reload, with no roll showing."""
        p = self.page
        self.roll_ok("before a pick")
        n = p.evaluate(JS_FILLED)
        card = p.locator("#dr-cards .card:not([disabled])").first
        cid = card.get_attribute("data-id")
        card.click()
        hl = p.locator("#dr-pitch .slot.is-hl")
        if hl.count() > 0:
            hl.first.click()
        flying = p.locator("#dr-cards .dr-cs.is-flying").count() == 1
        p.reload(wait_until="networkidle")
        self.wait_view("draft", "#dr-spin:not([disabled])")
        s = self.save()
        check(p.evaluate(JS_FILLED) == n + 1 and cid in s["current"]["slots"], f"{cid} should be placed after the reload: {s['current']}")
        self.roll_ok("after a reload during the fly animation", want_roll=False)
        self.notes.append(f"reload {'during' if flying else 'after'} the fly animation")

    def m_result(self):
        p = self.page
        r = self.save()["lastResult"]
        p.wait_for_timeout(700)
        self.shot("motion-result")
        p.wait_for_function("n => document.querySelector('#dr-rating').textContent.trim() === String(n)", arg=r["rating"], timeout=6000)
        if r["isBest"]:
            p.wait_for_selector("#dr-best.is-in")
        # the first draft became the 베스트 XI: the notice slides in once, after the count-up
        check(r["bestXI"] is True and p.locator("#dr-bx.is-anim").count() == 1, f"animated 베스트 XI notice (bestXI {r.get('bestXI')})")
        p.wait_for_function("() => { const b = document.querySelector('#dr-bx'); return b && b.getAnimations().every((a) => a.playState !== 'running'); }", timeout=6000)
        check(norm(p.locator("#dr-bx .dr-bx-h").inner_text()) == "새 베스트 XI!", "the first 베스트 XI notice")
        self.shot("motion-result-bx")
        # a reload on the result screen shows the same result (penalty still available)
        p.reload(wait_until="networkidle")
        self.wait_view("draft", "#dr-again")
        check(norm(p.locator("#dr-rating").inner_text()) == str(r["rating"]), "the result after a reload")
        check(p.locator("#dr-penalty").count() == 1 and self.save()["lastResult"] == r, "the result is kept by a reload")
        check(p.locator("#dr-bx").count() == 1 and p.locator("#dr-bx.is-anim").count() == 0, "after a reload the 베스트 XI notice is there, without its entrance")
        self.no_overflow("result after a reload")

    def m_penalty(self):
        p = self.page
        p.locator("#dr-penalty").click()
        p.wait_for_selector("dialog[open] #pk-0")
        p.wait_for_timeout(300)
        p.locator("#pk-0").click()
        p.wait_for_timeout(450)
        self.shot("motion-penalty")
        p.wait_for_selector("dialog[open] #pk-ok", timeout=6000)
        p.locator("#pk-ok").click()
        p.wait_for_function("() => !document.querySelector('dialog[open]')")
        # a reload after the kick: the same result, and the penalty stays taken (not retryable)
        r = self.save()["lastResult"]
        check(r and r["penalty"], "the penalty is saved")
        p.reload(wait_until="networkidle")
        self.wait_view("draft", "#dr-again")
        check(p.locator("#dr-penalty").count() == 0 and p.locator(".dr-pkbox.is-done").count() == 1, "the penalty box after a reload")
        check(self.save()["lastResult"] == r and norm(p.locator("#dr-rating").inner_text()) == str(r["rating"]), "the result after a reload")
        self.no_overflow("result with the penalty taken")
        p.locator('.dr-res [data-act="home"]').click()
        self.lobby_ready()
        check(self.save()["lastResult"] is None, "leaving the result clears it")

    def m_pack(self):
        """An animated pack reveal (seeded through the real logic.buy): a 레전드 with its label, rings and glow,
        and a card already in the 도감 as one more copy (×N)."""
        p = self.page
        p.locator("#tile-shop").click()
        self.wait_view("shop", '[data-buy="pack1"]')
        self.buy_seeded_pack("pack1", True, "루키 팩 with a 레전드 (motion)")
        self.shot("motion-pack")
        self.close_dialog("확인")
        self.go_home_from_view()

    def m_repeat_last(self):
        """SPEC 3.6 with motion on: the same card placed again as the 7th pick. A 3-1-2 written to the save
        with 6 players placed (천서준 01 in one FW slot) and a KH01 pack offering him again: after his card's
        flight the result screen shows him in both FW slots, and the 도감 takes each different card once."""
        p = self.page
        p.evaluate(JS_LAST_PICK_REPEAT, SAVE_KEY)
        p.reload(wait_until="networkidle")
        self.wait_view("draft", '#dr-cards .dr-cs[data-card="KH01-0"]')
        self.fonts_ready()
        self.roll_ok("a pack offering a card that is on the pitch, for the 7th pick")
        team = self.save()["current"]["slots"]
        new_before = [c for c in dict.fromkeys(team + ["KH01-0"]) if c and not self.logic("has", c)]
        copies0 = dict(self.logic("copies"))
        self.pick_again("KH01-0")  # waits for the result screen, then counts the card on the pitch
        r = self.save()["lastResult"]
        want = ["KH01-0", "KH01-0"] + team[2:]
        check(r["ids"] == want, f"result ids {r['ids']} != {want}")
        check(r["newIds"] == new_before and r["coins"]["fresh"] == 6 * len(new_before), f"new 도감 cards {r['newIds']} vs {new_before}")
        # the 도감: a placed card missing from it got its copy when the save was loaded, and the pick one more
        copies = dict(self.logic("copies"))
        for c in dict.fromkeys(want):
            had = copies0.get(c, 0)
            n = (had if had else 1) + (1 if c == "KH01-0" else 0)
            check(copies.get(c, 0) == n, f"{c}: {copies.get(c, 0)} copies in the 도감, want {n} (had {had})")
        p.wait_for_function("n => document.querySelector('#dr-rating').textContent.trim() === String(n)", arg=r["rating"], timeout=6000)
        check(p.locator(".dr-new .card").count() == len(new_before), "the NEW row lists each different card once")
        self.no_overflow("result after the same card as the last pick")
        self.shot_at("#dr-pitch", "motion-repeat-last")
        self.notes.append(f"same card as the 7th pick: KH01-0 twice, rating {r['rating']}")

    # ----- 9경기 시뮬레이션 (SPEC 3.19 / 4.10): normal motion, so the reveal really runs -----

    def cup_pass(self, fid):
        steps = [
            ("cup-setup", self.c_setup),
            ("cup-rest", self.c_rest),
            ("cup-all", self.c_all),
            ("cup-draft", lambda: self.c_draft(fid)),
            ("cup-official", self.c_official),
            ("cup-again", self.c_again),
            ("cup-records", self.c_records),
            ("cup-leave", self.c_leave),
        ]
        return self.run_steps(steps)

    def view_home(self):
        self.page.locator('#view > .view .view-head [data-act="home"]').click()
        self.lobby_ready()

    def run_rows(self):
        """The 9 result rows on screen as [team a, team b, goals a, goals b] (the form JS_SIM returns)."""
        return [[r["a"], r["b"], int(r["ga"]), int(r["gb"])] for r in self.page.evaluate(JS_CUP_VIEW)["rows"]]

    def start_and_skip(self, label):
        """#cup-start, then 결과 바로 보기 while the reveal runs; returns the finished screen's chips."""
        p = self.page
        p.locator("#cup-start").click()
        p.wait_for_selector("#cup-skip")
        check(p.evaluate(JS_CUP_VIEW)["live"], f"{label}: the LIVE board shows while the matches are revealed")
        p.locator("#cup-skip").click()
        p.wait_for_selector(".cup-ban-t")

    def quick_draft(self, fid, repeat):
        """A whole draft through the UI with 빠른 공개 on (short reel, the cards at once): the first enabled
        card each round - or, with `repeat`, a card already on the pitch when a pack offers one (forced
        through the save from pick 4 when none did). Ends on the result screen; returns the result."""
        p = self.page
        p.locator("#btn-start").click()
        p.wait_for_selector(f"dialog[open] #dr-f-{fid}")
        p.locator(f"#dr-f-{fid}").click()
        self.wait_view("draft", "#dr-spin")
        if not p.locator("#dr-fast").is_checked():
            p.locator("#dr-fast").check()
            p.wait_for_function("() => JSON.parse(localStorage.getItem('%s')).settings.fast === true" % SAVE_KEY)
        same = None
        for rnd in range(7):
            p.locator("#dr-spin").click()
            p.wait_for_function(JS_ROLL_DONE, timeout=8000)
            self.roll_ok(f"quick draft, spin {rnd + 1}")
            self.impact_ok(f"quick draft, spin {rnd + 1}")  # with motion (빠른 공개): the chips come with the cards
            self.rare_ok(f"quick draft, spin {rnd + 1}")
            if repeat and same is None and rnd >= 1:
                same = self.try_repeat(rnd, force_from=3)
                if same:
                    continue
            self.pick_first(False)
        check(not repeat or same, "the same card was never placed twice")
        self.wait_view("draft", "#dr-again")
        return self.save()["lastResult"]

    def c_setup(self):
        """Lobby #tile-cup -> the setup: 남은 경기 예측 preselected when there is no finished team, the poster's
        schedule with the real 01-04, and the dream mode's designed empty state (its button opens the
        formation picker)."""
        p = self.page
        p.goto(self.url, wait_until="networkidle")
        self.lobby_ready()
        self.fonts_ready()
        check(not p.evaluate("() => matchMedia('(prefers-reduced-motion: reduce)').matches"), "motion should be on")
        tile = norm(p.locator("#tile-cup").inner_text())
        check("9경기 시뮬레이션" in tile and "리그 6 · 토너먼트 3" in tile, f"#tile-cup {tile!r}")
        p.locator("#tile-cup").click()
        self.wait_view("cup", "#cup-start")
        check(norm(p.locator(".view-head h1").inner_text()) == "9경기 시뮬레이션"
              and norm(p.locator(".view-head .en").inner_text()) == "CUP SIMULATION", "cup view head")
        for m in ("rest", "all", "dream"):
            check(p.locator(f"#cup-mode-{m}").count() == 1, f"#cup-mode-{m}")
        check(p.locator("#cup-mode-rest").is_checked(), "no finished team yet: 남은 경기 예측 is preselected")
        check(norm(p.locator("#cup-start").inner_text()) == "시뮬레이션 시작", f"start label {p.locator('#cup-start').inner_text()!r}")
        sched = p.evaluate(JS_CUP_SCHED)
        check([(x["no"], x["a"], x["b"]) for x in sched] == [(no, LAB_NAME[a], LAB_NAME[b]) for no, a, b in CUP_GROUP], f"schedule {sched}")
        for x in sched:
            real = x["no"] in RESULTS
            check(x["real"] == real, f"schedule {x['no']}: real {x['real']}")
            if real:
                want = RESULTS[x["no"]][0]
                check(x["sc"] == f"{want[x['a']]}:{want[x['b']]}", f"schedule {x['no']} shows {x['sc']}")
        self.no_overflow("cup setup")
        self.shot("cup-setup")
        # dream mode without a finished team: an empty state with a draft button, no start button
        p.locator("#cup-mode-dream").check()
        p.wait_for_selector('.cup-empty [data-act="draft"]')
        check(p.locator("#cup-start").count() == 0, "no start button without a finished team")
        check("드림팀 드래프트" in p.locator('.cup-empty [data-act="draft"]').inner_text(), "empty state button")
        self.no_overflow("cup setup, dream without a team")
        self.shot("cup-empty")
        p.locator('.cup-empty [data-act="draft"]').click()
        p.wait_for_selector(f"dialog[open] #dr-f-{DEFAULT_FORMATION}")
        self.close_dialog()
        check(self.dialog_count() == 0 and p.locator(".cup-empty").count() == 1, "closing the picker stays in the cup setup")
        p.locator("#cup-mode-rest").check()
        p.wait_for_selector("#cup-start")

    def c_rest(self):
        """남은 경기 예측: 01-04 at once as 실제 결과, then 05, 06 and the knockout one by one (LIVE board, the
        table following); 결과 바로 보기 jumps to the final. A practice run: nothing saved, no coins. Started with a
        seeded Math.random: the screen is sim.cupPractice of that seed, and 결과 복사 (only once the banner is
        up) copies its sim.cupShareText."""
        p = self.page
        raw0 = p.evaluate(JS_RAW_SAVE, SAVE_KEY)
        coins0 = self.coins()
        seed = 7000 + self.w
        want = p.evaluate(JS_PREDICT_CUP, [SAVE_KEY, "rest", None, None, seed])
        self.seeded_click("#cup-start", seed, ".view-head h1")
        p.wait_for_selector("#cup-skip")
        check(p.locator("#cup-copy").count() == 0, "no 결과 복사 while the matches are revealed")
        v = p.evaluate(JS_CUP_VIEW)
        check(v["live"] and v["skip"] >= 44, f"LIVE board with a 44 px skip button ({v['skip']})")
        check([r["i"] for r in v["rows"] if r["real"] and r["done"]] == [0, 1, 2, 3], "01-04 are shown at once, as real results")
        check(not any(r["done"] for r in v["rows"][4:]), "05 onwards are not revealed yet")
        check(v["chips"][:2] == ["남은 경기 예측", "01–04 실제 결과"], f"chips {v['chips']}")
        p.wait_for_selector(".cup-r.is-live")
        self.no_overflow("cup run (live)")
        self.shot("cup-live")
        # the table follows the reveal: after 05 its two teams have played 3 matches
        p.wait_for_function("() => { const r = document.querySelector('.cup-r[data-i=\"4\"]'); return r && r.classList.contains('is-done'); }", timeout=8000)
        v = p.evaluate(JS_CUP_VIEW)
        played = {t["team"]: int(t["cells"][2]) for t in v["table"]}
        a5, b5 = v["rows"][4]["a"], v["rows"][4]["b"]
        check(played[a5] == 3 and played[b5] == 3 and sum(played.values()) == 10, f"table after 05 ({a5} v {b5}): {played}")
        check(p.locator("#cup-skip").count() == 1 and p.locator("#cup-copy").count() == 0, "still revealing after 05 (no 결과 복사 yet)")
        p.locator("#cup-skip").click()
        p.wait_for_selector(".cup-ban-t")
        self.cup_ok("rest after a skip", "rest")
        check(self.run_rows() == want["rows"], f"rest: the screen {self.run_rows()} != sim.cupPractice {want['rows']}")
        check(p.locator("#cup-again").count() == 1 and p.locator("#cup-setup").count() == 1
              and p.locator('#cup-acts [data-act="home"]').count() == 1, "final actions: 다시 시뮬레이션, 설정 바꾸기, 로비로")
        # 결과 복사 after 결과 바로 보기 (pillar P5): sim.cupShareText of the cup on screen
        text = self.copied(lambda: p.locator("#cup-copy").click())
        check(text == want["text"], f"결과 복사 {text!r} != sim.cupShareText {want['text']!r}")
        lines = text.split("\n")
        check(len(lines) == 5 and lines[0] == f"[연구실 드림팀] 9경기 시뮬레이션 · 남은 경기 예측 · {want['places'][0]} 우승"
              and lines[1] == "최종 순위 " + " · ".join(f"{i + 1}위 {n}" for i, n in enumerate(want["places"])) and lines[4] == "/// LAB FOOTBALL CUP",
              f"결과 복사 lines {lines}")
        check(p.evaluate(JS_RAW_SAVE, SAVE_KEY) == raw0 and self.coins() == coins0, "a practice run writes nothing and pays nothing")
        self.no_overflow("cup final (rest)")
        self.shot("cup-final")
        self.shot_at("#cup-table", "cup-table")
        self.shot_at("#cup-ladder", "cup-ladder")

    def c_all(self):
        """설정 바꾸기 -> 9경기 새로: all 9 matches simulated (nothing real), skipped; then 다시 시뮬레이션 runs
        the same mode again. Practice only: nothing saved."""
        p = self.page
        raw0 = p.evaluate(JS_RAW_SAVE, SAVE_KEY)
        p.locator("#cup-setup").click()
        p.wait_for_selector("#cup-start")
        check(p.locator("#cup-mode-rest").is_checked(), "설정 바꾸기 keeps the mode")
        p.locator("#cup-mode-all").check()
        p.wait_for_function("() => document.querySelectorAll('.cup-sd > li').length === 6 && !document.querySelector('.cup-sd > li.is-real')")
        self.no_overflow("cup setup (all)")
        self.start_and_skip("all")
        v = self.cup_ok("all after a skip", "all")
        check(v["chips"] == ["9경기 새로"], f"chips {v['chips']}")
        p.locator("#cup-again").click()
        p.wait_for_selector("#cup-skip")
        self.no_overflow("cup run (all, live)")
        self.shot("cup-all-live")
        p.locator("#cup-skip").click()
        p.wait_for_selector(".cup-ban-t")
        self.cup_ok("all, 다시 시뮬레이션", "all")
        check(p.evaluate(JS_RAW_SAVE, SAVE_KEY) == raw0, "practice runs write nothing")
        self.no_overflow("cup final (all)")
        self.shot("cup-all-final")

    def c_draft(self, fid):
        """A finished team for the dream mode: a draft through the UI (빠른 공개) holding the same card twice."""
        self.view_home()
        r = self.quick_draft(fid, repeat=True)
        dup = [c for c in dict.fromkeys(r["ids"]) if r["ids"].count(c) > 1]
        check(dup, f"the team should hold a card twice: {r['ids']}")
        self.team = {"at": r["at"], "ids": r["ids"], "dup": dup[0]}

    def c_official(self):
        """이 팀으로 9경기 시뮬레이션 (#dr-cup): the dream setup with this team and the lab with the most of its
        cards preselected; the first run is official - not committed (coins, stored cup) until the reveal
        ends, then CUP_PRIZES[place] once and { seed, replaced, place } on the history entry - and the
        screen shows exactly that stored cup."""
        p = self.page
        t = self.team
        at, dup = t["at"], t["dup"]
        s0 = self.save()
        coins0 = s0["coins"]
        sim = p.evaluate(JS_SIM, [SAVE_KEY, at])
        check(sim and sim["cup"] is None, f"a new team has no cup yet: {sim}")
        p.locator("#dr-cup").click()
        self.wait_view("cup", "#cup-start")
        check(self.save()["lastResult"] is None, "going to the cup leaves the result (like 로비로)")
        check(p.locator("#cup-mode-dream").is_checked(), "dream mode preselected")
        check(p.locator("#cup-team").input_value() == str(at), f"#cup-team selects the team just drafted ({at})")
        check(p.locator(f"#cup-rep-{sim['def']}").is_checked(), f"the lab with the most cards ({sim['def']}) is preselected")
        check(p.locator(".cup-status.is-official").count() == 1, "official status")
        check(norm(p.locator("#cup-start").inner_text()) == "공식 시뮬레이션 시작", f"start label {p.locator('#cup-start').inner_text()!r}")
        check("드림팀 선수도 자기 연구실 경기에는 그대로 뛰어요" in p.locator(".cup-setup").inner_text(), "the note about dream team players")
        # the team's pitch shows every slot - the card placed twice in both
        check(p.locator(f'.cup-team-pitch .slot .mini[data-id="{dup}"]').count() == t["ids"].count(dup),
              f"the setup pitch shows {dup} {t['ids'].count(dup)} times")
        dup_name = norm(p.locator(f'.cup-team-pitch .slot .mini[data-id="{dup}"] .mini-name').first.inner_text())
        sched = p.evaluate(JS_CUP_SCHED)
        check(sum(x["a"] == "드림팀" or x["b"] == "드림팀" for x in sched) == 3 and not any(x["real"] for x in sched),
              f"the schedule puts 드림팀 in 3 group matches: {sched}")
        self.no_overflow("cup setup (dream)")
        self.shot("cup-dream-setup")
        p.locator("#cup-start").click()
        p.wait_for_selector(".cup-r.is-live")
        # mid-reveal: the result is not given away - no coins, nothing stored yet
        s = self.save()
        check(self.coins() == coins0 and s["coins"] == coins0 and "cup" not in s["history"][0] and s["stats"]["cups"] == 0,
              "the official run is committed only when the reveal ends")
        self.no_overflow("cup dream run (live)")
        self.shot("cup-dream-live")
        p.locator("#cup-skip").click()
        p.wait_for_selector(".cup-ban-t")
        sim = p.evaluate(JS_SIM, [SAVE_KEY, at])
        check(sim["cup"] and sim["cup"]["replaced"] == sim["def"] and sim["cup"]["place"] == sim["place"], f"stored cup {sim}")
        place, rep = sim["cup"]["place"], sim["cup"]["replaced"]
        v = self.cup_ok("official dream run", "dream", rep)
        check(self.run_rows() == sim["rows"], f"the screen shows the stored cup: {self.run_rows()} vs {sim['rows']}")
        check([x[1] for x in v["places"]] == sim["places"], f"places {v['places']} vs {sim['places']}")
        prize = CUP_PRIZES[place]
        s = self.save()
        check(s["coins"] == coins0 + prize and s["stats"]["coinsEarned"] == s0["stats"]["coinsEarned"] + prize, f"coins {coins0} -> {s['coins']} for place {place}")
        check(s["stats"]["cups"] == 1 and s["stats"]["cupWins"] == (1 if place == 1 else 0), f"stats {s['stats']}")
        check(self.coins() == s["coins"], "header coins after the official run")
        check(f"+{prize}" in v["prize"] and "공식 기록 보상" in v["prize"], f"prize line {v['prize']!r}")
        check("공식 기록" in v["chips"] and f"{LAB_NAME[rep]} 자리" in " ".join(v["chips"]), f"chips {v['chips']}")
        check(p.evaluate(JS_TOAST, "공식 기록: 드림팀"), "official result toast")
        squad = p.evaluate("() => [...document.querySelectorAll('.cup-sq .cup-squad-list li b')].map((e) => e.textContent.trim())")
        check(len(squad) == 7 and squad.count(dup_name) >= t["ids"].count(dup), f"the 드림팀 squad lists all 7 slots, {dup_name} twice: {squad}")
        self.no_overflow("cup final (official)")
        self.shot("cup-dream-final", toasts=True)
        self.shot_at(".cup-sq", "cup-dream-squad")
        # 결과 복사 of the official run: sim.cupShareText of the stored cup ("… · 공식 기록")
        text = self.copied(lambda: p.locator("#cup-copy").click())
        check(text == sim["textOfficial"] and text.split("\n")[0].endswith(f"({LAB_NAME[rep]} 자리) · 공식 기록"), f"결과 복사 {text!r} != {sim['textOfficial']!r}")
        self.official = {"at": at, "rows": sim["rows"], "place": place, "replaced": rep, "textReplay": sim["textReplay"]}
        self.notes.append(f"official cup: 드림팀 place {place} replacing {rep} (+{prize})")

    def c_again(self):
        """다시 시뮬레이션 after the official run: a practice run of the same team (new seed) - no coins, the
        stored cup and the stats stay."""
        p = self.page
        o = self.official
        s0 = self.save()
        p.locator("#cup-again").click()
        p.wait_for_selector("#cup-skip")
        check("연습 경기" in p.evaluate(JS_CUP_VIEW)["chips"], "the run is a practice run")
        p.locator("#cup-skip").click()
        p.wait_for_selector(".cup-ban-t")
        v = self.cup_ok("다시 시뮬레이션 (practice)", "dream", o["replaced"])
        check("연습 경기 · 코인 없음" in v["prize"], f"prize line {v['prize']!r}")
        s = self.save()
        check(s["coins"] == s0["coins"] and s["stats"] == s0["stats"] and s["history"] == s0["history"] and s["best"] == s0["best"],
              "a practice run pays and stores nothing")
        check(self.coins() == s0["coins"], "header coins after a practice run")
        self.no_overflow("cup final (practice)")
        self.shot("cup-again")

    def c_records(self):
        """기록실: the team shows its official place on [data-cup]; opening it there replays the same stored
        cup (공식 기록 다시 보기), with no coins."""
        p = self.page
        o = self.official
        self.view_home()
        tile = norm(p.locator("#tile-cup").inner_text())
        check(("드림팀 우승" if o["place"] == 1 else "공식 출전") in tile, f"#tile-cup after an official run: {tile!r}")
        p.locator("#tile-records").click()
        self.wait_view("records", ".mt-best")
        row = p.locator(f'.mt-hist-cup[data-cup="{o["at"]}"]')
        check(row.count() == 1 and norm(row.inner_text()) == CUP_PLACE[o["place"]], f"history row cup button {row.inner_text()!r}")
        # the band on top is the 베스트 XI's: its 9경기 button plays the 베스트 XI (at -1); the best draft's own
        # button is its history row, and the band names that draft's official place
        check(p.locator('.mt-bx .mt-cup-go[data-cup="-1"]').count() == 1 and p.locator(f'.mt-bx [data-cup="{o["at"]}"]').count() == 0,
              "the band's 9경기 button is the 베스트 XI's")
        check(f"9경기 공식 기록 {CUP_PLACE[o['place']]}" in norm(p.locator(".mt-best .mt-cup-res").inner_text()), "best team: stored place")
        self.no_overflow("records with an official cup")
        self.shot_at(".mt-hist", "cup-records")
        coins0 = self.save()["coins"]
        row.click()
        self.wait_view("cup", "#cup-start")
        check(norm(p.locator("#cup-start").inner_text()) == "공식 기록 다시 보기", f"start label {p.locator('#cup-start').inner_text()!r}")
        check(p.locator(f"#cup-rep-{o['replaced']}").is_checked(), "the stored lab is preselected")
        check(f"공식 기록 {CUP_VIEW_PLACE[o['place']]}" in norm(p.locator(".cup-status.is-replay").inner_text()), "replay status")
        self.no_overflow("cup setup (replay)")
        self.start_and_skip("replay")
        v = self.cup_ok("replay from the records", "dream", o["replaced"])
        check(self.run_rows() == o["rows"], "reopening from the records replays the same cup")
        check("공식 기록 다시 보기" in v["chips"] and "공식 기록 다시 보기 · 코인은 처음 한 번만" in v["prize"], f"replay chips {v['chips']} / {v['prize']!r}")
        text = self.copied(lambda: p.locator("#cup-copy").click())
        check(text == o["textReplay"], f"결과 복사 of the replay {text!r} != {o['textReplay']!r}")
        s = self.save()
        check(s["coins"] == coins0 and s["stats"]["cups"] == 1, "no coins the second time")
        self.shot("cup-replay")
        # 베스트 XI로 9경기 from the 기록실 band: the 베스트 XI (here the drafted team, which played officially)
        # plays as 베스트 XI, a practice run whatever its draft's record (revealed with motion, then skipped)
        self.view_home()
        p.locator("#tile-records").click()
        self.wait_view("records", ".mt-bx")
        bx = self.bx_band_ok("기록실 (cup pass)")
        p.locator('.mt-bx .mt-cup-go[data-cup="-1"]').click()
        self.wait_view("cup", "#cup-start")
        rep = self.bestxi_setup_ok("from the 기록실 band", bx)
        self.no_overflow("cup setup with the 베스트 XI")
        self.shot("cup-bestxi-setup")
        self.bestxi_run(rep, "베스트 XI practice (motion, skipped)", skip=True)
        check(self.save()["stats"]["cups"] == 1, "a 베스트 XI run is never official")
        self.shot("cup-bestxi-final")
        self.shot_at(".cup-ban", "cup-bestxi-banner")

    def c_leave(self):
        """Leaving the cup view mid-reveal: a practice run (the 대회 현황 link) stops quietly and writes
        nothing; a second team's official run is committed on the way out - paid once, stored, replayable."""
        p = self.page
        self.view_home()
        raw0 = p.evaluate(JS_RAW_SAVE, SAVE_KEY)
        p.locator("#lb-cup-sim").click()
        self.wait_view("cup", ".cup-r.is-live")
        check(p.evaluate(JS_CUP_VIEW)["chips"][0] == "남은 경기 예측", "the 대회 현황 link runs 남은 경기 예측")
        self.view_home()
        p.wait_for_timeout(1600)  # the reveal's timers would fire here
        check(p.evaluate(JS_RAW_SAVE, SAVE_KEY) == raw0, "a practice run left mid-reveal writes nothing")
        check(p.locator(".cup-live, .cup-r").count() == 0, "nothing of the cup is left in the lobby")
        # the official run of a second team, left mid-reveal
        r = self.quick_draft("222", repeat=False)
        at = r["at"]
        s0 = self.save()
        p.locator("#dr-cup").click()
        self.wait_view("cup", "#cup-start")
        check(p.locator("#cup-team").input_value() == str(at) and norm(p.locator("#cup-start").inner_text()) == "공식 시뮬레이션 시작",
              "the second team gets its own official run")
        p.locator("#cup-start").click()
        p.wait_for_selector(".cup-r.is-live")
        s = self.save()
        check(s["coins"] == s0["coins"] and "cup" not in s["history"][0], "not committed mid-reveal")
        self.view_home()
        sim = p.evaluate(JS_SIM, [SAVE_KEY, at])
        check(sim["cup"] and sim["cup"]["place"] == sim["place"], f"leaving mid-reveal stores the official cup: {sim}")
        prize = CUP_PRIZES[sim["cup"]["place"]]
        s = self.save()
        check(s["coins"] == s0["coins"] + prize and s["stats"]["cups"] == s0["stats"]["cups"] + 1, f"paid on the way out: {s0['coins']} -> {s['coins']}")
        check(self.coins() == s["coins"], "header coins after leaving")
        p.wait_for_timeout(1600)
        check(self.save()["coins"] == s["coins"], "paid once")
        # reopening it replays the stored cup for 0 coins
        p.locator("#tile-records").click()
        self.wait_view("records", ".mt-best")
        row = p.locator(f'.mt-hist-cup[data-cup="{at}"]')
        check(norm(row.inner_text()) == CUP_PLACE[sim["cup"]["place"]], f"history row {row.inner_text()!r}")
        row.click()
        self.wait_view("cup", "#cup-start")
        self.start_and_skip("replay of the run left mid-reveal")
        self.cup_ok("replay of the run left mid-reveal", "dream", sim["cup"]["replaced"])
        check(self.run_rows() == sim["rows"] and self.save()["coins"] == s["coins"], "the same cup, no coins")
        self.notes.append(f"official cup left mid-reveal: place {sim['cup']['place']} (+{prize}), paid once")

    # ----- random interleavings -----

    def fuzz_pass(self, steps, seed):
        return self.run_steps([("fuzz", lambda: self.f_fuzz(steps, seed))])

    def f_fuzz(self, steps, seed):
        """Random spins, MOM spins, rerolls, skips, keys, card / slot clicks, 빠른 공개 toggles and reloads
        with normal motion, often before the previous action has settled. Whenever the screen comes to
        rest, the reel, the cards, the pitch and save.current.roll must agree (roll_ok). The action
        sequence is seeded (the timing is not)."""
        p = self.page
        rnd = random.Random(seed)
        p.goto(self.url, wait_until="networkidle")
        self.lobby_ready()
        p.evaluate(JS_RICH_SAVE, SAVE_KEY)
        p.reload(wait_until="networkidle")
        self.lobby_ready()
        log = []
        n_checks = 0

        def rest_check(tag):
            nonlocal n_checks
            try:
                p.wait_for_function(JS_AT_REST, timeout=8000)
                if p.locator("#dr-again").count() or not p.locator("#dr-reel").count():
                    return
                # a warning hint ("자리가 없어요" ...) shows for 1.8 s
                p.wait_for_function("() => !document.querySelector('#dr-hint.is-warn')", timeout=5000)
                self.roll_ok(f"fuzz {tag}", want_roll=None)
                n_checks += 1
            except Exception as e:
                raise Fail(f"{str(e).splitlines()[0]} · last actions: {' | '.join(log[-14:])}") from None

        def start():
            if p.locator("#dr-again").count():
                p.locator("#dr-again").click()
            else:
                p.locator("#btn-start").click()
            p.wait_for_selector("dialog[open] .dr-fopt")
            fid = rnd.choice(FORMATIONS)
            p.locator(f"#dr-f-{fid}").click()
            self.wait_view("draft", "#dr-reel")
            log.append(f"start {fid}")

        start()
        drafts = 1
        for i in range(steps):
            if p.locator("#dr-again").count() or p.locator("#btn-start").count():
                rest_check(f"step {i} (result)")
                start()
                drafts += 1
                continue
            act = rnd.choice(["spin", "spin", "mom", "reroll", "reroll", "skip", "key", "card", "card", "card", "slot", "slot", "fast", "reload", "wait"])
            try:
                if act == "spin" and p.locator("#dr-spin:not([disabled])").count():
                    p.locator("#dr-spin").click(timeout=1500)
                elif act == "mom" and p.locator('#dr-mom:not([disabled]):not([aria-disabled="true"])').count():   # (it waits when no MOM card fits)
                    p.locator("#dr-mom").click(timeout=1500)
                elif act == "reroll" and p.locator("#dr-reroll:not([disabled])").count():
                    p.locator("#dr-reroll").click(timeout=1500)
                elif act == "skip" and p.locator('[data-act="skip"]').count():
                    p.locator('[data-act="skip"]').click(timeout=1500)
                elif act == "key":
                    k = rnd.choice(["s", "r", "1", "2", "3", "4", "Escape"])
                    p.keyboard.press(k)
                    act = f"key {k}"
                elif act == "card":
                    cards = p.locator("#dr-cards .dr-cs[data-card] .card")
                    if cards.count():
                        j = rnd.randrange(cards.count())
                        cards.nth(j).click(timeout=1500, force=True)
                        act = f"card {j}"
                elif act == "slot":
                    hl = p.locator("#dr-pitch .slot.is-hl")
                    if hl.count():
                        hl.nth(rnd.randrange(hl.count())).click(timeout=1500)
                elif act == "fast":
                    p.locator("#dr-fast").click(timeout=1500)
                elif act == "reload":
                    p.reload(wait_until="networkidle")
                    p.wait_for_selector("#view > .view")
                else:
                    p.wait_for_timeout(rnd.choice([30, 150, 400, 900]))
            except Fail:
                raise
            except Exception as e:  # the element went away under the click: fine, carry on
                log.append(f"{act} (gone: {str(e).splitlines()[0][:50]})")
                continue
            log.append(act)
            if rnd.random() < 0.6:
                rest_check(f"step {i} after {act}")
            elif rnd.random() < 0.5:
                p.wait_for_timeout(rnd.choice([20, 90, 200, 450]))
        rest_check("at the end")
        check(n_checks >= steps // 3, f"only {n_checks} rest checks in {steps} steps")
        self.notes.append(f"fuzz: {steps} steps, {n_checks} rest checks, {drafts} drafts")

    # ----- theme comparison -----

    def themes_pass(self):
        return self.run_steps([("themes", self.t_themes)])

    def t_themes(self):
        p = self.page
        p.goto(self.url, wait_until="networkidle")
        self.lobby_ready()
        self.fonts_ready()
        p.wait_for_timeout(300)
        self.same_in_themes("lobby")
        p.locator("#btn-start").click()
        p.wait_for_selector(f"dialog[open] #dr-f-{DEFAULT_FORMATION}")
        self.no_overflow("formation picker")
        self.same_in_themes("picker")
        p.locator("#dr-f-312").click()
        self.wait_view("draft", "#dr-spin")
        p.locator("#dr-spin").click()
        p.wait_for_function(JS_ROLL_DONE)
        self.roll_ok("themes: after a spin")
        self.no_overflow("draft")
        self.same_in_themes("draft")

    def same_in_themes(self, label):
        """The page looks the same (pixel for pixel, same computed colours) under data-theme none / light / dark."""
        from PIL import Image, ImageChops

        p = self.page
        imgs = {}
        styles = {}
        for t in ("none", "light", "dark"):
            p.emulate_media(color_scheme="dark" if t == "dark" else "light")
            p.evaluate("t => t === 'none' ? document.documentElement.removeAttribute('data-theme') : document.documentElement.setAttribute('data-theme', t)", t)
            p.wait_for_timeout(150)
            imgs[t] = Image.open(io.BytesIO(p.screenshot())).convert("RGB")
            styles[t] = p.evaluate("() => [getComputedStyle(document.documentElement).colorScheme, getComputedStyle(document.body).backgroundColor,"
                                   " getComputedStyle(document.body).color, getComputedStyle(document.documentElement).getPropertyValue('--gutter').trim()]")
        p.evaluate("() => document.documentElement.removeAttribute('data-theme')")
        p.emulate_media(color_scheme="light")
        imgs["none"].save(os.path.join(SHOTS, f"e2e-theme-{label}-{self.w}.png"))
        for t in ("light", "dark"):
            check(styles[t] == styles["none"], f"{label}: computed styles differ for {t}: {styles[t]} vs {styles['none']}")
            diff = ImageChops.difference(imgs["none"], imgs[t])
            box = diff.getbbox()
            if box:
                # Two captures of the same DOM can rasterise a pattern-filled card art one shade apart
                # (seen: +-1 in one channel at 2 pixels of a pose's ball edge). A theme leak changes
                # colours far more than that, so a handful of pixels off by <= 3 per channel is noise.
                worst = max(hi for _lo, hi in diff.getextrema())
                count = sum(1 for px in diff.getdata() if px != (0, 0, 0))
                if worst <= 3 and count <= 40:
                    self.notes.append(f"{label} {t}: raster noise only ({count} px, max {worst}/255 per channel, {box})")
                    box = None
            if box:
                imgs[t].save(os.path.join(SHOTS, f"e2e-theme-{label}-{t}-{self.w}.png"))
            check(box is None, f"{label} looks different with data-theme={t} (diff box {box})")
        check(styles["none"][0].strip() == "dark", f"color-scheme {styles['none'][0]!r}")

    # ----- 정점 재조정 (DEC-0014), reduced or normal motion -----

    def peak_pass(self):
        steps = [
            ("peak-seed", self.p_seed),
            ("peak-goals", self.p_goals),
            ("peak-shop", self.p_shop),
            ("peak-legend", self.p_legend),
            ("peak-sell", self.p_sell),
            ("peak-title", self.p_title),
            ("peak-formation", self.p_formation),
            ("peak-missions", self.p_missions),
            ("peak-refusal", self.p_refusal),
        ]
        return self.run_steps(steps)

    def pshot(self, step, toasts=False, at=None):
        """A DEC-0014 screen: the platform rules on its new parts (JS_PEAK_SCREEN: text >= 13 px, controls >= 44 px, nothing
        animating under reduced motion), no sideways overflow or duplicate ids, then
        tests/shots/e2e-peak-<step>[-rm]-<w>.png (scrolled to `at` first when given)."""
        p = self.page
        if at:
            p.evaluate("(s) => { const e = document.querySelector(s); if (e) e.scrollIntoView({ block: 'start' }); }", at)
        p.wait_for_timeout(120 if self.reduced else 450)
        r = p.evaluate(JS_PEAK_SCREEN, self.reduced)
        check(not r["small"], f"peak {step}: text under 13 px {r['small'][:6]}")
        check(not r["tiny"], f"peak {step}: controls under 44 px {r['tiny'][:6]}")
        check(not r["moving"], f"peak {step}: running animations under reduced motion {r['moving'][:4]}")
        self.no_overflow(f"peak {step}")
        return self.shot(f"peak-{step}{'-rm' if self.reduced else ''}", toasts)

    def peak_seed(self, stage):
        info = self.page.evaluate(JS_PEAK_SEED, [SAVE_KEY, stage])
        check(not info.get("err"), f"seed {stage}: {info.get('err')} {info.get('info')}")
        return info

    def card(self, cid):
        """name / label / OVR / grade / position of a card (data.js, read once)."""
        if not getattr(self, "card_info", None):
            self.card_info = {c["id"]: c for c in self.page.evaluate(JS_CARD_INFO)}
        return self.card_info[cid]

    def open_card(self, cid):
        """The card's detail through the 도감 (from the lobby or the 도감): the name search, then the card in the grid."""
        p = self.page
        if p.locator('#view > .view[data-view="album"]').count() == 0:
            p.locator("#tile-album").click()
            self.wait_view("album", "#mt-alb-grid .card")
        c = self.card(cid)
        p.locator("#alb-q").fill(c["name"])
        cell = p.locator(f'#mt-alb-grid .card[data-id="{cid}"]')
        cell.wait_for()
        cell.click()
        p.wait_for_selector("dialog[open] .mt-cd")
        return c

    def sell_ok(self, cid, label):
        """The open card detail's 거래소에 팔기 section for `cid` = logic.tradeSellInfo (the user's decision of 2026-12-19,
        in place of DEC-0014's 사본 교환, whose panel and logic API must be gone): a card not in the 도감 has no section;
        an owned card shows the 강화 카드 when it has stars (the star row like the 도감 card with "+k", "1장 · OVR x",
        "팔면 ★n도 함께 넘어가요", 강화 카드 팔기 [data-enh=n]) and the 일반 사본 ("일반 사본 n장" / 일반 사본 팔기; "사본
        n장" / 사본 팔기 at ★0; [data-enh=0]), each button enabled exactly when the bank allows it, else disabled with
        logic's reason under it (aria-describedby), and the price line. Returns logic's tradeSellInfo."""
        p = self.page
        r = self.logic("sell", cid)
        info = r["info"]
        check(r["xchApi"] == [] and p.locator("dialog[open] .mt-xch, dialog[open] #xch-go, dialog[open] [data-act='exchange']").count() == 0,
              f"{label}: 사본 교환 is gone (logic still exports {r['xchApi']})")
        s = self.save()
        sec = p.locator("dialog[open] .mt-sell")
        if not s["copies"].get(cid):
            check(sec.count() == 0 and p.locator("dialog[open] .mt-cd.is-unowned").count() == 1
                  and "사본 교환" not in norm(p.locator("dialog[open] .mt-cd").inner_text()),
                  f"{label}: an unowned card's detail has no 거래소에 팔기 (and no 사본 교환)")
            return info
        level, copies = s["enh"].get(cid, 0), s["copies"][cid]
        check(info["card"] == cid and info["level"] == level and info["copies"] == copies,
              f"{label}: tradeSellInfo {info} vs the save (★{level}, {copies} copies)")
        check(sec.count() == 1 and norm(sec.locator(".mt-mini-head").inner_text()) == "거래소에 팔기 SELL", f"{label}: the 거래소에 팔기 section")
        check(sec.locator(".mt-sell-item").count() == (2 if level else 1), f"{label}: {sec.locator('.mt-sell-item').count()} items at ★{level}")

        def button_ok(item, kind, ok, reason, text, enh):
            go = item.locator(f"#sell-{kind}-go")
            check(go.count() == 1 and norm(go.inner_text()) == text and go.get_attribute("data-act") == "sell-market"
                  and go.get_attribute("data-enh") == str(enh), f"{label}: the {kind} button {norm(go.inner_text()) if go.count() else None!r}")
            check(go.is_enabled() == ok, f"{label}: {text} enabled {go.is_enabled()}, the bank says {ok}")
            why = item.locator(f"#sell-{kind}-why")
            if ok:
                check(why.count() == 0, f"{label}: a reason under the enabled {text}")
            else:
                check(why.count() == 1 and norm(why.inner_text()) == reason and go.get_attribute("aria-describedby") == f"sell-{kind}-why",
                      f"{label}: {text} refused with {norm(why.inner_text()) if why.count() else None!r}, logic {reason!r}")

        if level:
            st = info["starred"]
            check(st and st["items"] == {"card": cid, "coins": 0, "enh": level}, f"{label}: the 강화 카드 item {st}")
            enh = sec.locator(".mt-sell-item.is-enh")
            plus = info["ovr"] - info["base"]
            row = enh.locator(".mt-sell-st .stars")
            check(row.count() == 1 and row.get_attribute("data-level") == str(level) and row.locator("i.is-on").count() == level,
                  f"{label}: the 강화 카드's star row")
            what = (norm(enh.locator(".mt-sell-k").inner_text()), norm(enh.locator(".mt-sell-st em").inner_text()),
                    norm(enh.locator(".mt-sell-n").inner_text()), norm(enh.locator(".mt-sell-note").inner_text()))
            check(what == ("강화 카드", f"+{plus}", f"1장 · OVR {info['ovr']}", f"팔면 ★{level}도 함께 넘어가요"),
                  f"{label}: the 강화 카드 {what}, logic ★{level} OVR {info['base']} -> {info['ovr']}")
            button_ok(enh, "enh", st["ok"], st["reason"], "강화 카드 팔기", level)
        pl = info["plain"]
        count = copies - (1 if level else 0)
        check(pl["count"] == count and pl["items"] == {"card": cid, "coins": 0}, f"{label}: the 일반 사본 item {pl}")
        plain = sec.locator(".mt-sell-item.is-plain")
        k = norm(plain.locator(".mt-sell-k").inner_text())
        check(k == (f"일반 사본 {count}장" if level else f"사본 {copies}장"), f"{label}: {k!r}")
        button_ok(plain, "plain", pl["ok"] and count > 0, pl["reason"], "일반 사본 팔기" if level else "사본 팔기", 0)
        line = norm(sec.locator(".mt-sell-line").inner_text())
        check(line == "요구 금액은 거래소에서 정해요. 다른 사람이 그 값에 사면 코인이 들어와요.", f"{label}: {line!r}")
        return info

    def pick_do(self, cid, label):
        """카드 선택권 in the card detail (DEC-0014: any card, 레전드 included): "카드 선택권으로 받기 (n장 보유)" → the confirm
        (the card, new or one more, the tickets left) → 선택권 쓰기 = logic.usePick: one ticket spent, one copy of the card,
        no coins, NEW for a new card, the toast, the header chip; the panel goes with the last ticket."""
        p = self.page
        c = self.card(cid)
        s0 = self.save()
        n, had = s0["inv"]["pick"], s0["copies"].get(cid, 0)
        go = p.locator("dialog[open] #pick-go")
        check(n > 0 and go.count() == 1 and norm(go.inner_text()) == f"카드 선택권으로 받기 ({n}장 보유)", f"{label}: the 카드 선택권 button with {n} held")
        note = norm(p.locator("dialog[open] .mt-pick-note").inner_text())
        check(note == f"선택권 1장으로 이 카드를 {'한 장 더' if had else '바로'} 받아요. 레전드도 받을 수 있어요.", f"{label}: note {note!r}")
        go.click()
        p.wait_for_function("() => document.querySelectorAll('dialog[open]').length === 2")
        txt = norm(self.top_dialog().locator(".dlg-text").inner_text())
        want = f"카드 선택권 1장으로 {c['name']} ({c['label']} · {c['tierName']} · OVR {c['ovr']}) 카드를 받을까요?"
        check(want in txt and (f"도감에 한 장 더 쌓여요 (지금 {had}장)." if had else "도감에 새 카드로 들어가요.") in txt and f"남는 선택권 {n - 1}장." in txt,
              f"{label}: confirm {txt!r}")
        self.pshot(f"{label}-confirm")
        self.close_dialog("선택권 쓰기")
        p.wait_for_function("([k, n]) => JSON.parse(localStorage.getItem(k)).inv.pick === n", arg=[SAVE_KEY, n - 1])
        s1 = self.save()
        for x in set(s0["copies"]) | set(s1["copies"]):
            check(s1["copies"].get(x, 0) == s0["copies"].get(x, 0) + (1 if x == cid else 0), f"{label}: {x} copies {s0['copies'].get(x, 0)} -> {s1['copies'].get(x, 0)}")
        check(s1["coins"] == s0["coins"], f"{label}: a 카드 선택권 costs no coins")
        p.wait_for_function(JS_TOAST, arg=f"카드 선택권으로 {c['name']} {c['label']} 카드를 받았어요 · {f'도감 {had + 1}장' if had else '새 카드'}", timeout=5000)
        p.wait_for_selector("dialog[open] .mt-cd:not(.is-unowned) .mt-cd-copies")
        if not had:
            acts = [norm(t) for t in self.top_dialog().locator(".dlg-actions button:visible").all_inner_texts()]
            check(norm(p.locator("dialog[open] .mt-cd-new").inner_text()) == "새 카드 · 도감에 들어갔어요" and acts == ["닫기"],
                  f"{label}: NEW in the detail, actions {acts}")
        check(p.locator("dialog[open] #pick-go").count() == (1 if n > 1 else 0), f"{label}: the 카드 선택권 panel with {n - 1} left")
        self.inv_chip("pick", n - 1)
        return s0, s1

    def p_seed(self):
        """A save built through logic.js (JS_PEAK_SEED 'mid'): the 베스트 XI at bx105's target with bx85 / bx90 claimed; the
        lobby's 베스트 XI tile shows logic's rating and no 칭호; the MOM 티켓 / 카드 선택권 chips are hidden at 0."""
        p = self.page
        p.goto(self.url, wait_until="networkidle")
        self.lobby_ready()
        self.peak = self.peak_seed("mid")
        p.reload(wait_until="networkidle")
        self.lobby_ready()
        self.fonts_ready()
        bx = self.logic("bx")
        tg = {g["id"]: g["target"] for g in bx["goals"]}
        check(bx["rating"] == self.peak["rating"] and tg["bx105"] <= bx["rating"] < tg["bx110"], f"the seeded 베스트 XI rates {bx['rating']} ({self.peak})")
        check(num(p.locator("#tile-bestxi .lb-big").inner_text()) == bx["rating"] and p.locator("#tile-bestxi .title-badge").count() == 0,
              f"lobby 베스트 XI tile {norm(p.locator('#tile-bestxi').inner_text())!r}")
        s = self.save()
        # no exch key: DEC-0014's 사본 교환 was removed (2026-12-19) and logic's newSave / migrate keep none
        check(s["inv"]["pick"] == 0 and s["inv"]["mom"] == 0 and s["titles"] == [] and "exch" not in s, f"seeded save: {s['inv']} {s['titles']} {sorted(s)}")
        sell = self.peak["sellT"]
        check(s["copies"].get(sell) == 3 and s["enh"].get(sell) == 2 and sell not in s["bestXI"]["slots"],
              f"seeded 거래소에 팔기 card {sell}: {s['copies'].get(sell)} copies at ★{s['enh'].get(sell)}")
        self.inv_chip("mom", 0)
        self.inv_chip("pick", 0)
        self.pshot("lobby")

    def p_goals(self):
        """The 베스트 XI screen: the goal ladder (received / ready / next / locked) and "다음 목표" with logic's rewardText;
        달성 보상 받기 claims the coin goal and the item goals: MOM 티켓 and 카드 선택권 into the save and the header chips
        (coins only from the coin goal), the toast says so, the ladder moves on."""
        p = self.page
        p.locator("#tile-bestxi").click()
        self.wait_view("bestxi", ".mt-bx")
        bx = self.bx_band_ok("DEC-0014 베스트 XI")
        ready = [g for g in bx["goals"] if g["done"] and not g["claimed"]]
        check(any(g["rewardItems"]["mom"] for g in ready) and any(g["rewardItems"]["pick"] for g in ready) and any(g["reward"] for g in ready)
              and any(g["claimed"] for g in bx["goals"]) and bx["next"], f"the seeded goals {[(g['id'], g['done'], g['claimed']) for g in bx['goals']]}")
        self.pshot("goals")
        self.pshot("goals-ladder", at=".mt-bx-goal")
        ready, want = self.claim_goals("DEC-0014 item goals")
        self.notes.append(f"베스트 XI {bx['rating']}: {[g['id'] for g in ready]} -> {reward_words(want)}")
        self.pshot("goals-claimed", toasts=True, at=".mt-bx-goal")

    def p_shop(self):
        """The shop: the MOM 티켓 at logic's price (1,500 since DEC-0014), its odds link opening the odds dialog on MOM 티켓
        (= logic.oddsTable('mom')), and a purchase: exactly that price paid, one more ticket in the save and the chip."""
        p = self.page
        self.go_home_from_view()
        p.locator("#tile-shop").click()
        self.wait_view("shop", '[data-buy="mom"]')
        items = self.shop_prices_ok("DEC-0014 shop")
        price = items["mom"]["price"]
        p.locator('.mt-item-odds[data-odds-mode="mom"]').click()
        p.wait_for_selector("dialog[open] #odds-mom")
        check(p.locator("dialog[open] #odds-mom").is_checked(), "the MOM 티켓 odds link opens the odds on MOM 티켓")
        exp = self.logic("odds")["mom"]
        rows = [norm(x) for x in p.evaluate("() => [...document.querySelectorAll('dialog[open] .mt-odds-row .mt-odds-p')].map((e) => e.textContent)")]
        check(rows == [f"{pct:.1f}%" for _t, pct in reversed(exp)], f"MOM 티켓 odds {rows} != logic {exp}")
        self.pshot("mom-odds")
        self.close_dialog()
        s0 = self.save()
        check(s0["coins"] >= price, f"{s0['coins']} coins for a MOM 티켓 of {price}")
        p.locator('[data-buy="mom"]').click()
        p.wait_for_function("([k, c]) => JSON.parse(localStorage.getItem(k)).coins === c", arg=[SAVE_KEY, s0["coins"] - price])
        s1 = self.save()
        check(s1["inv"]["mom"] == s0["inv"]["mom"] + 1 and self.coins() == s1["coins"], f"a MOM 티켓 bought: {s0['inv']} -> {s1['inv']}, header {self.coins()}")
        self.inv_chip("mom", s1["inv"]["mom"])
        self.shop_prices_ok("DEC-0014 shop after the MOM 티켓")
        self.pshot("shop", at='.mt-item:has([data-buy="mom"])')
        self.notes.append(f"MOM 티켓 {price:,} coins")
        self.go_home_from_view()

    def p_legend(self):
        """A 레전드 that is not in the 도감, brought in with the 카드 선택권 held from the goals (DEC-0014's 사본 교환, the
        other way in, was removed by the user's decision of 2026-12-19): its unowned detail offers the 카드 선택권 and no
        exchange or sell section; the confirm, one ticket, one copy, no coins, NEW and the chip (pick_do); the detail
        then shows it as an owned card whose 거래소에 팔기 = logic.tradeSellInfo (one copy outside the 베스트 XI: 사본 팔기
        enabled); it is still in the 도감 after a reload."""
        p = self.page
        leg = self.peak["legT"][0]
        self.open_card(leg)
        check(p.locator("dialog[open] .mt-cd.is-unowned").count() == 1 and p.locator("dialog[open] #pick-go").count() == 1,
              "an unowned 레전드's detail with the 카드 선택권 (one held)")
        self.sell_ok(leg, "the unowned 레전드")
        self.pshot("card-unowned")
        self.pick_do(leg, "pick")
        info = self.sell_ok(leg, "the 레전드 just in")
        check(info["starred"] is None and info["plain"]["ok"] and info["plain"]["count"] == 1, f"the new 레전드's 거래소에 팔기: {info}")
        self.pshot("pick-done", toasts=True)
        self.close_dialog("닫기")
        p.reload(wait_until="networkidle")
        self.lobby_ready()
        check(self.save()["copies"].get(leg) == 1, "the 레전드 is still in the 도감 after a reload")
        self.notes.append(f"레전드 {leg} by 카드 선택권")

    def p_sell(self):
        """거래소에 팔기 in the 도감 card detail (the user's decision of 2026-12-19: sell a card for coins at an asking price
        in the 거래소, in place of DEC-0014's 사본 교환), = logic.tradeSellInfo: (a) a card at ★2 with 3 copies outside the
        베스트 XI shows its 강화 카드 (the stars, OVR with them) and its 2 일반 사본, both sellable; 강화 카드 팔기 closes
        the detail and opens the 거래소 (the preselection in its sell dialog is trade.js's: only the view is checked) and
        sells nothing by itself; (b) the last copy of a 베스트 XI card: its buttons disabled with logic's reason; (c) a
        card not in the 도감: no section."""
        p = self.page
        cid = self.peak["sellT"]
        self.open_card(cid)
        info = self.sell_ok(cid, "a ★2 card with 3 copies")
        check(info["level"] == 2 and info["copies"] == 3 and info["starred"]["ok"] and info["plain"]["ok"] and info["plain"]["count"] == 2,
              f"the seeded card's 거래소에 팔기: {info}")
        self.pshot("sell", at="dialog[open] .mt-sell")
        s0 = self.save()
        p.locator("dialog[open] #sell-enh-go").click()
        p.wait_for_function("() => !document.querySelector('dialog[open]')")
        self.wait_view("trade")
        p.wait_for_timeout(300)
        trade = "#view > .view[data-view='trade']"
        check(p.locator(f"{trade} .view-error").count() == 0 and p.locator(f"{trade}.trd-view, {trade} .trd-view").count() >= 1,
              "강화 카드 팔기 opens the 거래소 view (trade.js drew it without an error)")
        s1 = self.save()
        check(s1["copies"] == s0["copies"] and s1["enh"] == s0["enh"] and s1["coins"] == s0["coins"], "opening the 거래소 sells nothing by itself")
        self.shot(f"peak-sell-trade{'-rm' if self.reduced else ''}")
        p.locator("#btn-home").click()
        self.lobby_ready()
        last = next((x for x in s1["bestXI"]["slots"] if s1["copies"].get(x) == 1), None)
        check(last, f"a 베스트 XI card with one copy: {[(x, s1['copies'].get(x)) for x in s1['bestXI']['slots']]}")
        self.open_card(last)
        bxi = self.sell_ok(last, "the last copy of a 베스트 XI card")
        check(not bxi["plain"]["ok"] and (bxi["starred"] is None or not bxi["starred"]["ok"]), f"a 베스트 XI card's last copy: {bxi}")
        self.pshot("sell-bestxi", at="dialog[open] .mt-sell")
        self.close_dialog("닫기")
        self.open_card(self.peak["rookT"])
        self.sell_ok(self.peak["rookT"], "a card not in the 도감")
        self.close_dialog("닫기")
        self.go_home_from_view()
        self.notes.append(f"거래소에 팔기: {cid} ★2 x3 -> the 거래소; {last} (베스트 XI, 1장) refused: {bxi['plain']['reason']}")

    def p_title(self):
        """The peak (every 베스트 XI card at ★ENH_MAX, written through logic): the last goals - items and the 칭호 - claimed on
        the band; the 칭호 (logic.titleOf) on the band, then on the lobby's 베스트 XI tile."""
        p = self.page
        info = self.peak_seed("peak")
        p.reload(wait_until="networkidle")
        self.lobby_ready()
        bx = self.logic("bx")
        last = bx["goals"][-1]
        check(bx["rating"] == info["rating"] >= last["target"] and last["rewardTitle"] == PEAK_TITLE, f"the peak rates {bx['rating']}, {last}")
        p.locator("#tile-bestxi").click()
        self.wait_view("bestxi", ".mt-bx")
        self.bx_band_ok("the peak")
        self.pshot("peak")
        ready, want = self.claim_goals("the peak")
        check(want["titles"] == [PEAK_TITLE] and self.logic("ach")["title"] == PEAK_TITLE, f"the 칭호: {want}")
        badge = p.locator(".mt-bx .mt-bx-title .title-badge-t")
        check(badge.count() == 1 and norm(badge.inner_text()) == PEAK_TITLE and "모든 목표 달성" in norm(p.locator(".mt-bx .mt-bx-goal").inner_text()),
              "the band: the 칭호 badge and 모든 목표 달성")
        self.pshot("title", toasts=True)
        self.go_home_from_view()
        tb = p.locator("#tile-bestxi .title-badge-t")
        check(tb.count() == 1 and norm(tb.inner_text()) == PEAK_TITLE, "the 칭호 on the lobby's 베스트 XI tile")
        self.pshot("lobby-title")
        self.notes.append(f"peak {FORMATION_NAME[info['F']]} {bx['rating']}: {[g['id'] for g in ready]} -> {reward_words(want)}")

    def bxf_pressed(self, fid):
        self.page.wait_for_function("(f) => { const b = document.querySelector('dialog[open] [data-bxf=\"' + f + '\"]');"
                                    " return !!b && b.getAttribute('aria-pressed') === 'true'; }", arg=fid)
        return self.page.evaluate(JS_BXF)

    def p_formation(self):
        """포메이션 바꾸기 (DEC-0014): the 4 formations, each with the rating of logic.bestXIFormationPreview (the current one
        "지금"), the best other one chosen first, the preview pitch = the preview's lineup; another option, then 바꾸기 =
        logic.setBestXIFormation: the 베스트 XI in that formation with exactly the previewed lineup and rating, its stars,
        `at`, claims and 칭호 kept, not counted as a swap; the toast; the current formation cannot be applied."""
        p = self.page
        p.locator("#tile-bestxi").click()
        self.wait_view("bestxi", ".mt-bx")
        bx = self.bx_band_ok("before the formation change")
        cur, before = bx["view"]["formation"], bx["rating"]
        pv = self.logic("previews")
        s0 = self.save()
        btn = p.locator(".mt-bx #bx-form")
        check(btn.count() == 1 and f"지금 {FORMATION_NAME[cur]}" in (btn.get_attribute("aria-label") or ""), "포메이션 바꾸기 on the band")
        btn.click()
        p.wait_for_selector("dialog[open] .mt-bxf [data-bxf]")
        alts = [f for f in FORMATIONS if f != cur and pv[f]["ok"]]
        check(alts and pv[cur]["ok"] and pv[cur]["rating"] == before and pv[cur]["slots"] == bx["view"]["slots"], f"previews {pv}")
        best = max(alts, key=lambda f: (pv[f]["rating"], -FORMATIONS.index(f)))
        d = self.bxf_pressed(best)
        check([o["id"] for o in d["opts"]] == FORMATIONS, f"formation options {[o['id'] for o in d['opts']]}")
        for o in d["opts"]:
            f = o["id"]
            if f == cur:
                check(o["cur"] and o["r"] == f"지금 · 평점 {before}", f"the current formation's option {o}")
            elif pv[f]["ok"]:
                dd = pv[f]["rating"] - before
                check(o["b"] == pv[f]["rating"] and norm(o["r"]).endswith(("+" if dd > 0 else "-" if dd < 0 else "±") + str(abs(dd))) and not o["no"],
                      f"option {f} {o}, logic {pv[f]['rating']}")
            else:
                check(o["no"] and "카드 부족" in o["r"], f"option {f} {o}: {pv[f]['reason']}")
            check(o["pressed"] == ("true" if f == best else "false"), f"option {f} pressed {o['pressed']}, the best other is {best}")
        check(d["slots"] == pv[best]["slots"] and d["to"] == pv[best]["rating"], f"the first preview {d['slots']} {d['to']} != logic {pv[best]}")
        self.pshot("formation")
        target = next((f for f in alts if f != best), best)
        p.locator(f'dialog[open] [data-bxf="{target}"]').click()
        d = self.bxf_pressed(target)
        name = FORMATION_NAME[target]
        check(d["slots"] == pv[target]["slots"] and d["to"] == pv[target]["rating"] and d["head"] == f"{name}로 바꾸면"
              and d["go"] == {"disabled": False, "text": f"{name}로 바꾸기"}, f"the {name} preview {d}, logic {pv[target]}")
        p.locator(f'dialog[open] [data-bxf="{cur}"]').click()
        d = self.bxf_pressed(cur)
        check(d["go"] == {"disabled": True, "text": "지금 포메이션이에요"} and d["slots"] == bx["view"]["slots"], f"the current formation in the dialog {d}")
        p.locator(f'dialog[open] [data-bxf="{target}"]').click()
        self.bxf_pressed(target)
        self.pshot("formation-pick")
        self.close_dialog("바꾸기")
        p.wait_for_function("([k, f]) => JSON.parse(localStorage.getItem(k)).bestXI.formation === f", arg=[SAVE_KEY, target])
        s1 = self.save()
        check(s1["bestXI"] == {"formation": target, "slots": pv[target]["slots"], "at": s0["bestXI"]["at"]}, f"the 베스트 XI {s1['bestXI']}, previewed {pv[target]}")
        check(s1["enh"] == s0["enh"] and s1["metrics"]["bestXISwaps"] == s0["metrics"]["bestXISwaps"] and s1["settings"] == s0["settings"]
              and s1["ach"] == s0["ach"] and s1["titles"] == s0["titles"] and s1["copies"] == s0["copies"] and s1["coins"] == s0["coins"],
              "a formation change moves nothing else (stars, swaps count, settings, claims, 칭호, copies, coins)")
        bx2 = self.bx_band_ok("after the formation change")
        check(bx2["rating"] == pv[target]["rating"] and bx2["view"]["formation"] == target, f"the band after the change {bx2['view']}")
        p.wait_for_function(JS_TOAST, arg=f"베스트 XI 포메이션 {name} · 평점 {before} → {pv[target]['rating']}", timeout=5000)
        self.pshot("formation-applied", toasts=True)
        self.notes.append(f"베스트 XI {FORMATION_NAME[cur]} {before} -> {name} {pv[target]['rating']} "
                          f"(previews {', '.join(f'{FORMATION_NAME[f]} {pv[f]['rating']}' for f in FORMATIONS)})")
        self.go_home_from_view()

    def p_missions(self):
        """미션 > 업적: the 20 achievements of logic in order with their rewards (items and the 칭호 in words), every 베스트
        XI goal received - bx119 too, although the new formation rates lower: claims stay -, the 칭호 in the 업적 line."""
        p = self.page
        p.locator("#tile-missions").click()
        self.wait_view("missions", ".mt-mis-list")
        rows = self.achievements_ok("DEC-0014 미션")
        check(all(r["claimed"] for r in rows if r["id"] in BX_GOALS), f"every 베스트 XI goal received: {[(r['id'], r['claimed']) for r in rows]}")
        self.pshot("missions", at="#mt-ach-h")
        self.go_home_from_view()

    def p_refusal(self):
        """A save whose 도감 has no midfielder (an odd save: its 베스트 XI, in the formation with the fewest midfielders,
        keeps its own): the formations that need more midfielders are refused with logic's reason, the user's example
        "도감에 미드필더 카드가 없어요"; 바꾸기 stays disabled for them; nothing changes."""
        p = self.page
        self.peak_seed("nomf")
        p.reload(wait_until="networkidle")
        self.lobby_ready()
        p.locator("#tile-bestxi").click()
        self.wait_view("bestxi", ".mt-bx")
        self.bx_band_ok("a 도감 without midfielders")
        s0 = self.save()
        pv = self.logic("previews")
        no = [f for f in FORMATIONS if not pv[f]["ok"]]
        check(no and all(pv[f]["reason"] == MF_MISSING for f in no), f"refused formations {[(f, pv[f]['reason']) for f in FORMATIONS]}")
        p.locator(".mt-bx #bx-form").click()
        p.wait_for_selector("dialog[open] .mt-bxf [data-bxf]")
        d = p.evaluate(JS_BXF)
        check(all(o["no"] == (o["id"] in no) for o in d["opts"]), f"options {d['opts']}, refused {no}")
        f = no[0]
        p.locator(f'dialog[open] [data-bxf="{f}"]').click()
        d = self.bxf_pressed(f)
        check(d["why"] == MF_MISSING and d["slots"] == [] and d["go"]["disabled"] and d["head"] == f"{FORMATION_NAME[f]} 포메이션으로는 바꿀 수 없어요",
              f"the refused {FORMATION_NAME[f]}: {d}")
        self.pshot("formation-refused")
        self.close_dialog("취소")
        check(self.save()["bestXI"] == s0["bestXI"], "a refused formation changes nothing")
        self.notes.append(f"no midfielder in the 도감: {', '.join(FORMATION_NAME[x] for x in no)} refused ({MF_MISSING})")

    def close(self):
        try:
            self.ctx.close()
        except Exception:
            pass


# ---------------------------------------------------------------------------------------------
# 거래소 (card trading, SPEC 3.20 / 4.11): several players over ONE mocked cloud
# ---------------------------------------------------------------------------------------------
# Each player is a browser context of its own (its own localStorage: its own save and trade lock, as on
# separate devices). window.claude is TRADE_SHIM, an init script whose db and user answer from one fake
# store kept here in Python (TradeCloud) through a Playwright binding: the platform contract as
# tests/fake-db.js models it - get / set / update (deep merge; a missing document is refused) / delete,
# leases (acquire: set-if-free, the same holder renews, ttl clamped to 1-600 s, an answer and never an
# error when busy), where / orderBy / limit queries and onSnapshot (here a poll of a version counter
# every 200 ms) - plus a mode per player ('ok', 'hang' = no answer ever, 'readonly' = every write
# refused) and the store's clock, which the expiry case moves past an offer's 3 days. The protocol
# itself (faults, crashes, races, every ledger state) is tested in tests/trade.test.js over the full
# fake; this pass plays the screens as people would.

A_UID, B_UID, C_UID = "u-alice", "u-bob", "u-carol"
# names the platform's profiles give these test viewers (user.profiles); never one of the 28 players
TRADE_NAMES = {A_UID: "김연구", B_UID: "박동료", C_UID: "이선배"}
# A listing is one card for an asking price ("거래를 정확히는 코인으로 즉 요구 금액"); a card at ★L is one 강화 카드
# (sold with its stars) plus copies - 1 일반 사본 (sold without; "강화한 카드는 다르게 분류해서 해결해").
T_ENH = "KH01-0"    # 천서준 01경기 (레전드): A holds 2 copies at ★2 and sells the 강화 카드; B holds 1 at ★1
T_PLAIN = "KH03-4"  # 김건우 03경기: A holds 3 copies at ★3 and sells one 일반 사본 (A keeps its ★3)
T_CXL = "PP04-2"    # 김지우 04경기: A's last copy, at ★1, listed as a 강화 카드 and taken back
T_BX = ["KHB-0", "KHB-1", "KHB-2", "KHB-3", "KHB-4", "KHB-5", "KHB-6"]  # A's 베스트 XI (3-2-1), one copy each,
T_BX2 = "KHB-1"     # ... but 2 copies of this one at ★2 (its 강화 카드 may go: the form warns); KHB-0 is at ★1
T_OLD_GIVE, T_OLD_WANT = "PPB-2", "KL04-1"  # an older card ⇄ card document (the first design): PPB-2 ⇄ KL04-1 + 100


def _iso_ms(ms):
    return datetime.datetime.fromtimestamp(ms / 1000, datetime.timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def _merge(base, patch):
    out = copy.deepcopy(base) if isinstance(base, dict) else {}
    for k, v in patch.items():
        out[k] = _merge(out[k], v) if isinstance(v, dict) and isinstance(out.get(k), dict) else copy.deepcopy(v)
    return out


def _order_key(v):
    if isinstance(v, bool):
        return (1, str(v))
    if isinstance(v, (int, float)):
        return (0, v)
    return (1, str(v))


class TradeCloud:
    """The one shared store of a trade pass: documents, leases, a version counter, modes, the clock."""

    def __init__(self):
        self.docs = {}
        self.leases = {}
        self.version = 0
        self.modes = {}  # uid -> 'ok' | 'hang' | 'readonly'
        self.skew = 0    # ms added to the store's clock

    def now(self):
        return int(time.time() * 1000) + self.skew

    def market(self):
        return {k.split("/", 1)[1]: v for k, v in self.docs.items() if k.startswith("market/") and k.count("/") == 1}

    def handle(self, _source, p):
        try:
            return self._handle(p or {})
        except Exception as e:  # noqa: BLE001 - the binding never throws: the page sees a db error
            return {"ok": False, "code": "unavailable", "msg": repr(e)}

    def _handle(self, p):
        mode = self.modes.get(p.get("viewer"), "ok")
        op, path = p.get("op"), p.get("path")
        if mode == "hang":
            return {"hang": True}
        if op == "version":
            return {"ok": True, "value": self.version}
        if op == "get":
            d = self.docs.get(path)
            return {"ok": True, "value": {"exists": d is not None, "data": copy.deepcopy(d)}}
        if op == "query":
            return {"ok": True, "value": self._query(p)}
        if mode == "readonly":
            return {"ok": False, "code": "invalid_argument"}
        if op == "set":
            if not isinstance(p.get("body"), dict):
                return {"ok": False, "code": "invalid_argument"}
            self.docs[path] = copy.deepcopy(p["body"])
            self.version += 1
            return {"ok": True, "value": None}
        if op == "update":
            if not isinstance(p.get("body"), dict) or path not in self.docs:
                return {"ok": False, "code": "invalid_argument"}
            self.docs[path] = _merge(self.docs[path], p["body"])
            self.version += 1
            return {"ok": True, "value": None}
        if op == "delete":
            if self.docs.pop(path, None) is not None:
                self.version += 1
            return {"ok": True, "value": None}
        if op == "acquire":
            holder = p.get("holder")
            if not isinstance(holder, str) or not holder:
                return {"ok": False, "code": "invalid_argument"}
            ttl = min(600000, max(1000, int(p.get("ttlMs") or 30000)))
            now = self.now()
            cur = self.leases.get(path)
            if cur and cur[1] > now and cur[0] != holder:
                return {"ok": True, "value": {"acquired": False, "expiresAt": _iso_ms(cur[1])}}
            self.leases[path] = (holder, now + ttl)
            return {"ok": True, "value": {"acquired": True, "expiresAt": _iso_ms(now + ttl), "holder": holder}}
        return {"ok": False, "code": "invalid_argument"}

    def _query(self, p):
        coll = p["coll"]
        depth = coll.count("/") + 2
        rows = []
        for path, data in self.docs.items():
            if not path.startswith(coll + "/") or path.count("/") + 1 != depth:
                continue
            ok = True
            for f, opn, val in p.get("filters") or []:
                v = data.get(f, None) if f in data else None
                ok = f in data and {
                    "==": lambda: v == val, "!=": lambda: v != val, "in": lambda: v in val,
                    "<": lambda: v < val, ">": lambda: v > val, "<=": lambda: v <= val, ">=": lambda: v >= val,
                }.get(opn, lambda: False)()
                if not ok:
                    break
            if ok:
                rows.append((path.rsplit("/", 1)[1], data))
        rows.sort(key=lambda r: r[0])
        order = p.get("order")
        if order:
            f = order["field"]
            have = sorted([r for r in rows if f in r[1]], key=lambda r: _order_key(r[1][f]), reverse=order.get("dir") == "desc")
            rows = have + [r for r in rows if f not in r[1]]
        if p.get("limit"):
            rows = rows[: p["limit"]]
        return [{"id": i, "data": copy.deepcopy(d)} for i, d in rows]


TRADE_SHIM = r"""
(() => {
  const CFG = __CFG__;
  const call = (payload) => window.__fdb(Object.assign({ viewer: CFG.uid }, payload)).then((r) => {
    if (r && r.hang) return new Promise(() => {});
    if (!r || r.ok !== true) { const e = new Error((r && r.code) || 'unavailable'); e.code = (r && r.code) || 'unavailable'; throw e; }
    return r.value;
  });
  const freeze = (x) => { if (x && typeof x === 'object') { Object.values(x).forEach(freeze); Object.freeze(x); } return x; };
  const md = Object.freeze({ fromCache: false, hasPendingWrites: false });
  const snapOf = (id, exists, data) => Object.freeze({ id, exists: !!exists, data: () => (exists ? freeze(JSON.parse(JSON.stringify(data))) : undefined), metadata: md });
  const qsOf = (rows) => { const docs = rows.map((r) => snapOf(r.id, true, r.data)); return Object.freeze({ docs, size: docs.length, empty: !docs.length, docChanges: () => [], metadata: md }); };
  const plain = (x) => JSON.parse(JSON.stringify(x));
  function docRef(path) {
    const id = path.split('/').pop();
    return Object.freeze({
      id, path,
      get: () => call({ op: 'get', path }).then((v) => snapOf(id, v.exists, v.data)),
      set: (body) => call({ op: 'set', path, body: plain(body) }).then(() => undefined),
      update: (body) => call({ op: 'update', path, body: plain(body) }).then(() => undefined),
      delete: () => call({ op: 'delete', path }).then(() => undefined),
      acquire: (o) => call({ op: 'acquire', path, holder: o && o.holder, ttlMs: o && o.ttlMs }),
    });
  }
  function query(coll, filters, order, lim) {
    return {
      where: (f, op, v) => query(coll, [...filters, [f, op, v]], order, lim),
      orderBy: (f, dir = 'asc') => query(coll, filters, { field: f, dir }, lim),
      limit: (n) => query(coll, filters, order, n),
      get: () => call({ op: 'query', coll, filters, order, limit: lim }).then(qsOf),
      onSnapshot: (next, error) => {
        let stopped = false; let last = -1; let timer = 0;
        const poll = async () => {
          if (stopped) return;
          try {
            const v = await call({ op: 'version' });
            if (v !== last) {
              const rows = await call({ op: 'query', coll, filters, order, limit: lim });
              if (stopped) return;
              last = v;
              next(qsOf(rows));
            }
          } catch (e) { if (!stopped) { stopped = true; if (error) error(e); } return; }
          if (!stopped) timer = setTimeout(poll, 200);
        };
        setTimeout(poll, 0);
        return () => { stopped = true; clearTimeout(timer); };
      },
    };
  }
  const db = Object.freeze({
    doc: (p) => docRef(p),
    collection: (p) => Object.freeze({ ...query(p, [], null, 0), path: p, doc: (id) => docRef(`${p}/${id}`) }),
  });
  const user = Object.freeze({
    id: async () => CFG.uid,
    me: async () => ({ id: CFG.uid, name: '' }),
    can: async (name) => (name === 'data.write' ? CFG.canWrite : null),
    profiles: async (ids) => { const out = {}; for (const id of ids || []) out[id] = { id, name: (CFG.names && CFG.names[id]) || '' }; return out; },
  });
  window.claude = Object.freeze({ use: async (name) => (name === 'db' ? db : name === 'user' ? user : null) });
})();
"""

# A save made with logic.js before the game boots: coins, 도감 copies, optionally 강화 stars (save.enh, as
# logic.enhance leaves them) and a 3-2-1 베스트 XI of the given cards (each in a slot its position fits);
# stored as migrate stores it.
JS_TRADE_SEED = """async ([key, spec]) => {
  const L = await import('/game/logic.js');
  const D = await import('/game/data.js');
  const db = D.buildDB();
  const s = L.newSave(new Date());
  s.coins = spec.coins;
  for (const [id, n] of Object.entries(spec.cards || {})) for (let i = 0; i < n; i++) L.addCopy(s, id);
  if (spec.bestXI) {
    const pool = spec.bestXI.slice();
    const slots = D.FORMATIONS['321'].slots.map((sl) => {
      const i = pool.findIndex((id) => D.fits(db.byId[id].pos, sl.pos));
      return i < 0 ? null : pool.splice(i, 1)[0];
    });
    s.bestXI = { formation: '321', slots, at: Date.now() };
  }
  if (spec.enh) s.enh = Object.assign({}, spec.enh);
  s.newIds = [];
  const m = L.migrate(JSON.parse(JSON.stringify(s)));
  localStorage.setItem(key, JSON.stringify(m));
  return { coins: m.coins, copies: m.copies, bestXI: m.bestXI, enh: m.enh || {} };
}"""

# What the trade screens say, read from the modules (never typed in twice): trade-net's REASONS and limits,
# store.js's LOCK_REASONS, the cards' names, OVRs and the OVR one 강화 star adds (logic.enhGain).
JS_TRADE_INFO = """async () => {
  const T = await import('/game/trade-net.js');
  const S = await import('/game/store.js');
  const D = await import('/game/data.js');
  const L = await import('/game/logic.js');
  const db = D.buildDB();
  const cards = {};
  for (const c of db.cards) cards[c.id] = { name: c.name, label: c.label, ovr: c.ovr, gain: L.enhGain(c.id) };
  return { reasons: T.REASONS, lock: S.LOCK_REASONS, ttl: T.OFFER_TTL_MS, maxOpen: T.MAX_OPEN, cap: T.COIN_CAP, cards, total: db.total || db.cards.length };
}"""

# logic.tradeBank.has on the stored save: may `items` leave it now, and why not.
JS_TRADE_BANK = """async ([key, items]) => {
  const L = await import('/game/logic.js');
  return L.tradeBank.has(L.migrate(JSON.parse(localStorage.getItem(key))), items);
}"""

# logic.tradeReceiveInfo on the stored save: what receiving a listing's card does to it (the note the screen shows).
JS_TRADE_RECV = """async ([key, items]) => {
  const L = await import('/game/logic.js');
  return L.tradeReceiveInfo(L.migrate(JSON.parse(localStorage.getItem(key))), items);
}"""

# The sell picker's rows: the item (card + kind), the stars and OVR drawn on its card, its lines, refused or not.
JS_TRADE_PICK_ROWS = """() => [...document.querySelectorAll('dialog[open] #trd-pick-list .trd-pick-row')].map((b) => ({
  id: b.dataset.id, kind: b.dataset.kind, disabled: b.disabled,
  name: ((b.querySelector('.trd-pick-txt > b') || {}).textContent || '').trim(),
  what: ((b.querySelector('.trd-pick-what') || {}).textContent || '').trim(),
  why: ((b.querySelector('.trd-pick-why') || {}).textContent || '').trim(),
  n: ((b.querySelector('.trd-pick-n') || {}).textContent || '').trim(),
  stars: (b.querySelector('.card .stars') || { dataset: {} }).dataset.level || '0',
  ovr: ((b.querySelector('.card .card-ovr') || {}).textContent || '').trim(),
}))"""

# The sell dialog's second step: the item as drawn, what selling it does, the summary, the reason, 판매 올리기.
JS_TRADE_FORM = """() => {
  const d = document.querySelector('dialog[open] .trd-post-form');
  if (!d) return null;
  const t = (q) => ((d.querySelector(q) || {}).textContent || '').replace(/\\s+/g, ' ').trim();
  const go = d.querySelector('#trd-post-go');
  return { kind: t('.trd-item .trd-kind'), name: t('.trd-item-name'), note: t('.trd-item-note'), warn: t('.trd-item-warn'),
    stars: (d.querySelector('.trd-item-card .card .stars') || { dataset: {} }).dataset.level || '0', ovr: t('.trd-item-card .card-ovr'),
    sum: t('#trd-post-sum'), why: t('#trd-post-why'), go: !!go && !go.disabled };
}"""

# One market / 내 판매 row: listing or older offer, its class, the stars / OVR / "+n" on its card, its lines, 구매.
JS_TRADE_ROW = """(sel) => {
  const r = document.querySelector(sel);
  if (!r) return null;
  const t = (q) => ((r.querySelector(q) || {}).textContent || '').replace(/\\s+/g, ' ').trim();
  const b = r.querySelector("[data-act='accept']");
  return { kind: r.dataset.kind, sale: r.classList.contains('trd-sale'), chip: t('.trd-kind'), me: t('.trd-sale-me'), who: t('.trd-who'),
    why: t('.trd-why'), st: t('.trd-st'), stars: (r.querySelector('.card .stars') || { dataset: {} }).dataset.level || '0',
    ovr: t('.card .card-ovr'), plus: t('.card .card-plus'), disabled: !!b && b.disabled, text: r.textContent.replace(/\\s+/g, ' ').trim(),
    inner: (r.innerText || '').replace(/\\s+/g, ' ').trim() };
}"""

# The market's tabs (전체 / 강화 카드 / 일반 카드) with their counts, and the rows the list shows: [[offer id, kind]].
JS_TRADE_TABS = """() => Object.fromEntries([...document.querySelectorAll('.trd-kinds [data-kind]')].map((b) => [b.dataset.kind,
  { n: ((b.querySelector('.trd-tab-n') || {}).textContent || '').trim(), on: b.getAttribute('aria-pressed') === 'true' }]))"""
JS_TRADE_LISTED = "() => [...document.querySelectorAll('#trd-market-list > .trd-offer')].map((r) => [r.dataset.offer, r.dataset.kind])"

JS_TOASTS = "() => [...document.querySelectorAll('#toasts .toast')].map((t) => t.textContent.replace(/\\s+/g, ' ').trim())"

# The 도감 card detail's 거래소에 팔기 buttons (meta.js; the contract: [data-act='sell-market'][data-enh] closes the detail
# and calls app.go('trade', { sell: { card, enh } })): the stars each sends, its label, disabled and - when disabled -
# the reason under it (its aria-describedby).
JS_ALBUM_SELL = """() => [...document.querySelectorAll("dialog[open] [data-act='sell-market']")].map((b) => {
  const ids = (b.getAttribute('aria-describedby') || '').split(/\\s+/).filter(Boolean);
  const why = b.disabled ? ids.map((i) => document.getElementById(i)).filter(Boolean).map((e) => e.textContent.replace(/\\s+/g, ' ').trim()).join(' ') : '';
  return { enh: b.dataset.enh, label: b.textContent.replace(/\\s+/g, ' ').trim(), disabled: b.disabled, why };
})"""

# logic.tradeSellInfo on the stored save: the 강화 카드 / 일반 사본 of a card and the bank's answer for each.
JS_TRADE_SELL_INFO = """async ([key, id]) => {
  const L = await import('/game/logic.js');
  return L.tradeSellInfo(L.migrate(JSON.parse(localStorage.getItem(key))), id);
}"""

# Another tab of this browser saved: the stored save one rev newer, with the 강화 stars `stars` ({card: n}, 0 = none)
# set as that tab left them. adopt: this tab comes back into view and takes it at once (app.setSave(), which
# re-renders the view on screen with the same params object); else the 거래소 finds it when it takes the trade lock.
JS_OTHER_TAB_SAVE = """([key, stars, adopt]) => {
  const s = JSON.parse(localStorage.getItem(key));
  s.enh = Object.assign({}, s.enh || {});
  for (const [id, n] of Object.entries(stars || {})) { if (n > 0) s.enh[id] = n; else delete s.enh[id]; }
  s.rev = (Number(s.rev) || 0) + 1;
  localStorage.setItem(key, JSON.stringify(s));
  if (adopt) document.dispatchEvent(new Event('visibilitychange'));
}"""

# Every trade screen: no sideways scroll (document, view, open dialogs), no duplicate ids, no text under 13 px
# and no control under 44 px in the 거래소 / its dialogs / its lobby tile, and under reduced motion no running
# CSS animation there (the connecting bar and the status dot only move with motion allowed).
JS_TRADE_SCREEN = """(reduced) => {
  const out = { overflow: [], dup: [], small: [], tiny: [], moving: [], waiting: 0 };
  const de = document.documentElement;
  if (de.scrollWidth > innerWidth) out.overflow.push('document ' + de.scrollWidth + ' > ' + innerWidth);
  const v = document.querySelector('#view > .view');
  if (v && v.scrollWidth > v.clientWidth + 1) out.overflow.push('view ' + v.scrollWidth + ' > ' + v.clientWidth);
  for (const d of document.querySelectorAll('dialog[open]')) {
    const r = d.getBoundingClientRect();
    if (r.left < -0.5 || r.right > innerWidth + 0.5) out.overflow.push('dialog ' + Math.round(r.left) + '..' + Math.round(r.right));
    for (const b of d.querySelectorAll('.dlg-body, .trd-post-main, .trd-pick-main')) if (b.scrollWidth > b.clientWidth + 1) out.overflow.push((b.className || 'dialog part') + ' ' + b.scrollWidth + ' > ' + b.clientWidth);
  }
  const seen = new Set();
  for (const e of document.querySelectorAll('[id]')) { if (seen.has(e.id) && !out.dup.includes(e.id)) out.dup.push(e.id); seen.add(e.id); }
  const scopes = [...document.querySelectorAll('.trd-view, dialog[open], #tile-trade')];
  const done = new Set();
  for (const sc of scopes) {
    for (const el of [sc, ...sc.querySelectorAll('*')]) {
      if (done.has(el)) continue;
      done.add(el);
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden') continue;
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height || el.closest('.card, .sr-only, svg')) continue;
      const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
      if (own && parseFloat(cs.fontSize) < 13) out.small.push((el.className || el.tagName) + ' ' + cs.fontSize + ' "' + el.textContent.trim().slice(0, 30) + '"');
      if (el.matches('button, select, input:not([type=checkbox])') && r.height < 43.5) out.tiny.push((el.id || el.className || el.tagName) + ' ' + Math.round(r.width) + 'x' + Math.round(r.height));
    }
  }
  for (const a of document.getAnimations()) {
    if (a.playState !== 'running' || (typeof CSSTransition !== 'undefined' && a instanceof CSSTransition)) continue;
    const t = a.effect && a.effect.target;
    if (!t || !scopes.some((s) => s.contains(t))) continue;
    if (t.closest('.trd-wait')) out.waiting += 1;
    if (reduced) out.moving.push((a.animationName || 'animation') + ' on ' + (t.className || t.tagName));
  }
  return out;
}"""


class TradePlayer(Run):
    """One player of a trade pass: a Run (its own browser context - localStorage, error capture) whose
    window.claude is TRADE_SHIM over the pass's TradeCloud; mock=False leaves window.claude out."""

    def __init__(self, browser, base, cloud, w, h, theme, reduced, name, uid, can_write=True, names=None, mock=True):
        super().__init__(browser, base + "/game/index.html", w, h, theme, reduced, name)
        self.base = base
        self.uid = uid
        if mock:
            self.ctx.expose_binding("__fdb", cloud.handle)
            cfg = {"uid": uid, "canWrite": can_write, "names": names or {}}
            self.ctx.add_init_script(TRADE_SHIM.replace("__CFG__", json.dumps(cfg)))

    def _on_console(self, m):
        # the seed page (package.json, before the game boots) has no <link rel="icon">: its favicon request 404s
        if m.type == "error" and ((m.location or {}).get("url", "") or "").endswith("/favicon.ico"):
            return
        super()._on_console(m)

    def new_page(self):
        """Another tab of this player (same localStorage: the same save and trade lock)."""
        p = self.ctx.new_page()
        p.set_default_timeout(15000)
        p.on("console", self._on_console)
        p.on("pageerror", lambda e: self._err(f"pageerror: {e}"))
        p.on("dialog", self._on_native_dialog)
        p.on("download", lambda _d: self._err("a download was started"))
        return p

    def seed(self, spec):
        self.page.goto(self.base + "/package.json")
        return self.page.evaluate(JS_TRADE_SEED, [SAVE_KEY, spec])

    def open_game(self, page=None):
        p = page or self.page
        p.goto(self.url, wait_until="domcontentloaded")
        p.wait_for_selector("#tile-trade", timeout=20000)
        p.evaluate("() => document.fonts && document.fonts.ready.then(() => true)")
        return p

    def save_of(self, page=None):
        return (page or self.page).evaluate(JS_SAVE)

    def copies(self, cid, page=None):
        return int(((self.save_of(page) or {}).get("copies") or {}).get(cid, 0))


class TradePass:
    """The 거래소 (SPEC 3.20, docs/02-systems/card-trading.md) with three players and single-purpose viewers
    over one TradeCloud. A listing is one card for an asking price; a card at ★L is one 강화 카드 (sold with its
    stars) plus 일반 사본 (sold without). 거래소에 팔기 from the 도감 card detail (straight to the price step, once;
    offline: the panel plus one line), sell a ★2 강화 카드 / buy it / settle (stars move, A at ★0, B at ★2), sell
    a 일반 사본 (A keeps ★3), the market tabs, an older card ⇄ card document, cancel (the card and ★1 come
    back), a lost race, one trading tab, a buyer short of coins, a sale paid at boot exactly once, expiry with
    the clock moved, then read-only, offline, a store that never answers and no platform at all. Every step
    checks the saves (escrow, conservation of coins, copies and stars) and the screens."""

    def __init__(self, browser, base, w, h, theme, reduced, slow=0):
        self.browser, self.base, self.w, self.h, self.theme, self.reduced, self.slow = browser, base, w, h, theme, reduced, slow
        self.name = f"trade {w}x{h} {'reduced' if reduced else 'motion'}"
        self.tag = f"{w}{'-rm' if reduced else ''}"
        self.cloud = TradeCloud()
        self.players = []
        self.shots = []
        self.notes = []
        self.focus = None
        self.info = None
        self.offers = {}

    # ----- players, steps -----

    def player(self, key, uid, **kw):
        pl = TradePlayer(self.browser, self.base, self.cloud, self.w, self.h, self.theme, self.reduced, f"{self.name} {key}", uid, **kw)
        self.players.append(pl)
        return pl

    def errors(self):
        return [e for pl in self.players for e in pl.errors]

    def warnings(self):
        return [wn for pl in self.players for wn in pl.warnings]

    def run(self):
        steps = [
            ("lobby", self.t_lobby),
            ("empty", self.t_empty),
            ("from-album", self.t_from_album),
            ("post", self.t_post),
            ("plain", self.t_plain),
            ("accept", self.t_accept),
            ("settle", self.t_settle),
            ("legacy", self.t_legacy),
            ("cancel", self.t_cancel),
            ("race", self.t_race),
            ("tabs", self.t_tabs),
            ("boot-settle", self.t_boot_settle),
            ("expiry", self.t_expiry),
            ("readonly", self.t_readonly),
            ("offline", self.t_offline),
            ("unreachable", self.t_unreachable),
            ("no-platform", self.t_no_platform),
        ]
        for name, fn in steps:
            t0 = time.time()
            before = len(self.errors())
            try:
                fn()
                if self.slow and self.focus:
                    self.focus.wait_for_timeout(self.slow)
                errs = self.errors()
                if len(errs) > before:
                    raise Fail("errors during the step: " + " | ".join(errs[before:]))
            except Exception as e:  # noqa: BLE001 - report and stop this pass
                path = os.path.join(SHOTS, f"e2e-FAIL-trade-{name}-{self.tag}.png")
                try:
                    self.focus.screenshot(path=path)
                except Exception:
                    path = "(no screenshot)"
                msg = str(e).splitlines()[0] if str(e) else type(e).__name__
                print(f"  FAIL {self.name} / {name} ({time.time() - t0:.1f}s): {msg}")
                if not isinstance(e, Fail):
                    traceback.print_exc()
                print(f"       screenshot: {path}")
                return f"{name}: {msg}"
            print(f"  ok   {self.name} / {name} ({time.time() - t0:.1f}s)")
        errs = self.errors()
        return "console/page errors: " + " | ".join(errs) if errs else None

    def close(self):
        for pl in self.players:
            pl.close()

    # ----- helpers -----

    def cn(self, cid, stars=0):
        """'천서준 01경기' / '천서준 01경기 ★2' (a card with the stars it carries), as the screens write it."""
        c = self.info["cards"][cid]
        return f"{c['name']} {c['label']}{f' ★{stars}' if stars else ''}"

    def ovr(self, cid, stars=0):
        """The OVR a card shows with `stars` 강화 stars (its OVR + stars x logic.enhGain)."""
        c = self.info["cards"][cid]
        return c["ovr"] + stars * c["gain"]

    @staticmethod
    def levels(pl, page=None):
        """A player's 강화 stars per card (save.enh; a card at ★0 has no entry)."""
        return {k: int(v) for k, v in ((pl.save_of(page) or {}).get("enh") or {}).items()}

    @staticmethod
    def me_line(recv):
        """The screen's line for what a listing does to my own card: logic.tradeReceiveInfo's note, after
        '내 ★n · ' when I have stars and the note does not say them already."""
        note = recv["note"]
        return f"내 ★{recv['level']} · {note}" if recv["level"] > 0 and not note.startswith("내 ") else note

    def screen_ok(self, page, label):
        r = page.evaluate(JS_TRADE_SCREEN, self.reduced)
        check(not r["overflow"], f"{label}: sideways overflow {r['overflow'][:4]}")
        check(not r["dup"], f"{label}: duplicate ids {r['dup'][:6]}")
        check(not r["small"], f"{label}: text under 13 px {r['small'][:6]}")
        check(not r["tiny"], f"{label}: controls under 44 px {r['tiny'][:6]}")
        check(not r["moving"], f"{label}: running animations under reduced motion {r['moving'][:4]}")
        return r

    def shot(self, pl, step, page=None, scroll=None, toasts=False, checks=True):
        """Checks the screen (screen_ok), then tests/shots/e2e-trade-<step>-<w>[-rm].png; toasts hidden unless asked.
        checks=False only for a screen that is not the 거래소's (the 도감 card detail: the peak passes check it)."""
        p = page or pl.page
        self.focus = p
        if scroll:
            p.evaluate("(s) => { const e = document.querySelector(s); if (e) e.scrollIntoView({ block: 'start' }); }", scroll)
        p.wait_for_timeout(250)
        r = self.screen_ok(p, step) if checks else None
        path = os.path.join(SHOTS, f"e2e-trade-{step}-{self.tag}.png")
        css = "#toasts, #toasts * { visibility: hidden !important; transition: none !important; }"
        if not toasts:
            p.evaluate("css => new Promise((done) => { const s = document.createElement('style'); s.id = 'e2e-hide'; s.textContent = css;"
                       " document.head.appendChild(s); requestAnimationFrame(() => requestAnimationFrame(done)); })", css)
        try:
            p.screenshot(path=path)
        finally:
            if not toasts:
                p.evaluate("() => { const s = document.getElementById('e2e-hide'); if (s) s.remove(); }")
        self.shots.append(path)
        return r

    def wait_text(self, p, sel, text, timeout=15000, what=None):
        try:
            p.wait_for_function("([sel, t]) => { const e = document.querySelector(sel); return !!e && e.textContent.replace(/\\s+/g, ' ').includes(t); }",
                                arg=[sel, text], timeout=timeout)
        except Exception:
            got = p.evaluate("(sel) => { const e = document.querySelector(sel); return e ? e.textContent.replace(/\\s+/g, ' ').trim().slice(0, 300) : null; }", sel)
            raise Fail(f"{what or sel}: no {text!r} within {timeout} ms (shows {got!r})")

    def wait_toast(self, p, text, timeout=15000, what=""):
        try:
            p.wait_for_function("(t) => [...document.querySelectorAll('#toasts .toast')].some((x) => x.textContent.replace(/\\s+/g, ' ').includes(t))", arg=text, timeout=timeout)
        except Exception:
            raise Fail(f"{what}: no toast {text!r} within {timeout} ms (toasts {p.evaluate(JS_TOASTS)})")
        return [t for t in p.evaluate(JS_TOASTS) if text in t]

    def open_trade(self, pl, page=None):
        p = page or pl.page
        self.focus = p
        p.locator("#tile-trade").click()
        p.wait_for_selector("#view > .view.trd-view")
        self.wait_text(p, ".trd-band-st", "온라인", 15000, f"{pl.name}: the 거래소 online")
        return p

    def home(self, p):
        p.locator('#view > .view .view-head [data-act="home"]').click()
        p.wait_for_selector("#tile-trade")

    def post(self, pl, card, price, kind="plain", label="post", page=None, expect_sum=None, on_form=None):
        """Sells one item through 카드 팔기: step 1 the item in its section (kind 'enh' = the 강화 카드, the card with
        its stars; 'plain' = a 일반 사본), step 2 the asking price. Checks the toast and that the new market document
        is one card for that price (v 2 with give.enh = the stars for a 강화 카드); returns its id."""
        p = page or pl.page
        self.focus = p
        before = set(self.cloud.market())
        stars = self.levels(pl, p).get(card, 0) if kind == "enh" else 0
        p.locator(".trd-band [data-act='new']").click()
        p.wait_for_selector("dialog[open] .trd-pick")
        p.locator(f"dialog[open] [data-act='tab'][data-tab='{kind}']").click()
        p.wait_for_selector(f"dialog[open] .trd-pick[data-tab='{kind}']")
        p.locator(f"dialog[open] .trd-pick-row[data-id='{card}'][data-kind='{kind}']").click()
        p.wait_for_selector("dialog[open] #trd-price")
        p.fill("dialog[open] #trd-price", str(price))
        if expect_sum:
            summ = norm(p.locator("#trd-post-sum").inner_text())
            check(summ == expect_sum, f"{label}: summary {summ!r}, want {expect_sum!r}")
        if on_form:
            on_form(p)
        p.locator("#trd-post-go").click()
        p.wait_for_selector("dialog[open]", state="detached")
        self.wait_toast(p, f"판매를 올렸어요 · {self.cn(card, stars)} → {price:,} 코인", what=label)
        new = [k for k in self.cloud.market() if k not in before]
        check(len(new) == 1, f"{label}: one new market document ({new})")
        d = self.doc(new[0])
        give = {"card": card, "coins": 0, "enh": stars} if stars else {"card": card, "coins": 0}
        check(d.get("give") == give and d.get("want") == {"card": None, "coins": price} and d.get("v") == (2 if stars else 1),
              f"{label}: one card for an asking price, give {give}: {d}")
        return new[0]

    def accept(self, pl, oid, toast, label, page=None):
        p = page or pl.page
        self.focus = p
        row = p.locator(f".trd-offer[data-offer='{oid}']")
        row.wait_for(timeout=15000)
        row.locator("[data-act='accept']").click()
        p.wait_for_selector("dialog[open] .trd-confirm")
        p.locator("dialog[open] [data-dlg-i='1']").click()
        return self.wait_toast(p, toast, what=label)

    def doc(self, oid):
        return self.cloud.market().get(oid) or {}

    def album_detail(self, pl, cid):
        """A card's detail through the 도감 (from any view with a home button, or the 도감 itself): the name search,
        then the card in the grid. Returns its 거래소에 팔기 buttons (JS_ALBUM_SELL) as {stars it sends: button}."""
        p = pl.page
        self.focus = p
        if p.locator('#view > .view[data-view="album"]').count() == 0:
            if p.locator("#tile-album").count() == 0:
                self.home(p)
            p.locator("#tile-album").click()
            p.wait_for_selector("#mt-alb-grid .card")
        p.locator("#alb-q").fill(self.info["cards"][cid]["name"])
        cell = p.locator(f'#mt-alb-grid .card[data-id="{cid}"]')
        cell.wait_for()
        cell.click()
        p.wait_for_selector("dialog[open] .mt-cd")
        return {b["enh"]: b for b in p.evaluate(JS_ALBUM_SELL)}

    def close_dialog(self, p):
        """Closes the open dialog with its X (app.dialog's [data-dlg-x])."""
        p.locator("dialog[open] [data-dlg-x]").click()
        p.wait_for_selector("dialog[open]", state="detached")

    def sell_from_album(self, pl, enh):
        """거래소에 팔기 in the open card detail: the button that sends `enh` stars (0 = a 일반 사본) closes the detail
        and opens the 거래소 (app.go('trade', { sell: { card, enh } })); returns once the 거래소 is on screen."""
        p = pl.page
        self.focus = p
        p.locator(f"dialog[open] [data-act='sell-market'][data-enh='{enh}']").click()
        p.wait_for_selector("#view > .view.trd-view")
        return p

    def no_dialog(self, p, what, ms=700):
        """Nothing opens within `ms` (the 도감's sale is honoured once)."""
        p.wait_for_timeout(ms)
        if p.locator("dialog[open]").count():
            raise Fail(f"{what}: a dialog is open ({norm(p.locator('dialog[open]').first.inner_text())[:120]!r})")

    # ----- the walk: sell / buy / settle, a 일반 사본, the tabs, an older offer, cancel, race, tabs, boot settle, expiry -----

    def t_lobby(self):
        """Two players boot; the lobby tile goes 연결 중 -> 온라인 once the background reconcile + settle ran."""
        self.A = A = self.player("A", A_UID, names={B_UID: TRADE_NAMES[B_UID], C_UID: TRADE_NAMES[C_UID]})
        self.B = B = self.player("B", B_UID, names={A_UID: TRADE_NAMES[A_UID], C_UID: TRADE_NAMES[C_UID]})
        sa = A.seed({"coins": 1000, "cards": {T_ENH: 2, T_PLAIN: 3, T_CXL: 1, "PP02-2": 1, "KLB-0": 3, **{c: 1 for c in T_BX}, T_BX2: 2},
                     "enh": {T_ENH: 2, T_PLAIN: 3, T_CXL: 1, "KHB-0": 1, T_BX2: 2}, "bestXI": T_BX})
        check(sa["bestXI"] and sorted(sa["bestXI"]["slots"]) == sorted(T_BX), f"A's seeded 베스트 XI {sa['bestXI']}")
        check(sa["enh"] == {T_ENH: 2, T_PLAIN: 3, T_CXL: 1, "KHB-0": 1, T_BX2: 2}, f"A's seeded stars {sa['enh']}")
        sb = B.seed({"coins": 8000, "cards": {T_ENH: 1, "SYB-0": 1, T_OLD_WANT: 2}, "enh": {T_ENH: 1}})
        check(sb["enh"] == {T_ENH: 1}, f"B's seeded stars {sb['enh']}")
        pa = A.open_game()
        pb = B.open_game()
        self.focus = pa
        self.info = pa.evaluate(JS_TRADE_INFO)
        for p, who in ((pa, "A"), (pb, "B")):
            self.wait_text(p, "#tile-trade .trd-chip", "온라인", 15000, f"{who}'s lobby tile")
        tile = norm(pa.locator("#tile-trade").inner_text())
        check("카드 거래" in tile and "TRADE" in tile and "열린 판매 0개" in tile and pa.locator("#tile-trade .trd-chip.is-on").count() == 1,
              f"A's trade tile {tile!r}")
        check(norm(pa.locator("#tile-shop").inner_text()).endswith("카드 팩 · 오늘의 스카우트 · 아이템"), "the shop tile names the packs")
        self.shot(A, "lobby", scroll="#tile-bestxi")

    def t_empty(self):
        A = self.A
        pa = self.open_trade(A)
        self.wait_text(pa, ".trd-market", "아직 올라온 판매가 없어요")
        s = A.save()
        album = norm(pa.locator("#trd-album").inner_text())
        want = f"도감 {len(s['copies'])}/{self.info['total']} · 카드 {sum(s['copies'].values())}장"
        check(album == want, f"band {album!r}, want {want!r}")
        check(pa.locator(".trd-mine .trd-none").count() == 1 and pa.locator(".trd-hist").count() == 0, "내 판매 empty, no 최근 거래 yet")
        check(pa.locator(".trd-state").count() == 0, "no closed-state panel while online")
        check("강화 카드는 별도 함께 넘어와요" in norm(pa.locator(".trd-market").inner_text()), "the market says a 강화 카드 comes with its stars")
        self.shot(A, "empty")

    def t_from_album(self):
        """거래소에 팔기 from the 도감 card detail (the user's decision of 2026-12-19, "아니 카드 교환 말고 카드를 코인
        가격에 파는걸로", then "거래소에 팔기"): a button ([data-act='sell-market'][data-enh]) closes the detail and opens
        the 거래소 with app.go('trade', { sell: { card, enh } }), honoured once. A's ★2 천서준 01경기 (2 copies): 강화
        카드 팔기 -> the sell dialog opens on the price step with that 강화 카드 ★2 (the price field focused; 다른 카드
        고르기 shows the 강화 카드 section with it chosen, 돌아가기 the price again) -> post: the listing is under the
        market's 강화 카드 tab and A's level is 0; a re-render (app.setSave, the same params) opens nothing. ★3 김건우
        03경기: 일반 사본 팔기 -> the price step with the 일반 사본 (a re-render with it open opens no second one) ->
        post: A keeps ★3. A 베스트 XI card's last copy: its buttons are disabled with logic's reason. Both listings are
        taken back (A is as seeded again for the steps after this one). Stars that changed since the 도감 was drawn
        (another tab's save, adopted with the trade lock): the picker on the 강화 카드 tab, searched for the card, saying
        what changed. Offline: the button lands on the 거래소's offline panel plus "도감에서 고른 … 카드는 거래소가
        열리면 팔 수 있어요" and no dialog; back online none opens and the line is gone; the lobby tile opens none."""
        A = self.A
        pa = self.focus = A.page
        cap = f"{self.info['cap']:,}"
        name = self.info["cards"][T_ENH]["name"]
        s0, lv0 = A.save(), self.levels(A)
        check(A.copies(T_ENH) == 2 and lv0.get(T_ENH) == 2 and A.copies(T_PLAIN) == 3 and lv0.get(T_PLAIN) == 3,
              f"A as seeded: {T_ENH} x{A.copies(T_ENH)} at ★{lv0.get(T_ENH)}, {T_PLAIN} x{A.copies(T_PLAIN)} at ★{lv0.get(T_PLAIN)}")
        reread = "다른 탭에서 저장한 진행 상황을 불러왔어요"  # app.js: the toast of a save adopted from another tab

        # the ★2 강화 카드: straight to the price step with it
        btns = self.album_detail(A, T_ENH)
        check(set(btns) == {"2", "0"} and btns["2"]["label"] == "강화 카드 팔기" and not btns["2"]["disabled"]
              and btns["0"]["label"] == "일반 사본 팔기" and not btns["0"]["disabled"], f"{T_ENH}'s 거래소에 팔기 buttons {btns}")
        self.shot(A, "from-album-card", scroll="dialog[open] .mt-sell", checks=False)
        self.sell_from_album(A, 2)
        pa.wait_for_selector("dialog[open] .trd-post-form")
        check(pa.locator("dialog[open]").count() == 1 and pa.locator("dialog[open] .mt-cd").count() == 0, "only the sell dialog is open (the detail closed)")
        self.wait_text(pa, ".trd-band-st", "온라인", 5000, "the 거래소 behind the dialog")
        f = pa.evaluate(JS_TRADE_FORM)
        check(f["kind"] == "강화 카드 ★2" and f["stars"] == "2" and f["ovr"] == str(self.ovr(T_ENH, 2))
              and f["note"] == "★2가 이 카드와 함께 넘어가요. 남은 사본 1장은 ★0이 돼요.", f"the price step with the 강화 카드 ★2: {f}")
        check(f["sum"] == f"{self.cn(T_ENH, 2)} (강화 카드) → … 코인에 팔기" and f["why"] == f"요구 금액을 정해 주세요 (1~{cap} 코인)" and not f["go"],
              f"no price yet: {f}")
        try:
            pa.wait_for_function("() => !!document.activeElement && document.activeElement.id === 'trd-price'", timeout=3000)
        except Exception:
            raise Fail(f"the price field has no focus ({pa.evaluate('() => document.activeElement && (document.activeElement.id || document.activeElement.className)')!r})")
        pa.locator("dialog[open] [data-act='pick-give']").click()
        pa.wait_for_selector("dialog[open] .trd-pick[data-tab='enh']")
        check(pa.locator(f"dialog[open] .trd-pick-row.is-on[data-id='{T_ENH}'][data-kind='enh']").count() == 1,
              "다른 카드 고르기: the 강화 카드 section with the item chosen")
        pa.locator("dialog[open] [data-act='back']").click()
        pa.wait_for_selector("dialog[open] #trd-price")
        check(pa.evaluate(JS_TRADE_FORM)["kind"] == "강화 카드 ★2", "돌아가기: the same item on the price step")
        pa.fill("dialog[open] #trd-price", "3000")
        f = pa.evaluate(JS_TRADE_FORM)
        check(f["sum"] == f"{self.cn(T_ENH, 2)} (강화 카드) → 3,000 코인에 팔기" and f["go"], f"3,000 coins: {f}")
        self.shot(A, "from-album")
        before = set(self.cloud.market())
        pa.locator("#trd-post-go").click()
        pa.wait_for_selector("dialog[open]", state="detached")
        self.wait_toast(pa, f"판매를 올렸어요 · {self.cn(T_ENH, 2)} → 3,000 코인", what="A's 강화 카드 from the 도감")
        new = [k for k in self.cloud.market() if k not in before]
        check(len(new) == 1, f"one new market document ({new})")
        enh_oid = new[0]
        d = self.doc(enh_oid)
        check(d.get("v") == 2 and d.get("give") == {"card": T_ENH, "coins": 0, "enh": 2} and d.get("want") == {"card": None, "coins": 3000},
              f"the 강화 카드 with its ★2 for 3,000 coins: {d}")
        check(A.copies(T_ENH) == 1 and T_ENH not in self.levels(A),
              f"A's level for {T_ENH}: ★{self.levels(A).get(T_ENH, 0)} (want 0), {A.copies(T_ENH)} copy left")
        pa.locator(f"#trd-market-list [data-offer='{enh_oid}']").wait_for(timeout=8000)
        pa.locator(".trd-kinds [data-kind='enh']").click()
        pa.wait_for_function("() => { const b = document.querySelector(\".trd-kinds [data-kind='enh']\"); return !!b && b.getAttribute('aria-pressed') === 'true'; }")
        listed = pa.evaluate(JS_TRADE_LISTED)
        row = pa.evaluate(JS_TRADE_ROW, f"#trd-market-list [data-offer='{enh_oid}']")
        check([enh_oid, "enh"] in listed and row and row["chip"] == "강화 카드 ★2" and row["stars"] == "2" and row["who"] == "내 판매",
              f"the listing under the market's 강화 카드 tab: {listed}, {row}")
        pa.locator(".trd-kinds [data-kind='all']").click()
        pa.evaluate(JS_OTHER_TAB_SAVE, [SAVE_KEY, {}, True])
        self.wait_toast(pa, reread, 5000, "a re-render after the dialog closed")
        self.no_dialog(pa, "a re-render of the 거래소 with the same params")

        # the ★3 card's 일반 사본: the price step with it; a re-render while it is open opens no second dialog
        btns = self.album_detail(A, T_PLAIN)
        check(set(btns) == {"3", "0"} and btns["0"]["label"] == "일반 사본 팔기" and not btns["0"]["disabled"]
              and btns["3"]["label"] == "강화 카드 팔기", f"{T_PLAIN}'s 거래소에 팔기 buttons {btns}")
        self.sell_from_album(A, 0)
        pa.wait_for_selector("dialog[open] .trd-post-form")
        f = pa.evaluate(JS_TRADE_FORM)
        check(f["kind"] == "일반 사본" and f["stars"] == "0" and f["ovr"] == str(self.info["cards"][T_PLAIN]["ovr"])
              and f["note"] == "내 ★3은 그대로예요. 사는 사람은 별 없는 사본을 받아요." and f["sum"] == f"{self.cn(T_PLAIN)} (일반 사본) → … 코인에 팔기",
              f"the price step with the 일반 사본: {f}")
        pa.fill("dialog[open] #trd-price", "700")
        pa.wait_for_timeout(300)
        pa.evaluate(JS_OTHER_TAB_SAVE, [SAVE_KEY, {}, True])
        self.wait_toast(pa, reread, 5000, "a re-render with the dialog open")
        pa.wait_for_timeout(500)
        f = pa.evaluate(JS_TRADE_FORM)
        price = pa.evaluate("() => { const i = document.querySelector('dialog[open] #trd-price'); return i ? i.value : null; }")
        n_open = pa.locator("dialog[open]").count()
        check(n_open == 1 and f and f["kind"] == "일반 사본" and f["go"] and price == "700",
              f"the re-render keeps the one sell dialog as it was ({n_open} open): {f}, price {price!r}")
        self.shot(A, "from-album-plain")
        before = set(self.cloud.market())
        pa.locator("#trd-post-go").click()
        pa.wait_for_selector("dialog[open]", state="detached")
        self.wait_toast(pa, f"판매를 올렸어요 · {self.cn(T_PLAIN)} → 700 코인", what="A's 일반 사본 from the 도감")
        new = [k for k in self.cloud.market() if k not in before]
        check(len(new) == 1, f"one new market document ({new})")
        plain_oid = new[0]
        d = self.doc(plain_oid)
        check(d.get("v") == 1 and d.get("give") == {"card": T_PLAIN, "coins": 0} and d.get("want") == {"card": None, "coins": 700},
              f"a 일반 사본 without stars for 700 coins: {d}")
        check(A.copies(T_PLAIN) == 2 and self.levels(A).get(T_PLAIN) == 3,
              f"A keeps ★3 (★{self.levels(A).get(T_PLAIN)}, {A.copies(T_PLAIN)} copies left)")
        pa.locator(f"#trd-market-list [data-offer='{plain_oid}']").wait_for(timeout=8000)
        check(pa.evaluate(JS_TRADE_ROW, f"#trd-market-list [data-offer='{plain_oid}']")["kind"] == "plain", "the 일반 사본 listing is a 일반 카드")

        # the last copy of a 베스트 XI card (KHB-2 at ★0, KHB-0 at ★1): its 도감 buttons are disabled with logic's reason
        for cid, enh, item in (("KHB-2", "0", "plain"), ("KHB-0", "1", "starred")):
            btns = self.album_detail(A, cid)
            info = pa.evaluate(JS_TRADE_SELL_INFO, [SAVE_KEY, cid])
            why = (info.get(item) or {}).get("reason", "")
            check(info["copies"] == 1 and not (info.get(item) or {}).get("ok", True) and "베스트 XI" in why, f"logic on {cid}: {info}")
            b = btns.get(enh) or {}
            check(b.get("disabled") is True and b.get("why") == why, f"{cid}: its button sending ★{enh} is disabled with logic's reason {why!r}: {btns}")
            if cid == "KHB-2":
                check(set(btns) == {"0"} and b["label"] == "사본 팔기", f"a card at ★0 has one button, 사본 팔기: {btns}")
                self.shot(A, "from-album-bx", scroll="dialog[open] .mt-sell", checks=False)
            self.close_dialog(pa)

        # both listings back: A is as seeded again for the steps after this one
        self.home(pa)
        self.open_trade(A)
        self.no_dialog(pa, "the lobby tile passes no sale", 400)
        for oid, cid, back in ((enh_oid, T_ENH, "카드와 ★2가 돌아왔어요"), (plain_oid, T_PLAIN, "카드가 돌아왔어요")):
            pa.locator(f"#trd-mine-list [data-act='cancel'][data-id='{oid}']").click()
            pa.wait_for_selector("dialog[open] .trd-confirm")
            pa.locator("dialog[open] [data-dlg-i='1']").click()
            pa.wait_for_selector("dialog[open]", state="detached")
            self.wait_toast(pa, f"판매를 거뒀어요 · {self.cn(cid)} {back}", what=f"{cid} taken back")
        s1 = A.save()
        check(s1["copies"] == s0["copies"] and self.levels(A) == lv0 and s1["coins"] == s0["coins"],
              f"A as seeded again: {T_ENH} x{A.copies(T_ENH)} ★{self.levels(A).get(T_ENH, 0)}, {T_PLAIN} x{A.copies(T_PLAIN)} "
              f"★{self.levels(A).get(T_PLAIN, 0)}, coins {s1['coins']} (was {s0['coins']})")

        # stars that changed since the 도감 was drawn (another tab enhanced it; the 거래소 adopts that save as it takes
        # the trade lock): the picker on the 강화 카드 tab, searched for the card's name, saying what changed
        btns = self.album_detail(A, T_ENH)
        check(not (btns.get("2") or {}).get("disabled", True), f"{T_ENH}'s 강화 카드 팔기 again: {btns}")
        pa.evaluate(JS_OTHER_TAB_SAVE, [SAVE_KEY, {T_ENH: 3}, False])
        self.sell_from_album(A, 2)
        pa.wait_for_selector("dialog[open] .trd-pick[data-tab='enh']")
        note = norm(pa.locator("dialog[open] #trd-pick-from").inner_text()) if pa.locator("dialog[open] #trd-pick-from").count() else ""
        check(note == f"{self.cn(T_ENH, 2)} (강화 카드) · 강화 단계가 바뀌었어요 (지금 ★3)", f"the picker says what changed: {note!r}")
        rows = pa.evaluate(JS_TRADE_PICK_ROWS)
        mine = [r for r in rows if r["id"] == T_ENH]
        q = pa.locator("dialog[open] #trd-q").input_value()
        check(q == name and rows and all(self.info["cards"][r["id"]]["name"] == name for r in rows) and len(mine) == 1
              and mine[0]["stars"] == "3" and not mine[0]["disabled"] and pa.locator("dialog[open] .trd-pick-row.is-on").count() == 0,
              f"the 강화 카드 section searched for {name!r} ({q!r}): {rows}")
        self.shot(A, "from-album-changed")
        self.close_dialog(pa)
        pa.evaluate(JS_OTHER_TAB_SAVE, [SAVE_KEY, {T_ENH: 2}, True])
        self.wait_toast(pa, reread, 5000, "★2 back")
        self.no_dialog(pa, "a re-render after the picker closed")
        check(self.levels(A) == lv0, f"A's stars as seeded again {self.levels(A)}")

        # offline: the 도감 button lands on the 거래소's offline panel plus one line and no dialog; back online none opens
        self.home(pa)
        pa.locator("#tile-album").click()
        pa.wait_for_selector("#mt-alb-grid .card")
        A.ctx.set_offline(True)
        try:
            btns = self.album_detail(A, T_ENH)
            check(not (btns.get("2") or {}).get("disabled", True), f"{T_ENH}'s 강화 카드 팔기 offline too: {btns}")
            self.sell_from_album(A, 2)
            self.wait_text(pa, ".trd-state", "오프라인이에요", 8000, "the offline panel")
            line = f"도감에서 고른 {self.cn(T_ENH, 2)} 카드는 거래소가 열리면 팔 수 있어요"
            self.wait_text(pa, ".trd-state #trd-from", line, 5000, "the 도감 line in the panel")
            st = norm(pa.locator(".trd-state").inner_text())
            check("인터넷에 연결되면 거래할 수 있어요." in st and pa.locator(".trd-state [data-act='retry']").count() == 1
                  and norm(pa.locator("#trd-from").inner_text()) == line, f"the offline panel as always, plus the line: {st!r}")
            self.no_dialog(pa, "offline", 400)
            check(pa.locator("[data-act='new'], [data-act='accept']").count() == 0, "offline: no trade buttons")
            self.shot(A, "from-album-offline")
        finally:
            A.ctx.set_offline(False)
        self.wait_text(pa, ".trd-band-st", "온라인", 15000, "back online by itself")
        self.no_dialog(pa, "back online (the sale was dropped)")
        check(pa.locator("#trd-from").count() == 0, "the line is gone once the 거래소 is open")
        self.home(pa)
        self.open_trade(A)
        self.no_dialog(pa, "the lobby tile", 500)

    def t_post(self):
        """A sells its ★2 천서준 01경기 as a 강화 카드 for 5,000 coins. The picker has two sections, each with its own
        search: 강화 카드 = one item per starred card (its stars and enhanced OVR on the card; the 베스트 XI's last
        copy refused with the bank's reason), 일반 카드 = the plain copies (copies - 1 of a starred card, none at 0;
        the 베스트 XI's last copies refused). A 베스트 XI card's 강화 카드 warns that its stars leave the 베스트 XI. The
        asking price (1..COIN_CAP, quick buttons) and the summary; posting escrows the copy with its stars (A's level
        0), the document is v 2 with give.enh 2 and holds ids only; A's own listing shows in its market, 구매 off."""
        A, pa = self.A, self.A.page
        cap = f"{self.info['cap']:,}"
        s0, lv0 = A.save(), self.levels(A)
        before = set(self.cloud.market())  # the 거래소에 팔기 step's listings (taken back) stay in the store
        exp_enh = {cid: lv for cid, lv in lv0.items() if s0["copies"].get(cid, 0) > 0}
        exp_plain = {cid: n - (1 if lv0.get(cid) else 0) for cid, n in s0["copies"].items() if n - (1 if lv0.get(cid) else 0) > 0}
        pa.locator(".trd-band [data-act='new']").click()
        pa.wait_for_selector("dialog[open] .trd-pick[data-tab='enh']")  # A holds 강화-ed cards: that section first
        rows = pa.evaluate(JS_TRADE_PICK_ROWS)
        check(sorted(r["id"] for r in rows) == sorted(exp_enh) and all(r["kind"] == "enh" for r in rows),
              f"강화 카드 section {[(r['id'], r['kind']) for r in rows]}, want {sorted(exp_enh)}")
        for r in rows:
            lv = exp_enh[r["id"]]
            bank = pa.evaluate(JS_TRADE_BANK, [SAVE_KEY, {"card": r["id"], "coins": 0, "enh": lv}])
            check(r["stars"] == str(lv) and r["ovr"] == str(self.ovr(r["id"], lv)) and r["n"] == "1장"
                  and r["name"] == f"{self.info['cards'][r['id']]['name']} ★{lv}", f"강화 카드 row {r}: want ★{lv}, OVR {self.ovr(r['id'], lv)}")
            check(r["disabled"] == (not bank["ok"]) and r["why"] == ("" if bank["ok"] else bank["reason"]), f"강화 카드 row {r} vs the bank {bank}")
        bx = [r for r in rows if r["id"] == "KHB-0"][0]
        check(bx["disabled"] and "베스트 XI" in bx["why"], f"the 베스트 XI's last copy at ★1 is refused: {bx}")
        check(not [r for r in rows if r["id"] == T_CXL][0]["disabled"], "the last copy of a 강화-ed card may go with its stars")
        # a 베스트 XI card with a spare copy: its 강화 카드 may go, and the form says the stars leave the 베스트 XI
        pa.locator(f"dialog[open] .trd-pick-row[data-id='{T_BX2}'][data-kind='enh']").click()
        pa.wait_for_selector("dialog[open] #trd-price")
        f = pa.evaluate(JS_TRADE_FORM)
        check(f["kind"] == "강화 카드 ★2" and f["stars"] == "2" and "베스트 XI에 있는 카드예요" in f["warn"], f"the 베스트 XI 강화 카드 form {f}")
        pa.locator("dialog[open] [data-act='pick-give']").click()
        pa.wait_for_selector("dialog[open] .trd-pick[data-tab='enh']")
        pa.fill("dialog[open] #trd-q", self.info["cards"][T_ENH]["name"])
        pa.wait_for_timeout(150)
        ids = [r["id"] for r in pa.evaluate(JS_TRADE_PICK_ROWS)]
        check(T_ENH in ids and all(self.info["cards"][i]["name"] == self.info["cards"][T_ENH]["name"] for i in ids), f"강화 카드 name search {ids}")
        # 일반 카드: its own search (empty), the plain copies
        pa.locator("dialog[open] [data-act='tab'][data-tab='plain']").click()
        pa.wait_for_selector("dialog[open] .trd-pick[data-tab='plain']")
        check(pa.locator("dialog[open] #trd-q").input_value() == "", "일반 카드 has a search of its own")
        rows = pa.evaluate(JS_TRADE_PICK_ROWS)
        check(sorted(r["id"] for r in rows) == sorted(exp_plain) and all(r["kind"] == "plain" for r in rows),
              f"일반 카드 section {sorted(r['id'] for r in rows)}, want {sorted(exp_plain)}")
        check(T_CXL not in [r["id"] for r in rows] and "KHB-0" not in [r["id"] for r in rows], "a 강화-ed card with one copy has no 일반 사본")
        for r in rows:
            n, lv = exp_plain[r["id"]], lv0.get(r["id"], 0)
            bank = pa.evaluate(JS_TRADE_BANK, [SAVE_KEY, {"card": r["id"], "coins": 0}])
            what = f"일반 사본 {n}장 · 내 ★{lv} 유지" if lv else f"사본 {n}장"
            check(r["stars"] == "0" and r["n"] == f"{n}장" and r["what"] == what and r["ovr"] == str(self.info["cards"][r["id"]]["ovr"]),
                  f"일반 카드 row {r}, want {what!r}")
            check(r["disabled"] == (not bank["ok"]) and r["why"] == ("" if bank["ok"] else bank["reason"]), f"일반 카드 row {r} vs the bank {bank}")
        check(any(r["disabled"] and "베스트 XI" in r["why"] for r in rows), "the 베스트 XI's last plain copies are refused")
        self.shot(A, "picker-plain")
        pa.locator("dialog[open] [data-act='tab'][data-tab='enh']").click()
        pa.wait_for_selector("dialog[open] .trd-pick[data-tab='enh']")
        check(pa.locator("dialog[open] #trd-q").input_value() == self.info["cards"][T_ENH]["name"], "강화 카드 keeps its own search")
        self.shot(A, "sell-picker")
        pa.locator(f"dialog[open] .trd-pick-row[data-id='{T_ENH}'][data-kind='enh']").click()
        pa.wait_for_selector("dialog[open] #trd-price")
        f = pa.evaluate(JS_TRADE_FORM)
        check(f["kind"] == "강화 카드 ★2" and f["stars"] == "2" and f["ovr"] == str(self.ovr(T_ENH, 2)) and not f["warn"]
              and f["note"] == "★2가 이 카드와 함께 넘어가요. 남은 사본 1장은 ★0이 돼요.", f"the 강화 카드 form {f}")
        check(f["sum"] == f"{self.cn(T_ENH, 2)} (강화 카드) → … 코인에 팔기" and f["why"] == f"요구 금액을 정해 주세요 (1~{cap} 코인)" and not f["go"],
              f"no price yet: {f}")
        for bad in ("999999", "0", "12a"):
            pa.fill("dialog[open] #trd-price", bad)
            f = pa.evaluate(JS_TRADE_FORM)
            check(f["why"] == f"요구 금액은 1~{cap} 코인 사이의 정수여야 해요" and not f["go"], f"price {bad!r}: {f}")
        pa.locator("dialog[open] [data-act='zero']").click()
        check(pa.locator("dialog[open] #trd-price").input_value() == "" and not pa.evaluate(JS_TRADE_FORM)["go"], "지우기 empties the price")
        pa.locator("dialog[open] [data-act='add'][data-n='10000']").click()
        pa.locator("dialog[open] [data-act='add'][data-n='100']").click()
        check(pa.locator("dialog[open] #trd-price").input_value() == "10100", "+10,000 then +100")
        pa.locator("dialog[open] [data-act='zero']").click()
        for _ in range(5):
            pa.locator("dialog[open] [data-act='add'][data-n='1000']").click()
        f = pa.evaluate(JS_TRADE_FORM)
        want_sum = f"{self.cn(T_ENH, 2)} (강화 카드) → 5,000 코인에 팔기"
        check(pa.locator("dialog[open] #trd-price").input_value() == "5000" and f["sum"] == want_sum and f["go"], f"5,000 coins: {f}")
        self.shot(A, "sell-form")
        pa.locator("#trd-post-go").click()
        pa.wait_for_selector("dialog[open]", state="detached")
        self.wait_toast(pa, f"판매를 올렸어요 · {self.cn(T_ENH, 2)} → 5,000 코인", what="A's post")
        s1 = A.save()
        check(A.copies(T_ENH) == 1 and T_ENH not in self.levels(A) and s1["coins"] == s0["coins"],
              f"escrow: {T_ENH} {s0['copies'][T_ENH]} -> {A.copies(T_ENH)} copies, stars {self.levels(A).get(T_ENH, 0)}, coins {s1['coins']}")
        check(norm(pa.locator("#hdr-coins-n").inner_text()) == f"{s1['coins']:,}", "header coins")
        docs = {k: v for k, v in self.cloud.market().items() if k not in before}
        check(len(docs) == 1, f"one new market document ({len(docs)})")
        oid, d = next(iter(docs.items()))
        self.offers["main"] = oid
        flat = json.dumps(d, ensure_ascii=False)
        check(d.get("v") == 2 and d.get("seller") == A_UID and d.get("status") == "open" and d.get("give") == {"card": T_ENH, "coins": 0, "enh": 2}
              and d.get("want") == {"card": None, "coins": 5000} and "sellerName" not in d and not any(n in flat for n in TRADE_NAMES.values()),
              f"the market document: one card with its stars for 5,000 coins, ids only: {d}")
        entry = [e for e in s1["trade"]["entries"] if e.get("id") == oid]
        check(len(entry) == 1 and entry[0]["role"] == "sell" and entry[0]["state"] == "open" and entry[0]["give"] == {"card": T_ENH, "coins": 0, "enh": 2},
              f"A's ledger entry {entry}")
        self.wait_text(pa, f"#trd-mine-list [data-mine='{oid}']", "판매 중 · 5,000 코인", 8000, "내 판매")
        mr = pa.evaluate(JS_TRADE_ROW, f"#trd-mine-list [data-mine='{oid}']")
        check(mr["chip"] == "강화 카드 ★2" and mr["stars"] == "2" and mr["ovr"] == str(self.ovr(T_ENH, 2)) and mr["st"] == "판매 중 · 5,000 코인",
              f"내 판매 row {mr}")
        check(f"열린 판매 1 / {self.info['maxOpen']}" in norm(pa.locator(".trd-mine").inner_text()), "내 판매 count")
        pa.locator(f"#trd-market-list [data-offer='{oid}']").wait_for(timeout=8000)
        own = pa.evaluate(JS_TRADE_ROW, f"#trd-market-list [data-offer='{oid}']")
        check(own["disabled"] and own["why"] == "내가 올린 판매예요" and own["who"] == "내 판매" and own["stars"] == "2", f"A's own listing in its market {own}")
        self.shot(A, "mine", scroll=".trd-mine")

    def t_plain(self):
        """A sells one 일반 사본 of its ★3 김건우 03경기 for 800 coins: the form says A keeps its ★3, the document carries
        no stars (v 1), A's level stays ★3 and one of its 3 copies is in escrow."""
        A = self.A
        n0, lv0 = A.copies(T_PLAIN), self.levels(A).get(T_PLAIN, 0)
        check(n0 == 3 and lv0 == 3, f"A holds {T_PLAIN} x{n0} at ★{lv0}")

        def form(p):
            f = p.evaluate(JS_TRADE_FORM)
            check(f["kind"] == "일반 사본" and f["stars"] == "0" and f["ovr"] == str(self.info["cards"][T_PLAIN]["ovr"])
                  and f["note"] == "내 ★3은 그대로예요. 사는 사람은 별 없는 사본을 받아요." and f["go"], f"the 일반 사본 form {f}")

        oid = self.post(A, T_PLAIN, 800, "plain", "A's 일반 사본", expect_sum=f"{self.cn(T_PLAIN)} (일반 사본) → 800 코인에 팔기", on_form=form)
        self.offers["plain"] = oid
        check(A.copies(T_PLAIN) == n0 - 1 and self.levels(A).get(T_PLAIN) == 3, f"A keeps ★3 ({self.levels(A).get(T_PLAIN)}) and lists one plain copy")
        self.wait_text(A.page, f"#trd-mine-list [data-mine='{oid}']", "판매 중 · 800 코인", 8000, "내 판매")
        mr = A.page.evaluate(JS_TRADE_ROW, f"#trd-mine-list [data-mine='{oid}']")
        check(mr["chip"] == "일반 카드" and mr["stars"] == "0", f"내 판매 row of the 일반 사본 {mr}")

    def t_accept(self):
        """B's market: the 전체 / 강화 카드 / 일반 카드 tabs filter the two listings; the 강화 카드 shows its stars like the
        도감 card with the OVR B would get, "요구 금액 5,000 코인", A's name and what it does to B's own ★1 card
        (logic.tradeReceiveInfo: "받으면 ★2가 돼요"); the 일반 카드 shows no stars. B buys the ★2 card: the confirm says
        what B pays and gets and what happens to its stars; B ends at ★2."""
        A, B = self.A, self.B
        oid, pid = self.offers["main"], self.offers["plain"]
        pb = self.open_trade(B)
        self.wait_text(pb, f".trd-offer[data-offer='{oid}']", TRADE_NAMES[A_UID], 15000, "B's market")
        pb.locator(f".trd-offer[data-offer='{pid}']").wait_for(timeout=15000)
        tabs = pb.evaluate(JS_TRADE_TABS)
        check({k: v["n"] for k, v in tabs.items()} == {"all": "2", "enh": "1", "plain": "1"} and tabs["all"]["on"], f"market tabs {tabs}")
        for kind, want in (("enh", [oid]), ("plain", [pid]), ("all", [oid, pid])):
            pb.locator(f".trd-kinds [data-kind='{kind}']").click()
            pb.wait_for_function("(k) => { const b = document.querySelector(`.trd-kinds [data-kind='${k}']`); return !!b && b.getAttribute('aria-pressed') === 'true'; }", arg=kind)
            got = pb.evaluate(JS_TRADE_LISTED)
            check(sorted(g[0] for g in got) == sorted(want) and (kind == "all" or all(g[1] == kind for g in got)), f"tab {kind}: {got}, want {want}")
        r = pb.evaluate(JS_TRADE_ROW, f".trd-offer[data-offer='{oid}']")
        recv = pb.evaluate(JS_TRADE_RECV, [SAVE_KEY, {"card": T_ENH, "coins": 0, "enh": 2}])
        gain = self.info["cards"][T_ENH]["gain"]
        check(recv["level"] == 1 and recv["after"] == 2 and r["me"] == self.me_line(recv) and "받으면 ★2가 돼요" in r["me"],
              f"B's side of the ★2 listing {r['me']!r} ({recv})")
        check(r["sale"] and r["kind"] == "enh" and r["chip"] == "강화 카드 ★2" and r["stars"] == "2" and r["ovr"] == str(self.ovr(T_ENH, 2))
              and r["plus"] == f"+{2 * gain}" and "요구 금액 5,000 코인" in r["text"] and f"{TRADE_NAMES[A_UID]}님의 판매" in r["text"]
              and self.info["cards"][T_ENH]["name"] in r["text"] and not r["disabled"], f"the 강화 카드 listing {r}")
        rp = pb.evaluate(JS_TRADE_ROW, f".trd-offer[data-offer='{pid}']")
        recvp = pb.evaluate(JS_TRADE_RECV, [SAVE_KEY, {"card": T_PLAIN, "coins": 0}])
        check(rp["sale"] and rp["kind"] == "plain" and rp["chip"] == "일반 카드" and rp["stars"] == "0" and rp["ovr"] == str(self.info["cards"][T_PLAIN]["ovr"])
              and "요구 금액 800 코인" in rp["text"] and recvp["after"] == 0 and rp["me"] == self.me_line(recvp) and not rp["disabled"],
              f"the 일반 카드 listing {rp} ({recvp})")
        self.shot(B, "market", scroll=".trd-market")
        sb0 = B.save()
        pb.locator(f".trd-offer[data-offer='{oid}'] [data-act='accept']").click()
        pb.wait_for_selector("dialog[open] .trd-confirm")
        title = norm(pb.locator("dialog[open] .dlg-head h2").inner_text())
        cf = norm(pb.locator("dialog[open] .trd-confirm").text_content())
        after = f"코인 {sb0['coins']:,} → {sb0['coins'] - 5000:,} · {self.cn(T_ENH)} 1장 → 2장 · 강화 ★1 → ★2"
        check(title == "카드 구매" and f"5,000 코인을 내고 {self.cn(T_ENH, 2)} 1장을 받아요" in cf and self.me_line(recv) in cf
              and f"{TRADE_NAMES[A_UID]}님의 판매" in cf and after in cf and "되돌릴 수 없어요" in cf, f"buy confirm {title!r} {cf!r} (want {after!r})")
        self.shot(B, "buy-confirm")
        pb.locator("dialog[open] [data-dlg-i='1']").click()
        toast = self.wait_toast(pb, "구매 완료", what="B's buy")
        check(any(f"받은 것: {self.cn(T_ENH, 2)}" in t for t in toast), f"buy toast {toast}")
        sb = B.save()
        check(B.copies(T_ENH) == 2 and self.levels(B).get(T_ENH) == 2 and sb["coins"] == sb0["coins"] - 5000,
              f"B got the card with its stars: x{B.copies(T_ENH)} at ★{self.levels(B).get(T_ENH)}, coins {sb['coins']}")
        check(self.doc(oid).get("status") in ("taken", "done") and self.doc(oid).get("buyer") == B_UID, f"document after the buy {self.doc(oid)}")
        self.wait_text(pb, ".trd-hist", "구매 완료 · −5,000 코인", 8000, "B's 최근 거래")
        self.shot(B, "after-buy", scroll=".trd-grid")

    def t_settle(self):
        """A, still on the 거래소, is paid through the market watch -> settle: 5,000 coins, once. The stars went with
        the card: A's level for it is 0, B's ★2; coins and copies are conserved."""
        A, B, oid = self.A, self.B, self.offers["main"]
        pa = self.focus = A.page
        toast = self.wait_toast(pa, "판매 완료", 15000, "A's settle")
        check(any(f"{self.cn(T_ENH, 2)} → +5,000 코인" in t for t in toast), f"settle toast {toast}")
        sa, sb = A.save(), B.save()
        check(sa["coins"] == 6000 and A.copies(T_ENH) == 1 and self.levels(A).get(T_ENH, 0) == 0,
              f"A is paid 5,000 and its {T_ENH} is at ★{self.levels(A).get(T_ENH, 0)} (coins {sa['coins']})")
        check(self.levels(B).get(T_ENH) == 2, f"B's {T_ENH} at ★{self.levels(B).get(T_ENH)}")
        check(sa["coins"] + sb["coins"] == 9000 and A.copies(T_ENH) + B.copies(T_ENH) == 3, "coins and cards are conserved")
        check(self.doc(oid).get("status") == "done", f"document {self.doc(oid)}")
        self.wait_text(pa, ".trd-hist", "판매 완료 · +5,000 코인", 8000, "A's 최근 거래")
        hist = pa.evaluate(JS_TRADE_ROW, f".trd-hist [data-hist='{oid}']")
        check(hist and hist["stars"] == "2" and self.cn(T_ENH, 2) in hist["text"], f"the sale in 최근 거래 {hist}")
        check(norm(pa.locator("#hdr-coins-n").inner_text()) == "6,000", "A's header coins")
        try:  # the market snapshot with the finished document follows the settle within a moment
            pa.wait_for_selector(f"#trd-mine-list [data-mine='{oid}']", state="detached", timeout=8000)
        except Exception:
            raise Fail(f"the sold listing stays in 내 판매: {norm(pa.locator('.trd-mine').inner_text())!r}")
        self.shot(A, "settled", scroll=".trd-grid")

    def t_legacy(self):
        """An older card ⇄ card document (v 1, as the first design posted them) is still shown, with the two-sided
        layout, under 전체 and 일반 카드 (not 강화 카드), and B can still accept it."""
        B = self.B
        pb = self.focus = B.page
        now = self.cloud.now()
        oid = "o-legacy01-swap0001"
        self.cloud.docs[f"market/{oid}"] = {
            "v": 1, "seller": "u-old", "give": {"card": T_OLD_GIVE, "coins": 0}, "want": {"card": T_OLD_WANT, "coins": 100},
            "status": "open", "buyer": None, "createdAt": now, "expiresAt": now + self.info["ttl"], "takenAt": 0, "doneAt": 0,
            "cancelledAt": 0, "reason": "", "postTok": "legacy-post-0001", "claimTok": None, "doneTok": None, "refundTok": None,
        }
        self.cloud.version += 1
        row = pb.locator(f".trd-offer[data-offer='{oid}']")
        row.wait_for(timeout=15000)
        r = pb.evaluate(JS_TRADE_ROW, f".trd-offer[data-offer='{oid}']")
        check(not r["sale"] and r["kind"] == "plain" and "⇄" in r["text"] and "내놓는 것" in r["text"] and "원하는 것" in r["text"]
              and "교환 제안" in r["text"] and "동료님의 제안" in r["text"] and self.cn(T_OLD_GIVE) in r["inner"] and self.cn(T_OLD_WANT) in r["inner"]
              and "100 코인" in r["inner"] and "수락 가능" in r["text"] and not r["disabled"], f"the older offer {r}")
        pb.locator(".trd-kinds [data-kind='enh']").click()
        check(oid not in [g[0] for g in pb.evaluate(JS_TRADE_LISTED)], "an older offer is not under 강화 카드")
        pb.locator(".trd-kinds [data-kind='plain']").click()
        check(oid in [g[0] for g in pb.evaluate(JS_TRADE_LISTED)], "an older offer is under 일반 카드")
        pb.locator(".trd-kinds [data-kind='all']").click()
        self.shot(B, "legacy", scroll=".trd-market")
        sb0 = B.save()
        row.locator("[data-act='accept']").click()
        pb.wait_for_selector("dialog[open] .trd-confirm")
        cf = norm(pb.locator("dialog[open] .trd-confirm").text_content())
        check("동료님의 제안을 수락해요" in cf and "내가 받는 것" in cf and "내가 주는 것" in cf and "되돌릴 수 없어요" in cf, f"older offer confirm {cf!r}")
        pb.locator("dialog[open] [data-dlg-i='1']").click()
        toast = self.wait_toast(pb, "거래 완료", what="B accepts the older offer")
        check(any(f"받은 것: {self.cn(T_OLD_GIVE)}" in t for t in toast), f"accept toast {toast}")
        sb = B.save()
        check(B.copies(T_OLD_GIVE) == 1 and B.copies(T_OLD_WANT) == sb0["copies"][T_OLD_WANT] - 1 and sb["coins"] == sb0["coins"] - 100,
              f"B got {T_OLD_GIVE} and paid {T_OLD_WANT} + 100 (coins {sb['coins']})")
        check(self.doc(oid).get("status") == "taken" and self.doc(oid).get("buyer") == B_UID, f"the older document {self.doc(oid)}")

    def t_cancel(self):
        """A lists its last 김지우 04경기, at ★1, as a 강화 카드 (the last copy of a 강화-ed card may go with its stars)
        and takes it back: the card and its ★1 come back exactly ("카드와 ★1이 돌아왔어요")."""
        A = self.A
        pa = A.page
        check(A.copies(T_CXL) == 1 and self.levels(A).get(T_CXL) == 1, f"A's last {T_CXL} at ★1")
        c0 = A.save()["coins"]
        oid = self.post(A, T_CXL, 100, "enh", "A's last copy as a 강화 카드")
        check(A.copies(T_CXL) == 0 and T_CXL not in self.levels(A), "the copy and its ★1 are in escrow (out of the 도감)")
        self.wait_text(pa, f"#trd-mine-list [data-mine='{oid}']", "판매 중 · 100 코인", 8000, "내 판매")
        mr = pa.evaluate(JS_TRADE_ROW, f"#trd-mine-list [data-mine='{oid}']")
        check(mr["chip"] == "강화 카드 ★1" and mr["stars"] == "1", f"내 판매 row {mr}")
        pa.locator(f"#trd-mine-list [data-act='cancel'][data-id='{oid}']").click()
        pa.wait_for_selector("dialog[open] .trd-confirm")
        cf = norm(pa.locator("dialog[open] .trd-confirm").inner_text())
        check("카드와 별이 바로 돌아와요" in cf and self.cn(T_CXL, 1) in cf and f"{self.cn(T_CXL)}의 강화 단계는 ★1이 돼요" in cf, f"cancel confirm {cf!r}")
        self.shot(A, "cancel-confirm")
        pa.locator("dialog[open] [data-dlg-i='1']").click()
        toast = self.wait_toast(pa, "판매를 거뒀어요", what="A's cancel")
        check(any(f"{self.cn(T_CXL)} 카드와 ★1이 돌아왔어요" in t for t in toast), f"cancel toast {toast}")
        check(A.copies(T_CXL) == 1 and self.levels(A).get(T_CXL) == 1 and A.save()["coins"] == c0,
              f"the card and its ★1 are back ({A.copies(T_CXL)} copies, ★{self.levels(A).get(T_CXL)})")
        check(self.doc(oid).get("status") == "cancelled", f"document {self.doc(oid)}")
        self.wait_text(pa, f".trd-hist [data-hist='{oid}']", "거둠", 8000, "A's 최근 거래")
        hist = pa.evaluate(JS_TRADE_ROW, f".trd-hist [data-hist='{oid}']")
        check(hist and "카드와 ★1이 돌아왔어요" in hist["text"] and hist["stars"] == "1", f"the cancelled sale in 최근 거래 {hist}")

    def t_race(self):
        """B opens the buy confirm, C buys first, B confirms: B loses with '이미 다른 사람이 샀어요' and keeps everything."""
        A, B = self.A, self.B
        self.C = C = self.player("C", C_UID, names={A_UID: TRADE_NAMES[A_UID], B_UID: TRADE_NAMES[B_UID]})
        C.seed({"coins": 500, "cards": {"SYB-0": 1}})
        pc = C.open_game()
        pa, pb = A.page, B.page
        oid = self.post(A, "KLB-0", 50, "plain", "A's third listing")
        self.offers["race"] = oid
        sb0 = B.save()
        row = pb.locator(f".trd-offer[data-offer='{oid}']")
        row.wait_for(timeout=15000)
        row.locator("[data-act='accept']").click()
        pb.wait_for_selector("dialog[open] .trd-confirm")
        self.open_trade(C)
        self.accept(C, oid, "구매 완료", "C wins the race")
        pb.locator("dialog[open] [data-dlg-i='1']").click()
        self.focus = pb
        self.wait_toast(pb, "이미 다른 사람이 샀어요", what="B lost the race")
        sb = B.save()
        check(sb["coins"] == sb0["coins"] and sb["copies"] == sb0["copies"] and sb.get("enh") == sb0.get("enh"), "the loser's 도감, stars and coins are unchanged")
        check(C.copies("KLB-0") == 1 and C.save()["coins"] == 450 and self.doc(oid).get("buyer") == C_UID, "C got the card")
        self.shot(B, "lost-race", scroll=".trd-grid", toasts=True)
        try:  # A, on the 거래소, is paid through the watch (its toast may be gone by now)
            pa.wait_for_function("([k, n]) => JSON.parse(localStorage.getItem(k)).coins === n", arg=[SAVE_KEY, 6050], timeout=15000)
        except Exception:
            raise Fail(f"A was not paid for the race listing (coins {A.save()['coins']})")
        self.wait_text(pa, ".trd-hist", "판매 완료 · +50 코인", 8000, "A's 최근 거래")

    def t_tabs(self):
        """A second tab of A: '다른 탭' with no trade buttons; 이 탭에서 거래하기 takes over (the first tab switches); a
        listing escrowed there survives the first tab's next ordinary commit once that tab is back in view (it adopts
        the newer save); closing the second tab gives the 거래소 back to the first."""
        A, R = self.A, self.info
        pa = A.page
        pa2 = A.new_page()
        A.open_game(pa2)
        self.focus = pa2
        pa2.locator("#tile-trade").click()
        self.wait_text(pa2, ".trd-state", R["lock"]["otherTab"], 10000, "second tab")
        check(pa2.locator("[data-act='accept'], [data-act='new'], [data-act='cancel']").count() == 0, "the second tab shows no trade buttons")
        check(pa2.locator(".trd-state [data-act='force']").count() == 1, "이 탭에서 거래하기")
        self.shot(A, "other-tab", page=pa2)
        pa2.locator(".trd-state [data-act='force']").click()
        self.wait_text(pa2, ".trd-band-st", "온라인", 15000, "the second tab takes over")
        self.wait_text(pa, ".trd-state", R["lock"]["otherTab"], 10000, "the first tab")
        check(pa.locator("[data-act='accept'], [data-act='new'], [data-act='cancel']").count() == 0, "the first tab shows no trade buttons any more")
        # The first tab holds an older save in memory now. The second tab escrows a card (save + journal); the first
        # tab comes back into view (visibilitychange) and makes an ordinary commit (the sound toggle): it must adopt
        # the newer save first, or its commit would write the card back and drop the journal entry (a duplicate).
        n0 = A.copies("KLB-0", pa)
        oid = self.post(A, "KLB-0", 20, "plain", "a listing from the second tab", page=pa2)
        self.focus = pa
        pa.evaluate("() => document.dispatchEvent(new Event('visibilitychange'))")
        pa.locator("#btn-sound").click()
        s = A.save_of(pa)
        check(any(e.get("id") == oid and e.get("state") == "open" for e in s["trade"]["entries"]) and s["copies"].get("KLB-0", 0) == n0 - 1,
              f"the first tab's next commit kept the second tab's escrow and journal (KLB-0 {s['copies'].get('KLB-0', 0)}, want {n0 - 1})")
        pa.locator("#btn-sound").click()
        self.focus = pa2
        pa2.locator(f"#trd-mine-list [data-act='cancel'][data-id='{oid}']").click()
        pa2.wait_for_selector("dialog[open] .trd-confirm")
        pa2.locator("dialog[open] [data-dlg-i='1']").click()
        self.wait_toast(pa2, "판매를 거뒀어요", what="the second tab takes its listing back")
        check(A.copies("KLB-0", pa2) == n0, "refunded in the second tab")
        pa2.close(run_before_unload=True)
        self.focus = pa
        self.wait_text(pa, ".trd-band-st", "온라인", 15000, "the first tab gets the 거래소 back")

    def t_boot_settle(self):
        """C (450 coins) cannot buy A's 800-coin 일반 사본 (구매 off, the bank's reason; 구매 가능만 hides it); A closes
        the game, B buys it (a plain copy: no stars come with it); A opens the game: paid in the lobby by the
        background settle, a badge until seen, a reload pays nothing more (exactly once), and A still has its ★3."""
        A, B, C = self.A, self.B, self.C
        pa, pc = A.page, C.page
        oid = self.offers["plain"]
        crow = pc.locator(f".trd-offer[data-offer='{oid}']")
        crow.wait_for(timeout=15000)
        short = pc.evaluate(JS_TRADE_BANK, [SAVE_KEY, {"card": None, "coins": 800}])
        r = pc.evaluate(JS_TRADE_ROW, f".trd-offer[data-offer='{oid}']")
        check(not short["ok"] and r["disabled"] and r["why"] == short["reason"] and "요구 금액 800 코인" in r["text"],
              f"C ({C.save()['coins']} coins) cannot buy: {r} ({short})")
        self.shot(C, "cannot", page=pc, scroll=".trd-market")
        pc.locator("label.trd-okonly").click()
        self.wait_text(pc, ".trd-market", "지금 살 수 있는 판매가 없어요", 5000, "구매 가능만")
        pc.locator("label.trd-okonly").click()
        c0, n0 = A.save()["coins"], A.copies(T_PLAIN)
        pa.goto("about:blank")
        self.accept(B, oid, "구매 완료", "B buys A's 일반 사본")
        check(B.copies(T_PLAIN) == 1 and T_PLAIN not in self.levels(B), f"B got a plain copy, no stars ({self.levels(B).get(T_PLAIN, 0)})")
        A.open_game()
        self.focus = pa
        toast = self.wait_toast(pa, "판매 완료", 15000, "A paid at boot, in the lobby")
        check(any(f"{self.cn(T_PLAIN)} → +800 코인" in t for t in toast), f"boot settle toast {toast}")
        check(A.save()["coins"] == c0 + 800 and A.copies(T_PLAIN) == n0 and self.levels(A).get(T_PLAIN) == 3,
              f"A after the boot settle: coins {A.save()['coins']}, {T_PLAIN} x{A.copies(T_PLAIN)} at ★{self.levels(A).get(T_PLAIN)}")
        check(pa.locator("#tile-trade .badge").count() == 1 and "새 거래 소식 1개" in (pa.locator("#tile-trade").text_content() or ""), "lobby badge: one piece of trade news")
        self.shot(A, "lobby-badge", scroll="#tile-bestxi", toasts=True)
        pa.reload(wait_until="domcontentloaded")
        self.wait_text(pa, "#tile-trade .trd-chip", "온라인", 15000, "A's tile after a reload")
        pa.wait_for_timeout(1200)
        check(A.save()["coins"] == c0 + 800 and not [t for t in pa.evaluate(JS_TOASTS) if "판매 완료" in t], "a reload pays nothing more (exactly once)")
        check(pa.locator("#tile-trade .badge").count() == 1, "the badge stays until the 거래소 is opened")
        self.open_trade(A)
        self.home(pa)
        check(pa.locator("#tile-trade .badge").count() == 0, "the badge is gone once seen")

    def t_expiry(self):
        """A lists 김지우 02경기 and closes the game; three days and two minutes pass (the store's clock moves; B's
        device clock does not): B cannot buy it any more; A opens the game with its clock moved too and gets the
        card back once, in the lobby (기한 만료 in 최근 거래); the listing leaves B's market."""
        A, B = self.A, self.B
        pa, pb = A.page, B.page
        self.open_trade(A)
        oid = self.post(A, "PP02-2", 10, "plain", "A's fifth listing")
        check(A.copies("PP02-2") == 0, "PP02-2 in escrow")
        pb.locator(f".trd-offer[data-offer='{oid}']").wait_for(timeout=15000)
        pa.goto("about:blank")
        shift = self.info["ttl"] + 120000
        self.cloud.skew += shift
        sb0 = B.save()
        self.accept(B, oid, "기한이 지난 판매예요", "B buys a listing whose 3 days ran out")
        check(B.save()["coins"] == sb0["coins"] and B.save()["copies"] == sb0["copies"], "B paid nothing for an expired listing")
        A.ctx.clock.install(time=datetime.datetime.fromtimestamp(time.time() + shift / 1000, datetime.timezone.utc))
        A.open_game()
        self.focus = pa
        toast = self.wait_toast(pa, "기한이 지나 판매가 닫혔어요", 15000, "A's expired listing refunded at boot")
        check(any(f"{self.cn('PP02-2')} 카드가 돌아왔어요" in t for t in toast), f"expiry toast {toast}")
        check(A.copies("PP02-2") == 1, "PP02-2 is back")
        d = self.doc(oid)
        check(d.get("status") == "cancelled" and d.get("reason") == "expired" and d.get("refundTok"), f"document {d}")
        self.open_trade(A)
        self.wait_text(pa, f".trd-hist [data-hist='{oid}']", "기한 만료", 8000, "A's 최근 거래")
        hist = pa.evaluate(JS_TRADE_ROW, f".trd-hist [data-hist='{oid}']")
        check(hist and "카드가 돌아왔어요" in hist["text"], f"the expired sale in 최근 거래 {hist}")
        self.shot(A, "expired", scroll=".trd-grid")
        self.wait_text(pb, ".trd-market", "아직 올라온 판매가 없어요", 15000, "B's market after the refund")
        pa.wait_for_timeout(600)
        check(A.copies("PP02-2") == 1, "refunded once")
        for pl in (self.A, self.B, self.C):
            pl.close()

    # ----- closed states -----

    def t_readonly(self):
        R = self.player("R", "u-reader", can_write=False)
        R.seed({"coins": 300, "cards": {"KHB-0": 1}})
        pr = R.open_game()
        self.focus = pr
        self.wait_text(pr, "#tile-trade .trd-chip", "권한 없음", 15000, "read-only tile")
        pr.locator("#tile-trade").click()
        self.wait_text(pr, ".trd-state", "이 게임 링크에 쓰기 권한이 있어야 거래할 수 있어요. 게임 주인에게 편집 권한을 받아 주세요.", 15000, "read-only panel")
        st = norm(pr.locator(".trd-state").inner_text())
        check("거래할 권한이 없어요" in st and "나머지 게임은 그대로 할 수 있어요." in st and "권한 다시 확인" in st, f"read-only panel {st!r}")
        check(pr.locator("[data-act='accept'], [data-act='new'], [data-act='cancel']").count() == 0, "read-only: no trade buttons")
        self.shot(R, "readonly")
        check(not any(d.get("seller") == "u-reader" for d in self.cloud.market().values()), "nothing written for the read-only viewer")
        R.close()

    def t_offline(self):
        O = self.player("O", "u-off")
        O.seed({"coins": 300, "cards": {"KHB-0": 1}})
        po = O.open_game()
        self.focus = po
        self.wait_text(po, "#tile-trade .trd-chip", "온라인", 15000, "tile before going offline")
        O.ctx.set_offline(True)
        self.wait_text(po, "#tile-trade .trd-chip", "오프라인", 8000, "the tile when the browser goes offline")
        po.locator("#tile-trade").click()
        self.wait_text(po, ".trd-state", "인터넷에 연결되면 거래할 수 있어요.", 8000, "offline panel")
        check("오프라인이에요" in norm(po.locator(".trd-state").inner_text()) and po.locator(".trd-state [data-act='retry']").count() == 1, "offline panel with 다시 연결")
        check(po.locator("[data-act='accept'], [data-act='new']").count() == 0, "offline: no trade buttons")
        self.shot(O, "offline")
        O.ctx.set_offline(False)
        self.wait_text(po, ".trd-band-st", "온라인", 15000, "back online by itself")
        O.close()

    def t_unreachable(self):
        """The store never answers: 연결 중 (its bar moves only with motion allowed), then the offline panel after
        10 s, and 다시 연결 works once the store answers again."""
        H = self.player("H", "u-hang")
        H.seed({"coins": 300, "cards": {"KHB-0": 1}})
        ph = H.open_game()
        self.focus = ph
        self.wait_text(ph, "#tile-trade .trd-chip", "온라인", 15000, "tile before the store hangs")
        self.cloud.modes["u-hang"] = "hang"
        ph.locator("#tile-trade").click()
        self.wait_text(ph, ".trd-state", "거래소에 연결하는 중이에요", 5000, "connecting panel")
        t0 = time.time()
        r = self.shot(H, "connecting")
        check(self.reduced or r["waiting"] > 0, "the connecting bar moves with motion allowed")
        self.wait_text(ph, ".trd-state", "오프라인이에요", 14000, "offline after the time limit")
        check(time.time() - t0 < 12.5, f"gave up within about 10 s ({time.time() - t0:.1f} s)")
        check("10초 동안 거래소에 연결하지 못했어요" in norm(ph.locator(".trd-state").inner_text()), "the time-out reason")
        self.shot(H, "timeout")
        self.cloud.modes["u-hang"] = "ok"
        ph.locator(".trd-state [data-act='retry']").click()
        self.wait_text(ph, ".trd-band-st", "온라인", 15000, "다시 연결")
        H.close()

    def t_no_platform(self):
        """Outside claude.ai (the single-file build opened from disk): the tile and the panel say so, the rest works."""
        N = self.player("N", "u-none", mock=False)
        N.seed({"coins": 300, "cards": {"KHB-0": 1}})
        pn = N.open_game()
        self.focus = pn
        self.wait_text(pn, "#tile-trade .trd-chip", "claude.ai 전용", 8000, "no-platform tile")
        pn.locator("#tile-trade").click()
        self.wait_text(pn, ".trd-state", "claude.ai에서 열어야 거래할 수 있어요", 8000, "no-platform panel")
        check(pn.locator("[data-act='accept'], [data-act='new'], [data-act='retry'], [data-act='force']").count() == 0, "no-platform: nothing to press but 로비로")
        self.shot(N, "no-platform")
        self.home(pn)
        pn.locator("#tile-album").click()
        pn.wait_for_selector("#mt-alb-grid")
        N.close()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--only", choices=["390", "720", "1366", "motion", "fuzz", "themes", "cup", "cup390", "cup720", "cup1366",
                                       "trade", "trade390", "trade720", "trade1366", "peak", "peak390", "peak720", "peak1366"], default=None)
    ap.add_argument("--headed", action="store_true")
    ap.add_argument("--slow", type=int, default=0, help="ms to pause after each step")
    ap.add_argument("--fuzz-steps", type=int, default=70, help="random actions in the fuzz pass")
    ap.add_argument("--seed", type=int, default=17, help="seed of the fuzz pass")
    a = ap.parse_args()
    try:
        # progress lines in order when piped to a log, and readable Korean in that log
        sys.stdout.reconfigure(line_buffering=True, encoding="utf-8", errors="replace")
    except Exception:
        pass

    os.makedirs(SHOTS, exist_ok=True)
    handler = functools.partial(Handler, directory=ROOT)
    srv = ThreadingHTTPServer(("127.0.0.1", 0), handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    url = f"http://127.0.0.1:{srv.server_address[1]}/game/index.html"

    # (key, width, height, theme, reduced motion, first formation, formation for '다시 드래프트', penalty aim)
    # Full drafts: 3-1-2 at 390, 3-2-1 at 720, 2-3-1 at 1366 and 2-2-2 in the motion pass.
    passes = [
        ("390", 390, 844, "light", True, "312", "321", 0),
        ("720", 720, 900, "dark", True, "321", "222", 1),
        ("1366", 1366, 860, "none", True, "231", "312", 2),
    ]
    t_all = time.time()
    failures = []
    warnings = []
    summary = []
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="msedge", headless=not a.headed)
        try:
            if a.only in (None, "themes"):
                for tw, th in ((390, 844), (720, 900), (1366, 860)):
                    run = Run(browser, url, tw, th, "none", True, f"themes-{tw}")
                    t0 = time.time()
                    err = run.themes_pass()
                    summary.append(f"themes {tw}: {'FAIL ' + err if err else 'ok'} ({time.time() - t0:.0f}s)"
                                   f"{' · ' + '; '.join(run.notes) if run.notes else ''}")
                    if err:
                        failures.append(f"themes {tw}: {err}")
                    warnings += run.warnings
                    run.close()
            for key, w, h, theme, reduced, f1, f2, aim in passes:
                if a.only not in (None, key):
                    continue
                run = Run(browser, url, w, h, theme, reduced, f"{w}x{h} {theme}", a.slow)
                t0 = time.time()
                print(f"pass {w}x{h} data-theme={theme} reduced-motion")
                err = run.full_pass(f1, f2, aim)
                summary.append(
                    f"{w}x{h} theme={theme} reduced: {'FAIL ' + err if err else 'ok'} ({time.time() - t0:.0f}s, "
                    f"{len(run.shots)} shots){' · ' + '; '.join(run.notes) if run.notes else ''}"
                )
                if err:
                    failures.append(f"{w}: {err}")
                warnings += run.warnings
                run.close()
            # 9경기 시뮬레이션 with normal motion at every size: the drafts use 3-2-1 / 3-1-2 / 2-3-1 (+ 2-2-2)
            for key, w, h, theme, fid in (("cup390", 390, 844, "light", "321"), ("cup720", 720, 900, "dark", "312"), ("cup1366", 1366, 860, "none", "231")):
                if a.only not in (None, "cup", key):
                    continue
                run = Run(browser, url, w, h, theme, False, f"cup {w}x{h}", a.slow)
                t0 = time.time()
                print(f"pass {w}x{h} data-theme={theme} normal motion: 9경기 시뮬레이션")
                err = run.cup_pass(fid)
                summary.append(
                    f"cup {w}x{h} theme={theme} motion: {'FAIL ' + err if err else 'ok'} ({time.time() - t0:.0f}s, {len(run.shots)} shots)"
                    f"{' · ' + '; '.join(run.notes) if run.notes else ''}"
                )
                if err:
                    failures.append(f"cup {w}: {err}")
                warnings += run.warnings
                run.close()
            if a.only in (None, "motion"):
                run = Run(browser, url, 1366, 860, "none", False, "1366x860 motion", a.slow)
                t0 = time.time()
                print("pass 1366x860 normal motion")
                err = run.motion_pass()
                summary.append(
                    f"1366x860 normal motion: {'FAIL ' + err if err else 'ok'} ({time.time() - t0:.0f}s, {len(run.shots)} shots)"
                    f"{' · ' + '; '.join(run.notes) if run.notes else ''}"
                )
                if err:
                    failures.append(f"motion: {err}")
                warnings += run.warnings
                run.close()
            # 정점 재조정 (DEC-0014): seeded saves, at every size, reduced and normal motion
            for key, w, h, theme in (("peak390", 390, 844, "light"), ("peak720", 720, 900, "dark"), ("peak1366", 1366, 860, "none")):
                if a.only not in (None, "peak", key):
                    continue
                for reduced in (True, False):
                    name = f"peak {w}x{h} {'reduced' if reduced else 'motion'}"
                    run = Run(browser, url, w, h, theme, reduced, name, a.slow)
                    t0 = time.time()
                    print(f"pass {name} data-theme={theme}: 정점 재조정 (DEC-0014)")
                    err = run.peak_pass()
                    summary.append(f"{name} theme={theme}: {'FAIL ' + err if err else 'ok'} ({time.time() - t0:.0f}s, {len(run.shots)} shots)"
                                   f"{' · ' + '; '.join(run.notes) if run.notes else ''}")
                    if err:
                        failures.append(f"{name}: {err}")
                    warnings += run.warnings
                    run.close()
            # 거래소 (SPEC 3.20): three players over one mocked cloud, at every size, reduced and normal motion
            base = url.rsplit("/game/", 1)[0]
            for key, w, h, theme in (("trade390", 390, 844, "light"), ("trade720", 720, 900, "dark"), ("trade1366", 1366, 860, "none")):
                if a.only not in (None, "trade", key):
                    continue
                for reduced in (True, False):
                    tp = TradePass(browser, base, w, h, theme, reduced, a.slow)
                    t0 = time.time()
                    print(f"pass {tp.name} data-theme={theme}: 거래소 with three players over a mocked cloud")
                    try:
                        err = tp.run()
                    finally:
                        tp.close()
                    summary.append(f"{tp.name} theme={theme}: {'FAIL ' + err if err else 'ok'} ({time.time() - t0:.0f}s, {len(tp.shots)} shots)")
                    if err:
                        failures.append(f"{tp.name}: {err}")
                    warnings += tp.warnings()
            if a.only in (None, "fuzz") and a.fuzz_steps > 0:
                run = Run(browser, url, 1366, 860, "none", False, "1366x860 fuzz", a.slow)
                t0 = time.time()
                print(f"pass 1366x860 normal motion, {a.fuzz_steps} random actions (seed {a.seed})")
                err = run.fuzz_pass(a.fuzz_steps, a.seed)
                summary.append(
                    f"1366x860 fuzz: {'FAIL ' + err if err else 'ok'} ({time.time() - t0:.0f}s)"
                    f"{' · ' + '; '.join(run.notes) if run.notes else ''}"
                )
                if err:
                    failures.append(f"fuzz: {err}")
                warnings += run.warnings
                run.close()
        finally:
            browser.close()
    srv.shutdown()

    print("\nsummary")
    for line in summary:
        print("  " + line)
    for wn in sorted(set(warnings)):
        print("  warning: " + wn)
    total = time.time() - t_all
    if failures:
        print(f"e2e: FAILED ({len(failures)}) in {total:.0f}s")
        for f in failures:
            print("  - " + f)
        sys.exit(1)
    print(f"e2e: all passes ok in {total:.0f}s")


if __name__ == "__main__":
    main()
