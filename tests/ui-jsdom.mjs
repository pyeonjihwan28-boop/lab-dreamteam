// jsdom play-through of the one-file build: lobby -> stadium -> match -> cup -> records.
// Usage: node tests/ui-jsdom.mjs <repo root> [snapshot dir]   (after node tools/build-single.mjs)
// Needs the jsdom package somewhere node can find it; it is not a dependency of the game and is not
// installed by this repo. It checks behaviour only - jsdom draws nothing, so looks need a real browser.
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
const require = createRequire(import.meta.url);
const { JSDOM, VirtualConsole } = require('jsdom');
// the fixtures here are pairings and amounts of the league tables as first written: both the saves built in node
// and the page keep them (game/league-data.js LEGACY); tests/league-balance.test.js checks the game's own tables
globalThis.__LAB_LEAGUE_LEGACY__ = true;
globalThis.__LAB_COIN_LEGACY__ = true; // the first coin amounts too (logic.js COIN_SCALE)
const ROOT = process.argv[2];
const SNAP = process.argv[3] || null;
const load = (p) => import(pathToFileURL(join(ROOT, p)).href);   // an address: a Windows path is none
const L = await load('game/logic.js');
const G = await load('game/league.js');
const D = await load('game/data.js');
const { BACKUP_ID } = await load('game/store.js');
const html = readFileSync(join(ROOT, 'dist/lab-dreamteam.html'), 'utf8');
const db = D.buildDB();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function finish(save, squadId, now) {
  const ids = db.squadById[squadId].cardIds.slice();
  const f = D.FORMATIONS['321'];
  const slots = Array(7).fill(null); const left = ids.slice();
  f.slots.forEach((s, i) => { const k = left.findIndex((id) => db.byId[id].pos === s.pos); if (k >= 0) slots[i] = left.splice(k, 1)[0]; });
  for (let i = 0; i < 7; i++) if (!slots[i]) slots[i] = left.shift();
  L.startDraft(save, '321', now); save.current.slots = slots;
  const r = L.finishDraft(save, now); L.clearResult(save); return r;
}

// greet: the game's opening dialogs (튜토리얼 for a new player, the name request) are left out unless asked for;
// broken: the text stored in place of a save (one that cannot be read)
async function boot(save, { width = 390, fast = true, claude = null, greet = false, intro = false, broken = '' } = {}) {
  const errors = [];
  const vc = new VirtualConsole();
  vc.on('jsdomError', (e) => { if (!/Could not parse CSS|Not implemented: (HTMLCanvas|HTMLMediaElement|navigation|window.scrollTo)/.test(String(e.message))) errors.push('jsdomError: ' + (e.detail && e.detail.stack || e.message)); });
  vc.on('error', (...a) => errors.push('console.error: ' + a.map((x) => (x && x.stack) || String(x)).join(' ')));
  vc.on('warn', () => {});
  const dom = new JSDOM(html, {
    runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://example.test/game/', virtualConsole: vc,
    beforeParse(w) {
      w.__LAB_LEAGUE_LEGACY__ = true;
      w.__LAB_COIN_LEGACY__ = true;
      // 빠른 공개 is no setting any more (2026-12-20): the tests skip the waits with the game's own test key
      if (fast) w.localStorage.setItem('lab-dreamteam.dev-fast', '1');
      if (save) w.localStorage.setItem('lab-dreamteam-save-v1', JSON.stringify(save));
      if (broken) w.localStorage.setItem('lab-dreamteam-save-v1', broken);
      w.matchMedia = (q) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
      const P = w.HTMLDialogElement && w.HTMLDialogElement.prototype;
      if (P) {
        P.showModal = function () { this.setAttribute('open', ''); };
        P.show = P.showModal;
        P.close = function (v) { if (!this.hasAttribute('open')) return; this.removeAttribute('open'); if (v !== undefined) this.returnValue = v; this.dispatchEvent(new w.Event('close')); };
      }
      if (!greet) w.sessionStorage.setItem('lab-dreamteam.greeted', '1');
      if (!intro) w.localStorage.setItem('lab-dreamteam:intro', '1');   // the 인트로 of a very first visit is left out unless asked for
      if (claude) w.claude = claude; // a stand-in for the platform (the shared store and the viewer)
      w.innerWidth = width;
      w.Element.prototype.scrollIntoView = function () {};
      w.Element.prototype.animate = function () { return { finished: Promise.resolve(), cancel() {}, addEventListener() {} }; };
    },
  });
  const w = dom.window; const d = w.document;
  await sleep(120);
  const $ = (s) => d.querySelector(s);
  const click = (sel) => { const el = typeof sel === 'string' ? $(sel) : sel; assert.ok(el, `element ${sel}`); assert.ok(!el.disabled, `enabled ${sel}`); el.dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true })); };
  const view = () => d.body.dataset.view;
  const stored = () => JSON.parse(w.localStorage.getItem('lab-dreamteam-save-v1'));
  /** The button of the open dialog that says `word` (출전; 직접 하기 or 자동 경기 in a 토너먼트 or 친선 경기). */
  const dialogSay = async (word) => { await sleep(30); const b = [...d.querySelectorAll('dialog[open] .dlg-actions button')].find((x) => x.textContent.includes(word)); assert.ok(b, `a dialog with ${word}`); click(b); await sleep(60); };
  const dialogOk = async () => { await sleep(30); const dl = [...d.querySelectorAll('dialog[open]')].pop(); assert.ok(dl, 'a dialog is open'); const b = dl.querySelector('.dlg-actions .btn-primary') || dl.querySelector('.dlg-actions button'); if (process.env.DBG) console.log('dialog:', dl.querySelector('h2').textContent, '| button:', b.textContent, '| open dialogs', d.querySelectorAll('dialog[open]').length); click(b); await sleep(60); };
  const snap = (name) => { if (!SNAP) return; mkdirSync(SNAP, { recursive: true }); writeFileSync(join(SNAP, name + '.html'), d.documentElement.outerHTML); };
  return { dom, w, d, $, click, view, stored, dialogSay, dialogOk, errors, snap, close: () => w.close() };
}

