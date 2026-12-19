// jsdom play-through of the one-file build: lobby -> stadium -> match -> cup -> records.
// Usage: node tests/ui-jsdom.mjs <repo root> [snapshot dir]   (after node tools/build-single.mjs)
// Needs the jsdom package somewhere node can find it; it is not a dependency of the game and is not
// installed by this repo. It checks behaviour only - jsdom draws nothing, so looks need a real browser.
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import assert from 'node:assert/strict';
const require = createRequire(import.meta.url);
const { JSDOM, VirtualConsole } = require('jsdom');
const ROOT = process.argv[2];
const SNAP = process.argv[3] || null;
const L = await import(join(ROOT, 'game/logic.js'));
const G = await import(join(ROOT, 'game/league.js'));
const D = await import(join(ROOT, 'game/data.js'));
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

async function boot(save, { width = 390, fast = true } = {}) {
  const errors = [];
  const vc = new VirtualConsole();
  vc.on('jsdomError', (e) => { if (!/Could not parse CSS|Not implemented: (HTMLCanvas|navigation|window.scrollTo)/.test(String(e.message))) errors.push('jsdomError: ' + (e.detail && e.detail.stack || e.message)); });
  vc.on('error', (...a) => errors.push('console.error: ' + a.map((x) => (x && x.stack) || String(x)).join(' ')));
  vc.on('warn', () => {});
  const dom = new JSDOM(html, {
    runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://example.test/game/', virtualConsole: vc,
    beforeParse(w) {
      if (save) { if (fast) save.settings.fast = true; w.localStorage.setItem('lab-dreamteam-save-v1', JSON.stringify(save)); }
      w.matchMedia = (q) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
      const P = w.HTMLDialogElement && w.HTMLDialogElement.prototype;
      if (P) {
        P.showModal = function () { this.setAttribute('open', ''); };
        P.show = P.showModal;
        P.close = function (v) { if (!this.hasAttribute('open')) return; this.removeAttribute('open'); if (v !== undefined) this.returnValue = v; this.dispatchEvent(new w.Event('close')); };
      }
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
  const dialogOk = async () => { await sleep(30); const dl = [...d.querySelectorAll('dialog[open]')].pop(); assert.ok(dl, 'a dialog is open'); const b = dl.querySelector('.dlg-actions .btn-primary') || dl.querySelector('.dlg-actions button'); if (process.env.DBG) console.log('dialog:', dl.querySelector('h2').textContent, '| button:', b.textContent, '| open dialogs', d.querySelectorAll('dialog[open]').length); click(b); await sleep(60); };
  const snap = (name) => { if (!SNAP) return; mkdirSync(SNAP, { recursive: true }); writeFileSync(join(SNAP, name + '.html'), d.documentElement.outerHTML); };
  return { dom, w, d, $, click, view, stored, dialogOk, errors, snap, close: () => w.close() };
}

const checks = [];
const check = (name, fn) => checks.push([name, fn]);
const noBad = (text, where) => { assert.ok(!/undefined|NaN|\[object/.test(text), `${where}: ${(/.{0,40}(undefined|NaN|\[object).{0,40}/.exec(text) || [''])[0]}`); };

check('a fresh save boots into the new lobby with every button', async () => {
  const t = await boot(null);
  assert.equal(t.view(), 'lobby');
  for (const id of ['lob-league', 'lob-coins', 'tile-album', 'tile-shop', 'tile-bestxi', 'tile-trade', 'tile-records', 'lob-star', 'tile-special', 'tile-tour', 'tile-stadium', 'tile-rewards', 'tile-missions', 'btn-start', 'tile-daily', 'tile-codes', 'tile-odds', 'tile-status', 'lob-set', 'lob-scout', 'lob-slots', 'lob-track']) assert.ok(t.$('#' + id), id);
  assert.match(t.$('#lob-league').textContent, /루키 리그/);
  assert.ok(t.$('#hdr').classList.contains('is-lobby'), 'the header hides its coins in the lobby');
  assert.match(t.$('#btn-start').textContent, /플레이/);
  assert.match(t.$('#btn-start').textContent, /드림팀 드래프트/);
  assert.equal(t.$('#lob-xi').hidden, true, 'no 베스트 XI pitch before the first draft');
  assert.equal(t.d.querySelectorAll('#lob-slots .lob-slot').length, 4, 'four slots');
  assert.equal(t.d.querySelectorAll('#lob-slots button.lob-slot').length, 0, 'no pack on a fresh save');
  assert.match(t.$('#lob-slots').textContent, /승리 팩 보관함 0 \/ 4/);
  assert.equal(t.d.querySelectorAll('#lob-track .lob-step').length, 5);
  assert.equal(t.d.querySelectorAll('#lob-track .lob-step.is-on').length, 1);
  // the buttons sit where the reference has them: left stack 기록실, 상점, 베스트 XI, then 도감 + 거래소
  assert.deepEqual([...t.d.querySelectorAll('.lob-stage > button')].map((b) => b.id), ['tile-records', 'tile-shop', 'tile-bestxi', 'tile-album', 'tile-trade', 'tile-special', 'tile-tour', 'tile-stadium']);
  t.click('#lob-set'); await sleep(30); assert.ok(t.d.querySelector('dialog[open]'), 'settings');
  {
    const dl = t.d.querySelector('dialog[open]');
    assert.ok(dl.querySelector('#set-sound') && dl.querySelector('#set-fast') && dl.querySelector('#set-status'), 'sound, fast, save status stay');
    for (const id of ['set-backup-text', 'set-backup-copy', 'set-restore-text', 'set-restore-btn', 'set-reset']) assert.equal(dl.querySelector('#' + id), null, id + ' is gone');
    assert.ok(!/백업|처음부터 다시/.test(dl.textContent), 'no backup or restart in settings');
  }
  await t.dialogOk();
  assert.equal(t.view(), 'lobby');
  t.click('#lob-track'); await sleep(20); assert.equal(t.view(), 'stadium'); assert.ok(!t.$('#hdr').classList.contains('is-lobby'), 'and shows them again elsewhere'); t.click('#btn-home'); await sleep(20);
  t.click('#lob-scout'); await sleep(20); assert.equal(t.view(), 'shop'); t.click('#btn-home'); await sleep(20);
  assert.match(t.$('#tile-special').textContent, /종료까지/);
  noBad(t.$('#view').textContent, 'lobby');
  t.snap('lobby-fresh');
  // every destination
  for (const [id, v] of [['tile-album', 'album'], ['tile-shop', 'shop'], ['tile-bestxi', 'bestxi'], ['tile-trade', 'trade'], ['tile-records', 'records'], ['tile-missions', 'missions'], ['tile-stadium', 'stadium'], ['tile-special', 'stadium'], ['tile-tour', 'stadium'], ['lob-league', 'stadium'], ['lob-coins', 'shop'], ['lob-star', 'bestxi']]) {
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
  t.click('#tile-odds'); await sleep(30); assert.ok(t.d.querySelector('dialog[open]')); await t.dialogOk();
  t.click('#tile-rewards'); await sleep(30); assert.ok(t.d.querySelector('dialog[open]'), 'the daily reward dialog (claimable on a fresh save)');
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
  const res = L.finishDraft(save, now);           // lastResult stays: the app boots into the result
  const t = await boot(save, { fast: false });
  assert.equal(t.view(), 'draft');
  await sleep(200);
  const btn = t.$('#dr-stadium');
  assert.ok(btn, 'the result screen has the 출전 button');
  assert.ok(!t.$('#dr-cup'));
  t.click(btn); await sleep(30);
  assert.equal(t.view(), 'stadium');
  assert.match(t.$('.st-team').textContent, /방금 뽑은 팀/);
  const coins0 = t.stored().coins;
  t.click('.st-card[data-id="s1"] .st-go'); await t.dialogOk();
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
  assert.ok(t.$('#st-draft'), 'no team left');
  // a reload cannot undo it
  const t2 = await boot(t.stored());
  t2.click('#tile-stadium'); await sleep(20);
  assert.ok(t2.$('#st-draft'));
  assert.deepEqual(t.errors, []); assert.deepEqual(t2.errors, []);
  t.close(); t2.close();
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
  assert.match(t.$('#tile-stadium').textContent, /3/);
  assert.match(t.$('#lob-star').textContent, /대표 선수/);
  // the 베스트 XI on its pitch in the middle of the hero; pressing it opens the 베스트 XI screen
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
  }
  t.click('#btn-home'); await sleep(30);
  assert.equal(t.view(), 'lobby');
  t.snap('lobby-teams');
  t.click('#tile-stadium'); await sleep(20);
  assert.equal(t.view(), 'stadium');
  assert.ok(t.$('#st-team-sel'), 'a team picker when several wait');
  assert.equal(t.$('#st-team-sel').options.length, 3);
  // pick the starred team and play s2 until a win promotes (new boot each time to try seeds is not possible: just play)
  t.$('#st-team-sel').value = String(r2.at);
  t.$('#st-team-sel').dispatchEvent(new t.w.Event('change', { bubbles: true }));
  await sleep(20);
  assert.match(t.$('.st-team').textContent, /강화 별 포함/);
  t.click('.st-card[data-id="s2"] .st-go'); await t.dialogOk();
  await sleep(40);
  assert.equal(t.$('#st-result').hidden, false, 'fast setting: the result at once');
  const s1 = t.stored();
  const e = s1.league.log[0];
  if (e.r === 'W') { assert.equal(s1.league.lv, 2); assert.match(t.$('.st-res-lg').textContent, /주전 리그.*승격/); }
  t.snap('match-2');
  // copy button
  t.click('#st-copy'); await sleep(30);
  for (const dl of t.d.querySelectorAll('dialog[open]')) dl.close();
  // tournament
  t.click('#st-list'); await sleep(20);
  t.click('#st-tab-cup'); await sleep(20);
  const coins = t.stored().coins;
  t.click('.st-cup[data-id="t1"] [data-act="refresh"]'); await sleep(20);
  assert.equal(t.stored().league.cups.t1, 1);
  assert.equal(t.stored().coins, coins, 'the first refresh of the day is free');
  t.click('.st-cup[data-id="t1"] [data-act="cup"]'); await t.dialogOk();
  assert.ok(t.$('.st-run'), 'the run panel');
  assert.equal(t.stored().coins, coins - 100);
  assert.ok(t.stored().league.run);
  t.snap('cup-run');
  let rounds = 0;
  while (t.$('#st-cup-next') && rounds < 4) {
    t.click('#st-cup-next'); await sleep(40);
    rounds += 1;
    assert.equal(t.$('#st-result').hidden, false);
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
  // best xi screen has no cup button
  t.click('#btn-home'); await sleep(20); t.click('#tile-bestxi'); await sleep(30);
  assert.ok(!t.$('[data-cup]'));
  t.click('.mt-cup-go[data-act="stadium"]'); await sleep(20);
  assert.equal(t.view(), 'stadium');
  assert.deepEqual(t.errors, []);
  t.close();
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

check('no coins, no spin (never free): the draft waits, the button says why, coins bring it back', async () => {
  const save = L.newSave();
  save.coins = 5;
  L.startDraft(save, '321', new Date());
  const t = await boot(save);
  assert.equal(t.view(), 'draft');
  const btn = t.$('#dr-spin');
  assert.ok(btn, 'the spin button');
  assert.ok(btn.classList.contains('is-short'), 'marked short');
  assert.ok(!/무료/.test(t.$('#view').textContent), 'nothing is called free');
  assert.match(t.$('#dr-free').textContent, /코인이 10개 있어야/);
  t.click('#dr-spin'); await sleep(60);
  assert.equal(t.stored().coins, 5);
  assert.equal(t.stored().current.roll, null, 'no cards came');
  assert.equal(t.stored().current.spins, 0);
  assert.deepEqual(t.errors, []);
  t.close();
  // the lobby line says the coins are short; the formation picker says how many spins the coins buy
  const s2 = L.newSave();
  s2.coins = 35;
  const t2 = await boot(s2);
  assert.equal(t2.view(), 'lobby');
  assert.ok(!/무료/.test(t2.$('#lob-sub').textContent));
  t2.click('#btn-start'); await sleep(60);
  const dl = t2.d.querySelector('dialog[open]');
  assert.ok(dl, 'the formation picker');
  assert.match(dl.textContent, /한 판 70코인/);
  assert.match(dl.textContent, /스핀 3번/);
  assert.ok(!/무료/.test(dl.querySelector('.dr-fpick-cost').textContent));
  assert.deepEqual(t2.errors, []);
  t2.close();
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
  assert.equal(t.view(), 'draft');
  const tagOf = (id) => t.d.querySelector(`.dr-cs[data-card="${id}"] .dr-newtag`);
  assert.ok(tagOf(multi), 'a card not in the 도감 wears NEW');
  assert.equal(tagOf(owned), null, 'a card already in the 도감 does not');
  assert.equal(t.d.querySelectorAll('#dr-cards .dr-newtag').length, 3);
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

let failed = 0;
for (const [name, fn] of checks) {
  try { await fn(); console.log('ok   ' + name); } catch (e) { failed += 1; console.log('FAIL ' + name + '\n' + (e && e.stack ? e.stack.split('\n').slice(0, 8).join('\n') : e)); }
}
console.log(`\nui.test: ${checks.length - failed}/${checks.length} passed`);
process.exit(failed ? 1 : 0);