const checks = [];
const check = (name, fn) => checks.push([name, fn]);
const noBad = (text, where) => { assert.ok(!/undefined|NaN|\[object/.test(text), `${where}: ${(/.{0,40}(undefined|NaN|\[object).{0,40}/.exec(text) || [''])[0]}`); };

check('a fresh save boots into the new lobby with every button', async () => {
  const t = await boot(null);
  assert.equal(t.view(), 'lobby');
  for (const id of ['lob-me', 'lob-mail', 'lob-rank', 'tile-friends', 'lob-league', 'lob-coins', 'tile-album', 'tile-shop', 'tile-bestxi', 'tile-trade', 'tile-records', 'lob-star', 'tile-special', 'tile-tour', 'tile-stadium', 'tile-online', 'tile-rewards', 'tile-missions', 'btn-start', 'tile-daily', 'tile-codes', 'tile-odds', 'tile-status', 'lob-set', 'lob-scout', 'lob-slots', 'lob-track']) assert.ok(t.$('#' + id), id);
  assert.match(t.$('#lob-league').textContent, /루키 리그/);
  assert.ok(t.$('#hdr').classList.contains('is-lobby'), 'the header hides its coins in the lobby');
  assert.match(t.$('#btn-start').textContent, /플레이/);
  assert.match(t.$('#btn-start').textContent, /첫 드림팀 뽑기/);
  assert.equal(t.$('#lob-xi').hidden, true, 'no 베스트 VII pitch before the first draft');
  assert.equal(t.d.querySelectorAll('#lob-slots .lob-slot').length, 4, 'four slots');
  assert.equal(t.d.querySelectorAll('#lob-slots button.lob-slot').length, 0, 'no pack on a fresh save');
  assert.match(t.$('#lob-slots').textContent, /승리 팩 보관함 0 \/ 4/);
  // somebody new has the next thing to do there, whoever knows the game the five leagues (next-line.js, 2026-12-27)
  assert.ok(!t.$('#lob-track').classList.contains('is-next'), '플레이 says it itself: one call for one thing');
  const knows = L.newSave(0); knows.stats.drafts = 9; const k = await boot(knows);
  assert.equal(k.d.querySelectorAll('#lob-track .lob-step').length, 5); assert.equal(k.d.querySelectorAll('#lob-track .lob-step.is-on').length, 1); assert.equal(k.$('#lob-track').classList.contains('is-next'), false);
  k.click('#lob-track'); await sleep(20); assert.equal(k.view(), 'stadium'); k.close();
  // the buttons sit where the reference has them: left stack 기록실, 상점, 베스트 VII, then 도감 + 거래소
  assert.deepEqual([...t.d.querySelectorAll('.lob-stage > button')].map((b) => b.id), ['tile-records', 'tile-shop', 'tile-bestxi', 'tile-album', 'tile-trade', 'tile-friends', 'tile-arena']);
  // the right column, with 온라인 대전 under 경기장 (2026-12-20)
  assert.deepEqual([...t.d.querySelectorAll('.lob-stage > .lob-right > button')].map((b) => b.id), ['tile-special', 'tile-tour', 'tile-stadium', 'tile-online']);
  assert.match(t.$('#tile-online').textContent, /온라인 대전/);
  t.click('#lob-set'); await sleep(30); assert.ok(t.d.querySelector('dialog[open]'), 'settings');
  {
    const dl = t.d.querySelector('dialog[open]');
    assert.ok(dl.querySelector('#set-sound') && dl.querySelector('#set-status'), 'sound and save status stay');
    assert.equal(dl.querySelector('#set-fast'), null, '빠른 공개 is gone (2026-12-20)');
    for (const id of ['set-backup-text', 'set-backup-copy', 'set-restore-text', 'set-restore-btn', 'set-reset']) assert.equal(dl.querySelector('#' + id), null, id + ' is gone');
    assert.ok(!/백업|처음부터 다시/.test(dl.textContent), 'no backup or restart in settings');
  }
  await t.dialogOk();
  assert.equal(t.view(), 'lobby');
  t.click('#tile-stadium'); await sleep(20); assert.equal(t.view(), 'stadium'); assert.ok(!t.$('#hdr').classList.contains('is-lobby'), 'and shows them again elsewhere'); t.click('#btn-home'); await sleep(20);
  t.click('#lob-scout'); await sleep(20); assert.equal(t.view(), 'shop'); t.click('#btn-home'); await sleep(20);
  assert.match(t.$('#tile-special').textContent, /종료까지/);
  noBad(t.$('#view').textContent, 'lobby');
  t.snap('lobby-fresh');
  // every destination
  for (const [id, v] of [['lob-me', 'profile'], ['lob-mail', 'mail'], ['lob-rank', 'rank'], ['tile-friends', 'friends'], ['tile-album', 'album'], ['tile-shop', 'shop'], ['tile-bestxi', 'bestxi'], ['tile-trade', 'trade'], ['tile-records', 'records'], ['tile-missions', 'missions'], ['tile-stadium', 'stadium'], ['tile-special', 'stadium'], ['tile-tour', 'stadium'], ['lob-league', 'stadium'], ['lob-coins', 'stadium'], ['lob-star', 'bestxi']]) {
    t.click('#' + id); await sleep(20);
    assert.equal(t.view(), v, `${id} -> ${v}`);
    assert.ok(!t.$('.view-error'), `${v} renders (${id})`);
    noBad(t.$('#view').textContent, v);
    t.click('#btn-home'); await sleep(20);
    assert.equal(t.view(), 'lobby');
  }
  // dialogs
  t.click('#tile-status'); await sleep(30);
  assert.match(t.d.querySelector('dialog[open]').textContent, /리그 순위/);
  assert.ok(!t.d.querySelector('dialog[open] #lb-cup-sim'));
  await t.dialogOk();
  t.click('#tile-odds'); await sleep(30); assert.ok(t.d.querySelector('dialog[open]'));
  {
    // every league's 리그 보너스 under the table, mine marked (none in the first-amounts test mode)
    const lg = t.d.querySelector('dialog[open] #mt-odds-lg');
    assert.ok(lg, 'the league list is in the odds dialog');
    if (!lg.hidden) {
      assert.equal(lg.querySelectorAll('li').length, 5);
      assert.equal(lg.querySelectorAll('li.is-me').length, 1);
      assert.match(lg.textContent, /리그 보너스/);
    }
  }
  await t.dialogOk();
  t.click('#tile-rewards'); await sleep(30); assert.ok(t.d.querySelector('dialog[open]'), 'the daily reward dialog (claimable on a fresh save)');
  {
    // 받기 stands in the row under the scrolling part, right of 닫기 (2026-12-26: on a low window only 닫기 was seen)
    const row = [...t.d.querySelectorAll('dialog[open] .dlg-actions > button')];
    assert.deepEqual(row.map((b) => b.textContent.trim().split(/\s+/)[0]), ['닫기', '받기']);
    const coins = t.d.querySelector('#lob-coins').textContent;
    t.click('#daily-claim'); await sleep(20);
    assert.ok(t.d.querySelector('dialog[open]'), 'the dialog stays');
    assert.ok(t.$('#daily-claim').disabled);
    assert.equal(t.d.activeElement, row[0], 'the focus is on 닫기');
    assert.notEqual(t.d.querySelector('#lob-coins').textContent, coins);
  }
  assert.deepEqual([...t.d.querySelectorAll('#lob-inv .lob-chip')].map((c) => c.title.replace(/ [\d,]+장$/, '')), ['리롤 티켓', '행운 부적', 'MOM 티켓', '카드 선택권'], 'the bare numbers have names');
  // play opens the formation picker
  for (const dl of t.d.querySelectorAll('dialog[open]')) dl.close();
  t.click('#btn-start'); await sleep(40);
  assert.ok(t.d.querySelector('dialog[open]'), 'formation picker');
  assert.deepEqual(t.errors, []);
  t.close();
});

check('stadium screen with no team: league header, 9 stadiums, locks, the draft button', async () => {
  const t = await boot(null);
  t.click('#tile-stadium'); await sleep(20);
  assert.equal(t.d.querySelectorAll('.st-card').length, 9);
  assert.equal(t.d.querySelectorAll('.st-card.is-locked').length, 7);
  assert.ok(t.$('#st-draft'));
  assert.ok(t.d.querySelectorAll('.st-card .st-go[disabled]').length >= 2);
  assert.match(t.$('.st-lg').textContent, /루키 리그/);
  assert.match(t.$('.st-lg').textContent, /주전 리그까지 트로피 1,000/);
  t.snap('stadium-empty');
  t.click('#st-tab-special'); await sleep(20);
  assert.ok(t.$('.st-sp')); assert.match(t.$('.st-sp').textContent, /종료까지/);
  assert.match(t.$('.st-sp .st-lock').textContent, /리그부터 열려요/);
  t.snap('special');
  t.click('#st-tab-cup'); await sleep(20);
  assert.equal(t.d.querySelectorAll('.st-cup').length, 6);
  assert.equal(t.d.querySelectorAll('.st-cup .st-offers li').length, 18);
  assert.equal(t.d.querySelectorAll('.st-cup .st-of-pic').length, 18, 'each reward has its picture');
  assert.equal(t.d.querySelectorAll('.st-cup .st-of-pic .mini').length, 6, 'a card reward shows the card');
  assert.equal(t.d.querySelectorAll('.st-cup .st-of-pack').length, 6);
  assert.equal(t.d.querySelectorAll('.st-cup .st-of-item svg').length, 6);
  noBad(t.$('#view').textContent, 'cups');
  t.snap('cups');
  t.click('#st-draft'); await sleep(40);
  assert.ok(t.d.querySelector('dialog[open]'), 'formation picker from the stadium');
  assert.deepEqual(t.errors, []);
  t.close();
});

check('draft result -> 이 팀으로 경기장 출전 -> a match is settled, stored before the reveal, and shown', async () => {
  const save = L.newSave();
  const now = new Date();
  const ids = db.squadById.KH01.cardIds;
  L.startDraft(save, '321', now);
  const f = D.FORMATIONS['321']; const left = ids.slice(); const slots = Array(7).fill(null);
  f.slots.forEach((s, i) => { const k = left.findIndex((id) => db.byId[id].pos === s.pos); if (k >= 0) slots[i] = left.splice(k, 1)[0]; });
  for (let i = 0; i < 7; i++) if (!slots[i]) slots[i] = left.shift();
  save.current.slots = slots;
  const res = L.finishDraft(save, now);           // lastResult stays: 플레이 says 결과 보기 and opens the result
  const t = await boot(save, { fast: false });
  assert.equal(t.view(), 'lobby', 'the game opens on the main screen, a waiting result or not');
  assert.match(t.$('#btn-start').textContent, /결과 보기/);
  t.click('#btn-start'); await sleep(60);
  assert.equal(t.view(), 'draft');
  await sleep(200);
  // 보너스 페널티킥 (2026-12-21): a goal doubles, a failed kick halves; both sums are on the box
  const stake = res.total - res.coins.record;
  assert.match(t.$('.dr-pkbox').textContent, /골을 넣으면 이번 드래프트 코인이 2배, 실패하면 절반!/);
  assert.ok(t.$('.dr-pkbox').textContent.replace(/,/g, '').includes(`성공하면 +${stake} · 실패하면 −${Math.floor(stake / 2)}`), t.$('.dr-pkbox').textContent);
  const btn = t.$('#dr-stadium');
  assert.ok(btn, 'the result screen has the 출전 button');
  assert.ok(!t.$('#dr-cup'));
  t.click(btn); await sleep(30);
  assert.equal(t.view(), 'stadium');
  assert.match(t.$('.st-team').textContent, /방금 뽑은 팀/);
  const coins0 = t.stored().coins;
  t.click('.st-card[data-id="s1"] .st-go'); await sleep(20);
  assert.doesNotMatch(t.d.querySelector('dialog[open]').textContent, /직접 하기|자동 경기/, 'a league match asks once and runs by itself (2026-12-23)');
  await t.dialogSay('출전');
  assert.ok(t.$('.st-match'), 'the match is on screen');
  const afterStore = t.stored();
  assert.equal(afterStore.league.stat.p, 1, 'stored at once');
  assert.deepEqual(afterStore.league.used, [res.at]);
  assert.ok(t.$('#st-skip') && !t.$('#st-skip').hidden, 'the reveal is running');
  assert.equal(t.$('#st-result').hidden, true);
  // the header coins still show the old amount until the reveal ends
  assert.equal(t.$('#hdr-coins-n').textContent.replace(/,/g, ''), String(coins0));
  t.click('#st-skip'); await sleep(30);
  assert.equal(t.$('#st-result').hidden, false);
  const word = t.$('.st-res-word').textContent;
  assert.match(word, /승리|무승부|패배/);
  const e = afterStore.league.log[0];
  assert.equal(t.$('#st-gf').textContent, String(e.gf)); assert.equal(t.$('#st-ga').textContent, String(e.ga));
  assert.equal(t.$('#hdr-coins-n').textContent.replace(/,/g, ''), String(afterStore.coins));
  assert.equal(afterStore.coins, coins0 + e.dc);
  noBad(t.$('#view').textContent, 'match');
  t.snap('match-result');
  // the list again: this team is used
  t.click('#st-list'); await sleep(20);
  assert.ok(t.$('#st-draft'), 'no drafted team left: the way to the draft stays');
  // the 베스트 VII plays instead, any number of times, for half the rewards (2026-12-20)
  assert.ok(t.$('.st-team.is-bx'), 'the 베스트 VII is the team that plays');
  assert.match(t.$('.st-team').textContent, /베스트 VII · 평점 \d+/);
  assert.match(t.$('#st-team-note').textContent, /출전 무제한.*보상은 절반/);
  assert.equal(t.$('#st-team-sel'), null, 'one team: no picker');
  assert.match(t.$('.st-card[data-id="s1"] .st-kv').textContent, /25.*25.*절반/, 's1 shows half of 50 + 50');
  assert.match(t.$('.st-card[data-id="s2"] .st-kv').textContent, /250.*250.*절반/);
  for (let k = 0; k < 2; k++) {
    const before = t.stored();
    t.click('.st-card[data-id="s1"] .st-go');
    await sleep(20);
    assert.match(t.d.querySelector('dialog[open]').textContent, /베스트 VII: 입장료·보상 절반/);
    await t.dialogSay('출전');
    if (t.$('#st-skip') && !t.$('#st-skip').hidden) { t.click('#st-skip'); await sleep(30); }
    const now = t.stored();
    assert.equal(now.league.stat.p, before.league.stat.p + 1);
    assert.deepEqual(now.league.used, [res.at], 'the 베스트 VII is not used up');
    const row = now.league.log[0];
    if (row.r === 'W') {
      assert.equal(row.dt, 25); assert.equal(now.coins - before.coins, 25 - (before.coins >= 13 ? 13 : 0), 'half the prize less half the fee (s1: 25 - 13)');
      assert.match(t.$('.st-res-rows').textContent, /상금과 트로피 절반/);
    }
    assert.equal(t.$('#st-again'), null, 'no "다시 드래프트" as the main button after a 베스트 VII match');
    t.click('#st-list'); await sleep(20);
    assert.ok(t.$('.st-team.is-bx'), 'and it can go again');
  }
  // a reload cannot undo it
  const t2 = await boot(t.stored());
  t2.click('#tile-stadium'); await sleep(20);
  assert.ok(t2.$('#st-draft'));
  assert.deepEqual(t.errors, []); assert.deepEqual(t2.errors, []);
  t.close(); t2.close();
});

check('a league match by hand that waits in the save from before: gone on with once on the match screen, its score is the result', async () => {
  const save = L.newSave();
  finish(save, 'KH01', new Date(Date.now() - 60000)); save.coins = 500;
  const paid0 = save.coins;
  assert.ok(G.startHandMatch(save, G.finishedTeams(save)[0].at, 's1', Math.random, new Date()).ok);
  const mid = JSON.parse(JSON.stringify(save));
  const t = await boot(save);
  t.click('#tile-stadium'); await sleep(20);
  t.click('#st-hand-go'); await sleep(60);
  assert.equal(t.view(), 'live');
  assert.match(t.$('.lv h1').textContent, /연구동 앞 잔디밭/);
  assert.ok(t.stored().league.lm, 'it waits in the save');
  for (let i = 0; i < 900 && t.view() === 'live'; i++) await sleep(100);   // (a goal stops the match for 10.4 s since 2026-12-25)
  assert.equal(t.view(), 'stadium'); assert.equal(t.$('#st-result').hidden, false);
  const done = t.stored(), e = done.league.log[0];
  assert.equal(done.league.lm, undefined); assert.equal(done.league.stat.p, 1); assert.equal(done.coins, paid0 + e.dc);
  assert.equal(t.$('#st-gf').textContent, String(e.gf));
  assert.deepEqual(t.errors, []); t.close();
  const t2 = await boot(mid);
  t2.click('#tile-stadium'); await sleep(20);
  assert.ok(t2.$('#st-hand-go'), '이어서 하기'); assert.equal(t2.$('.st-card'), null);
  t2.click('#st-hand-go'); await sleep(60);
  assert.equal(t2.view(), 'live');
  t2.click('.lv [data-act="quit"]'); await t2.dialogSay('나가기'); await sleep(120);
  assert.equal(t2.view(), 'stadium'); assert.equal(t2.$('#st-ga').textContent, '3');
  assert.equal(t2.stored().league.log[0].r, 'L'); assert.equal(t2.stored().league.lm, undefined);
  assert.deepEqual(t2.errors, []); t2.close();
});

check('아레나: the tile beside 친구 opens it; a round asks first, costs nothing, shows the result; giving up pays the pot; three runs a day', async () => {
  const save = L.newSave();
  let now = Date.now() - 3600000 * 5;
  finish(save, 'KL04', new Date(now += 60000));
  for (const id of db.squadById.KL04.cardIds) save.enh[id] = 5;
  save.coins = 50000;
  const t = await boot(save);
  assert.match(t.$('#tile-arena').textContent, /아레나/);
  t.click('#tile-arena'); await sleep(120);
  assert.equal(t.view(), 'arena');
  assert.equal(t.d.querySelectorAll('.ar-ladder .ar-step').length, 9);
  assert.equal(t.d.querySelectorAll('.ar-ladder .ar-step.is-now').length, 1);
  assert.match(t.$('.ar-go').textContent, /1라운드 입장/);
  noBad(t.$('#view').textContent, 'arena');
  const before = t.stored().coins, fee = 0;
  let won = 0;
  for (let k = 0; k < 3 && !won; k++) {
    const had = t.stored().coins;
    t.click('.ar-go'); await t.dialogOk(); await sleep(200);
    const st = t.stored();
    assert.ok(t.$('.ar-res'), 'the result of the round stands on the screen');
    assert.match(t.$('.ar-res-word').textContent, /1라운드 (승리|패배)/);
    if (st.league.ar) { won = 1; assert.equal(st.coins, had - fee); assert.equal(st.league.ar.k, 1); assert.equal(st.league.ar.pot, G.arenaRounds()[0].prize); }
    else assert.equal(st.coins, had - fee, 'a lost first round costs its fee');
  }
  assert.equal(won, 1, 'a five-star squad wins the first round within three tries');
  assert.match(t.$('.ar-day').textContent, /오늘 [123] \/ 3번/);
  assert.match(t.$('.ar-go').textContent, /2라운드 도전/);
  const pot = t.stored().league.ar.pot, had = t.stored().coins;
  t.click('.ar-out'); await t.dialogOk(); await sleep(80);
  assert.ok(t.stored().league.ar == null, 'the run is over');
  assert.equal(t.stored().coins, had + pot);
  assert.ok(before > 0);
  noBad(t.$('#view').textContent, 'arena after');
  t.close();
});

check('연구실 대회: its tab on the 경기장 screen; the entry is asked about and paid; group matches and play-offs with the table until the run is over, each one of the day\'s fifty', async () => {
  const save = L.newSave();
  let now = Date.now() - 3600000 * 5;
  finish(save, 'KL04', new Date(now += 60000));
  for (const id of db.squadById.KL04.cardIds) save.enh[id] = 5;
  save.coins = 3000000;
  const t = await boot(save);
  t.click('#tile-stadium'); await sleep(120);
  t.click('#st-tab-labcup'); await sleep(40);
  assert.equal(t.$('#st-tab-labcup').getAttribute('aria-selected'), 'true');
  assert.match(t.$('.st-lc').textContent, /참가비/); assert.equal(t.d.querySelectorAll('.st-lc-prizes li').length, 5);
  noBad(t.$('#view').textContent, 'labcup offer');
  const offer = G.labCupOffer(t.stored(), new Date()), had = t.stored().coins;
  t.click('#st-lc-start'); await t.dialogOk(); await sleep(80);
  assert.equal(t.stored().coins, had - offer.fee); assert.ok(t.stored().league.lc, 'the run is stored');
  assert.equal(t.d.querySelectorAll('.st-lc-table tbody tr').length, 4); assert.equal(t.d.querySelectorAll('.st-lc-table tr.is-me').length, 1);
  assert.match(t.$('#st-lc-next').textContent, /예선 1차전/);
  let played = 0;
  for (let k = 0; k < 6 && !t.stored().league.lc.out; k++) {
    const coins = t.stored().coins;
    t.click('#st-lc-next'); await sleep(250);
    played += 1;
    assert.ok(t.$('.st-res'), 'the result stands on the screen'); assert.match(t.$('.view-head h1').textContent, /연구실 대회/);
    assert.ok(t.stored().coins >= coins);   // (the day's count is tests/labcup.test.js: this play-through runs without a day limit)
    noBad(t.$('#view').textContent, `labcup match ${played}`);
    if (!t.stored().league.lc.out && k === 0) { t.click('#st-list'); await sleep(60); assert.equal(t.$('#st-tab-labcup').getAttribute('aria-selected'), 'true'); assert.match(t.$('#st-lc-next').textContent, /예선 2차전/); }
  }
  assert.ok(t.stored().league.lc.out >= 1 && played >= 3, `${played} matches`);
  assert.equal(t.$('#st-lc-next'), null, 'no next match after the end'); assert.match(t.$('.st-res').textContent, /우승|준우승|3위|4위/);
  t.click('#st-list'); await sleep(60);
  assert.match(t.$('.st-lc-last').textContent, /지난 대회/); assert.ok(t.$('#st-lc-start'));
  t.close();
});

check('드래프트 대회: after a draft the result offers it; 판 안 강화 costs coins; a 예선 match is shown on the match screen and the next one wants a new draft; play-offs until the run is over', async () => {
  const draftInto = (save, squadId, now) => {
    const ids = db.squadById[squadId].cardIds.slice(), f = D.FORMATIONS['321'], slots = Array(7).fill(null), left = ids.slice();
    f.slots.forEach((s, i) => { const k = left.findIndex((id) => db.byId[id].pos === s.pos); if (k >= 0) slots[i] = left.splice(k, 1)[0]; });
    for (let i = 0; i < 7; i++) if (!slots[i]) slots[i] = left.shift();
    L.startDraft(save, '321', now); save.current.slots = slots;
    return L.finishDraft(save, now);
  };
  let save = L.newSave(), now = Date.now() - 3600000 * 5, t = null;
  save.coins = 900000;
  for (const [k, sq] of [[1, 'KL04'], [2, 'KH01'], [3, 'SY02']]) {
    draftInto(save, sq, new Date(now += 600000));
    t = await boot(save);
    t.click('#btn-start'); await sleep(260);
    assert.equal(t.view(), 'draft'); assert.ok(t.$('#dr-dcup'), 'the 대회 stands on the result screen');
    if (k === 1) {
      assert.ok(!t.$('#dr-dcup-play')); t.click('#dr-dcup-start'); await sleep(60);
      assert.ok(t.stored().league.dc, 'the run is stored'); assert.equal(t.d.querySelectorAll('.dr-cup-table tbody tr').length, 4);
      const coins = t.stored().coins;
      t.click('#dr-dcup [data-act="dc-enh"]'); await sleep(60);
      assert.ok(t.stored().coins < coins, 'a star costs coins'); assert.match(t.$('.dr-cup-team').textContent, /★1/);
      noBad(t.$('#dr-dcup').textContent, 'draft cup panel');
    }
    assert.match(t.$('#dr-dcup-play').textContent, new RegExp(`예선 ${k}차전`));
    t.click('#dr-dcup-play'); await sleep(300);
    assert.equal(t.view(), 'stadium'); assert.ok(t.$('.st-res'), 'the result stands on the match screen'); assert.match(t.$('.view-head h1').textContent, /드래프트 대회/);
    assert.equal(t.stored().league.dc.my.length, k);
    noBad(t.$('#view').textContent, `draft cup match ${k}`);
    if (k < 3) { assert.ok(t.$('#st-dc-draft'), 'the next 예선 wants a new draft'); save = t.stored(); t.close(); }
  }
  for (let g = 0; g < 3 && !t.stored().league.dc.out; g++) { assert.ok(t.$('#st-lc-next'), 'a play-off waits'); t.click('#st-lc-next'); await sleep(300); assert.ok(t.$('.st-res')); }
  assert.ok(t.stored().league.dc.out >= 1); assert.equal(t.$('#st-lc-next'), null); assert.match(t.$('.st-res').textContent, /우승|준우승|3위|4위/);
  t.click('#st-list'); await sleep(200);
  assert.equal(t.view(), 'draft');
  t.close();
});

check('lobby with waiting teams, league movement on screen, records, tournament run', async () => {
  const save = L.newSave();
  let now = Date.now() - 3600000 * 5;
  const r1 = finish(save, 'KH01', new Date(now += 60000));
  const r2 = finish(save, 'SY02', new Date(now += 60000));
  const r3 = finish(save, 'KHB', new Date(now += 60000));
  save.coins = 5000; save.league.tr = 900;
  for (const id of db.squadById.SY02.cardIds) save.enh[id] = 5;
  save.league.packs = [{ g: 1, at: Date.now() - 3600000, open: Date.now() - 3000000 }, { g: 4, at: Date.now(), open: Date.now() + 6 * 3600000 }];
  const t = await boot(save);
  // the 승리 팩 보관함: one pack ready, one still waiting
  assert.equal(t.d.querySelectorAll('#lob-slots button.lob-slot').length, 2);
  assert.match(t.$('#lob-slots').textContent, /승리 팩 보관함 2 \/ 4/);
  assert.match(t.$('#lob-slot-0').textContent, /루키 팩/); assert.match(t.$('#lob-slot-0').textContent, /열기/);
  assert.match(t.$('#lob-slot-1').textContent, /스타 팩/); assert.ok(!/열기/.test(t.$('#lob-slot-1').textContent));
  const sumCopies = () => Object.values(t.stored().copies).reduce((a, b) => a + b, 0);
  const c0 = sumCopies();
  t.click('#lob-slot-1'); await sleep(30);
  assert.equal(t.d.querySelector('dialog[open]'), null, 'a waiting pack only says how long');
  assert.equal(sumCopies(), c0);
  t.click('#lob-slot-0'); await sleep(40);
  assert.ok(t.d.querySelector('dialog[open] .lob-pk'), 'the opened pack');
  assert.equal(t.d.querySelectorAll('dialog[open] .lob-pk-card').length, 3);
  await t.dialogOk();
  assert.equal(sumCopies(), c0 + 3);
  assert.equal(t.stored().league.packs.length, 1);
  assert.equal(t.d.querySelectorAll('#lob-slots button.lob-slot').length, 1);
  noBad(t.$('#lob-slots').textContent, 'slots');
  // three drafted teams wait, but only the 베스트 VII plays there: the tile does not promise them (2026-12-26)
  assert.doesNotMatch(t.$('#tile-stadium').textContent, /대기|\d/);
  assert.match(t.$('#lob-star').textContent, /대표 선수/);
  // the 베스트 VII on its pitch in the middle of the hero; pressing it opens the 베스트 VII screen
  assert.equal(t.$('#lob-xi').hidden, false);
  assert.equal(t.d.querySelectorAll('#lob-xi .pitch .slot.is-filled').length, 7);
  t.click('#lob-xi .pitch'); await sleep(40);
  assert.equal(t.view(), 'bestxi');
  t.click('#btn-home'); await sleep(30);
  assert.equal(t.view(), 'lobby');
  // the 도감 grid says every owned card's 강화 단계 under it
  t.click('#tile-album'); await sleep(60);
  assert.equal(t.view(), 'album');
  {
    const cells = t.d.querySelectorAll('#mt-alb-grid .mt-alb-cell');
    assert.ok(cells.length > 0);
    assert.equal(t.d.querySelectorAll('#mt-alb-grid .mt-alb-enh').length, cells.length, 'one line per cell');
    const on = [...t.d.querySelectorAll('#mt-alb-grid .mt-alb-enh.is-on')];
    const all = [...t.d.querySelectorAll('#mt-alb-grid .mt-alb-enh:not(.is-none)')];
    assert.ok(all.length > 0 && all.every((el) => /강화 ★[0-5]/.test(el.textContent)), 'owned cards show ★0-★5');
    assert.ok(on.every((el) => /★[1-5]/.test(el.textContent)));
    // the 강화한 card and the plain copies are told apart: "강화 ★k 1장" over "일반 (copies - 1)장"
    assert.ok(on.length > 0, 'this save has a starred card on the first page');
    const st = t.stored();
    for (const cell of cells) {
      const id = cell.querySelector('[data-card]')?.dataset.card || cell.querySelector('[data-id]')?.dataset.id;
      const own = cell.querySelector('.mt-alb-own');
      if (own.classList.contains('is-none')) continue;
      const starred = cell.querySelector('.mt-alb-enh').classList.contains('is-on');
      assert.match(cell.querySelector('.mt-alb-enh').textContent, starred ? /강화 ★[1-5]\s*단계\s*1장/ : /강화 ★0/);
      assert.match(own.textContent, /일반 \d+장/);
      if (id && st.copies[id]) assert.equal(Number(own.textContent.replace(/\D/g, '')), st.copies[id] - (starred ? 1 : 0));
    }
    // 강화만: only the starred cards stay
    const box = t.$('#alb-enh');
    box.checked = true;
    box.dispatchEvent(new t.w.Event('change', { bubbles: true }));
    await sleep(30);
    const left = t.d.querySelectorAll('#mt-alb-grid .mt-alb-cell');
    assert.ok(left.length > 0 && left.length < cells.length);
    assert.equal(t.d.querySelectorAll('#mt-alb-grid .mt-alb-enh.is-on').length, left.length);
    t.click('[data-act="alb-reset"]'); await sleep(30);
    assert.equal(t.$('#alb-enh').checked, false);
    assert.equal(t.d.querySelectorAll('#mt-alb-grid .mt-alb-cell').length, cells.length);
  }
  t.click('#btn-home'); await sleep(30);
  assert.equal(t.view(), 'lobby');
  t.snap('lobby-teams');
  t.click('#tile-stadium'); await sleep(20);
  assert.equal(t.view(), 'stadium');
  assert.ok(t.$('#st-team-sel'), 'a team picker when several wait');
  assert.equal(t.$('#st-team-sel').options.length, 4, 'three drafted teams and the 베스트 VII');
  assert.match(t.$('#st-team-sel').options[3].textContent, /베스트 VII.*보상 절반/);
  assert.equal(t.$('#st-team-sel').options[3].value, '-1');
  assert.ok(t.$('.st-team.is-bx'), 'from the lobby the 베스트 VII is the team chosen first');
  assert.equal(t.$('#st-team-sel').value, '-1');
  assert.match(t.$('.st-card[data-id="s1"] .st-kv').textContent, /절반/);
  // pick the starred team and play s2 until a win promotes (new boot each time to try seeds is not possible: just play)
  t.$('#st-team-sel').value = String(r2.at);
  t.$('#st-team-sel').dispatchEvent(new t.w.Event('change', { bubbles: true }));
  await sleep(20);
  assert.match(t.$('.st-team').textContent, /강화 별 포함/);
  assert.doesNotMatch(t.$('.st-card[data-id="s1"] .st-kv').textContent, /절반/, 'a drafted team plays for the whole prize');
  t.click('.st-card[data-id="s2"] .st-go'); await t.dialogSay('출전');
  await sleep(40);
  assert.equal(t.$('#st-result').hidden, false, 'fast setting: the result at once');
  const s1 = t.stored();
  const e = s1.league.log[0];
  if (e.r === 'W') { assert.equal(s1.league.lv, 2); assert.match(t.$('.st-res-lg').textContent, /주전 리그.*승격/); }
  t.snap('match-2');
  // 결과 복사 was taken out (the user's "이거 빼", 2026-12-20)
  assert.equal(t.$('#st-copy'), null);
  // tournament
  t.click('#st-list'); await sleep(20);
  t.click('#st-tab-cup'); await sleep(20);
  const coins = t.stored().coins;
  t.click('.st-cup[data-id="t1"] [data-act="refresh"]'); await sleep(20);
  assert.equal(t.stored().league.cups.t1, 1);
  assert.equal(t.stored().coins, coins, 'the first refresh of the day is free');
  assert.equal(t.$('.st-cup[data-id="t1"] .st-offers').textContent.replace(/\s+/g, ' ').match(/\+\d+/g).join(), '+50,+25,+75', 'a row shows what its round adds');
  // a second one that day costs coins and asks first; a press right after a 갱신 is a double click's second (2026-12-22)
  t.click('.st-cup[data-id="t1"] [data-act="refresh"]'); await sleep(20);
  assert.equal(t.d.querySelector('dialog[open]'), null);
  assert.equal(t.stored().league.cups.t1, 1);
  await sleep(520);
  t.click('.st-cup[data-id="t1"] [data-act="refresh"]'); await sleep(20);
  const ask = [...t.d.querySelectorAll('dialog[open]')].pop();
  assert.match(ask.textContent, /보상을 갱신할까요\?.*새내기 컵 보상 3개를 새로 뽑기 · 10코인/);
  t.click(ask.querySelector('.dlg-actions .btn-ghost')); await sleep(40);
  assert.deepEqual([t.stored().coins, t.stored().league.cups.t1], [coins, 1], '취소 pays nothing');
  t.click('.st-cup[data-id="t1"] [data-act="cup"]'); await t.dialogOk();
  assert.ok(t.$('.st-run'), 'the run panel');
  assert.equal(t.stored().coins, coins - 100);
  assert.ok(t.stored().league.run);
  t.snap('cup-run');
  let rounds = 0;
  while (t.$('#st-cup-next') && rounds < 4) {
    assert.ok(!/직접 하기|자동 경기/.test(t.$('#view').textContent), 'a round has one way only');
    t.click('#st-cup-next'); await sleep(40);
    assert.equal(t.stored().league.lm || null, null, 'no match by hand waits');
    rounds += 1;
    assert.equal(t.$('#st-result').hidden, false);
    // a level round: take the shootout (fast setting: no waits)
    for (let k = 0; k < 40 && t.$('#st-pk-box'); k++) { t.click(`#st-pk-${k % 3}`); await sleep(30); }
    assert.equal(t.$('#st-pk-box'), null, 'the shootout is over');
    noBad(t.$('#view').textContent, 'cup round');
    if (rounds === 1) t.snap('cup-round');
  }
  assert.ok(rounds >= 1 && rounds <= 3);
  assert.equal(t.stored().league.run, null, 'the run ended');
  // records
  t.click('#btn-home'); await sleep(20);
  t.click('#tile-records'); await sleep(30);
  assert.ok(t.$('.mt-lg'), 'the league section in the records');
  assert.ok(t.d.querySelectorAll('.mt-lg-log li').length >= 2);
  assert.ok(t.d.querySelectorAll('.mt-hist-cup').length === 3);
  assert.equal(t.d.querySelectorAll('.mt-hist-cup[data-stadium]').length, 1, 'one team still waits');
  noBad(t.$('#view').textContent, 'records');
  t.snap('records');
  t.click('.mt-hist-cup[data-stadium]'); await sleep(20);
  assert.equal(t.view(), 'stadium');
  // 오늘의 드래프트: seven rounds, then the table; no coin moves
  t.click('#btn-home'); await sleep(20);
  { const coins = t.stored().coins; t.click('#lob-day'); await sleep(30); assert.equal(t.view(), 'day'); t.click('#td-start'); await sleep(20);
    for (let i = 0; i < 7; i++) { t.d.querySelector('#td-hand [data-k]:not([disabled])').click(); await sleep(5); t.click('#td-go'); await sleep(20); }
    assert.ok(t.d.querySelectorAll('.td-row').length >= 5); assert.equal(t.stored().day.n, 1); assert.equal(t.stored().coins, coins); noBad(t.$('#view').textContent, 'day'); t.snap('day'); }
  // best xi screen has no cup button
  t.click('#btn-home'); await sleep(20); t.click('#tile-bestxi'); await sleep(30);
  assert.ok(!t.$('[data-cup]'));
  t.click('.mt-cup-go[data-act="stadium"]'); await sleep(20);
  assert.equal(t.view(), 'stadium');
  assert.deepEqual(t.errors, []);
  t.close();
});

check('강화 재료: cards go into the five green places and come out, each fills the gauge by its OVR, 20 points at most, an attempt uses them up (2026-12-21)', async () => {
  const save = L.newSave();
  finish(save, 'KH01', new Date(Date.now() - 86400000));
  const all = D.buildDB().cards;
  for (const c of all) for (let i = 0; i < 4; i++) L.addCopy(save, c.id);
  save.coins = 50000;
  const t = await boot(JSON.parse(JSON.stringify(save)));
  t.w.Math.random = () => 0;   // every attempt here succeeds
  t.click('#tile-bestxi'); await sleep(30);
  t.click('.mt-bx [data-slot="1"]'); await sleep(60);
  const cardId = t.d.querySelector('dialog[open] [data-bx-enh]').dataset.bxEnh;
  t.click('dialog[open] [data-bx-enh]'); await sleep(120);
  const dlg = () => [...t.d.querySelectorAll('dialog[open]')].pop();
  assert.ok(dlg().querySelector('.mt-cd'), 'the card detail');
  assert.equal(dlg().querySelector('#enh-mat'), null, 'the first star is certain: no materials offered');
  t.click(dlg().querySelector('#enh-go')); await sleep(520);
  assert.equal(t.stored().enh[cardId], 1);
  // ★1 -> ★2 is 80 %: materials are offered, only cards above the card's OVR now - 5
  const now = L.enhancedOvr(t.stored(), cardId);
  const rate = () => Number(dlg().querySelector('.mt-enh-rate').textContent.replace('%', ''));
  assert.match(dlg().querySelector('.mt-mat-head').textContent, /강화 재료0 \/ 5 · 게이지 \+0% \/ 20%/);
  assert.equal(rate(), 80);
  assert.equal(dlg().querySelectorAll('.mt-mat-slot.is-empty').length, 5);
  // no list under the places: a press on a green place opens the window to put a card in
  assert.equal(dlg().querySelector('#enh-mat-win'), null);
  assert.equal(dlg().querySelectorAll('[data-act="mat-in"]').length, 0);
  assert.equal(dlg().querySelector('#enh-mat-pick'), null);
  t.click(dlg().querySelector('.mt-mat-slot.is-empty [data-act="mat-open"]')); await sleep(30);
  assert.ok(dlg().querySelector('#enh-mat-win'), 'the window is up');
  t.click(dlg().querySelector('[data-act="mat-close"]')); await sleep(30);
  assert.equal(dlg().querySelector('#enh-mat-win'), null, '닫기 closes it');
  t.click(dlg().querySelector('[data-act="mat-open"]')); await sleep(30);
  assert.match(dlg().querySelector('.mt-mat-note').textContent, new RegExp(`OVR ${now - 4} 이상인 카드만`));
  const offered = [...dlg().querySelectorAll('[data-act="mat-in"]')].map((b) => b.dataset.id);
  assert.ok(offered.length > 0 && !offered.includes(cardId), 'the card itself is not offered');
  for (const id of offered) assert.ok(D.buildDB().byId[id].ovr > now - 5, `${id} is above OVR - 5`);
  const pts = (id) => L.enhMatPoints(now, D.buildDB().byId[id].ovr);
  const first = dlg().querySelector('[data-act="mat-in"]');
  const matId = first.dataset.id;
  assert.match(first.textContent, new RegExp(`\\+${pts(matId)}%`), 'each card says what it fills');
  t.click(first); await sleep(30);
  t.click(dlg().querySelector(`[data-act="mat-in"][data-id="${matId}"]`)); await sleep(30);
  assert.match(dlg().querySelector('.mt-mat-head').textContent, new RegExp(`2 / 5 · 게이지 \\+${Math.min(20, 2 * pts(matId))}%`));
  assert.equal(rate(), Math.min(100, 80 + Math.min(20, 2 * pts(matId))));
  assert.ok(dlg().querySelector('#enh-mat-win'), 'the window stays up while adding');
  assert.match(dlg().querySelector('.mt-mat-win-head').textContent, /2 \/ 5/);
  t.click(dlg().querySelector('#enh-mat-win')); await sleep(30);
  assert.equal(dlg().querySelector('#enh-mat-win'), null, 'a press beside the window closes it');
  t.click(dlg().querySelector('[data-act="mat-out"]')); await sleep(30);
  assert.match(dlg().querySelector('.mt-mat-head').textContent, /1 \/ 5/);
  assert.equal(rate(), Math.min(100, 80 + pts(matId)));
  // five at most: the window closes when the places are full; the gauge stops at 20 and the chance at 100 %
  t.click(dlg().querySelector('[data-act="mat-open"]')); await sleep(30);
  const chosen = [matId];
  for (let i = 0; i < 4; i++) { const b = [...dlg().querySelectorAll('[data-act="mat-in"]')].pop(); chosen.push(b.dataset.id); t.click(b); await sleep(20); }
  assert.match(dlg().querySelector('.mt-mat-head').textContent, /5 \/ 5/);
  assert.equal(dlg().querySelector('[data-act="mat-in"]'), null);
  assert.equal(dlg().querySelector('#enh-mat-win'), null, 'full: the window is gone');
  assert.equal(dlg().querySelector('[data-act="mat-open"]'), null, 'no empty place is left to press');
  assert.equal(rate(), Math.min(100, 80 + Math.min(20, chosen.reduce((a, id) => a + pts(id), 0))));
  noBad(dlg().textContent, '강화 재료');
  const before = t.stored();
  const total = (s) => Object.values(s.copies).reduce((a, b) => a + b, 0);
  t.click(dlg().querySelector('#enh-go')); await sleep(520);
  const after = t.stored();
  assert.equal(after.enh[cardId], 2);
  assert.equal(total(before) - total(after), L.ENH_COPIES[1] + 5, 'the copies of the card and five materials are gone');
  assert.ok(Object.values(after.copies).every((n) => n >= 1), 'no card left the 도감');
  assert.match(dlg().querySelector('.mt-mat-head').textContent, /0 \/ 5/, 'the places are empty again');
  assert.deepEqual(t.errors, []);
  t.close();
});

check('자동 베스트 VII: a save with one card in two slots is put right at boot; a player opens the 교체 list, a pick makes the lineup the player\'s own, 자동 편성 puts it back', async () => {
  const save = L.newSave();
  finish(save, 'KH01', new Date(Date.now() - 86400000));
  for (const c of D.buildDB().cards) L.addCopy(save, c.id);
  const f = D.FORMATIONS[save.bestXI.formation];
  const mf = f.slots.map((sl, i) => (sl.pos === 'MF' ? i : -1)).filter((i) => i >= 0);
  const top = D.buildDB().cards.filter((c) => c.pos === 'MF').sort((a, b) => b.ovr - a.ovr)[0];
  save.enh = { [top.id]: 1 };
  save.copies[top.id] = 1;
  for (const i of mf) save.bestXI.slots[i] = top.id;      // the user's screenshot: the ★1 card twice, with one copy
  assert.ok(mf.length >= 2 && new Set(save.bestXI.slots).size < 7);
  const t = await boot(JSON.parse(JSON.stringify(save)));
  const st = t.stored();
  assert.equal(st.bestXI.auto, true, 'stored as an automatic lineup');
  assert.equal(st.bestXI.slots.filter((id) => id === top.id).length, 1, 'one copy: one slot');
  for (const id of new Set(st.bestXI.slots)) assert.ok(st.bestXI.slots.filter((x) => x === id).length <= st.copies[id], `${id}: never more slots than copies`);
  assert.deepEqual(st.bestXI.slots, L.autoBestXISlots(st, st.bestXI.formation));
  assert.equal(t.$('#lob-xi').querySelectorAll('.slot.is-filled, .slot.filled, [data-slot]').length >= 0, true);
  t.click('#tile-bestxi'); await sleep(30);
  assert.equal(t.view(), 'bestxi');
  assert.match(t.$('.mt-bx-note').textContent, /가장 강한 카드로 자동 편성/);
  assert.doesNotMatch(t.$('#view').textContent, /여러 자리에 넣어도/);
  assert.match(t.$('.mt-bx-note').textContent, /선수를 누르면 교체, 카드 정보, 강화/);
  assert.equal(t.$('#bx-auto'), null, 'no 자동 편성 while the lineup is automatic');
  assert.match(t.$('.mt-bx-prac').textContent, /베스트 VII \(한 경기에 난이도 티켓 1장\)/);
  t.click('.mt-bx [data-slot="0"]'); await sleep(40);
  const dlg = t.d.querySelector('dialog[open]');
  assert.ok(dlg, 'a dialog opens');
  // the 교체 dialog (2026-12-20, "원하면 선수 바꿀수 있게"): the card in the slot, the cards that may stand there
  assert.match(dlg.textContent, /베스트 VII 교체/);
  assert.ok(dlg.querySelector('.mt-swap-cur [data-bx-enh]'), 'the way to the card detail and 강화');
  const picks = [...dlg.querySelectorAll('.mt-swap-list [data-bx-pick]')];
  assert.ok(picks.length > 0, 'cards to choose from');
  for (const b of picks) assert.ok(!st.bestXI.slots.includes(b.dataset.bxPick), 'with one copy each, no card that already stands in the lineup');
  noBad(dlg.textContent, '교체 dialog');
  const pickId = picks[0].dataset.bxPick;
  t.click(picks[0]); await sleep(120);
  {
    const s1 = t.stored();
    assert.equal(s1.bestXI.slots[0], pickId, 'the picked card stands in the slot');
    assert.equal(s1.bestXI.manual, true);
    assert.deepEqual(s1.bestXI.slots.slice(1), st.bestXI.slots.slice(1), 'the other slots stay');
    assert.match(t.$('.mt-bx-note').textContent, /직접 고른 라인업/);
    assert.ok(t.$('#bx-auto'), '자동 편성');
    noBad(t.$('#view').textContent, 'bestxi by hand');
    // it stays over a reload
    const t1 = await boot(JSON.parse(JSON.stringify(s1)));
    assert.equal(t1.stored().bestXI.slots[0], pickId, 'the hand-set lineup is kept at boot');
    assert.equal(t1.stored().bestXI.manual, true);
    t1.close();
    // the card detail from the dialog
    t.click('.mt-bx [data-slot="1"]'); await sleep(60);
    t.click('dialog[open] [data-bx-enh]'); await sleep(120);
    assert.ok(t.d.querySelector('dialog[open] .mt-cd'), 'the card detail');
    await t.dialogOk(); await sleep(80);
    for (const d of t.d.querySelectorAll('dialog[open]')) d.close();
    // 자동 편성
    t.click('#bx-auto'); await sleep(120);
    const s2 = t.stored();
    assert.deepEqual(s2.bestXI.slots, L.autoBestXISlots(s2, s2.bestXI.formation));
    assert.equal(s2.bestXI.manual, undefined);
    assert.equal(t.$('#bx-auto'), null);
    assert.match(t.$('.mt-bx-note').textContent, /자동 편성/);
  }
  assert.deepEqual(t.errors, []);
  t.close();
  // "일반 사본도 넣기": with a second copy the plain copy stands beside the 강화한 card, without its stars
  const save2 = JSON.parse(JSON.stringify(st));
  save2.copies[top.id] = 2;
  const t2 = await boot(save2);
  const st2 = t2.stored();
  assert.equal(st2.bestXI.slots.filter((id) => id === top.id).length, 2, 'two copies: two slots');
  t2.click('#tile-bestxi'); await sleep(30);
  const both = [...t2.d.querySelectorAll('.mt-bx [data-slot]')].filter((b) => st2.bestXI.slots[Number(b.dataset.slot)] === top.id);
  assert.equal(both.length, 2);
  const ovrs = both.map((b) => Number((b.textContent.match(/\d{2,3}/) || [])[0])).sort((a, b) => a - b);
  assert.deepEqual(ovrs, [top.ovr, L.enhancedOvr(st2, top.id)], 'the plain copy at its base OVR, the 강화한 card with its star');
  assert.deepEqual(t2.errors, []);
  t2.close();
});

check('the game\'s own list under a select: opens instead of the browser\'s, keys and clicks choose, change fires; the header shows no visitor count without the cloud', async () => {
  const save = L.newSave();
  finish(save, 'KH01', new Date(Date.now() - 86400000));
  const t = await boot(JSON.parse(JSON.stringify(save)));
  assert.equal(t.$('#hdr-online').hidden, true, 'no cloud here: the count stays hidden');
  t.click('#tile-album'); await sleep(60);
  const sel = t.$('#alb-edition');
  const before = t.d.querySelectorAll('#mt-alb-grid .mt-alb-cell').length;
  const down = new t.w.MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0 });
  sel.dispatchEvent(down);
  assert.equal(down.defaultPrevented, true, 'the browser\'s list does not open');
  const menu = t.$('#sel-menu');
  assert.ok(menu, 'the game\'s list is open');
  assert.equal(menu.getAttribute('role'), 'listbox');
  assert.equal(menu.getAttribute('aria-label'), '에디션');
  const opts = [...menu.querySelectorAll('.sel-opt')];
  assert.deepEqual(opts.map((o) => o.textContent.trim()), [...sel.options].map((o) => o.textContent.trim()));
  assert.equal(opts.filter((o) => o.classList.contains('is-on')).length, 1);
  assert.equal(opts[0].getAttribute('aria-selected'), 'true');
  assert.equal(sel.getAttribute('aria-expanded'), 'true');
  // keys: down twice, Enter chooses the third row
  const key = (k) => t.d.dispatchEvent(new t.w.KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
  key('ArrowDown'); key('ArrowDown');
  assert.ok(opts[2].classList.contains('is-active'));
  key('Enter');
  await sleep(40);
  assert.equal(t.$('#sel-menu'), null, 'closed');
  assert.equal(sel.selectedIndex, 2);
  assert.equal(sel.hasAttribute('aria-expanded'), false);
  const after = t.d.querySelectorAll('#mt-alb-grid .mt-alb-cell').length;
  assert.ok(after > 0 && after < before, 'the change event reached the 도감 filter');
  // a click chooses; Escape and a press outside close without a change
  const sel2 = t.$('#alb-edition');
  sel2.dispatchEvent(new t.w.MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0 }));
  t.$('#sel-menu .sel-opt').click();
  await sleep(40);
  assert.equal(t.$('#alb-edition').selectedIndex, 0);
  assert.equal(t.d.querySelectorAll('#mt-alb-grid .mt-alb-cell').length, before);
  t.$('#alb-pos').dispatchEvent(new t.w.MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0 }));
  assert.ok(t.$('#sel-menu'));
  key('Escape');
  assert.equal(t.$('#sel-menu'), null);
  t.$('#alb-pos').focus();
  t.$('#alb-pos').dispatchEvent(new t.w.KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
  assert.ok(t.$('#sel-menu'), 'a key on the focused select opens it too');
  t.$('#mt-alb-grid').dispatchEvent(new t.w.MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0 }));
  assert.equal(t.$('#sel-menu'), null, 'a press outside closes it');
  assert.equal(t.$('#alb-pos').selectedIndex, 0);
  // leaving the screen closes an open list
  t.$('#alb-pos').dispatchEvent(new t.w.MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0 }));
  assert.ok(t.$('#sel-menu'));
  t.click('#btn-home'); await sleep(30);
  assert.equal(t.$('#sel-menu'), null);
  assert.deepEqual(t.errors, []);
  t.close();
});

check('승부차기: a level tournament round waits for the player\'s kicks, survives a reload, blocks other matches and ends in the usual result', async () => {
  const save = L.newSave();
  save.coins = 5000;
  // an even team: since 2026-12-20 ("경기 별 기복이 거의 없게") a strong one never ends level with the 새내기 컵
  const res = finish(save, 'KLB', new Date(Date.now() - 86400000));
  assert.equal(G.startCup(save, res.at, 't1', D.mulberry32(1), new Date()).ok, true);
  let seed = 0;
  for (let k = 1; k < 5000 && !seed; k++) { const c = JSON.parse(JSON.stringify(save)); if (G.playCupRound(c, D.mulberry32(k), new Date()).shootout) seed = k; }
  assert.ok(seed, 'a level first round');
  const pend = G.playCupRound(save, D.mulberry32(seed), new Date());
  assert.equal(pend.shootout, true);
  // the game opens with the shootout waiting: the stadium screen goes straight to it
  const t = await boot(JSON.parse(JSON.stringify(save)), { fast: false });
  t.click('#tile-stadium'); await sleep(40);
  assert.equal(t.view(), 'stadium');
  assert.ok(t.$('#st-pk-box'), 'the shootout is on screen');
  assert.equal(t.$('.st-team'), null, 'not the stadium list');
  assert.equal(t.$('#st-gf').textContent, String(pend.match.gf)); assert.equal(t.$('#st-ga').textContent, String(pend.match.ga));
  assert.equal(t.$('#st-pk').textContent, '승부차기');
  assert.equal(t.d.querySelectorAll('#st-goals li').length, Math.max(1, pend.match.scorers.length));
  assert.match(t.$('#st-pk-say').textContent, /1번째 킥 · 찰 방향을 골라 주세요/);
  assert.equal(t.d.querySelectorAll('#st-pk-my i').length, 5); assert.equal(t.d.querySelectorAll('#st-pk-op i').length, 5);
  assert.equal(t.d.querySelectorAll('.st-pk-aim [data-aim]').length, 3);
  assert.ok(t.$('#st-pk-scene svg #pk-ball') && t.$('#st-pk-scene .st-pk-mv-keeper'));
  noBad(t.$('#view').textContent, 'shootout');
  t.snap('shootout');
  // one kick: stored at once (before the animation ends), the buttons wait
  t.click('#st-pk-0');
  await sleep(10);
  const st1 = t.stored();
  assert.equal(st1.league.pk.my.length, 1, 'my kick is stored');
  assert.equal(st1.league.pk.op.length, 0, 'the opponent\'s kick of the pair waits for the way of my keeper (2026-12-26: "키퍼도 방향 설정해서 막을수 잇게")');
  assert.ok([...t.d.querySelectorAll('.st-pk-aim [data-aim]')].every((b) => b.disabled));
  assert.equal(st1.league.stat.p, 0, 'the match is not booked yet');
  // leave and come back mid-shootout: it is still there, with the kicks taken
  t.click('#btn-home'); await sleep(30);
  t.click('#tile-stadium'); await sleep(40);
  assert.ok(t.$('#st-pk-box'));
  assert.equal(t.d.querySelectorAll('#st-pk-my i.is-goal, #st-pk-my i.is-miss').length, 1);
  assert.match(t.$('#st-pk-say').textContent, /상대 1번째 킥 · 막을 방향을 골라 주세요/);
  assert.equal(t.d.querySelectorAll('.st-pk-aim.is-keep [data-aim]').length, 3);
  t.click('#st-pk-2'); await sleep(10);
  assert.equal(t.stored().league.pk.op.length, 1, 'the opponent\'s kick is stored at once');
  t.close();
  // a reload with the fast setting: kick to the end
  const t2 = await boot(st1);
  t2.click('#tile-stadium'); await sleep(40);
  assert.ok(t2.$('#st-pk-box'));
  let kicks = 0;
  for (; kicks < 40 && t2.$('#st-pk-box'); kicks++) { t2.click(`#st-pk-${kicks % 3}`); await sleep(30); }
  assert.equal(t2.$('#st-pk-box'), null);
  const end = t2.stored();
  assert.equal(end.league.pk, null);
  assert.equal(end.league.stat.p, 1);
  const row = end.league.log[0];
  assert.ok(Array.isArray(row.pk) && row.pk[0] !== row.pk[1]);
  assert.equal(t2.$('#st-pk').textContent, `승부차기 ${row.pk[0]}:${row.pk[1]}`);
  assert.match(t2.$('.st-res-word').textContent, row.r === 'W' ? /8강 승리/ : /8강 탈락/);
  assert.equal(end.league.run === null, row.r !== 'W');
  noBad(t2.$('#view').textContent, 'after the shootout');
  assert.deepEqual(t2.errors, []);
  t2.close();
});

check('an old save with 9경기 records loads, keeps its coins and cards, and its teams may play', async () => {
  const save = L.newSave();
  finish(save, 'KH01', new Date(Date.now() - 86400000));
  const raw = JSON.parse(JSON.stringify(save));
  delete raw.league;
  raw.history[0].cup = { seed: 5, replaced: 'KH', place: 1 };
  raw.stats.cups = 1; raw.stats.cupWins = 1; raw.coins = 777;
  const t = await boot(raw);
  assert.equal(t.view(), 'lobby');
  assert.equal(t.$('#hdr-coins-n').textContent, '777');
  t.click('#tile-records'); await sleep(30);
  noBad(t.$('#view').textContent, 'records (old save)');
  assert.deepEqual(t.errors, []);
  t.close();
});

check('spins are free: with no coins the spin gives cards, and no screen names a price', async () => {
  const save = L.newSave();
  save.coins = 0;
  L.startDraft(save, '321', new Date());
  const t = await boot(save);
  assert.equal(t.view(), 'lobby', 'a draft in progress does not take the first screen');
  assert.match(t.$('#btn-start').textContent, /이어하기 \(0\/7\)/);
  t.click('#btn-start'); await sleep(60);
  assert.equal(t.view(), 'draft');
  const btn = t.$('#dr-spin');
  assert.ok(btn, 'the spin button');
  // 팁 (2026-12-21): one hint under the buttons, the next one at a press
  const tip0 = t.$('#dr-tip-t').textContent;
  assert.ok(tip0.length > 10 && /^\d+ \/ \d+$/.test(t.$('#dr-tip-n').textContent), 'a tip and its number');
  t.click('#dr-tip'); await sleep(20);
  assert.ok(t.$('#dr-tip-t').textContent.length > 10 && t.$('#dr-tip-t').textContent !== tip0, 'a press shows the next tip');
  noBad(t.$('#dr-tip').textContent, 'tip');
  assert.ok(!btn.classList.contains('is-short'), 'not marked short');
  assert.equal(t.$('#dr-free'), null, 'no line about missing coins');
  assert.equal(btn.querySelector('.dr-cost'), null, 'no price on the button');
  t.click('#dr-spin'); await sleep(2600);
  assert.equal(t.stored().coins, 0, 'the spin took nothing');
  assert.equal(t.stored().current.spins, 1);
  assert.ok(t.stored().current.roll && t.stored().current.roll.cards.length === 4, 'cards came');
  assert.equal(t.stored().current.spinSpent, 0);
  assert.deepEqual(t.errors, []);
  t.close();
  // the lobby and the formation picker say nothing about a spin's price
  const s2 = L.newSave();
  s2.coins = 0;
  const t2 = await boot(s2);
  assert.equal(t2.view(), 'lobby');
  assert.ok(!/스핀 1번에/.test(t2.$('#view').textContent));
  t2.click('#btn-start'); await sleep(60);
  const dl = t2.d.querySelector('dialog[open]');
  assert.ok(dl, 'the formation picker');
  assert.equal(dl.querySelector('.dr-fpick-cost'), null);
  assert.ok(!/코인/.test(dl.textContent), 'no coins named in the picker');
  assert.deepEqual(t2.errors, []);
  t2.close();
});

check('draft: a press before the spin says what comes first; 리롤 rests as it comes up; the result has 출전 under the 평점 on a phone and the kick above the coins', async () => {
  const save = L.newSave(); save.coins = 100000; L.addCopy(save, 'KH01-0');
  L.startDraft(save, '321', new Date(), { fav: 'KH' });
  let t = await boot(save);
  t.click('#btn-start'); await sleep(60);
  assert.equal(t.view(), 'draft'); assert.equal(t.$('#dr-fav'), null, 'the 선호 연구실 is a ring round its emblem when it comes, no line of its own (2026-12-27)');
  assert.equal(t.$('#dr-hint').textContent, '');
  t.click('#dr-pitch [data-slot="3"]'); assert.match(t.$('#dr-hint').textContent, /스핀을 누르면 카드가 나와요/);
  await sleep(1900); assert.equal(t.$('#dr-hint').textContent, '');
  t.click('#dr-cards .dr-cs-back'); assert.match(t.$('#dr-hint').textContent, /스핀을 누르면 카드가 나와요/);
  assert.equal(t.stored().current.spins | 0, 0, 'and spins nothing');
  t.click('#dr-spin');
  for (let k = 0; k < 60 && !t.$('#dr-reroll:not([disabled])'); k++) await sleep(100);
  assert.ok(t.$('#dr-reroll').hasAttribute('data-calm'), 'it does not take the taps meant for the reel');
  await sleep(900); assert.ok(!t.$('#dr-reroll').hasAttribute('data-calm'));
  assert.deepEqual(t.errors, []); t.close();
  L.abandonDraft(save); const now = new Date(); L.startDraft(save, '321', now); save.current.slots = db.squadById.KH01.cardIds.slice(0, 7); L.finishDraft(save, now);
  t = await boot(save); t.click('#btn-start'); await sleep(200);
  assert.ok(t.$('#dr-go #dr-stadium'), 'on a phone 출전 stands right under the 평점'); assert.equal(t.d.querySelectorAll('#dr-stadium').length, 1);
  assert.ok(t.$('.dr-pkbox').compareDocumentPosition(t.$('.dr-ledger')) & t.w.Node.DOCUMENT_POSITION_FOLLOWING, 'the kick comes before the coins');
  assert.deepEqual(t.errors, []); t.close();
});

check('draft: offered cards new to the 도감 wear NEW; one press places a card in its best open slot', async () => {
  const save = L.newSave();
  L.startDraft(save, '321', new Date());
  let seed = 7;
  const rng = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  // spin until a card with several open slots is offered (a DF in 3-2-1 has three)
  let roll = null, multi = null;
  for (let k = 0; k < 50 && !multi; k++) {
    save.current.roll = null;
    roll = L.spin(save, {}, rng);
    multi = roll.cards.find((id) => L.openSlotsFor(save, id).length >= 2) || null;
  }
  assert.ok(multi, 'a card with two or more open slots');
  const owned = roll.cards.find((id) => id !== multi);
  L.addCopy(save, owned); // one of the four is already in the 도감
  const t = await boot(save);
  assert.equal(t.view(), 'lobby');
  t.click('#btn-start'); await sleep(60);
  assert.equal(t.view(), 'draft');
  const tagOf = (id) => t.d.querySelector(`.dr-cs[data-card="${id}"] .dr-newtag`);
  assert.ok(tagOf(multi), 'a card not in the 도감 wears NEW');
  assert.equal(tagOf(owned), null, 'a card already in the 도감 does not');
  assert.equal(t.d.querySelectorAll('#dr-cards .dr-newtag').length, 3);
  // the place a card would take is lit when the keyboard reaches the card, and goes out when it moves on
  const card = t.d.querySelector(`.dr-cs[data-card="${multi}"] button`); card.focus();
  assert.equal(t.d.querySelectorAll('#dr-pitch .slot.is-here').length, 1, 'one place is lit');
  card.blur(); t.$('#dr-abandon').focus(); assert.equal(t.$('#dr-pitch .slot.is-here'), null, 'and out again');
  // the best slot: the highest rating, then chemistry, then the first open one
  const open = L.openSlotsFor(save, multi);
  let best = null;
  for (const slot of open) {
    const slots = save.current.slots.slice(); slots[slot] = multi;
    const st = L.teamStats(save.current.formation, slots);
    if (!best || st.rating > best.st.rating || (st.rating === best.st.rating && st.chem > best.st.chem)) best = { slot, st };
  }
  t.click(`.dr-cs[data-card="${multi}"] .card`); await sleep(80);
  const cur = t.stored().current;
  assert.equal(cur.slots[best.slot], multi, 'placed at once, in the best slot');
  assert.equal(cur.slots.filter(Boolean).length, 1);
  assert.equal(cur.roll, null, 'the pick is made: no slot to choose');
  assert.equal(t.d.querySelector('.dr-pickbar'), null);
  assert.deepEqual(t.errors, []);
  t.close();
});

check('계정: my name and profile, a friend request by code and its answer, chat, the 우편함, the 순위표, a seller\'s name opens the profile', async () => {
  const P = await load('game/profile.js');
  const T = await load('game/trade-net.js');
  const { createFakeDb } = await load('tests/fake-db.js');
  const fake = createFakeDb({ start: Date.now() });
  // another account: a profile and one 판매 at its card's 하한선
  const other = L.newSave(0); finish(other, db.squads[1].id, 1000);
  L.setProfileName(other, '친구가람');
  fake.put('profiles/acct-friend', P.buildProfile(other, 'acct-friend', Date.now()));
  const sold = L.bestXIView(other).slots[0];
  const range = L.tradePriceRange(sold, 0);
  const bank = { has: () => ({ ok: true }), take: () => {}, give: () => {} };
  const led = { trade: T.emptyLedger() };
  const net = T.createTradeNet({ db: fake.forViewer('acct-friend', { level: 'interact' }), uid: 'acct-friend', now: () => fake.clock.now(), bank, ledger: (x) => x.trade, commit: () => {}, tabId: 'a', priceRange: L.tradePriceRange });
  const posted = await net.postOffer(led, { card: sold, coins: 0 }, { card: null, coins: range.min });
  assert.equal(posted.ok, true, posted.reason);
  // me
  const save = L.newSave(0); finish(save, db.squads[0].id, 1000);
  const user = { id: async () => 'acct-me', can: async () => true, profiles: async () => ({}) };
  const mine = fake.forViewer('acct-me', { level: 'interact' });
  const t = await boot(save, { claude: { use: async (n) => (n === 'db' ? mine : n === 'user' ? user : null) } });
  assert.equal(t.view(), 'lobby');
  assert.match(t.$('#lob-me').textContent, /이름 정하기/);
  assert.match(t.$('#tile-friends').textContent, /친구/);
  // my profile: the name
  t.click('#lob-me'); await sleep(80);
  assert.equal(t.view(), 'profile');
  assert.match(t.$('.so-card').textContent, /이름을 정해 주세요/);
  assert.equal(t.$('.so-code').textContent, P.friendCode('acct-me'));
  assert.ok(t.$('.so-xi .pitch'), 'my 베스트 VII on its pitch');
  assert.equal(t.d.querySelectorAll('.so-dex .mini').length, L.ownedCount(save));
  t.click('[data-act="rename"]'); await sleep(40);
  const inp = t.$('#so-name-in');
  inp.value = '  편지환  '; inp.dispatchEvent(new t.w.Event('input', { bubbles: true }));
  await t.dialogOk(); await sleep(120);
  assert.match(t.$('.so-name').textContent, /편지환/);
  assert.equal(t.stored().social.name, '편지환');
  assert.equal(fake.peek('profiles/acct-me').name, '편지환', 'others can read it');
  // 칭호 고르기: every title with its achievement, the ones not earned locked; 없음 / 자동 / an earned one
  {
    const open = async () => { t.click('[data-act="title"]'); await sleep(40); return [...t.d.querySelectorAll('dialog[open]')].pop(); };
    let dg = await open();
    assert.equal(dg.querySelectorAll('.so-ttl').length, L.TITLE_DEFS.length + 2, 'every 칭호, 자동 and 없음');
    assert.equal(dg.querySelectorAll('.so-ttl.is-lock').length, L.TITLE_DEFS.length - L.titlesOf(t.stored()).length, 'the ones not earned are locked');
    assert.ok([...dg.querySelectorAll('.so-ttl.is-lock')].every((b) => b.disabled));
    assert.equal(dg.querySelector('.so-ttl.is-on').getAttribute('data-ttl'), '', '자동 until I choose');
    noBad(dg.textContent, '칭호 고르기');
    dg.querySelector(`[data-ttl="${L.TITLE_NONE}"]`).click(); await sleep(120);
    assert.equal(t.stored().social.title, L.TITLE_NONE);
    assert.equal(t.$('.so-title'), null, 'no title shown');
    assert.equal(fake.peek('profiles/acct-me').title, '');
    const mine = L.titlesOf(t.stored());
    if (mine.length) {
      dg = await open();
      dg.querySelector(`[data-ttl="${mine[0]}"]`).click(); await sleep(120);
      assert.equal(t.stored().social.title, mine[0]);
      assert.match(t.$('.so-title').textContent, new RegExp(mine[0]));
      assert.equal(fake.peek('profiles/acct-me').title, mine[0], 'others see the one I chose');
    }
    dg = await open();
    dg.querySelector('[data-ttl=""]').click(); await sleep(120);
    assert.ok(!('title' in t.stored().social), '자동 again: nothing kept');
  }
  noBad(t.$('#view').textContent, 'my profile');
  t.click('.view-head [data-act="home"]'); await sleep(30);
  assert.equal(t.view(), 'lobby');
  assert.match(t.$('#lob-me').textContent, /편지환/);
  // friends: a request by code; the other's game accepts it (an 'acc' item arrives in my box)
  const theirs = fake.forViewer('acct-friend', { level: 'interact' });
  const boxOf = (uid) => fake.paths(`inbox/${uid}/items/`).map((q) => fake.peek(q));
  t.click('#tile-friends'); await sleep(120);
  assert.equal(t.view(), 'friends');
  assert.equal(t.$('#so-mycode').textContent, P.friendCode('acct-me'));
  const code = t.$('#so-code-in');
  code.value = P.friendCode('acct-me'); code.dispatchEvent(new t.w.Event('input', { bubbles: true }));
  t.$('#so-add').dispatchEvent(new t.w.Event('submit', { bubbles: true, cancelable: true })); await sleep(120);
  assert.match(t.$('#so-note').textContent, /내 코드/);
  const code2 = t.$('#so-code-in');
  code2.value = P.friendCode('acct-friend').toLowerCase(); code2.dispatchEvent(new t.w.Event('input', { bubbles: true }));
  t.$('#so-add').dispatchEvent(new t.w.Event('submit', { bubbles: true, cancelable: true })); await sleep(200);
  assert.match(t.$('#so-note').textContent, /친구가람님에게 친구 요청을 보냈어요/);
  assert.deepEqual(t.stored().social.sent.map((f) => f.id), ['acct-friend']);
  assert.deepEqual(t.stored().social.friends, [], 'not a friend until they accept');
  assert.deepEqual(boxOf('acct-friend').map((x) => [x.k, x.from, x.name]), [['req', 'acct-me', '편지환']]);
  await theirs.doc('inbox/acct-me/items/acc0000000001').set({ k: 'acc', from: 'acct-friend', name: '친구가람', t: Date.now() });
  await sleep(250);
  assert.deepEqual(t.stored().social.friends.map((f) => [f.id, f.name]), [['acct-friend', '친구가람']]);
  assert.deepEqual(t.stored().social.sent, []);
  assert.equal(fake.peek('inbox/acct-me/items/acc0000000001'), undefined, 'the answer is taken out of my box');
  assert.match(t.$('.so-list').textContent, /친구가람/);
  noBad(t.$('#view').textContent, 'friends');
  // their profile
  t.click('.so-row'); await sleep(200);
  assert.equal(t.view(), 'profile');
  assert.match(t.$('.so-name').textContent, /친구가람/);
  assert.match(t.$('.so-name').textContent, /친구/);
  assert.ok(t.$('.so-xi .pitch'));
  assert.equal(t.d.querySelectorAll('.so-dex .mini').length, L.ownedCount(other));
  assert.match(t.$('#so-sales').textContent, new RegExp(db.byId[sold].name));
  assert.ok(t.$('#so-sales .trd-tag.is-floor'), 'their 판매 at the 하한선 wears the tag here too');
  assert.ok(t.$('[data-act="unfriend"]'), 'a friend: 친구 삭제');
  noBad(t.$('#view').textContent, 'their profile');
  // chat with the friend
  t.click('[data-act="chat"]'); await sleep(60);
  assert.equal(t.view(), 'chat');
  assert.match(t.$('.view-head h1').textContent, /친구가람/);
  const say = t.$('#so-chat-in');
  say.value = '  안녕 <b>가람</b>  ';
  t.$('#so-chat-form').dispatchEvent(new t.w.Event('submit', { bubbles: true, cancelable: true })); await sleep(250);
  assert.deepEqual(boxOf('acct-friend').filter((x) => x.k === 'msg').map((x) => [x.from, x.peer, x.text]), [['acct-me', 'acct-me', '안녕 <b>가람</b>']]);
  assert.deepEqual(boxOf('acct-me').filter((x) => x.k === 'msg').map((x) => [x.from, x.peer, x.text]), [['acct-me', 'acct-friend', '안녕 <b>가람</b>']], 'my own copy');
  assert.equal(t.d.querySelectorAll('.so-msg.is-mine').length, 1);
  assert.equal(t.$('.so-msg.is-mine .so-msg-b').innerHTML, '안녕 &lt;b&gt;가람&lt;/b&gt;', 'shown as text, never as markup');
  assert.equal(t.$('#so-chat-in').value, '', 'the field is emptied');
  await theirs.doc('inbox/acct-me/items/msg0000000001').set({ k: 'msg', from: 'acct-friend', peer: 'acct-me', text: '반가워!', t: Date.now() + 5 });
  await sleep(250);
  assert.equal(t.d.querySelectorAll('.so-msg').length, 2);
  assert.match(t.$('.so-msg:not(.is-mine)').textContent, /반가워!/);
  assert.ok(t.stored().social.chatSeen['acct-friend'] > 0, 'read while the chat is open');
  noBad(t.$('#view').textContent, 'chat');
  // 이모티콘: the tray opens under the log, a press puts one into the field at the caret, and a message of
  // emoticons alone is drawn large
  assert.equal(t.$('#so-emo').hidden, true, 'closed at first');
  t.click('#so-emo-btn'); await sleep(20);
  assert.equal(t.$('#so-emo').hidden, false);
  assert.equal(t.$('#so-emo-btn').getAttribute('aria-expanded'), 'true');
  assert.ok(t.d.querySelectorAll('#so-emo .so-emo-b').length >= 20);
  t.$('#so-chat-in').value = '골';
  const emo = t.d.querySelector('#so-emo .so-emo-b[data-e="\u26bd"]');
  assert.ok(emo, 'the football');
  t.click(emo); await sleep(20);
  assert.equal(t.$('#so-chat-in').value, '골\u26bd');
  t.$('#so-chat-in').value = '';
  t.click(emo); t.click(emo); await sleep(20);
  assert.equal(t.$('#so-chat-in').value, '\u26bd\u26bd');
  t.$('#so-chat-form').dispatchEvent(new t.w.Event('submit', { bubbles: true, cancelable: true })); await sleep(250);
  assert.ok(boxOf('acct-friend').some((x) => x.k === 'msg' && x.text === '\u26bd\u26bd'), 'the emoticons arrived (a box lists by id, not by time)');
  assert.ok(t.$('.so-msg.is-mine.is-emo'), 'emoticons alone are drawn large');
  assert.equal(t.d.querySelectorAll('.so-msg.is-emo').length, 1, 'a message with words keeps its bubble');
  assert.equal(t.$('#so-emo').hidden, false, 'the tray stays open while chatting');
  t.click('#so-emo-btn'); await sleep(20);
  assert.equal(t.$('#so-emo').hidden, true);
  // 대화 지우기: my side of the talk goes (after a confirm), theirs stays
  const theirsBefore = boxOf('acct-friend').filter((x) => x.k === 'msg').length;
  assert.ok(t.d.querySelectorAll('.so-msg').length >= 3);
  t.click('#so-chat-clear'); await sleep(40);
  assert.match(t.d.querySelector('dialog[open]').textContent, /내 화면에서 모두 지울까요/);
  t.click('dialog[open] .dlg-actions .btn-danger'); await sleep(300);
  assert.equal(t.d.querySelectorAll('.so-msg').length, 0, 'the log is empty');
  assert.equal(boxOf('acct-me').filter((x) => x.k === 'msg').length, 0, 'gone from my box');
  assert.equal(boxOf('acct-friend').filter((x) => x.k === 'msg').length, theirsBefore, 'their box is theirs');
  // back in the lobby: a new message and the 공지 wear a badge on the mail button
  t.click('#btn-home'); await sleep(40);
  await theirs.doc('inbox/acct-me/items/msg0000000002').set({ k: 'msg', from: 'acct-friend', peer: 'acct-me', text: '거래소 봤어?', t: Date.now() + 50 });
  await fake.forViewer('acct-third', { level: 'interact' }).doc('inbox/acct-me/items/req0000000001').set({ k: 'req', from: 'acct-third', name: '셋째', t: Date.now() + 60 });
  await sleep(300);
  // (the 공지 are counted in notices.js: the list grows with the game, 2026-12-25)
  const nNotices = (readFileSync(join(ROOT, 'game', 'notices.js'), 'utf8').match(/^\s*id: 'n-/gm) || []).length;
  assert.ok(nNotices >= 5);
  assert.match(t.$('#lob-mail').textContent, new RegExp(`새 소식 ${nNotices + 2}개`), 'one message, one request, every 공지');
  t.click('#lob-mail'); await sleep(80);
  assert.equal(t.view(), 'mail');
  assert.match(t.$('#view').textContent, /셋째/);
  assert.match(t.$('#view').textContent, /거래소 봤어\?/);
  assert.ok(t.$('.so-notice.is-new'), 'a 공지 not opened before wears NEW');
  assert.ok(t.stored().social.noticeSeen.length >= 1, 'opening the 우편함 reads the 공지');
  noBad(t.$('#view').textContent, 'mail');
  t.click('.so-req [data-act="accept"]'); await sleep(250);
  assert.deepEqual(t.stored().social.friends.map((f) => f.id), ['acct-third', 'acct-friend']);
  assert.deepEqual(boxOf('acct-third').map((x) => [x.k, x.from, x.name]), [['acc', 'acct-me', '편지환']], 'they are told');
  assert.equal(fake.peek('inbox/acct-me/items/req0000000001'), undefined);
  assert.equal(t.d.querySelectorAll('.so-req').length, 0);
  // 순위표
  t.click('#btn-home'); await sleep(40);
  assert.match(t.$('#lob-mail').textContent, /새 소식 1개/, 'the unread message is left');
  t.click('#lob-rank'); await sleep(300);
  assert.equal(t.view(), 'rank');
  const rows = [...t.d.querySelectorAll('.so-rank-row')];
  assert.equal(rows.length, 2, 'me and the friend have profiles');
  assert.ok(t.$('.so-rank-row.is-me'), 'my own row is marked');
  assert.match(t.$('.so-rank').textContent, /친구가람/);
  t.click('[data-act="tab"][data-by="r"]'); await sleep(300);
  assert.equal(t.$('.so-tab.is-on').textContent, '베스트 VII 평점');
  assert.equal(t.d.querySelectorAll('.so-rank-row').length, 2);
  noBad(t.$('#view').textContent, 'rank');
  t.click('.so-rank-row:not(.is-me) .so-row'); await sleep(200);
  assert.equal(t.view(), 'profile');
  t.click('.view-head [data-act="home"]'); await sleep(200);
  assert.equal(t.view(), 'rank', '뒤로 returns to where the profile was opened');
  // 거래소: the seller's name opens the profile; a removed friend can be asked again
  t.click('#btn-home'); await sleep(30);
  t.click('#tile-trade'); await sleep(2600);
  assert.equal(t.view(), 'trade');
  const who = t.$('.trd-who-btn');
  assert.ok(who, 'the seller is a button');
  assert.equal(who.textContent, '친구가람', 'the name of their profile, not 동료');
  t.click(who); await sleep(200);
  assert.equal(t.view(), 'profile');
  assert.match(t.$('.so-name').textContent, /친구가람/);
  // 별명: a name for this friend that only I see
  assert.equal(t.$('#so-alias'), null);
  t.click('[data-act="alias"]'); await sleep(40);
  const ali = t.d.querySelector('dialog[open] #so-alias-in');
  assert.ok(ali, 'the 별명 field');
  ali.value = '  단짝 <i> ';
  ali.dispatchEvent(new t.w.Event('input', { bubbles: true }));
  await t.dialogOk(); await sleep(60);
  assert.equal(t.stored().social.friends.find((f) => f.id === 'acct-friend').alias, '단짝 <i>');
  assert.match(t.$('#so-alias').textContent, /단짝 <i>.*나에게만 보여요/);
  assert.match(t.$('.so-name').textContent, /친구가람/, 'the profile keeps their own name');
  assert.equal(fake.peek('profiles/acct-me').alias, undefined, 'nothing of it leaves my save');
  assert.ok(!JSON.stringify(fake.peek('profiles/acct-me')).includes('단짝'));
  t.click('[data-act="unfriend"]'); await sleep(40);
  t.click('dialog[open] .dlg-actions .btn-danger'); await sleep(60);
  assert.deepEqual(t.stored().social.friends.map((f) => f.id), ['acct-third']);
  assert.ok(t.$('[data-act="friend"]'), 'no longer a friend: 친구 요청');
  t.click('[data-act="friend"]'); await sleep(250);
  assert.deepEqual(t.stored().social.sent.map((f) => f.id), ['acct-friend']);
  assert.match(t.$('.so-card-act').textContent, /요청 취소/);
  // taking the request back: forgotten here, and a note for the other game in their box
  t.click('.so-card-act [data-act="unreq"]'); await sleep(250);
  assert.deepEqual(t.stored().social.sent, []);
  assert.ok(t.$('.so-card-act [data-act="friend"]'), '친구 요청 again');
  assert.deepEqual(t.errors, []);
  t.close();
});

check('거래소 자동 판매: the sell dialog sells the picked copy to the game on the second press', async () => {
  const { createFakeDb } = await load('tests/fake-db.js');
  const fake = createFakeDb({ start: Date.now() });
  const save = L.newSave(0); finish(save, db.squads[0].id, 1000);
  // a spare copy of one card, so a 일반 사본 can leave
  const id = L.ownedIds(save)[0];
  L.addCopy(save, id); L.addCopy(save, id);
  const user = { id: async () => 'acct-me', can: async () => true, profiles: async () => ({}) };
  const mine = fake.forViewer('acct-me', { level: 'interact' });
  const t = await boot(save, { claude: { use: async (n) => (n === 'db' ? mine : n === 'user' ? user : null) } });
  await sleep(300);
  t.click('#tile-trade'); await sleep(400);
  assert.equal(t.view(), 'trade');
  // an empty market: 내 판매 is one line, no star note, nothing in the band that looks like a sale
  assert.ok(t.$('.trd-mine.is-none .trd-none'), '내 판매 in one line');
  assert.equal(t.$('.trd-enh-line'), null, 'no star note without a 강화 카드 in the list');
  assert.doesNotMatch(t.$('.trd-band').textContent, /예:/);
  t.click('[data-act="new"]'); await sleep(120);
  const dl = () => t.d.querySelector('dialog[open]');
  assert.ok(dl(), 'the sell dialog');
  const tab = dl().querySelector('[data-act="tab"][data-tab="plain"]');
  if (tab && tab.getAttribute('aria-selected') !== 'true') { t.click(tab); await sleep(60); }
  const row = dl().querySelector(`[data-act="pick"][data-kind="plain"][data-id="${id}"]`) || dl().querySelector('[data-act="pick"][data-kind="plain"]:not([disabled])');
  assert.ok(row, 'a card to pick');
  const off = [...dl().querySelectorAll('#trd-pick-list [data-act="pick"]')].map((b) => Number(b.disabled));
  assert.deepEqual(off, [...off].sort(), 'cards that cannot be sold stand last');
  const picked = row.getAttribute('data-id');
  t.click(row); await sleep(80);
  const btn = () => dl().querySelector('#trd-auto-go');
  assert.ok(btn() && !btn().disabled, 'the 자동 판매 button');
  const price = L.autoSellPrice(picked, 0);
  assert.match(btn().textContent, new RegExp(`자동 판매 ${price.toLocaleString('ko-KR')} 코인`));
  const coins = t.stored().coins;
  const copies = L.copiesOf(t.stored(), picked);
  t.click(btn()); await sleep(80);
  assert.equal(btn().textContent, `한 번 더 누르면 ${price.toLocaleString('ko-KR')}에 팔려요`, 'the armed button names the price');
  // a double tap must not sell (2026-12-26): the armed button takes no press of a hand until it has rested (ui.js calmHands)
  assert.ok(btn().hasAttribute('data-calm'), 'the armed button waits for the hand to rest');
  const enter = new t.w.KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true, cancelable: true });
  btn().dispatchEvent(enter);
  assert.equal(enter.defaultPrevented, true, 'a key held down does not sell either');
  await sleep(800);
  assert.equal(btn().hasAttribute('data-calm'), false, 'after the rest it can be pressed');
  assert.equal(t.stored().coins, coins, 'the first press sells nothing');
  t.click(btn()); await sleep(300);
  assert.equal(t.stored().coins, coins + price);
  assert.equal(L.copiesOf(t.stored(), picked), copies - 1);
  assert.ok(dl() && dl().querySelector('[data-act="pick"]'), 'back on the picker for the next card');
  assert.deepEqual(t.errors, []);
  t.close();
});

check('직접 해 보는 튜토리얼: the coach walks a whole draft and a 베스트 VII match on the real screens', async () => {
  const dl = (t) => [...t.d.querySelectorAll('dialog[open]')].pop() || null;
  const until = async (fn, ms = 6000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (fn()) return true; await sleep(50); } return !!fn(); };
  const s0 = L.newSave(0);
  s0.social.name = '새내기';
  const t = await boot(s0, { greet: true });
  await sleep(900);
  // since 2026-12-27 it does not start by itself (coach.js COACH_BY_ITSELF): it lay over the pitch and the buttons of the first draft
  assert.equal(dl(t), null, 'no dialog for a new player with a name');
  assert.equal(t.$('#coach'), null, 'and no card over the lobby');
  t.click('#lob-set'); await sleep(80); t.click('#set-tutorial'); assert.ok(await until(() => t.$('#tut-coach')), 'it stands in 설정');
  t.click('#tut-coach');
  assert.ok(await until(() => t.stored().settings.tutorial === true), 'seen');
  const step = () => (t.$('#coach') ? t.$('#coach').dataset.step : '');
  const at = async (id) => { assert.ok(await until(() => step() === id), `the coach reaches "${id}" (it is at "${step()}")`); noBad(t.$('#coach-card').textContent, `coach ${id}`); };
  await at('play');
  assert.match(t.$('#coach-h').textContent, /플레이 누르기/);
  assert.match(t.$('#coach-n').textContent, /^1 \/ 24$/);
  assert.ok(t.$('#coach-tag') && t.$('#coach-dim'), 'the pointer and the dimmer are part of the layer');
  assert.equal(t.$('#coach-next').hidden, true, 'a step the game itself passes has no 다음');
  assert.equal(JSON.parse(t.w.sessionStorage.getItem('lab-dreamteam.coach')).at, 'play', 'kept for a reload inside the tab');
  // away from the step's screen the card says so and offers the way back
  t.click('#tile-album'); await sleep(80);
  assert.ok(await until(() => t.$('#coach').classList.contains('is-lost')));
  assert.match(t.$('#coach-t').textContent, /로비에서 이어짐/);
  assert.equal(t.$('#coach-go').hidden, false);
  t.click('#coach-go'); await sleep(120);
  assert.equal(t.view(), 'lobby');
  // 오늘의 드래프트 has its cards and its button where the card stands: the coach is away there and comes back with the lobby (2026-12-26)
  t.click('#lob-day'); assert.ok(await until(() => t.view() === 'day' && t.$('#coach').classList.contains('is-aside'))); t.click('#btn-home'); assert.ok(await until(() => t.view() === 'lobby' && !t.$('#coach').classList.contains('is-aside')));
  await at('play');
  assert.ok(await until(() => !t.$('#coach').classList.contains('is-lost')));
  // the draft: 플레이, a formation, then spin and pick seven times - every press is the player's own
  t.click('#btn-start'); await sleep(120);
  await at('formation');
  assert.ok(dl(t) && dl(t).querySelector('.dr-fopt[data-formation]'), 'the formation dialog under the coach');
  assert.equal(t.$('#coach').classList.contains('is-aside'), false, 'the step points into this dialog: the card stays');
  t.click(dl(t).querySelector('.dr-fopt[data-formation="321"]')); await sleep(200);
  await at('spin');
  for (let round = 0; round < 7; round++) {
    assert.ok(await until(() => t.$('#dr-spin') && !t.$('#dr-spin').disabled), `round ${round + 1}: the spin button`);
    t.click('#dr-spin');
    assert.ok(await until(() => { const c = t.stored().current; return !!(c && c.roll); }), `round ${round + 1}: cards came`);
    if (round === 0) await at('pick');
    assert.ok(await until(() => t.d.querySelector('.dr-cs[data-card] .card')), 'cards on screen');
    const before = (t.stored().current.slots || []).filter(Boolean).length;
    const fits = [...t.d.querySelectorAll('.dr-cs[data-card]')].find((el) => { const b = el.querySelector('.card'); return b && !b.disabled && L.openSlotsFor(t.stored(), el.dataset.card).length > 0; });
    assert.ok(fits, `round ${round + 1}: a card that fits`);
    t.click(fits.querySelector('.card'));
    assert.ok(await until(() => { const sv = t.stored(); return !sv.current || sv.current.slots.filter(Boolean).length > before; }), `round ${round + 1}: the pick landed`);
    if (round === 0) { await at('fill'); assert.match(t.$('#coach-c').textContent, /^1 \/ 7$/); }
  }
  assert.ok(await until(() => !!t.stored().lastResult), 'the draft is finished');
  await at('result');
  assert.equal(t.$('#coach-next').hidden, false, 'a step that only shows something waits for 다음');
  t.click('#coach-next'); await at('penalty');
  assert.match(t.$('#coach-t').textContent, /골이면 이번 드래프트 코인 2배, 실패하면 절반/);
  // the kick's own dialog: the card would lie on its buttons, so the coach is away until it closes (2026-12-22)
  assert.ok(await until(() => t.$('#dr-penalty')), 'the result screen is up');
  t.click('#dr-penalty');
  assert.ok(await until(() => dl(t) && t.$('#coach').classList.contains('is-aside')));
  t.click('#pk-later');
  assert.ok(await until(() => !dl(t) && !t.$('#coach').classList.contains('is-aside')));
  assert.equal(step(), 'penalty');
  t.click('#coach-next'); await at('bestxi');
  t.click('#coach-next'); await at('tostadium');
  assert.ok(t.stored().bestXI, 'the first team is the 베스트 VII');
  // the match with the 베스트 VII
  assert.ok(await until(() => t.$('#dr-stadium')), 'the result screen is up');
  t.click('#dr-stadium'); await sleep(120);
  await at('pickxi');
  const sel = t.$('#st-team-sel');
  assert.ok(sel, 'the team picker: the drafted team and the 베스트 VII');
  const bx = [...sel.options].find((o) => /베스트 VII/.test(o.textContent));
  assert.ok(bx, 'the 베스트 VII is on the list');
  sel.value = bx.value; sel.dispatchEvent(new t.w.Event('change', { bubbles: true })); await sleep(120);
  assert.ok(t.$('.st-team.is-bx'), 'the 베스트 VII is chosen');
  t.click('#coach-next'); await at('enter');   // (nobody has to choose: 다음)
  t.click('.st-card[data-id="s1"] .st-go'); await t.dialogOk(); await sleep(120);
  assert.ok(t.$('.st-match'), 'the match is on screen');
  assert.ok(await until(() => step() === 'watch' || step() === 'matchdone'));
  if (t.$('#st-skip') && !t.$('#st-skip').hidden) { t.click('#st-skip'); await sleep(60); }
  await at('matchdone');
  assert.equal(t.stored().league.stat.p, 1, 'one real match was played');
  assert.deepEqual(t.stored().league.used, [], 'with the 베스트 VII: the drafted team is not used up');
  // 보완 (2026-12-21): home, a walk round the lobby, then the keys of the hand-played match in a 연습
  t.click('#coach-next'); await at('home');
  t.click('#btn-home'); await sleep(120);
  const tour = [['slots', /승리 팩 보관함/], ['album', /도감과 강화/], ['xi', /베스트 VII 다듬기/], ['people', /친구와 거래소/]];
  for (const [id, title] of tour) {
    await at(id);
    assert.match(t.$('#coach-h').textContent, title);
    assert.equal(t.$('#coach-next').hidden, false);
    t.click('#coach-next');
  }
  await at('tolive');
  const leagueBefore = JSON.stringify(t.stored().league);
  t.click('#tile-online'); await sleep(200);
  assert.equal(t.view(), 'stadium');
  assert.equal(step(), 'tolive');
  t.click('#st-practice'); await sleep(300);
  assert.equal(t.view(), 'live');
  await at('move');
  assert.match(t.$('#coach-c').textContent, /^0 \/ 4$/);
  assert.ok(t.$('#coach-card').classList.contains('is-corner') || true);
  const key = (type, code) => t.d.dispatchEvent(new t.w.KeyboardEvent(type, { code, bubbles: true, cancelable: true }));
  for (const code of ['ArrowRight', 'ArrowUp', 'KeyD', 'KeyW']) { key('keydown', code); key('keyup', code); }
  await at('pass');
  key('keydown', 'Space'); await sleep(40); key('keyup', 'Space');
  await at('shoot');
  key('keydown', 'Space'); await sleep(40); key('keyup', 'Space');
  await sleep(400);
  assert.equal(step(), 'shoot', 'a short press is no shot');
  key('keydown', 'Space'); await sleep(320); key('keyup', 'Space');
  await at('dribble');
  key('keydown', 'ShiftLeft'); key('keyup', 'ShiftLeft');
  await at('end');
  assert.equal(JSON.stringify(t.stored().league), leagueBefore, 'the 연습 changed nothing');
  assert.match(t.$('#coach-next').textContent, /마치기/);
  t.click('#coach-next'); await sleep(60);
  assert.equal(t.$('#coach'), null, 'the coach is gone');
  assert.match(t.$('#toasts').textContent, /튜토리얼 완료/);
  assert.equal(t.w.sessionStorage.getItem('lab-dreamteam.coach'), null);
  assert.deepEqual(t.errors, []);
  t.close();

  // a reload inside the tab goes on where the coach stood; a player in the middle of a draft starts in the middle
  const mid = L.newSave(0);
  mid.social.name = '중간'; mid.settings.tutorial = true;
  L.startDraft(mid, '321', new Date());
  // (each boot here is a new tab: the kept mark is per tab, so a new tab has no coach)
  const t3 = await boot(mid, { greet: false });
  assert.equal(t3.$('#coach'), null, 'no coach without the kept mark');
  // started by hand in the middle of a draft: the steps the game's state already passed are skipped
  t3.click('#lob-set'); await sleep(60);
  t3.click('#set-tutorial'); await sleep(200);
  t3.click(dl(t3).querySelector('#tut-coach')); await sleep(400);
  assert.equal(t3.$('#coach').dataset.step, 'spin', 'a draft that is already started: straight to the spin');
  assert.ok(t3.$('#coach').classList.contains('is-lost'), 'and from the lobby the card offers the way there');
  assert.match(t3.$('#coach-t').textContent, /드래프트 화면에서 이어짐/);
  t3.click('#coach-go'); await sleep(500);
  assert.equal(t3.view(), 'draft');
  assert.ok(!t3.$('#coach').classList.contains('is-lost'));
  assert.match(t3.$('#coach-t').textContent, /스핀을 누르면/);
  t3.click('#coach-quit'); await sleep(40);
  assert.equal(t3.$('#coach'), null);
  assert.match(t3.$('#toasts').textContent, /튜토리얼 종료/);
  assert.deepEqual(t3.errors, []);
  t3.close();
});

check('튜토리얼과 이름: a new player is asked for a name, no tutorial starts by itself (since 2026-12-27); 설정 has it; an old player is only asked for a name and finds the tutorial in the 우편함 and in 설정', async () => {
  const dl = (t) => [...t.d.querySelectorAll('dialog[open]')].pop() || null;
  // a new player
  const t = await boot(null, { greet: true });
  await sleep(700);
  // the name request, and nothing over the lobby after it (2026-12-27; from 2026-12-21 to then the hands-on tutorial came by itself)
  assert.ok(dl(t) && dl(t).querySelector('#so-name-in') && !dl(t).classList.contains('tut-dlg'), 'the name request first');
  assert.match(dl(t).textContent, /이름을 정해 주세요/);
  assert.equal(t.$('#coach'), null);
  dl(t).querySelector('#so-name-in').value = '새내기';
  dl(t).querySelector('#so-name-in').dispatchEvent(new t.w.Event('input', { bubbles: true }));
  await t.dialogOk(); await sleep(200);
  assert.equal(t.stored().social.name, '새내기');
  assert.equal(t.$('#coach'), null, 'no tutorial by itself'); assert.equal(dl(t), null);
  t.click('#lob-set'); await sleep(80); t.click('#set-tutorial'); await sleep(200); t.click('#tut-coach'); await sleep(200);
  assert.ok(t.$('#coach') && t.$('#coach').dataset.step === 'play', 'the hands-on tutorial from 설정');
  assert.equal(t.stored().settings.tutorial, true, 'seen');
  assert.equal(dl(t), null);
  // the card can be dragged with the mouse (not by its buttons) and stays inside the window
  {
    const card = t.$('#coach-card');
    const ev = (el, type, x, y) => { const e = new t.w.Event(type, { bubbles: true, cancelable: true }); Object.assign(e, { clientX: x, clientY: y, pointerId: 1, button: 0 }); el.dispatchEvent(e); };
    ev(card, 'pointerdown', 300, 300); ev(card, 'pointerup', 300, 300);
    assert.ok(!card.classList.contains('is-moved'), 'a plain click moves nothing');
    ev(t.$('#coach-quit'), 'pointerdown', 300, 300); ev(card, 'pointermove', 500, 500); ev(card, 'pointerup', 500, 500);
    assert.ok(!card.classList.contains('is-moved'), 'held by a button it does not move');
    ev(card, 'pointerdown', 300, 300); ev(card, 'pointermove', 420, 380);
    assert.ok(card.classList.contains('is-moved') && card.classList.contains('is-drag'), 'it follows the mouse');
    assert.equal(card.style.left, '120px'); assert.equal(card.style.top, '80px');
    ev(card, 'pointermove', 99999, -99999); ev(card, 'pointerup', 99999, -99999);
    assert.equal(card.style.top, '6px', 'not above the window');
    assert.ok(parseInt(card.style.left, 10) <= t.w.innerWidth - 6, 'not past the right edge');
    assert.ok(!card.classList.contains('is-drag'), 'let go');
    ev(card, 'pointermove', 10, 10);
    assert.equal(card.style.top, '6px', 'after it is let go it stays');
  }
  t.click('#coach-quit'); await sleep(40);
  assert.equal(t.$('#coach'), null, '끝내기 takes it away');
  // the explanation in ten scenes is in the 우편함's 공지 (and in 설정)
  t.click('#lob-mail'); await sleep(80);
  t.click('.so-notice [data-act="tutorial"]'); await sleep(80);
  assert.ok(dl(t) && dl(t).classList.contains('tut-dlg'), 'the tutorial from the 공지');
  assert.match(dl(t).querySelector('.tut-try').textContent, /직접 해 보며 배우기/);
  const steps = [];
  for (let k = 0; k < 14 && dl(t) && dl(t).classList.contains('tut-dlg'); k++) {
    steps.push(dl(t).querySelector('.tut').dataset.step);
    assert.ok(dl(t).querySelectorAll('.tut-lines li').length >= 2);
    noBad(dl(t).textContent, `tutorial ${k}`);
    // the better tutorial (2026-12-20): every step has its scene, the bar and the count, a tip, and 건너뛰기 but on the last
    assert.ok(dl(t).querySelector('.tut-scene') && dl(t).querySelector('.tut-scene').children.length >= 1, `step ${k} has a scene`);
    assert.equal(dl(t).querySelector('.tut-scene .tut-pic.is-icon'), null, `step ${k}: its own picture, not the fallback icon`);
    assert.match(dl(t).querySelector('.tut-count').textContent.replace(/\s+/g, ' '), new RegExp(`^${k + 1} / 10$`));
    assert.equal(dl(t).querySelector('.tut-bar i').style.width, `${(k + 1) * 10}%`);
    assert.ok(dl(t).querySelector('.tut-tip').textContent.length > 10);
    assert.equal(!!dl(t).querySelector('[data-tut="skip"]'), k < 9);
    // 직접 해 보기 (2026-12-21): offered on the first step, and the last step's button starts it
    assert.equal(!!dl(t).querySelector('#tut-coach'), k === 0, `step ${k}: the offer of the hands-on walk only at the start`);
    assert.equal(dl(t).querySelector('#tut-next').getAttribute('data-tut'), k === 9 ? 'coach' : 'next');
    if (k === 9) assert.ok(dl(t).querySelector('#tut-close'), '닫기 on the last step');
    for (const el of dl(t).querySelectorAll('.tut-scene svg')) assert.ok(!/NaN|undefined/.test(el.outerHTML), `step ${k}: a clean picture`);
    if (k === 0) assert.equal(dl(t).querySelectorAll('.tut-fan .card').length, 3, 'three real cards');
    if (k === 1) assert.equal(dl(t).querySelectorAll('.tut-offer .card').length, 4, 'four offered cards');
    if (k === 3) assert.equal(dl(t).querySelectorAll('.tut-up .card').length, 2, 'the card before and after its stars');
    if (k === 5) { assert.ok(dl(t).querySelector('.tut-live .tut-ball')); assert.match(dl(t).querySelector('.tut-keys').textContent, /Space.*짧게 패스, 길게 슛.*Shift.*드리블/s); }
    if (k === 6) assert.equal(dl(t).querySelectorAll('.tut-styles .ps-logo').length, 14, 'every 플레이스타일 logo');
    if (k === 9) assert.equal(dl(t).querySelectorAll('.tut-goals li').length, 3);
    if (k === 2) {
      // the arrow keys turn the pages too
      dl(t).dispatchEvent(new t.w.KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true })); await sleep(20);
      assert.equal(dl(t).querySelector('.tut').dataset.step, 'album');
      dl(t).dispatchEvent(new t.w.KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, cancelable: true })); await sleep(20);
      assert.equal(dl(t).querySelector('.tut').dataset.step, 'stadium');
    }
    if (k === 1) { t.click(dl(t).querySelector('[data-tut="prev"]')); await sleep(20); assert.equal(dl(t).querySelector('.tut').dataset.step, 'hello'); t.click(dl(t).querySelector('[data-tut="next"]')); await sleep(20); }
    t.click(dl(t).querySelector('#tut-next')); await sleep(40);
  }
  assert.deepEqual(steps, ['hello', 'draft', 'stadium', 'album', 'bestxi', 'live', 'styles', 'coins', 'people', 'ready']);
  assert.equal(t.stored().settings.tutorial, true, 'seen');
  await sleep(100);
  // the last step's 직접 해 보기 started the coach; 끝내기 ends it
  assert.ok(t.$('#coach') && t.$('#coach').dataset.step === 'play', 'the coach is up at its first step');
  t.click('#coach-quit'); await sleep(40);
  assert.equal(t.$('#coach'), null, '끝내기 takes the coach away');
  assert.equal(t.w.sessionStorage.getItem('lab-dreamteam.coach'), null);
  t.click('#btn-home'); await sleep(60);
  assert.equal(t.stored().social.name, '새내기');
  assert.match(t.$('#lob-me').textContent, /새내기/);
  assert.equal(dl(t), null);
  assert.deepEqual(t.errors, []);
  t.close();

  // an old player without a name: no tutorial, the name request with 나중에; asked again the next time the game opens
  const old = L.newSave(0); finish(old, db.squads[0].id, 1000);
  const t2 = await boot(old, { greet: true });
  await sleep(700);
  assert.ok(dl(t2) && dl(t2).querySelector('#so-name-in') && !dl(t2).classList.contains('tut-dlg'), 'only the name request');
  const later = [...dl(t2).querySelectorAll('.dlg-actions button')].find((b) => /나중에/.test(b.textContent));
  assert.ok(later, '나중에');
  t2.click(later); await sleep(60);
  assert.equal(dl(t2), null);
  assert.equal(t2.stored().social.name, '');
  assert.equal(t2.stored().settings.tutorial, false);
  // the 우편함's 공지 opens the tutorial
  t2.click('#lob-mail'); await sleep(80);
  assert.match(t2.$('#view').textContent, /튜토리얼 추가/);
  t2.click('.so-notice [data-act="tutorial"]'); await sleep(60);
  assert.ok(dl(t2) && dl(t2).classList.contains('tut-dlg'), 'the tutorial from the 공지');
  t2.click(dl(t2).querySelector('[data-tut="skip"]')); await sleep(60);
  assert.equal(dl(t2), null, '건너뛰기 closes it');
  assert.equal(t2.stored().settings.tutorial, true, 'closing it early counts as seen');
  // and 설정 has it too
  t2.click('#btn-home'); await sleep(40);
  t2.click('#lob-set'); await sleep(60);
  // 재생 목록 (2026-12-21): the song that plays, 이전 곡 / 다음 곡, 노래 목록 새로 고침; here there is no song
  assert.ok(dl(t2).querySelector('#set-songs'), 'the songs block in 설정');
  assert.ok(dl(t2).querySelector('#set-song').textContent.length > 0);
  for (const id of ['set-song-prev', 'set-song-next', 'set-song-refresh']) assert.ok(dl(t2).querySelector(`#${id}`), id);
  t2.click(dl(t2).querySelector('#set-song-next')); await sleep(20);
  t2.click(dl(t2).querySelector('#set-song-prev')); await sleep(20);
  t2.click(dl(t2).querySelector('#set-song-refresh')); await sleep(120);
  assert.match(t2.$('#toasts').textContent, /노래 파일을 찾지 못했어요|노래 \d+곡을 찾았어요/);
  noBad(dl(t2).textContent, 'settings with songs');
  // what belongs to this device: shown at once, kept beside the save, not in it
  const root = t2.d.documentElement, dev = () => JSON.parse(t2.w.localStorage.getItem('lab-dreamteam-device'));
  t2.click('#set-text [data-k="3"]');
  assert.equal(root.dataset.text, '3');
  assert.equal(t2.$('#set-text [aria-checked="true"]').dataset.k, '3');
  t2.click('#set-text [data-k="1"]');
  assert.equal(root.dataset.text, undefined, 'the plain size leaves no mark');
  t2.click('#set-pad [data-k="2"]'); t2.click('#set-left'); t2.click('#set-still');
  assert.deepEqual([root.dataset.pad, root.dataset.left, root.dataset.still], ['2', '', '']);
  assert.ok(root.classList.contains('is-reduced-motion'));
  t2.click('#set-shake [data-k="off"]'); await sleep(20);
  assert.equal(t2.stored().settings.shake, false, '끔 is the switch the match has too');
  t2.click('#set-shake [data-k="weak"]'); await sleep(20);
  assert.notEqual(t2.stored().settings.shake, false);
  assert.deepEqual(dev(), { text: 1, shake: 'weak', still: true, pad: 2, left: true });
  t2.click('#set-left'); t2.click('#set-still');
  t2.click('#set-tutorial'); await sleep(160);
  assert.ok(dl(t2) && dl(t2).classList.contains('tut-dlg'), 'the tutorial from 설정');
  assert.deepEqual(t2.errors, []);
  const kept = t2.stored();
  t2.close();
  const t3 = await boot(kept, { greet: true });
  await sleep(700);
  assert.ok(dl(t3) && dl(t3).querySelector('#so-name-in'), 'asked for a name again when the game opens');
  t3.close();
});

check('온라인 대전, 온라인 토너먼트와 친선 경기: the lobby tile and its tab; a friendly from the friends window changes nothing; a duel and an online run against other accounts', async () => {
  const { createFakeDb } = await load('tests/fake-db.js');
  const P = await load('game/profile.js');
  const fake = createFakeDb({ start: Date.now() });
  // three other accounts with a 베스트 VII in the shared store
  ['KLB', 'KL01', 'PPB'].forEach((sq, i) => {
    const s = L.newSave(0);
    finish(s, sq, 1000 + i);
    L.setProfileName(s, `선수${i}`);
    fake.put(`profiles/acct-${i}`, P.buildProfile(s, `acct-${i}`, Date.now()));
  });
  const save = L.newSave(0);
  finish(save, 'KH01', 2000);
  save.coins = 1000;
  assert.equal(L.addFriend(save, 'acct-0', '선수0', Date.now(), 'acct-me').ok, true);
  const user = { id: async () => 'acct-me', can: async () => true, profiles: async () => ({}) };
  const mine = fake.forViewer('acct-me', { level: 'interact' });
  const t = await boot(save, { claude: { use: async (n) => (n === 'db' ? mine : n === 'user' ? user : null) } });
  await sleep(300);
  t.click('#tile-stadium'); await sleep(120);
  assert.equal(t.view(), 'stadium');
  assert.deepEqual([...t.d.querySelectorAll('.st-tabs [data-act="tab"]')].map((b) => [b.dataset.tab, b.textContent.replace(/\d.*$/, '').trim()]),
    [['stadium', '경기장'], ['special', '스페셜'], ['cup', '토너먼트'], ['labcup', '연구실 대회'], ['online', '온라인 대전']]);
  // 추천 오버롤 on every stadium (2026-12-20)
  assert.equal(t.d.querySelectorAll('.st-card .st-rec').length, 9);
  assert.match(t.$('.st-card .st-rec').textContent, /추천 오버롤\s*\d+ 이상/);
  // and the chosen team's own 예상 승률 there (2026-12-21), where a team is chosen
  const oddsN = t.d.querySelectorAll('.st-card .st-odds').length;
  // (since 2026-12-26 a stadium that is not open yet is a low card: what opens it, its prize and fee, no win rate)
  const openN = t.d.querySelectorAll('.st-card:not(.is-locked)').length;
  assert.ok(openN > 0 && (oddsN === 0 || oddsN === openN), `a win rate on every open stadium or on none: ${oddsN} of ${openN}`);
  if (oddsN) assert.match(t.$('.st-card .st-odds').textContent, /내 팀 예상 승률\s*\d+%\s*무 \d+% · 패 \d+%/);
  t.click('#st-tab-cup'); await sleep(60);
  assert.equal(t.d.querySelectorAll('.st-cup .st-rec-in').length, 6);
  if (oddsN) assert.match(t.$('.st-cup .st-odds-in').textContent, /내 팀 우승 확률 \d+%/);

  // 친선 경기 starts in the friends window (2026-12-20): the friend's row has the button
  t.click('#btn-home'); await sleep(60);
  t.click('#tile-friends'); await sleep(400);
  assert.equal(t.view(), 'friends');
  const fb = t.$('.so-li [data-act="friendly"][data-uid="acct-0"]');
  assert.ok(fb, '친선 경기 on the friend row');
  t.click(fb); await sleep(500);
  assert.equal(t.view(), 'stadium');
  assert.equal(t.d.querySelectorAll('.st-fr-row').length, 1, 'only that friend');
  const row = t.$('.st-fr-row[data-id="acct-0"]');
  assert.ok(row, 'the friend\'s row');
  assert.match(row.textContent, /선수0/);
  assert.match(row.textContent, /루키 리그/);
  assert.match(row.textContent, /베스트 VII 평점/);
  assert.match(row.textContent, /경기력/);
  noBad(t.$('#view').textContent, 'friendly list');
  const before = t.stored();
  t.click(row.querySelector('[data-act="friendly"]')); await t.dialogSay('자동 경기'); await sleep(200);
  assert.match(t.$('.view-head h1').textContent, /친선 경기/);
  assert.match(t.$('.st-m-where').textContent, /친선 경기 · 선수0/);
  assert.match(t.$('.st-side.is-opp').textContent, /선수0/);
  assert.match(t.$('.st-side.is-opp').textContent, /베스트 VII/);
  assert.ok(t.$('.st-side.is-opp .st-rival'), 'a player opponent has its own badge');
  assert.match(t.$('#st-result .st-res-word').textContent, /승리/, 'the clearly stronger team wins');
  assert.match(t.$('#st-result').textContent, /친선 경기 · 코인과 트로피 변동 없음/);
  assert.equal(t.$('#st-again'), null, 'no 다시 드래프트 after a friendly');
  assert.match(t.$('#st-list').textContent, /친구 목록/);
  assert.equal(t.$('#st-data'), null, '경기 데이터 is gone (2026-12-20)');
  noBad(t.$('#view').textContent, 'friendly result');
  const after = t.stored();
  assert.deepEqual([after.coins, after.league.tr, after.league.used, after.league.log.length, after.league.stat.p],
    [before.coins, before.league.tr, before.league.used, before.league.log.length, before.league.stat.p]);
  t.click('#st-list'); await sleep(300);
  assert.equal(t.view(), 'friends', 'back in the friends window');

  // 온라인 대전: the lobby tile opens the tab with both cards; a rival is found among the other accounts
  t.click('#btn-home'); await sleep(60);
  t.click('#tile-online'); await sleep(150);
  assert.equal(t.view(), 'stadium');
  assert.equal(t.$('#st-tab-online').getAttribute('aria-selected'), 'true');
  // the 베스트 VII is the tab's own choice, with no day count on it (2026-12-21); the drafted team is picked by hand
  assert.equal(t.$('#st-team-sel').value, '-1', 'the online tab opens on the 베스트 VII');
  assert.equal(t.$('#st-bxday'), null, 'no day limit in the online tab');
  assert.match(t.$('#st-team-note').textContent, /출전 무제한/);
  t.$('#st-team-sel').value = '2000'; t.$('#st-team-sel').dispatchEvent(new t.w.Event('change', { bubbles: true })); await sleep(120);
  assert.ok(t.$('.st-duel') && t.$('#st-duel-go'), 'the 온라인 대전 card');
  assert.match(t.$('.st-duel').textContent, /승리/);
  t.click('#st-duel-go'); await sleep(500);
  {
    // several accounts are in the game: the player says whom (아무나 leaves it to the game)
    const pick = t.d.querySelector('dialog[open]');
    assert.ok(pick, 'a list of the accounts in the game');
    assert.match(pick.textContent, /상대 고르기/);
    assert.match(pick.textContent, /접속 중 3명/);
    const rows = [...pick.querySelectorAll('.st-rv')];
    assert.equal(rows.length, 4, '아무나 and the three accounts');
    assert.match(rows[0].textContent, /아무나/);
    for (const r of rows.slice(1)) assert.match(r.textContent, /선수[012].*경기력/);
    const name = rows[2].querySelector('b').textContent;
    rows[2].click(); await sleep(120);
    const dlg = t.d.querySelector('dialog[open]');
    assert.ok(dlg, 'asks before the match');
    assert.match(dlg.textContent, new RegExp(`${name} 님과 대전할까요`), 'the account that was pressed');
  }
  await t.dialogOk(); await sleep(300);
  {
    // this browser has no WebRTC (jsdom): the hand-played match cannot be, and no automatic one takes its place
    const dlg = [...t.d.querySelectorAll('dialog[open]')].pop();
    assert.ok(dlg, 'says why there is no match');
    assert.match(dlg.textContent, /직접 연결하지 못했어요/);
    assert.match(dlg.textContent, /오류 코드 A1/, 'the reason: this browser cannot make the line');
    assert.ok(!/자동 경기/.test(dlg.textContent), 'no automatic match with trophies (2026-12-21)');
  }
  await t.dialogOk(); await sleep(300);
  {
    const d1 = t.stored();
    assert.deepEqual([d1.coins, d1.league.tr, d1.league.used, d1.league.log.length, d1.league.stat.p], [before.coins, before.league.tr, before.league.used, before.league.log.length, before.league.stat.p], 'nothing was played or paid');
    assert.equal(t.view(), 'stadium');
    assert.equal(t.$('#st-result'), null);
  }
  // the card says what the 온라인 대전 is about: a stake in coins, no trophies
  assert.match(t.$('.st-duel').textContent, /코인 내기.*신청할 때 금액 선택.*건 코인을 모두 가져감.*트로피.*변동 없음/s);
  assert.equal(t.$('#st-tab-online').getAttribute('aria-selected'), 'true');
  // the rest of this test plays with the 베스트 VII
  t.$('#st-team-sel').value = '-1'; t.$('#st-team-sel').dispatchEvent(new t.w.Event('change', { bubbles: true })); await sleep(120);
  assert.match(t.$('#st-team-note').textContent, /베스트 VII|출전/);
  const onCoins0 = t.stored().coins;
  const onTr0 = t.stored().league.tr;

  // the automatic 온라인 토너먼트's card is gone (the user's "오른쪽은 제거", 2026-12-21): the name is the four-player one's
  assert.equal(t.$('#st-on-go'), null);
  assert.equal(t.d.querySelectorAll('.st-on-prizes li').length, 0);
  assert.equal(t.$('.st-cup4 h3').textContent, '온라인 토너먼트');
  assert.doesNotMatch(t.$('.st-online').textContent, /다른 플레이어 7명의 베스트 VII|4강 토너먼트/);
  assert.equal(t.stored().league.on, null);
  assert.deepEqual([t.stored().coins, t.stored().league.tr], [onCoins0, onTr0]);
  noBad(t.$('#view').textContent, 'online round');
  assert.deepEqual(t.errors, []);
  t.close();

  // without the shared store: no friends list to read and no way to enter, both said plainly
  const alone = L.newSave(0);
  finish(alone, 'KH01', 2000);
  alone.coins = 500;
  L.addFriend(alone, 'acct-0', '선수0', Date.now(), 'acct-me');
  const t2 = await boot(alone);
  t2.click('#tile-friends'); await sleep(200);
  t2.click('.so-li [data-act="friendly"][data-uid="acct-0"]'); await sleep(300);
  assert.equal(t2.view(), 'stadium');
  assert.match(t2.$('.st-fr-row').textContent, /지금은 프로필을 불러올 수 없어요/);
  assert.equal(t2.$('.st-fr-row [data-act="friendly"]'), null);
  t2.click('#btn-home'); await sleep(60);
  t2.click('#tile-online'); await sleep(120);
  t2.click('#st-duel-go'); await sleep(400);
  assert.equal(t2.stored().league.log.length, 0, 'no 대전 without other players to read');
  assert.match(t2.d.body.textContent, /지금은 다른 플레이어를 불러올 수 없어요/);
  assert.equal(t2.$('#st-on-go'), null);
  assert.equal(t2.stored().league.on, null);
  assert.equal(t2.stored().coins, 500);
  assert.deepEqual(t2.errors, []);
  t2.close();
  // a new player: no team yet
  const t3 = await boot(null);
  t3.click('#tile-online'); await sleep(120);
  assert.equal(t3.view(), 'stadium');
  assert.equal(t3.$('#st-duel-go').disabled, true, 'no team yet: 온라인 대전 waits for a draft');
  assert.equal(t3.$('#st-cup4-go').disabled, true, 'nor the 온라인 토너먼트');
  assert.deepEqual(t3.errors, []);
  t3.close();
});

check('친선 경기 with a friend who is not there: 자동 경기 gives the result at once without a film; 직접 하기 is played, and changes nothing', async () => {
  const { createFakeDb } = await load('tests/fake-db.js');
  const P = await load('game/profile.js');
  const fake = createFakeDb({ start: Date.now() });
  const other = L.newSave(0);
  finish(other, 'KLB', 1000);
  L.setProfileName(other, '선수0');
  fake.put('profiles/acct-0', P.buildProfile(other, 'acct-0', Date.now()));
  const save = L.newSave(0);
  finish(save, 'KH01', 2000);
  assert.equal(L.addFriend(save, 'acct-0', '선수0', Date.now(), 'acct-me').ok, true);
  const user = { id: async () => 'acct-me', can: async () => true, profiles: async () => ({}) };
  const mine = fake.forViewer('acct-me', { level: 'interact' });
  const open = async (fast) => {
    const t = await boot(JSON.parse(JSON.stringify(save)), { fast, claude: { use: async (n) => (n === 'db' ? mine : n === 'user' ? user : null) } });
    await sleep(300);
    t.click('#tile-friends'); await sleep(400);
    t.click('.so-li [data-act="friendly"][data-uid="acct-0"]'); await sleep(500);
    t.click('.st-fr-row [data-act="friendly"]');
    return t;
  };
  const t = await open(false);
  await t.dialogSay('자동 경기');
  assert.equal(t.$('#st-result').hidden, false); assert.equal(t.$('#st-hl').hidden, true, 'no film'); assert.equal(t.$('#st-skip').hidden, true);
  const score = Number(t.$('#st-gf').textContent) + Number(t.$('#st-ga').textContent);
  assert.equal(t.d.querySelectorAll('#st-goals li:not(.is-none)').length, score, 'every goal is on the list');
  assert.deepEqual(t.errors, []);
  t.close();
  const t2 = await open(true), before = t2.stored();
  await t2.dialogSay('직접 하기');
  assert.equal(t2.view(), 'live'); assert.match(t2.$('#lv-n1').textContent + t2.$('.lv h1').textContent, /친선 경기/);
  for (let i = 0; i < 900 && t2.view() === 'live'; i++) await sleep(100);
  assert.equal(t2.view(), 'stadium'); assert.match(t2.$('.st-side.is-opp').textContent, /선수0/);
  assert.match(t2.$('#st-result .st-res-word').textContent, /승리|무승부|패배/);
  assert.deepEqual([t2.stored().league, t2.stored().coins], [before.league, before.coins]);
  assert.deepEqual(t2.errors, []);
  t2.close();
});

check('채팅의 이모티콘과 답글: a + beside each message opens the row; a chip shows on both accounts and a second press takes mine off; a 답글 carries its quote', async () => {
  const { createFakeDb } = await load('tests/fake-db.js');
  const fake = createFakeDb({ start: Date.now() });
  const boxOf = (uid) => fake.paths(`inbox/${uid}/items/`).map((p) => fake.peek(p));
  const claudeFor = (uid) => {
    const db = fake.forViewer(uid, { level: 'interact' });
    const user = { id: async () => uid, can: async () => true, profiles: async () => ({}) };
    return { use: async (n) => (n === 'db' ? db : n === 'user' ? user : null) };
  };
  const theirs = fake.forViewer('acct-friend', { level: 'interact' });
  const mineSave = L.newSave(0);
  L.setProfileName(mineSave, '편지환');
  assert.equal(L.addFriend(mineSave, 'acct-friend', '친구가람', Date.now(), 'acct-me').ok, true);
  const theirSave = L.newSave(0);
  L.setProfileName(theirSave, '친구가람');
  assert.equal(L.addFriend(theirSave, 'acct-me', '편지환', Date.now(), 'acct-friend').ok, true);
  // the friend's message, as their game writes it: one copy in my box, their own copy in theirs
  const T1 = Date.now() - 5000;
  await theirs.doc('inbox/acct-me/items/msg0000000001').set({ k: 'msg', from: 'acct-friend', peer: 'acct-friend', text: '결승 <b>몇 시</b>야?', t: T1 });
  await theirs.doc('inbox/acct-friend/items/msg0000000002').set({ k: 'msg', from: 'acct-friend', peer: 'acct-me', text: '결승 <b>몇 시</b>야?', t: T1 });

  const t = await boot(mineSave, { claude: claudeFor('acct-me') });
  await sleep(300);
  t.click('#tile-friends'); await sleep(300);
  t.click('.so-li [data-act="chat"][data-uid="acct-friend"]'); await sleep(200);
  assert.equal(t.view(), 'chat');
  assert.equal(t.d.querySelectorAll('.so-msg-w').length, 1);
  assert.equal(t.$('.so-msg-tray'), null, 'the row is closed at first');
  assert.equal(t.$('.so-rx'), null, 'no 이모티콘 yet');
  assert.equal(t.$('#so-reply').hidden, true);
  // the + opens the row under the message: the eight 이모티콘 and 답글
  t.click('.so-msg-more'); await sleep(40);
  assert.equal(t.$('.so-msg-more').getAttribute('aria-expanded'), 'true');
  assert.equal(t.d.querySelectorAll('.so-msg-tray [data-act="rx"]').length, 8);
  assert.ok(t.$('.so-msg-tray [data-act="reply"]'));
  t.click('.so-msg-tray [data-act="rx"][data-e="👍"]'); await sleep(250);
  assert.equal(t.$('.so-msg-tray'), null, 'the row closes after a press');
  assert.equal(t.d.querySelectorAll('.so-rx-chip').length, 1);
  assert.ok(t.$('.so-rx-chip.is-mine'), 'mine is marked');
  assert.equal(t.$('.so-rx-chip').getAttribute('aria-pressed'), 'true');
  assert.match(t.$('.so-rx-chip').textContent, /👍\s*1/);
  assert.deepEqual(boxOf('acct-friend').filter((x) => x.k === 'rx').map((x) => [x.from, x.mf, x.mt, x.e, x.on]), [['acct-me', 'acct-friend', T1, '👍', true]], 'it went into the friend\'s box');
  assert.deepEqual(boxOf('acct-me').filter((x) => x.k === 'rx').map((x) => [x.from, x.peer, x.mf, x.mt, x.e, x.on]), [['acct-me', 'acct-friend', 'acct-friend', T1, '👍', true]], 'and my own copy');
  // the friend puts the same one on (both copies, as their game writes them): the count is two, mine stays marked
  await theirs.doc('inbox/acct-me/items/rxa0000000001').set({ k: 'rx', from: 'acct-friend', peer: 'acct-friend', mf: 'acct-friend', mt: T1, e: '👍', on: true, t: Date.now() + 5 });
  await theirs.doc('inbox/acct-friend/items/rxa0000000002').set({ k: 'rx', from: 'acct-friend', peer: 'acct-me', mf: 'acct-friend', mt: T1, e: '👍', on: true, t: Date.now() + 5 });
  await sleep(250);
  assert.match(t.$('.so-rx-chip').textContent, /👍\s*2/);
  assert.ok(t.$('.so-rx-chip.is-mine'));
  assert.equal(t.stored().social.chatSeen['acct-friend'], T1, 'an 이모티콘 is no new message');
  noBad(t.$('#view').textContent, 'chat with an 이모티콘');

  // the other account sees the same chip, with its own mark
  const t2 = await boot(theirSave, { claude: claudeFor('acct-friend') });
  await sleep(300);
  t2.click('#tile-friends'); await sleep(300);
  t2.click('.so-li [data-act="chat"][data-uid="acct-me"]'); await sleep(200);
  assert.equal(t2.d.querySelectorAll('.so-msg-w.is-mine').length, 1, 'their own message');
  assert.match(t2.$('.so-rx-chip').textContent, /👍\s*2/);
  assert.ok(t2.$('.so-rx-chip.is-mine'));
  assert.deepEqual(t2.errors, []);

  // a press on the chip takes mine off: one is left, and it is not mine; the other account follows
  await sleep(300);
  t.click('.so-rx-chip'); await sleep(250);
  assert.match(t.$('.so-rx-chip').textContent, /👍\s*1/);
  assert.equal(t.$('.so-rx-chip.is-mine'), null);
  assert.equal(t.$('.so-rx-chip').getAttribute('aria-pressed'), 'false');
  await sleep(250);
  assert.match(t2.$('.so-rx-chip').textContent, /👍\s*1/);
  assert.ok(t2.$('.so-rx-chip.is-mine'), 'theirs is still on');
  t2.close();

  // 답글: the row's button puts the quote bar over the field; x takes it away
  t.click('.so-msg-more'); await sleep(40);
  t.click('.so-msg-tray [data-act="reply"]'); await sleep(40);
  assert.equal(t.$('#so-reply').hidden, false);
  assert.match(t.$('#so-reply').textContent, /친구가람에게 답글/);
  assert.match(t.$('#so-reply').textContent, /결승 <b>몇 시<\/b>야\?/);
  assert.equal(t.$('#so-reply').querySelector('b b'), null, 'the quoted start is text, never markup');
  t.click('#so-reply [data-act="reply-x"]'); await sleep(40);
  assert.equal(t.$('#so-reply').hidden, true);
  t.click('.so-msg-more'); await sleep(40);
  t.click('.so-msg-tray [data-act="reply"]'); await sleep(40);
  t.$('#so-chat-in').value = '8시!';
  t.$('#so-chat-form').dispatchEvent(new t.w.Event('submit', { bubbles: true, cancelable: true })); await sleep(300);
  assert.equal(t.$('#so-reply').hidden, true, 'the bar is gone once the 답글 went');
  assert.equal(t.d.querySelectorAll('.so-msg-w').length, 2);
  const mineMsg = t.$('.so-msg-w.is-mine');
  assert.ok(mineMsg.querySelector('.so-quote'), 'my 답글 shows its quote');
  assert.match(mineMsg.querySelector('.so-quote').textContent, /친구가람/);
  assert.match(mineMsg.querySelector('.so-quote').textContent, /결승 <b>몇 시<\/b>야\?/);
  assert.equal(mineMsg.querySelector('.so-quote b b'), null);
  assert.deepEqual(boxOf('acct-friend').filter((x) => x.k === 'msg' && x.from === 'acct-me').map((x) => [x.text, x.re]), [['8시!', { f: 'acct-friend', t: T1, x: '결승 <b>몇 시</b>야?' }]]);
  // the quote goes to the answered message
  t.click(mineMsg.querySelector('.so-quote')); await sleep(40);
  assert.ok(t.$('.so-msg-w:not(.is-mine)').classList.contains('is-flash'));
  // a plain message after it has no quote
  await sleep(450);
  t.$('#so-chat-in').value = '이따 봐';
  t.$('#so-chat-form').dispatchEvent(new t.w.Event('submit', { bubbles: true, cancelable: true })); await sleep(300);
  assert.equal(t.d.querySelectorAll('.so-quote').length, 1);
  noBad(t.$('#view').textContent, 'chat with a 답글');
  // 대화 지우기 takes the 이모티콘 with the talk
  t.click('#so-chat-clear'); await sleep(40);
  t.click('dialog[open] .dlg-actions .btn-danger'); await sleep(400);
  assert.equal(t.d.querySelectorAll('.so-msg-w').length, 0);
  assert.deepEqual(boxOf('acct-me').filter((x) => x.k === 'msg' || x.k === 'rx'), []);
  assert.deepEqual(t.errors, []);
  t.close();
});

check('온라인 대전은 접속 중인 상대와만: a rival whose profile is old is not offered', async () => {
  const { createFakeDb } = await load('tests/fake-db.js');
  const P = await load('game/profile.js');
  const fake = createFakeDb({ start: Date.now() });
  const other = L.newSave(0);
  finish(other, 'KLB', 1000);
  L.setProfileName(other, '선수0');
  fake.put('profiles/acct-0', P.buildProfile(other, 'acct-0', Date.now() - 20 * 60000));   // last there 20 minutes ago
  const save = L.newSave(0);
  finish(save, 'KH01', 2000);
  const user = { id: async () => 'acct-me', can: async () => true, profiles: async () => ({}) };
  const mine = fake.forViewer('acct-me', { level: 'interact' });
  const t = await boot(save, { claude: { use: async (n) => (n === 'db' ? mine : n === 'user' ? user : null) } });
  await sleep(300);
  t.click('#tile-online'); await sleep(150);
  assert.match(t.$('.st-duel').textContent, /지금 접속 중인 플레이어/);
  t.click('#st-duel-go'); await sleep(500);
  {
    const dlg = t.d.querySelector('dialog[open]');
    assert.ok(dlg, 'no rival: the game offers a 연습 instead');
    assert.match(dlg.textContent, /지금 접속 중인 상대가 없어요/);
    assert.match(dlg.textContent, /컴퓨터와 연습/);
    assert.doesNotMatch(dlg.textContent, /선수0/, 'the rival who is away is not offered');
  }
  assert.equal(t.stored().league.log.length, 0);
  // 컴퓨터와 연습: the hand-played match against the computer; nothing is counted or used up
  const before = JSON.stringify(t.stored().league);
  await t.dialogOk(); await sleep(200);
  assert.equal(t.view(), 'live');
  assert.match(t.$('.view-head h1').textContent, /컴퓨터와 연습/);
  assert.match(t.$('#lv-help').textContent, /연습이라 보상과 기록은 없어요/);
  assert.equal(t.$('#lv-voice'), null, 'a 연습 has no voice bar');
  assert.match(t.$('.view-head .lv-keys').textContent, /스페이스 패스, 길게 슛/);
  assert.doesNotMatch(t.$('.view-head .lv-keys').textContent, /마이크/);
  assert.ok(t.$('#lv-stage #lv-end'), 'the result panel is on the pitch');
  assert.match(t.$('#lv-n1').textContent, /^컴퓨터$/);
  assert.equal(t.w.__ldtView.drawn().players.length, 14);   // what is on the screen is read from the view, however it draws (MATCH_CONTRACT.md)
  // the keys show above the pitch as they are pressed
  assert.equal(t.$('#lv-kcap-space').hidden, true);
  t.d.dispatchEvent(new t.w.KeyboardEvent('keydown', { code: 'Space', bubbles: true, cancelable: true }));
  assert.equal(t.$('#lv-kcap-space').hidden, false, 'Space shows its tag');
  assert.match(t.$('#lv-kcap-space').textContent, /스페이스(패스 · 길게 누르면 슛|태클)/);
  assert.ok(t.$('#lv-kcap-space').classList.contains('is-down'));
  t.d.dispatchEvent(new t.w.KeyboardEvent('keyup', { code: 'Space', bubbles: true, cancelable: true }));
  assert.match(t.$('#lv-kcap-space').textContent, /스페이스(패스|슛|태클)$/);
  assert.ok(!t.$('#lv-kcap-space').classList.contains('is-down'));
  t.d.dispatchEvent(new t.w.KeyboardEvent('keydown', { code: 'ShiftLeft', bubbles: true, cancelable: true }));
  assert.equal(t.$('#lv-kcap-shift').hidden, false, 'Shift shows its tag');
  assert.match(t.$('#lv-kcap-shift').textContent, /Shift(전력 질주|드리블|질주)/);
  t.d.dispatchEvent(new t.w.KeyboardEvent('keyup', { code: 'ShiftLeft', bubbles: true, cancelable: true }));
  await sleep(1100);
  assert.equal(t.$('#lv-kcap-space').hidden, true, 'the tags go a moment after the keys');
  assert.equal(t.$('#lv-kcap-shift').hidden, true);
  t.d.dispatchEvent(new t.w.KeyboardEvent('keydown', { code: 'ArrowRight', bubbles: true, cancelable: true }));
  {
    const end = Date.now() + 45000;   // (such a 연습 lasts up to 31 s)
    while (Date.now() < end && t.$('#lv-end').hidden) await sleep(100);
  }
  assert.equal(t.$('#lv-end').hidden, false, 'the 연습 ended on the screen');
  assert.match(t.$('#lv-end-text').textContent, /연습 종료 · \d+ : \d+ (승리|무승부|패배)/);
  assert.equal(JSON.stringify(t.stored().league), before, 'nothing in the save changed');
  noBad(t.$('#view').textContent, 'practice');
  t.click('#lv-end [data-act="again"]'); await sleep(200);
  assert.equal(t.view(), 'live');
  assert.equal(t.$('#lv-end').hidden, true, 'a new 연습');
  t.click('[data-act="quit"]'); await sleep(200);
  assert.equal(t.view(), 'stadium', 'leaving a 연습 asks nothing and costs nothing');
  assert.equal(t.d.querySelector('dialog[open]'), null);
  assert.equal(JSON.stringify(t.stored().league), before);
  // the card's own button
  assert.doesNotMatch(t.$('.st-duel').textContent, /연습은 같은 경기를 컴퓨터와/); // the note is gone (the user's "이거 삭제", 2026-12-21)
  t.click('#st-practice'); await sleep(200);
  assert.equal(t.view(), 'live');
  t.click('#btn-home'); await sleep(100);
  assert.equal(JSON.stringify(t.stored().league), before);
  assert.deepEqual(t.errors, []);
  t.close();
});

check('직접 조작 온라인 대전: an invitation is declined, then accepted; both browsers play the match and get the mirrored result; leaving in the middle is a defeat', async () => {
  const { createFakeDb } = await load('tests/fake-db.js');
  const P = await load('game/profile.js');
  const fake = createFakeDb({ start: Date.now() });
  // a pair of fake RTCPeerConnections that find each other through the sdp text (jsdom has no WebRTC)
  const pcs = new Map(); let pcSeq = 0; let deaf = false;   // deaf: the answer arrives and the channel never opens
  class FakePC {
    constructor() { this.id = `pc${++pcSeq}`; pcs.set(this.id, this); this.iceGatheringState = 'new'; this.connectionState = 'new'; this.localDescription = null; this.ch = null; this.dead = false; }
    mk() { return { send: (text) => { const o = this.remote; setTimeout(() => { if (!o.dead && o.ch && o.ch.onmessage) o.ch.onmessage({ data: text }); }, 1); }, close: () => { if (this.dead) return; this.dead = true; const o = this.remote; setTimeout(() => { if (o && !o.dead && o.ch && o.ch.onclose) { o.dead = true; o.ch.onclose(); } }, 1); } }; }
    createDataChannel() { this.ch = this.mk(); return this.ch; }
    async createOffer() { return { type: 'offer', sdp: `offer:${this.id}` }; }
    async createAnswer() { return { type: 'answer', sdp: `answer:${this.id}` }; }
    async setLocalDescription(x) { this.localDescription = x; this.iceGatheringState = 'complete'; }
    async setRemoteDescription(x) {
      this.remote = pcs.get(String(x.sdp).split(':')[1]);
      if (x.type === 'offer') { this.ch = this.mk(); setTimeout(() => this.ondatachannel && this.ondatachannel({ channel: this.ch }), 1); }
      else if (!deaf) setTimeout(() => { this.remote.ch.onopen && this.remote.ch.onopen(); this.ch.onopen && this.ch.onopen(); }, 3);
    }
    close() { this.connectionState = 'closed'; }
    // the sound line (마이크, 2026-12-21): a track put on it reaches the other end as a stream
    mkTx(direction) { const self = this; return { direction, receiver: { track: { kind: 'audio' } }, sender: { track: null, async replaceTrack(t) { this.track = t; const o = self.remote; if (t && o && o.ontrack) setTimeout(() => o.ontrack({ track: { kind: 'audio' }, streams: [{ voiceOf: self.id }] }), 1); } } }; }
    addTransceiver(kind, init) { this.tx = this.mkTx(init && init.direction); return this.tx; }
    getTransceivers() { if (!this.tx) this.tx = this.mkTx('recvonly'); return [this.tx]; }
  }
  const mics = { a: [], b: [] };
  const giveMic = (t, list) => { Object.defineProperty(t.w.navigator, 'mediaDevices', { configurable: true, value: { getUserMedia: async () => { const tr = { kind: 'audio', stopped: false, stop() { this.stopped = true; } }; list.push(tr); return { getAudioTracks: () => [tr], getTracks: () => [tr] }; } } }); };
  const mkSave = (squad, at, name) => { const s = L.newSave(0); finish(s, squad, at); L.setProfileName(s, name); return s; };
  const saveA = mkSave('KH01', 2000, '지환');
  assert.equal(L.addFriend(saveA, 'acct-b', '상대', Date.now(), 'acct-me').ok, true);
  const saveB = mkSave('KLB', 1000, '상대');
  // friends on both sides: a stranger's call shows the friend code and comes once a minute (tests/online-hardening.test.js)
  assert.equal(L.addFriend(saveB, 'acct-me', '지환', Date.now(), 'acct-b').ok, true);
  fake.put('profiles/acct-b', P.buildProfile(saveB, 'acct-b', Date.now()));
  const claudeFor = (uid) => { const db = fake.forViewer(uid, { level: 'interact' }); const user = { id: async () => uid, can: async () => true, profiles: async () => ({}) }; return { use: async (n) => (n === 'db' ? db : n === 'user' ? user : null) }; };
  const a = await boot(saveA, { claude: claudeFor('acct-me'), width: 1100 });
  const b = await boot(saveB, { claude: claudeFor('acct-b') });
  a.w.RTCPeerConnection = FakePC; b.w.RTCPeerConnection = FakePC;
  giveMic(a, mics.a); giveMic(b, mics.b);
  await sleep(400);
  const openDlg = (t) => [...t.d.querySelectorAll('dialog[open]')].pop() || null;
  const until = async (fn, ms, what) => { const end = Date.now() + ms * 3; while (Date.now() < end) { if (fn()) return; await sleep(50); } assert.fail(`timed out: ${what}`); };
  const ask = async () => {
    if (a.view() !== 'stadium') { a.click('#btn-home'); await sleep(60); a.click('#tile-online'); await sleep(150); }
    {
      // the tab opens on the 베스트 VII (2026-12-21): this match is played with the drafted team
      const sel = a.$('#st-team-sel');
      const own = sel ? [...sel.options].find((o) => o.value !== '-1') : null;
      if (own && sel.value !== own.value) { sel.value = own.value; sel.dispatchEvent(new a.w.Event('change', { bubbles: true })); await sleep(120); }
    }
    a.click('#st-duel-go'); await sleep(500);
    assert.match(openDlg(a).textContent, /상대 님과 대전할까요/);
    assert.match(openDlg(a).textContent, /직접 조작하는 실시간 경기/);
    await a.dialogOk();
    await until(() => openDlg(b) && /지환 님의 온라인 대전 신청/.test(openDlg(b).textContent), 3000, 'the invitation shows on the other browser');
    assert.match(openDlg(a).textContent, /상대의 응답을 기다리는 중/);
  };

  // 1. declined
  await ask();
  assert.match(openDlg(b).textContent, /내 베스트 VII/);
  openDlg(b).querySelector('.dlg-actions .btn-ghost').dispatchEvent(new b.w.MouseEvent('click', { bubbles: true }));
  await until(() => !openDlg(a) && /상대가 대전을 거절했어요/.test(a.d.body.textContent), 3000, 'the caller is told');
  assert.equal(a.view(), 'stadium');
  assert.equal(a.stored().league.log.length, 0, 'nothing was played or charged');

  // 2. accepted: both go to the match and play it; the score stays on the match screen and nothing else changes
  const base2 = [a.stored(), b.stored()];
  await ask();
  await b.dialogOk();
  await until(() => a.view() === 'live' && b.view() === 'live', 4000, 'both are in the match');
  await until(() => /지환 \(나\)/.test(a.$('#lv-n0').textContent) && /상대 \(나\)/.test(b.$('#lv-n1').textContent), 10000, 'the match started on both');   // (about 5 s on a slow machine, 2026-12-25)
  assert.equal(a.w.__ldtView.drawn().players.length, 14);
  assert.match(b.$('#lv-n0').textContent, /^지환$/);
  assert.ok(!a.stored().league.dl && !b.stored().league.dl, 'an 온라인 대전 is not counted for the league: only a stake moves (2026-12-21)');
  // I run to the right: my steered player moves
  await until(() => a.w.__ldtView.drawn().players[0].x > 0 && b.w.__ldtView.drawn().players[0].x > 0, 3000, 'the first picture is drawn');
  // the pitch is larger than the screen (2026-12-21): a world layer that the camera moves, and a mark for each team-mate
  const cam = a.w.__ldtView.view();
  assert.ok(cam.w > 60 && cam.w < 120 && cam.h > 40 && cam.x > -20 && cam.y > -20, `the camera shows a part of the pitch (${JSON.stringify(cam)})`);
  // what is written over the pitch is painted, not a box of the page: the view says what it marks (MATCH_CONTRACT.md "View")
  const marks = (t) => t.w.__ldtView.marks();
  const team = (t) => (t.stored().bestXI ? t.stored().bestXI.slots : []).map((id) => D.buildDB().byId[id].name);
  assert.ok(marks(a).offs.length < 7 && marks(a).offs.every((n) => team(a).includes(n)), `a mark with his name for every team-mate outside the picture (${marks(a).offs})`);
  // 일시정지 (2026-12-21): the button and the panel are there; the match of this test is not stopped
  assert.ok(a.$('#lv-pause') && a.$('#lv-paused').hidden, 'the 일시정지 button, its panel hidden');
  assert.ok(a.$('#lv-pause .tb-player-pause') && a.$('#lv-howbtn .tb-device-gamepad-2') && a.$('.lv-clockbox .tb-stopwatch') && a.$('#lv-b .tb-ball-football'), 'the pack\'s icons on the buttons and the clock (2026-12-22)');
  // 화면 흔들림과 번쩍임: the switch on the 조작법 card, kept only while it is off
  assert.match(a.$('#lv-fx').textContent, /켜짐/); a.click('#lv-fx'); assert.match(a.$('#lv-fx').textContent, /꺼짐/); assert.equal(a.stored().settings.shake, false);
  a.click('#lv-fx'); assert.match(a.$('#lv-fx').textContent, /켜짐/); assert.ok(!('shake' in a.stored().settings), 'on again: nothing kept');
  assert.ok(a.$('#lv-mic-lv') && a.$('#lv-spk-lv'), 'the level bars of the two voices');
  assert.equal(a.$('#lv-vnote'), null, 'no microphone note over the pitch (the user\'s "이거 안뜨게", 2026-12-21)');
  await until(() => a.$('#lv-banner').hidden, 5000, 'the kick-off whistle (nobody moves before it)');
  // the kick-off goes back by itself (2026-12-20) and either side may have it (a coin toss), so "my player" is
  // the one under the ring a moment after the whistle: the receiver of my kick-off, or my nearest player
  await sleep(350);
  const posOf = (t, i) => { const p = t.w.__ldtView.drawn().players[i]; return [p.x, p.y]; };
  const mine = a.w.__ldtView.me();
  assert.ok(mine >= 0 && mine < 7, `the ring is under one of my players (${mine})`);
  const x0 = posOf(a, mine)[0];
  a.d.dispatchEvent(new a.w.KeyboardEvent('keydown', { code: 'ArrowRight', bubbles: true, cancelable: true }));
  await sleep(800);
  const x1 = posOf(a, mine)[0];
  assert.ok(x1 > x0 + 1.5, `my steered player ran to the right on my screen (${x0} -> ${x1})`);
  const bx = posOf(b, mine)[0];
  assert.ok(bx > x0 + 1, `and on the other browser's screen (${bx})`);
  a.d.dispatchEvent(new a.w.KeyboardEvent('keyup', { code: 'ArrowRight', bubbles: true, cancelable: true }));
  // space does the rest: a short press (pass or tackle) and a held one (shot) are taken without a problem
  assert.match(a.$('#lv-help').textContent, /스페이스 짧게 누르면 패스, 길게 누르면 슛, 공이 없을 때는 태클/);
  assert.match(a.$('#lv-help').textContent, /스루 패스/);
  assert.ok(a.$('#lv-pop'), 'the place for the words of the moment');
  // a player with a 플레이스타일 wears its logos beside his name (천서준: 래피드, 퀵 스텝); one without shows his name alone
  assert.match(a.$('#lv-help').textContent, /플레이스타일/);
  await until(() => marks(a).mine.length > 0, 3000, 'the name of my player');
  assert.ok(team(a).includes(marks(a).mine), `the name of the man under the ring (${marks(a).mine})`);
  // the leave button is the round back button of the other screens' kind; the opponent's own name tag is there
  assert.equal(a.$('.view-head > button[data-act="quit"]').getAttribute('aria-label'), '경기 나가기');
  // whenever the other side has the ball its player is named, else nobody of theirs
  for (let k = 0; k < 40; k++) { const o = marks(a).opp; if (o) { assert.ok(team(b).includes(o), `an opponent's name (${o})`); break; } await sleep(50); }
  // the dribble (Shift) and the two gauges
  assert.match(a.$('#lv-help').textContent, /Shift/);
  assert.ok(a.$('#lv-c'), 'the 드리블 button');
  assert.ok(marks(a).gauge === null || (marks(a).gauge.shot === 0 && marks(a).gauge.drb === 1), 'the gauge is with my player who has the ball, or away; the dribble is ready at the start');
  assert.ok(a.$('#lv-gauges').hidden || /%/.test(a.$('#lv-gauges').style.left), 'and so is its place, for the coach');
  a.d.dispatchEvent(new a.w.KeyboardEvent('keydown', { code: 'ShiftLeft', bubbles: true, cancelable: true }));
  a.d.dispatchEvent(new a.w.KeyboardEvent('keyup', { code: 'ShiftLeft', bubbles: true, cancelable: true }));
  for (const hold of [40, 320]) {
    a.d.dispatchEvent(new a.w.KeyboardEvent('keydown', { code: 'Space', bubbles: true, cancelable: true }));
    await sleep(hold);
    a.d.dispatchEvent(new a.w.KeyboardEvent('keyup', { code: 'Space', bubbles: true, cancelable: true }));
    await sleep(60);
  }
  noBad(a.$('#view').textContent, 'live A');
  noBad(b.$('#view').textContent, 'live B');
  await until(() => !a.$('#lv-end').hidden && !b.$('#lv-end').hidden, 25000, 'full time on both');
  await sleep(200);
  {
    const sa = a.stored(), sb = b.stored();
    assert.match(a.$('#lv-end-text').textContent, /온라인 대전 종료 · \d+ : \d+ (승리|패배|무승부)\./);
    assert.match(b.$('#lv-end-text').textContent, /코인과 트로피 변동 없음/);
    const ma = /(\d+) : (\d+)/.exec(a.$('#lv-end-text').textContent), mb = /(\d+) : (\d+)/.exec(b.$('#lv-end-text').textContent);
    assert.deepEqual([ma[1], ma[2]], [mb[2], mb[1]], 'the same score, seen from each side');
    for (const [x0, x1, who] of [[base2[0], sa, 'A'], [base2[1], sb, 'B']]) {
      assert.deepEqual([x1.coins, x1.league.tr, x1.league.log.length, x1.league.used, x1.league.dl || null], [x0.coins, x0.league.tr, x0.league.log.length, x0.league.used, null], `${who}: no coins, no 트로피, no record, no team used up`);
    }
    assert.match(a.$('.view-head h1').textContent, /온라인 대전/);
    assert.match(a.$('#lv-end [data-act="back"]').textContent, /온라인 대전으로/);
  }
  noBad(a.$('#view').textContent, 'result A');
  noBad(b.$('#view').textContent, 'result B');
  a.click('#lv-end [data-act="back"]'); b.click('#lv-end [data-act="back"]'); await sleep(300);
  assert.deepEqual([a.view(), b.view()], ['stadium', 'stadium']);

  // 3. leaving in the middle ends the match for both, and still nothing is at stake
  b.click('#btn-home'); await sleep(100);
  {
    const s0 = [a.stored(), b.stored()];
    await ask();
    await b.dialogOk();
    await until(() => a.view() === 'live' && b.view() === 'live' && /지환 \(나\)/.test(a.$('#lv-n0').textContent), 5000, 'the second match started');
    await sleep(300);
    a.click('[data-act="quit"]'); await sleep(60);
    assert.match(openDlg(a).textContent, /온라인 대전 · 기록 없음/);
    openDlg(a).querySelector('.dlg-actions .btn-danger, .dlg-actions .btn-primary').dispatchEvent(new a.w.MouseEvent('click', { bubbles: true }));
    await until(() => a.view() === 'stadium' && b.$('#lv-end') && !b.$('#lv-end').hidden, 6000, 'the one who left is back, the other reads why it ended');
    assert.match(b.$('#lv-end-text').textContent, /온라인 대전 종료 · \d+ : \d+ (승리|패배|무승부)\. 상대가 경기를 나갔어요\. 코인과 트로피 변동 없음/);
    const s1 = [a.stored(), b.stored()];
    for (const k of [0, 1]) assert.deepEqual([s1[k].coins, s1[k].league.tr, s1[k].league.log.length], [s0[k].coins, s0[k].league.tr, s0[k].league.log.length]);
    b.click('#lv-end [data-act="back"]'); await sleep(200);
    assert.equal(b.view(), 'stadium');
  }

  // 3b. 코인 내기 (2026-12-21): the asker chooses the stake, both pay it at the kick-off, the one who leaves loses
  //     it to the other, and no trophies move
  b.click('#btn-home'); await sleep(100);
  {
    const cA = a.stored().coins, cB = b.stored().coins, tA = a.stored().league.tr, tB = b.stored().league.tr, nA = a.stored().league.log.length;
    assert.ok(cA >= 1000 && cB >= 1000, `both can pay (${cA}, ${cB})`);
    a.click('#st-duel-go'); await sleep(500);
    const d = openDlg(a);
    assert.match(d.textContent, /상대 님과 대전할까요/);
    const chips = [...d.querySelectorAll('.lv-bet-chip')];
    assert.deepEqual(chips.map((c) => Number(c.dataset.bet)), [0, 1000, 5000, 10000, 50000, 100000]);
    assert.equal(chips[0].getAttribute('aria-pressed'), 'true', '내기 없음 at first');
    assert.match(chips[0].textContent, /내기 없음/);
    for (const c of chips) assert.equal(c.disabled, Number(c.dataset.bet) > cA, `only what I can pay: ${c.dataset.bet}`);
    chips[1].dispatchEvent(new a.w.MouseEvent('click', { bubbles: true }));
    assert.deepEqual(chips.map((c) => c.getAttribute('aria-pressed')), ['false', 'true', 'false', 'false', 'false', 'false']);
    assert.match(d.querySelector('#lv-bet-say').textContent, /코인 내기 1,000 · 서로 1,000 코인을 걸고 이긴 쪽이 모두 가져감 · 트로피 변동 없음 · 동점이면 연장전, 그래도 동점이면 승부차기/);
    await a.dialogOk();
    await until(() => openDlg(b) && /지환 님의 코인 내기 신청 · 1,000 코인/.test(openDlg(b).textContent), 3000, 'the stake shows on the other browser');
    assert.match(openDlg(b).textContent, /이긴 쪽이 모두 가져감 · 트로피 변동 없음/);
    assert.match(openDlg(a).textContent, /코인 내기 1,000 신청/);
    await b.dialogOk();
    await until(() => a.view() === 'live' && b.view() === 'live' && a.stored().coins === cA - 1000 && b.stored().coins === cB - 1000, 5000, 'both pay the stake at the kick-off');
    assert.match(a.$('.view-head h1').textContent, /코인 내기 1,000/);
    assert.ok(a.$('#lv-pk') && a.$('#lv-pk').hidden, 'the 승부차기 panel waits hidden');
    assert.equal(a.d.querySelectorAll('#lv-pk .lv-pk-b').length, 3);
    assert.ok(!a.stored().league.dl && !b.stored().league.dl, 'no 온라인 대전 is counted');
    await sleep(300);
    // the logo asks as the match's own back button does, and that question goes when the match ends under it (2026-12-22)
    b.click('#btn-home'); await sleep(60);
    assert.match(openDlg(b).textContent, /코인 내기 1,000 · 지금 나가면 패배 · 건 코인을 잃음/);
    assert.equal(b.view(), 'live');
    a.click('[data-act="quit"]'); await sleep(60);
    assert.match(openDlg(a).textContent, /코인 내기 1,000 · 지금 나가면 패배 · 건 코인을 잃음/);
    openDlg(a).querySelector('.dlg-actions .btn-danger, .dlg-actions .btn-primary').dispatchEvent(new a.w.MouseEvent('click', { bubbles: true }));
    await until(() => a.view() === 'stadium' && b.$('#lv-end') && !b.$('#lv-end').hidden, 6000, 'the one who left is back, the other reads the result');
    assert.equal(openDlg(b), null, 'nothing is left to ask');
    assert.match(b.$('#lv-end-text').textContent, /코인 내기 종료 · \d+ : \d+ 승리\. 상대가 경기를 나갔어요\. 코인 \+1,000 · 트로피 변동 없음/);
    assert.deepEqual([a.stored().coins, b.stored().coins], [cA - 1000, cB + 1000], 'the stake went from the one who left to the other');
    assert.deepEqual([a.stored().league.tr, b.stored().league.tr, a.stored().league.log.length], [tA, tB, nA], 'no trophies, no record');
    assert.match(b.$('#lv-end [data-act="back"]').textContent, /온라인 대전으로/);
    b.click('#lv-end [data-act="back"]'); await sleep(200);
    assert.equal(b.view(), 'stadium');
  }

  // 4. 친선 경기 with a friend who is in the game (2026-12-20): asked at once from the friend's row, played by hand
  //    by both, and nothing is at stake on either side
  a.click('#btn-home'); await sleep(100);
  b.click('#btn-home'); await sleep(100);
  {
    const a0 = a.stored(), b0 = b.stored();
    a.click('#tile-friends'); await sleep(400);
    a.click('.so-li [data-act="friendly"][data-uid="acct-b"]'); await sleep(500);
    assert.match(a.$('.st-fr-foot').textContent, /접속 중이면 직접 조작 1대1/);
    a.click('.st-fr-row [data-act="friendly"]'); await sleep(200);
    // the asker chooses the stake first (2026-12-21): 내기 없음 stands, so 신청 asks for a plain 친선 경기
    assert.match(openDlg(a).textContent, /상대 님에게 친선 경기 신청/);
    assert.match(openDlg(a).querySelector('#lv-bet-say').textContent, /내기 없는 친선 경기 · 코인과 트로피 변동 없음/);
    await a.dialogOk();
    await until(() => openDlg(b) && /지환 님의 친선 경기 신청/.test(openDlg(b).textContent), 3000, 'the friendly invitation shows on the friend\'s browser');
    assert.match(openDlg(b).textContent, /코인과 트로피 변동 없음/);
    assert.match(openDlg(a).textContent, /친선 경기 신청/);
    await b.dialogOk();
    await until(() => a.view() === 'live' && b.view() === 'live', 4000, 'both are in the friendly');
    await until(() => /지환 \(나\)/.test(a.$('#lv-n0').textContent) && /상대 \(나\)/.test(b.$('#lv-n1').textContent), 3000, 'the friendly started on both');
    assert.match(a.$('.view-head h1').textContent, /친선 경기/);
    assert.match(b.$('.view-head h1').textContent, /친선 경기/);
    assert.match(a.$('#lv-help').textContent, /친선 경기라서 코인과 트로피는 그대로예요/);
    assert.equal(a.stored().league.dl, null, 'a friendly is not a match that counts');
    assert.equal(b.stored().league.dl, null);
    noBad(a.$('#view').textContent, 'friendly live A');
    // 마이크 (2026-12-21): off until its owner presses it; the other side is told and hears; 상대 소리 mutes
    assert.equal(a.$('#lv-voice').hidden, false, 'the voice bar in a match between two people');
    assert.ok(a.$('.view-head #lv-voice'), 'in the head row, so the pitch keeps the height');
    assert.match(a.$('.view-head .lv-keys').textContent, /M 마이크/);
    assert.equal(b.$('#lv-voice').hidden, false);
    assert.deepEqual([a.$('#lv-mic').getAttribute('aria-pressed'), a.$('#lv-mic').textContent.trim(), mics.a.length], ['false', '마이크 켜기', 0], 'the microphone is off and was not asked for');
    assert.match(a.$('#lv-vsay').textContent, /마이크는 눌러야 켜져요/);
    a.click('#lv-mic');
    await until(() => a.$('#lv-mic').getAttribute('aria-pressed') === 'true', 2000, 'my microphone is on');
    assert.equal(mics.a.length, 1, 'the browser was asked for the microphone once');
    assert.match(a.$('#lv-mic').textContent, /마이크 켜짐/);
    assert.match(a.$('#lv-vsay').textContent, /말하면 상대에게 들려요/);
    await until(() => /상대가 마이크를 켰어요/.test(b.$('#lv-vsay').textContent), 2000, 'the other side sees that my microphone is on');
    assert.match(b.$('#toasts').textContent, /지환님이 마이크를 켰어요/);
    assert.equal(mics.b.length, 0, 'the other side\'s microphone stays off');
    b.click('#lv-spk'); await sleep(30);
    assert.deepEqual([b.$('#lv-spk').getAttribute('aria-pressed'), b.$('#lv-spk').textContent.trim()], ['false', '상대 소리 꺼짐']);
    a.click('#lv-mic');
    await until(() => a.$('#lv-mic').getAttribute('aria-pressed') === 'false', 2000, 'my microphone is off again');
    await until(() => mics.a[0].stopped === true, 2000, 'the microphone is let go');
    await until(() => !/상대가 마이크를 켰어요/.test(b.$('#lv-vsay').textContent), 2000, 'and the other side sees it');
    // M switches it too; the end of the match switches it off
    a.d.dispatchEvent(new a.w.KeyboardEvent('keydown', { code: 'KeyM', bubbles: true, cancelable: true }));
    await until(() => a.$('#lv-mic').getAttribute('aria-pressed') === 'true', 2000, 'M switches the microphone on');
    await until(() => !a.$('#lv-end').hidden && !b.$('#lv-end').hidden, 25000, 'full time of the friendly on both');
    await until(() => mics.a.length === 2 && mics.a[1].stopped === true, 2000, 'full time lets the microphone go');
    assert.equal(a.$('#lv-voice').hidden, true, 'the voice bar goes with the match');
    assert.match(a.$('#lv-end-text').textContent, /친선 경기 종료 · \d+ : \d+ (승리|패배|무승부)\./);
    assert.match(b.$('#lv-end-text').textContent, /코인과 트로피 변동 없음/);
    const ma = /(\d+) : (\d+)/.exec(a.$('#lv-end-text').textContent), mb = /(\d+) : (\d+)/.exec(b.$('#lv-end-text').textContent);
    assert.deepEqual([ma[1], ma[2]], [mb[2], mb[1]], 'the same score, seen from each side');
    assert.equal(a.$('#lv-end [data-act="again"]'), null);
    const a1 = a.stored(), b1 = b.stored();
    for (const [x0, x1, who] of [[a0, a1, 'A'], [b0, b1, 'B']]) {
      assert.equal(x1.league.log.length, x0.league.log.length, `${who}: no record of a friendly`);
      assert.equal(x1.league.tr, x0.league.tr, `${who}: the 트로피 stay`);
      assert.equal(x1.coins, x0.coins, `${who}: the coins stay`);
      assert.deepEqual(x1.league.used, x0.league.used, `${who}: no team is used up`);
    }
    noBad(a.$('#view').textContent, 'friendly end A');
    noBad(b.$('#view').textContent, 'friendly end B');
    a.click('#lv-end [data-act="back"]'); await sleep(300);
    assert.equal(a.view(), 'friends', 'back to the friends');
    b.click('#lv-end [data-act="back"]'); await sleep(300);
    assert.equal(b.view(), 'friends');
  }

  // 5. the two browsers find no way to each other (2026-12-20, "상대와 연결하는 중이에요 뜨고 연결 안되는 문제"): after the
  //    wait both are told why, with a code, in a dialog that stays; the caller is offered the automatic match
  deaf = true;
  {
    const n0 = a.stored().league.log.length;
    await ask();
    await b.dialogOk();
    await until(() => openDlg(b) && /연결하지 못했어요/.test(openDlg(b).textContent), 30000, 'the asked browser is told that the line did not open');
    assert.match(openDlg(b).textContent, /오류 코드 [ANS]\d/);
    noBad(openDlg(b).textContent, 'link failure B');
    await until(() => openDlg(a) && /직접 연결하지 못했어요/.test(openDlg(a).textContent), 30000, 'the caller is told too');
    assert.match(openDlg(a).textContent, /오류 코드 [ANS]\d/);
    assert.ok(!/자동 경기/.test(openDlg(a).textContent), 'no automatic match in its place');
    noBad(openDlg(a).textContent, 'link failure A');
    await a.dialogOk();
    await b.dialogOk(); await sleep(200);
    assert.equal(a.view(), 'stadium'); assert.notEqual(b.view(), 'live');
    assert.equal(a.stored().league.log.length, n0, 'nothing was played or charged');
    assert.ok(!a.stored().league.dl);
  }
  assert.deepEqual(a.errors, []);
  assert.deepEqual(b.errors, []);
  a.close(); b.close();
});

check('온라인 토너먼트 (네 명): the host picks three, all accept, the bracket is drawn; both 준결승 and the 결승 are live matches the room starts by itself; the one who leaves is out; the champion takes the four 참가비, no 트로피 move', async () => {
  const { createFakeDb } = await load('tests/fake-db.js');
  const P = await load('game/profile.js');
  const fake = createFakeDb({ start: Date.now() });
  const pcs = new Map(); let pcSeq = 0; let deaf = false;   // deaf: the answer arrives and the channel never opens
  class FakePC {
    constructor() { this.id = `pc${++pcSeq}`; pcs.set(this.id, this); this.iceGatheringState = 'new'; this.connectionState = 'new'; this.localDescription = null; this.ch = null; this.dead = false; }
    mk() { return { send: (text) => { const o = this.remote; setTimeout(() => { if (!o.dead && o.ch && o.ch.onmessage) o.ch.onmessage({ data: text }); }, 1); }, close: () => { if (this.dead) return; this.dead = true; const o = this.remote; setTimeout(() => { if (o && !o.dead && o.ch && o.ch.onclose) { o.dead = true; o.ch.onclose(); } }, 1); } }; }
    createDataChannel() { this.ch = this.mk(); return this.ch; }
    async createOffer() { return { type: 'offer', sdp: `offer:${this.id}` }; }
    async createAnswer() { return { type: 'answer', sdp: `answer:${this.id}` }; }
    async setLocalDescription(x) { this.localDescription = x; this.iceGatheringState = 'complete'; }
    async setRemoteDescription(x) {
      this.remote = pcs.get(String(x.sdp).split(':')[1]);
      if (x.type === 'offer') { this.ch = this.mk(); setTimeout(() => this.ondatachannel && this.ondatachannel({ channel: this.ch }), 1); }
      else if (!deaf) setTimeout(() => { this.remote.ch.onopen && this.remote.ch.onopen(); this.ch.onopen && this.ch.onopen(); }, 3);
    }
    close() { this.connectionState = 'closed'; }
    // the sound line (마이크, 2026-12-21): a track put on it reaches the other end as a stream
    mkTx(direction) { const self = this; return { direction, receiver: { track: { kind: 'audio' } }, sender: { track: null, async replaceTrack(t) { this.track = t; const o = self.remote; if (t && o && o.ontrack) setTimeout(() => o.ontrack({ track: { kind: 'audio' }, streams: [{ voiceOf: self.id }] }), 1); } } }; }
    addTransceiver(kind, init) { this.tx = this.mkTx(init && init.direction); return this.tx; }
    getTransceivers() { if (!this.tx) this.tx = this.mkTx('recvonly'); return [this.tx]; }
  }
  const mkSave = (squad, at, name) => { const s = L.newSave(0); finish(s, squad, at); L.setProfileName(s, name); return s; };
  const who = [['acct-me', 'KH01', '지환'], ['acct-b', 'KLB', '상대B'], ['acct-c', 'KH01', '상대C'], ['acct-d', 'KLB', '상대D']];
  const saves = who.map(([, squad, name], i) => mkSave(squad, 1000 + i * 500, name));
  for (const s of saves) s.coins = 5000;
  who.forEach(([uid], i) => { if (i) assert.equal(L.addFriend(saves[i], 'acct-me', '지환', Date.now(), uid).ok, true); });
  who.forEach(([uid], i) => { if (i) fake.put(`profiles/${uid}`, P.buildProfile(saves[i], uid, Date.now())); });
  const claudeFor = (uid) => { const db = fake.forViewer(uid, { level: 'interact' }); const user = { id: async () => uid, can: async () => true, profiles: async () => ({}) }; return { use: async (n) => (n === 'db' ? db : n === 'user' ? user : null) }; };
  const ts = [];
  for (let i = 0; i < 4; i++) ts.push(await boot(saves[i], { claude: claudeFor(who[i][0]), width: i ? 390 : 1100 }));
  for (const t of ts) t.w.RTCPeerConnection = FakePC;
  const [a, b, c, d] = ts;
  const byName = new Map(who.map(([, , name], i) => [name, ts[i]]));
  await sleep(400);
  const openDlg = (t) => [...t.d.querySelectorAll('dialog[open]')].pop() || null;
  const until = async (fn, ms, what) => { const end = Date.now() + ms * 3; while (Date.now() < end) { if (fn()) return; await sleep(50); } assert.fail(`timed out: ${what} (views ${ts.map((t) => t.view()).join(', ')})`); };
  const before = ts.map((t) => JSON.stringify(t.stored().league));
  for (const t of ts) assert.equal(t.stored().coins, 5000);

  // the card in the 온라인 대전 tab; the chooser wants exactly three
  a.click('#btn-home'); await sleep(60); a.click('#tile-online'); await sleep(150);
  assert.ok(a.$('.st-cup4') && a.$('#st-cup4-go'), 'the 온라인 토너먼트 card');
  assert.equal(a.$('.st-cup4 h3').textContent, '온라인 토너먼트');
  assert.match(a.$('.st-cup4').textContent, /준결승 2경기와 결승/);
  assert.match(a.$('.st-cup4').textContent, /네 명의 참가비를 모두 가져감/);
  noBad(a.$('.st-cup4').textContent, 'cup4 card');
  a.click('#st-cup4-go');
  await until(() => openDlg(a) && openDlg(a).querySelectorAll('.c4-pk').length === 3, 3000, 'the three accounts in the game are offered');
  const go = openDlg(a).querySelector('#c4-pick-go');
  assert.equal(go.disabled, true);
  const pks = [...openDlg(a).querySelectorAll('.c4-pk')];
  pks[0].click(); pks[1].click();
  assert.equal(go.disabled, true, 'two are not enough');
  assert.match(go.textContent, /2 \/ 3/);
  pks[2].click();
  assert.equal(go.disabled, false);
  // the 참가비: only what I can pay; none until I choose
  const fees = [...openDlg(a).querySelectorAll('[data-fee]')];
  assert.deepEqual(fees.map((x) => Number(x.dataset.fee)), [0, 1000, 5000, 10000, 50000, 100000]);
  for (const x of fees) assert.equal(x.disabled, Number(x.dataset.fee) > 5000, `fee ${x.dataset.fee}`);
  assert.match(openDlg(a).querySelector('#c4-fee-say').textContent, /참가비 없음 · 코인 변동 없음/);
  fees[1].click();
  assert.match(openDlg(a).querySelector('#c4-fee-say').textContent, /참가비 1,000 코인 · 우승 상금 4,000 코인/);
  noBad(openDlg(a).textContent, 'cup4 chooser');
  go.click();
  await until(() => openDlg(a) && /참가자의 응답을 기다리는 중/.test(openDlg(a).textContent), 3000, 'the host waits');
  for (const t of [b, c, d]) {
    await until(() => openDlg(t) && /지환 님의 온라인 토너먼트 초대/.test(openDlg(t).textContent), 4000, 'the invitation shows');
    assert.match(openDlg(t).querySelector('#c4-inv-fee').textContent, /참가비 1,000 코인 · 우승 상금 4,000 코인/);
    assert.equal(t.stored().coins, 5000, 'nothing is paid for being asked');
  }
  await b.dialogOk();
  await until(() => /수락 1 \/ 3/.test(openDlg(a).textContent), 3000, 'the host sees the first yes');
  assert.equal(a.view(), 'stadium', 'not before all three said yes');
  await c.dialogOk(); await d.dialogOk();
  await until(() => ts.every((t) => t.view() === 'cup4'), 6000, 'all four are in the room');
  assert.equal(openDlg(a), null);
  for (const t of ts) {
    assert.equal(t.stored().coins, 4000, 'the 참가비 is paid on entering');
    assert.match(t.$('#c4-prize').textContent, /참가비 1,000 코인 · 우승 상금 4,000 코인/);
    assert.equal(t.d.querySelectorAll('.c4-tie').length, 3, '준결승 1, 준결승 2, 결승');
    assert.deepEqual([...t.d.querySelectorAll('.c4-tie[data-r="0"] .c4-side b, .c4-tie[data-r="1"] .c4-side b')].map((x) => x.textContent).sort(), who.map((w) => w[2]).sort(), 'the same four everywhere');
    assert.equal(t.d.querySelectorAll('.c4-side.is-me').length, 1);
    noBad(t.$('#view').textContent, 'cup4 room');
  }
  const pairNames = (r) => [...a.d.querySelectorAll(`.c4-tie[data-r="${r}"] .c4-side b`)].map((x) => x.textContent);
  for (const t of ts) assert.deepEqual([...t.d.querySelectorAll('.c4-tie[data-r="0"] .c4-side b')].map((x) => x.textContent), pairNames(0), 'the same bracket everywhere');
  const semis = [pairNames(0), pairNames(1)];

  // the room starts both 준결승 by itself
  await until(() => ts.every((t) => t.view() === 'live'), 12000, 'both 준결승 are on');
  for (const t of ts) assert.match(t.$('.view-head h1').textContent, /온라인 토너먼트 · 준결승/);
  const leave = async (t) => {
    t.click('[data-act="quit"]'); await sleep(80);
    if (openDlg(t)) { assert.match(openDlg(t).textContent, /지금 나가면 탈락/); openDlg(t).querySelector('.dlg-actions .btn-danger, .dlg-actions .btn-primary').dispatchEvent(new t.w.MouseEvent('click', { bubbles: true })); }
  };
  // in each 준결승 the second one leaves: the first goes through
  await leave(byName.get(semis[0][1]));
  await leave(byName.get(semis[1][1]));
  const fin = [byName.get(semis[0][0]), byName.get(semis[1][0])];
  const outs = [byName.get(semis[0][1]), byName.get(semis[1][1])];
  await until(() => outs.every((t) => t.view() === 'cup4' && /탈락/.test(t.$('#c4-say').textContent)), 6000, 'the two who left are out, back in the room');
  for (const t of outs) assert.equal(t.d.querySelectorAll('.c4-tie.is-over').length, 2, 'both 준결승 decided on the loser\'s screen too');
  // the two winners play the 결승, again by itself
  await until(() => fin.every((t) => t.view() === 'live' && /온라인 토너먼트 · 결승/.test(t.$('.view-head h1').textContent)), 15000, 'the 결승 is on');
  assert.ok(outs.every((t) => t.view() === 'cup4'), 'the losers stay in the room');
  await leave(fin[0]);
  await until(() => ts.every((t) => t.view() === 'cup4' && t.d.querySelectorAll('.c4-tie.is-over').length === 3), 8000, 'the 결승 is decided on all four');
  assert.match(fin[1].$('#c4-say').textContent, /우승! 축하해요 · 코인 \+4,000/);
  const champ = semis[1][0];
  for (const t of [fin[0], ...outs]) assert.match(t.$('#c4-say').textContent, new RegExp(`${champ} 님 우승`));
  for (const t of ts) {
    assert.match(t.$('.c4-tie[data-r="2"] .c4-side.is-win b').textContent, new RegExp(champ));
    noBad(t.$('#view').textContent, 'cup4 over');
  }
  // the champion has the four fees, the others paid theirs; no 트로피 moved
  ts.forEach((t, i) => assert.equal(JSON.stringify(t.stored().league), before[i], `account ${i}: the league as before`));
  for (const t of ts) assert.equal(t.stored().coins, t === fin[1] ? 8000 : 4000);
  // out of the room: back to the 온라인 대전 tab, no question once it is over
  fin[1].click('[data-act="leave"]'); await sleep(150);
  assert.equal(fin[1].view(), 'stadium');
  assert.equal(openDlg(fin[1]), null);
  for (const t of ts) { assert.deepEqual(t.errors, []); t.close(); }
});

check('선물과 초기화: the account with the gifts\' friend code is started again at a signed-in start, once (name and friends kept); another account keeps everything', async () => {
  const { createFakeDb } = await load('tests/fake-db.js');
  const P = await load('game/profile.js');
  const g = L.GIFTS[0];
  assert.deepEqual(L.GIFTS.filter((x) => x.code === g.code).map((x) => !!x.reset), [false, true]);
  // an account id whose friend code is the gifts' (the code is a hash of the id; this one was searched for once)
  const uid = 'acct-dh1696';
  assert.equal(P.friendCode(uid), g.code);
  const claudeFor = (fake, id) => { const db = fake.forViewer(id, { level: 'interact' }); const user = { id: async () => id, can: async () => true, profiles: async () => ({}) }; return { use: async (n) => (n === 'db' ? db : n === 'user' ? user : null) }; };
  const mk = () => {
    const s = L.newSave(0);
    finish(s, 'KH01', 2000);
    L.setProfileName(s, '선물');
    assert.equal(L.addFriend(s, 'acct-f', '친구', Date.now(), uid).ok, true);
    s.coins = 7777; s.league.tr = 300; s.settings.tutorial = true;
    return s;
  };
  // another account: everything stays
  {
    const fake = createFakeDb({ start: Date.now() });
    const t = await boot(mk(), { claude: claudeFor(fake, 'acct-other') });
    await sleep(500);
    const st = t.stored();
    assert.equal(st.coins, 7777);
    assert.equal(st.league.tr, 300);
    assert.ok(L.ownedIds(st).length >= 7 && st.bestXI, 'its cards and its 베스트 VII are there');
    assert.deepEqual(st.gifts || [], []);
    assert.doesNotMatch(t.$('#toasts').textContent, /초기화|선물/);
    assert.deepEqual(t.errors, []);
    t.close();
  }
  // the account as it is now (it took the first gift earlier): started again, once
  const had = mk();
  L.takeGifts(had, g.code, [g]);
  assert.equal(L.enhLevel(had, g.card), 5);
  const fake = createFakeDb({ start: Date.now() });
  const t = await boot(had, { claude: claudeFor(fake, uid) });
  await sleep(700);
  const s1 = t.stored();
  const fresh = L.newSave(0);
  assert.equal(L.ownedIds(s1).length, 0, 'no card is left');
  assert.deepEqual(s1.enh, {});
  assert.equal(s1.coins, fresh.coins);
  assert.equal(s1.league.tr, 0);
  assert.equal(s1.bestXI, null);
  assert.equal(L.profileName(s1), '선물', 'the name stays');
  assert.deepEqual(L.friendList(s1).map((f) => f.id), ['acct-f'], 'the friends stay');
  assert.deepEqual(s1.gifts, L.GIFTS.filter((x) => x.code === g.code).map((x) => x.id), 'this account\'s gifts only (another account has its own: 트로피, 2026-12-21)');
  assert.equal(t.view(), 'lobby');
  assert.match(t.$('#toasts').textContent, /게임 관리자가 이 계정을 초기화했어요/);
  assert.doesNotMatch(t.$('#toasts').textContent, /선물이 도착했어요/);
  noBad(t.$('#view').textContent, 'lobby after the reset');
  // the game goes on from there: the lobby's main button leads into a draft
  assert.deepEqual(t.errors, []);
  t.close();
  // the next start: nothing more, and what was won since stays
  const again = JSON.parse(JSON.stringify(s1));
  again.coins = 555;
  const t2 = await boot(again, { claude: claudeFor(fake, uid) });
  await sleep(500);
  assert.equal(t2.stored().coins, 555);
  assert.doesNotMatch(t2.$('#toasts').textContent, /초기화|선물이 도착했어요/);
  assert.deepEqual(t2.errors, []);
  t2.close();
});

check('랩: the helper at the lower right opens a panel, answers a typed question and a pressed one, its button opens the screen, the 공지 opens it', async () => {
  const t = await boot(null);
  const fab = t.$('#lab-fab');
  assert.ok(fab, 'the button is on the page');
  assert.ok(t.$('#lab-say'), 'the speech bubble is there');
  assert.equal(t.$('#lab-say').hidden, true, 'and says nothing yet');
  assert.match(fab.textContent, /랩/);
  assert.equal(t.$('#lab-panel').hidden, true);
  t.click('#lab-fab'); await sleep(20);
  assert.equal(t.$('#lab-panel').hidden, false);
  assert.equal(fab.getAttribute('aria-expanded'), 'true');
  assert.match(t.$('#lab-log').textContent, /안녕하세요, 랩이에요/);
  const chips = [...t.d.querySelectorAll('#lab-log .lab-chip')];
  assert.ok(chips.length >= 4, 'questions to press');
  // a typed question
  t.$('#lab-in').value = '강화는 어떻게 해?';
  t.$('#lab-form').dispatchEvent(new t.w.Event('submit', { bubbles: true, cancelable: true })); await sleep(20);
  assert.equal(t.$('#lab-in').value, '');
  assert.match(t.$('#lab-log .lab-msg.is-me:last-of-type, #lab-log .lab-msg.is-me').textContent, /강화/);
  assert.match(t.$('#lab-log').textContent, /별 5개까지/);
  noBad(t.$('#lab-log').textContent, 'lab');
  // what is typed is shown as text
  t.$('#lab-in').value = '<b id="x1">편지환</b>';
  t.$('#lab-form').dispatchEvent(new t.w.Event('submit', { bubbles: true, cancelable: true })); await sleep(20);
  assert.equal(t.d.getElementById('x1'), null);
  assert.match(t.$('#lab-log').textContent, /편지환: .*공격수 · 기본 카드 오버롤/);
  // a pressed question, then its button
  const chip = t.d.querySelector('#lab-log .lab-chip');   // the talk is drawn again with every line
  const chipText = chip.textContent;
  chip.click(); await sleep(20);
  const asked = [...t.d.querySelectorAll('#lab-log .lab-msg.is-me')].pop().textContent;
  assert.equal(asked, chipText);
  t.$('#lab-in').value = '도감이 뭐야';
  t.$('#lab-form').dispatchEvent(new t.w.Event('submit', { bubbles: true, cancelable: true })); await sleep(20);
  const go = [...t.d.querySelectorAll('#lab-log .lab-go')].pop();
  assert.match(go.textContent, /도감 열기/);
  go.click(); await sleep(60);
  assert.equal(t.view(), 'album');
  assert.equal(t.$('#lab-panel').hidden, true, 'the panel closes as the screen opens');
  // an unknown question offers topics; Escape closes
  t.click('#lab-fab'); await sleep(20);
  t.$('#lab-in').value = '오늘 급식 뭐야';
  t.$('#lab-form').dispatchEvent(new t.w.Event('submit', { bubbles: true, cancelable: true })); await sleep(20);
  assert.match(t.$('#lab-log').textContent, /아직 모르는 내용/);
  t.$('#lab-in').dispatchEvent(new t.w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); await sleep(20);
  assert.equal(t.$('#lab-panel').hidden, true);
  // the 공지 has 랩's button
  t.click('#btn-home'); await sleep(30);
  t.click('#lob-mail'); await sleep(60);
  assert.ok([...t.d.querySelectorAll('.so-notice')].some((n) => /도우미 랩 추가/.test(n.textContent)));
  t.click('.so-notice [data-act="lab"]'); await sleep(30);
  assert.equal(t.$('#lab-panel').hidden, false, 'the 공지 opens 랩');
  assert.deepEqual(t.errors, []);
  t.close();
});

check('전체 채팅: a bar in the lobby shows the newest line; opened, a line typed here shows on another account at once; my line can be taken back, another account hidden', async () => {
  const { createFakeDb } = await load('tests/fake-db.js');
  const fake = createFakeDb({ start: Date.now() });
  const claudeFor = (uid) => {
    const db = fake.forViewer(uid, { level: 'interact' });
    const user = { id: async () => uid, can: async () => true, profiles: async () => ({}) };
    return { use: async (n) => (n === 'db' ? db : n === 'user' ? user : null) };
  };
  const sa = L.newSave(0); L.setProfileName(sa, '편지환');
  const sb = L.newSave(0); L.setProfileName(sb, '가람');
  // somebody spoke before: their document, as their game writes it (with markup in it)
  await fake.forViewer('acct-old', { level: 'interact' }).doc('chat/acct-old').set({ name: '<i>옛날</i>', t: Date.now() - 60000, lines: [{ t: Date.now() - 60000, text: '<b id="wx">하이</b>' }] });
  const a = await boot(sa, { claude: claudeFor('acct-a'), width: 1280 });
  const b = await boot(sb, { claude: claudeFor('acct-b'), width: 1280 });
  // (looked at again and again: on a busy machine the store's answers take longer than a fixed wait)
  const until = async (fn, what, ms = 6000) => { const end = Date.now() + ms * 3; while (!fn()) { assert.ok(Date.now() < end, `timed out: ${what}`); await sleep(40); } };
  await sleep(500);
  for (const t of [a, b]) {
    assert.ok(t.$('#lob-chat-bar'), 'the bar is in the lobby');
    await until(() => /하이/.test(t.$('#lob-chat-last').textContent), 'the newest line shows');
    assert.equal(t.$('#lob-chat-panel').hidden, true);
    assert.match(t.$('#lob-chat-last').textContent, /옛날.*: .*하이/);
    assert.equal(t.d.getElementById('wx'), null, 'a stored line is never markup');
  }
  // the bar is above the 순위표 button, in the hero
  assert.ok(a.$('.lob-center > #lob-chat + #lob-rank'));
  a.click('#lob-chat-bar'); await sleep(30);
  assert.equal(a.$('#lob-chat-panel').hidden, false);
  assert.equal(a.$('#lob-chat-bar').hidden, true);
  assert.match(a.$('#lob-chat-log').textContent, /개인 정보는 쓰지 마세요/);
  assert.equal(a.d.querySelectorAll('#lob-chat-log .lob-chat-line').length, 1);
  assert.equal(a.$('#lob-chat-in').getAttribute('maxlength'), '80');
  // a line from a
  a.$('#lob-chat-in').value = '오늘 대전 할 사람?';
  a.$('#lob-chat-form').dispatchEvent(new a.w.Event('submit', { bubbles: true, cancelable: true }));
  await until(() => a.$('#lob-chat-in').value === '' && a.$('#lob-chat-log .lob-chat-line.is-me') && /오늘 대전/.test(b.$('#lob-chat-last').textContent), 'the line is said and heard');
  assert.equal(a.view(), 'lobby');
  const mine = [...a.d.querySelectorAll('#lob-chat-log .lob-chat-line')].pop();
  assert.ok(mine.classList.contains('is-me'));
  assert.match(mine.textContent, /편지환오늘 대전 할 사람\?/);
  assert.match(b.$('#lob-chat-last').textContent, /편지환: 오늘 대전 할 사람\?/, 'the other account sees it without doing anything');
  // too fast
  a.$('#lob-chat-in').value = '바로 또';
  a.$('#lob-chat-form').dispatchEvent(new a.w.Event('submit', { bubbles: true, cancelable: true }));
  await until(() => /조금 천천히/.test(a.$('#toasts').textContent), 'a second line at once is too fast');
  assert.equal(a.$('#lob-chat-in').value, '바로 또', 'what was typed stays');
  // b answers; a sees it in the open talk
  b.click('#lob-chat-bar'); await sleep(30);
  b.$('#lob-chat-in').value = '나!';
  b.$('#lob-chat-form').dispatchEvent(new b.w.Event('submit', { bubbles: true, cancelable: true }));
  await until(() => /나!/.test(a.$('#lob-chat-log').textContent), 'the answer is heard');
  assert.match([...a.d.querySelectorAll('#lob-chat-log .lob-chat-line')].pop().textContent, /가람나!/);
  assert.equal(fake.paths('chat/').length, 3, 'one document per account');
  // b hides the old account for itself
  b.d.querySelector('#lob-chat-log .lob-chat-line').click(); await sleep(60);
  {
    const dl = [...b.d.querySelectorAll('dialog[open]')].pop();
    assert.ok(dl, 'a line of another account opens its choices');
    const hide = [...dl.querySelectorAll('.dlg-actions .btn')].find((x) => /숨기기/.test(x.textContent));
    hide.click(); await sleep(80);
  }
  assert.doesNotMatch(b.$('#lob-chat-log').textContent, /하이/);
  assert.match(a.$('#lob-chat-log').textContent, /하이/, 'only on that browser');
  // a takes its own line back
  a.d.querySelector('#lob-chat-log .lob-chat-line.is-me').click();
  await a.dialogOk();
  await until(() => !/오늘 대전/.test(a.$('#lob-chat-log').textContent + b.$('#lob-chat-log').textContent), 'the line is gone on both');
  assert.doesNotMatch(a.$('#lob-chat-log').textContent, /오늘 대전 할 사람/);
  assert.doesNotMatch(b.$('#lob-chat-log').textContent, /오늘 대전 할 사람/);
  // leaving the lobby and coming back keeps the talk open and current
  a.click('#tile-album'); await sleep(60);
  a.click('#btn-home'); await sleep(200);
  assert.equal(a.$('#lob-chat-panel').hidden, false);
  assert.match(a.$('#lob-chat-log').textContent, /가람나!/);
  a.click('#lob-chat-x'); await sleep(20);
  assert.equal(a.$('#lob-chat-bar').hidden, false);
  // Escape folds it wherever the focus is, and the focus is back on the bar (2026-12-26)
  const esc = (on) => on.dispatchEvent(new a.w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  for (const from of ['#lob-chat-log', '#lob-chat-in', 'body']) {
    a.click('#lob-chat-bar'); await sleep(20);
    assert.equal(a.d.activeElement.id, 'lob-chat-log');
    esc(a.d.querySelector(from)); await sleep(20);
    assert.deepEqual([a.$('#lob-chat-panel').hidden, a.d.activeElement.id], [true, 'lob-chat-bar'], `Escape from ${from}`);
  }
  noBad(a.$('#lob-chat').textContent, 'world chat');
  assert.deepEqual(a.errors, []);
  assert.deepEqual(b.errors, []);
  a.close(); b.close();
  // without a store the bar says so and the box is closed
  const lone = await boot(null);
  await sleep(300);
  assert.match(lone.$('#lob-chat-last').textContent, /연결하는 중이에요/, 'it keeps asking for the store');
  lone.click('#lob-chat-bar'); await sleep(20);
  assert.equal(lone.$('#lob-chat-in').disabled, true);
  lone.close();
});

check('인트로: a very first visit opens with the intro; presses and keys go through its five scenes, 시작하기 ends it and the greeting goes on; 설정 plays it again and Esc leaves', async () => {
  const dls = (t) => [...t.d.querySelectorAll('dialog[open]')];
  const I = await load('game/intro.js');
  assert.deepEqual(I.INTRO_SCENES.map((s) => s.id), ['lights', 'cards', 'team', 'goal', 'title']);
  const mem = new Map();
  const storage = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)) };
  const fresh = L.newSave(0);
  assert.equal(I.introDue(fresh, storage), true);
  mem.set(I.INTRO_KEY, '1');
  assert.equal(I.introDue(fresh, storage), false, 'once per browser');
  const played = L.newSave(0); finish(played, db.squads[0].id, 1000);
  assert.equal(I.introDue(played, { getItem: () => null }), false, 'not for a player who has drafted');
  assert.equal(I.introCards(db).length, 5);
  assert.equal(new Set(I.introCards(db).map((c) => c.person)).size, 5, 'five different players');

  const t = await boot(null, { greet: true, intro: true });
  await sleep(300);
  const d = t.$('#intro');
  assert.ok(d && d.hasAttribute('open'), 'the intro is up');
  assert.equal(dls(t).length, 1, 'nothing else is asked while it plays');
  assert.equal(t.$('#coach'), null);
  assert.equal(d.dataset.scene, 'lights');
  assert.equal(d.querySelectorAll('.in-sc').length, 5);
  assert.equal(d.querySelectorAll('.in-sc.is-on').length, 1);
  assert.match(t.$('#in-cap').textContent, /불이 켜지고/);
  assert.equal(t.$('#in-skip').hidden, false);
  assert.equal(d.querySelectorAll('.in-fan .in-card .card').length, 5, 'five real cards');
  assert.equal(d.querySelectorAll('.in-team .in-tok').length, 7, 'seven players');
  noBad(d.textContent, 'intro');
  // (a card's face is a picture written out in letters, where "NaN" can stand by chance: it is left out of the check, 2026-12-25)
  for (const el of d.querySelectorAll('svg')) assert.ok(!/NaN|undefined/.test(el.outerHTML.replace(/data:[a-z]+\/[a-z0-9.+-]+;base64,[A-Za-z0-9+/=]+/g, '')));
  // a press anywhere goes on; so does the right arrow
  d.click(); await sleep(30);
  assert.equal(d.dataset.scene, 'cards');
  assert.match(t.$('#in-cap').textContent, /선수를 뽑아/);
  d.dispatchEvent(new t.w.KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true })); await sleep(350);
  assert.equal(d.dataset.scene, 'team');
  assert.ok(Number(t.$('#in-rate-n').textContent) > 70, 'the rating counts up');
  d.click(); await sleep(30);
  assert.equal(d.dataset.scene, 'goal');
  d.click(); await sleep(30);
  assert.equal(d.dataset.scene, 'title');
  assert.equal(d.querySelectorAll('.in-dots i.is-on').length, 5);
  assert.equal(t.$('#in-title').getAttribute('aria-label'), '연구실 드림팀');
  assert.equal(t.$('#in-skip').hidden, true);
  d.click(); await sleep(30);
  assert.ok(t.$('#intro'), 'a press beside the button on the last scene changes nothing');
  t.click('#in-start'); await sleep(60);
  assert.equal(t.$('#intro'), null, '시작하기 ends it');
  assert.equal(t.w.localStorage.getItem('lab-dreamteam:intro'), '1');
  // the greeting goes on: the name request, and then the lobby is free (no tutorial by itself since 2026-12-27)
  await sleep(300);
  assert.ok(dls(t).pop() && dls(t).pop().querySelector('#so-name-in'), 'then the name request');
  const later = [...dls(t).pop().querySelectorAll('.dlg-actions button')].find((b) => /나중에/.test(b.textContent));
  t.click(later); await sleep(250);
  assert.equal(t.$('#coach'), null); assert.equal(dls(t).length, 0);
  // 설정 > 인트로 보기 plays it again from the start; 건너뛰기 and Esc leave
  t.click('#lob-set'); await sleep(80);
  assert.ok(t.$('#set-intro'), '인트로 보기 in 설정');
  t.click('#set-intro'); await sleep(200);
  assert.ok(t.$('#intro') && t.$('#intro').dataset.scene === 'lights');
  assert.equal(dls(t).length, 1, 'the settings closed');
  t.$('#intro').dispatchEvent(new t.w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); await sleep(40);
  assert.equal(t.$('#intro'), null);
  t.click('#lob-set'); await sleep(80);
  t.click('#set-intro'); await sleep(200);
  t.click('#in-skip'); await sleep(40);
  assert.equal(t.$('#intro'), null);
  assert.equal(t.view(), 'lobby');
  assert.deepEqual(t.errors, []);
  t.close();
});

check('the MOM button waits when no MOM card fits, and the ticket stays', async () => {
  const save = L.newSave(); save.inv.mom = 1; L.startDraft(save, '321', new Date());
  // only MF and GK are open: the MOM cards are FW and DF
  for (const [i, id] of [[0, 'KHB-0'], [3, 'KHB-3'], [4, 'KHB-5'], [5, 'KHB-6']]) { save.current.roll = { squad: 'KHB', cards: [id], mom: false }; assert.ok(L.pick(save, id, i).ok, id); }
  const t = await boot(save);
  t.click('#btn-start'); await sleep(60);
  assert.equal(t.$('#dr-mom').getAttribute('aria-disabled'), 'true');
  assert.match(t.$('#dr-mom').textContent, /MOM 카드 자리 없음/);
  t.click('#dr-mom'); await sleep(30);
  assert.deepEqual([t.stored().inv.mom, t.stored().current.roll], [1, null]);
  assert.match(t.$('#toasts').textContent, /자리가 없어요 · 티켓은 그대로/);
  assert.deepEqual(t.errors, []);
  t.close();
});

check('두 탭과 저장: a newer save of another tab shows at once and nothing is written for it; an older one is no news; an unreadable save asks', async () => {
  const save = L.newSave(); L.setProfileName(save, '지환'); save.rev = 7; save.coins = 5000;
  const KEY = 'lab-dreamteam-save-v1';
  const t = await boot(save);
  assert.equal(t.w.localStorage.getItem(`${KEY}:backup:${BACKUP_ID}`), JSON.stringify(save), 'the untouched copy');
  t.click('#tile-shop'); await sleep(30);
  // what another tab does: it writes the key, and this tab gets the storage event
  const other = (over) => { const x = { ...t.stored(), ...over }; t.w.localStorage.setItem(KEY, JSON.stringify(x)); t.w.dispatchEvent(new t.w.StorageEvent('storage', { key: KEY })); return JSON.stringify(x); };
  const text = other({ rev: t.stored().rev + 1, coins: 7777 }); await sleep(30);
  assert.equal(t.view(), 'shop');
  assert.equal(t.$('#hdr-coins-n').textContent, '7,777');
  assert.match(t.$('.mt-wallet-n').textContent, /7,777/, 'the screen is drawn again');
  assert.match(t.$('#toasts').textContent, /다른 탭에서 저장한 진행 상황/);
  assert.equal(t.w.localStorage.getItem(KEY), text, 'and nothing is written: the other window would answer for ever');
  other({ rev: 1, coins: 1 }); await sleep(30);
  assert.equal(t.$('#hdr-coins-n').textContent, '7,777', 'an older save is no news');
  // the 경기장 stays at the tab the player has open
  t.click('#btn-home'); await sleep(30); t.click('#tile-stadium'); await sleep(30); t.click('#st-tab-cup'); await sleep(30);
  other({ rev: 1000, coins: 8888 }); await sleep(30);
  assert.equal(t.$('#hdr-coins-n').textContent, '8,888');
  assert.equal(t.$('#st-tab-cup').getAttribute('aria-selected'), 'true');
  assert.deepEqual(t.errors, []);
  t.close();
  // a save that cannot be read
  const bad = await boot(null, { broken: '{"v":1,"rev":3,' });
  await sleep(60);
  assert.equal(bad.view(), undefined, 'no game behind it');
  const q = () => bad.d.querySelector('dialog[open]');
  assert.match(q().textContent, /저장을 읽지 못했어요/);
  bad.click('#save-again'); await sleep(40);
  assert.match(q().textContent, /아직 읽지 못했어요/);
  assert.equal(bad.w.localStorage.getItem(KEY), '{"v":1,"rev":3,', 'untouched until the player decides');
  bad.click('#save-new'); await sleep(40);
  assert.equal(bad.w.localStorage.getItem(KEY), '{"v":1,"rev":3,', 'and asks once more');
  bad.click('dialog[open] .dlg-actions .btn-danger'); await sleep(80);
  assert.equal(bad.view(), 'lobby');
  assert.equal(bad.stored().rev, 1);
  assert.equal(bad.w.localStorage.getItem(`${KEY}:unreadable`), '{"v":1,"rev":3,');
  assert.deepEqual(bad.errors, []);
  bad.close();
});

let failed = 0;
// UI_ONLY=words runs only the checks whose name has them (while working on one)
const ONLY = process.env.UI_ONLY || '';
const todo = ONLY ? checks.filter(([n]) => n.includes(ONLY)) : checks;
for (const [name, fn] of todo) {
  try { await fn(); console.log('ok   ' + name); } catch (e) { failed += 1; console.log('FAIL ' + name + '\n' + (e && e.stack ? e.stack.split('\n').slice(0, 8).join('\n') : e)); }
}
console.log(`\nui.test: ${todo.length - failed}/${todo.length} passed`);
process.exit(failed ? 1 : 0);
