// arena.js - 아레나 (2026-12-26): the screen of the run of rounds that league.js playArena keeps.
// The owner's words: "아레나라는 메뉴를 메인 메뉴에 새로 만들어서 넣어", "1라운드 이기면 다음 라운드로 넘어가는거야", "대결 포기하면 그 금액 받고",
// "기존 그 라운드 승리시 받는 금액의 2배", "입장료 내야되", "라운드별 추천 OVR ... 실제 플레이어 중에 가장 비슷한 플레이어를 그 라운드 상대로".
// Every round is one automatic match of the 베스트 VII, shown as the matches of the 경기장 are (highlight.js scenes on view/reel.js).
import * as G from './league.js';
import { esc, fmt, coinHTML } from './components.js';
import { headHTML } from './meta.js';
import { hashStr } from './data.js';
import { buildScenes } from './highlight.js';
import { createReel } from './view/reel.js';

const A = { root: null, app: null, gen: 0, busy: false, pool: undefined, me: '', rival: null, res: null, reel: null, score: [0, 0], shown: false };

const sfx = (name) => { try { A.app.sfx(name); } catch (err) { /* no sound */ } };
const store = () => { try { A.app.store.save(A.app.save); } catch (err) { console.error('[arena] store.save', err); } };

/** Other accounts' profiles (the same lists the 온라인 대전 draws from), or null when none can be read. */
async function loadPool(app) {
  const ps = app.profiles;
  if (!ps || typeof ps.top !== 'function') return null;
  let me = null, lists = [];
  try {
    [me, ...lists] = await Promise.all([
      typeof ps.myId === 'function' ? ps.myId().catch(() => null) : null,
      ps.top('tr', { limit: 100 }).catch(() => null),
      ps.top('r', { limit: 100 }).catch(() => null),
    ]);
  } catch (err) { return null; }
  A.me = typeof me === 'string' ? me : '';
  if (!lists.some((r) => r && r.ok)) return null;
  const seen = new Set(), out = [];
  for (const r of lists) for (const p of r && r.ok && Array.isArray(r.profiles) ? r.profiles : []) {
    if (!p || typeof p.uid !== 'string' || p.uid === me || seen.has(p.uid)) continue;
    seen.add(p.uid); out.push(p);
  }
  return out;
}

const pickRival = () => { A.rival = Array.isArray(A.pool) ? G.arenaRival(A.app.save, A.pool, A.me) : null; };

function ladderHTML(info) {
  return `<ol class="ar-ladder">${info.rounds.map((r, i) => {
    const done = info.run && i < info.run.k, now = i === info.k && !(info.run && info.run.k >= info.rounds.length);
    return `<li class="ar-step${done ? ' is-done' : ''}${now ? ' is-now' : ''}"><b class="num">${r.no}</b><span class="ar-step-tx"><strong>${r.no}라운드</strong><small>추천 OVR <b class="num">${esc(r.rec)}</b></small></span><span class="ar-step-prize">${done ? '승리' : `+${fmt(r.prize)}`}</span></li>`;
  }).join('')}</ol>`;
}

function rivalHTML(info) {
  if (A.pool === undefined) return '<p class="ar-rival is-wait">상대를 찾는 중이에요</p>';
  const r = A.rival;
  if (!r) return `<p class="ar-rival"><b>연구실 팀</b><small>지금은 맞는 플레이어가 없어서 추천 OVR ${esc(info.next.rec)}에 맞춘 연구실 팀이 나와요</small></p>`;
  return `<p class="ar-rival"><b>${esc(r.name)}</b><small>실제 플레이어의 베스트 VII · 경기력 <b class="num">${esc(r.power)}</b></small></p>`;
}

function resultHTML(res) {
  const m = res.match, pk = m.pk ? ` <small>(승부차기 ${m.pk[0]}:${m.pk[1]})</small>` : '';
  const goals = m.scorers.length ? `<ul class="ar-goals">${m.scorers.map((g) => `<li class="${g.team === 'DT' ? 'is-me' : 'is-opp'}"><span class="num">${esc(g.minute)}'</span> ${esc(g.name)}</li>`).join('')}</ul>` : '';
  const word = !A.shown ? '경기 중' : res.won ? `${res.round}라운드 승리` : `${res.round}라운드 패배`;
  let line = '';
  if (A.shown) {
    if (res.cleared) line = `<p class="ar-line is-good">마지막 라운드까지 이겼어요. ${coinHTML(res.paid)} 받았어요</p>`;
    else if (res.won) line = `<p class="ar-line is-good">+${fmt(res.prize)} · 쌓인 금액 ${coinHTML(res.pot)}</p>`;
    else line = `<p class="ar-line is-bad">${res.lost ? `쌓인 금액 ${fmt(res.lost)}코인을 잃었어요` : '쌓인 금액이 없어서 잃은 코인은 없어요'}</p>`;
  }
  return `<section class="ar-res" aria-live="polite">
    <p class="ar-res-word${A.shown ? (res.won ? ' is-good' : ' is-bad') : ''}">${word}</p>
    <p class="ar-score"><span>드림팀</span><b class="num" id="ar-gf">${A.shown ? m.gf : A.score[0]}</b><i>:</i><b class="num" id="ar-ga">${A.shown ? m.ga : A.score[1]}</b><span>${esc(res.opp.short)}</span>${A.shown ? pk : ''}</p>
    <div class="ar-hl st-hl" id="ar-hl" hidden></div>
    ${A.shown ? goals : ''}
    ${line}
  </section>`;
}

function html(app) {
  const info = G.arenaInfo(app.save, app.now()), res = A.res, run = info.run;
  const head = headHTML('아레나', 'ARENA');
  if (!info.team) {
    return `${head}<section class="mt-sec ar"><p class="ar-none">베스트 VII가 있어야 아레나에 들어갈 수 있어요. 카드를 7장 모아 주세요.</p></section>`;
  }
  const rules = `<ul class="ar-rules">
      <li>베스트 VII로 한 라운드씩 이어서 대결해요. 이기면 다음 라운드로 가요</li>
      <li>입장료는 없고 하루 3번까지 도전해요. 이기면 그 경기장 승리 상금의 2배가 쌓여요</li>
      <li>포기하면 쌓인 금액을 받아요. 지면 쌓인 금액을 잃어요</li>
      <li>상대는 그 라운드 추천 OVR에 가장 가까운 실제 플레이어의 베스트 VII예요</li>
    </ul>`;
  const pot = `<p class="ar-pot"><span>쌓인 금액</span>${coinHTML(info.pot)}<small>${run ? `${run.k}라운드까지 승리` : '아직 시작 전'}</small><span class="ar-day${info.day.left <= 0 ? ' is-out' : ''}">오늘 <b class="num">${esc(info.day.used)}</b> / ${esc(info.day.max)}번</span></p>`;
  const playing = res && !A.shown;
  const next = info.next;
  const go = `<button type="button" class="btn btn-primary ar-go" data-act="play"${A.busy || playing || A.pool === undefined || !info.canPlay || info.wait ? ' disabled' : ''}><span>${next.no}라운드 ${run ? '도전' : '입장'}</span><i aria-hidden="true">·</i><span>이기면 +${fmt(next.prize)}</span></button>`;
  const out = run ? `<button type="button" class="btn btn-ghost ar-out" data-act="out"${A.busy || playing ? ' disabled' : ''}><span>포기하고 ${fmt(run.pot)}코인 받기</span></button>` : '';
  const why = info.wait ? `<p class="ar-why">${esc(info.wait)}</p>` : !info.canPlay ? `<p class="ar-why">${esc(G.ARENA_DAY_MSG)}</p>` : '';
  return `${head}
    <div class="ar">
      <section class="mt-sec ar-main">
        ${pot}
        ${res ? resultHTML(res) : ''}
        ${playing ? '' : `<div class="ar-next"><p class="ar-next-h">${next.no}라운드 상대 · 추천 OVR <b class="num">${esc(next.rec)}</b> · 내 경기력 <b class="num">${esc(info.team.power)}</b></p>${rivalHTML(info)}<div class="ar-acts">${go}${out}</div>${why}</div>`}
      </section>
      <section class="mt-sec ar-side">
        ${ladderHTML(info)}
        ${rules}
      </section>
    </div>`;
}

function draw() {
  if (!A.root) return;
  const keep = A.reel && A.reel.el ? A.reel.el : null;
  A.root.innerHTML = html(A.app);
  if (keep) { const box = A.root.querySelector('#ar-hl'); if (box) { box.hidden = false; box.append(keep); } }
}

function endFilm() { if (A.reel) { try { A.reel.destroy(); } catch (err) { /* ignore */ } } A.reel = null; }

async function film(res, gen) {
  const m = res.match, alive = () => A.root && gen === A.gen && A.res === res;
  const home = { name: '드림팀', short: '드림팀', players: res.team.players, formation: res.team.formation };
  const away = { name: res.opp.short, short: res.opp.short, players: res.opp.players, lab: res.opp.lab };
  const still = !!A.app.reducedMotion || A.app.fast === true;
  let scenes = [];
  if (!still) { try { scenes = buildScenes({ scorers: m.scorers, home, away, seed: hashStr(JSON.stringify([m.scorers, res.team.ids, res.opp.short])) }); } catch (err) { console.error('[arena] buildScenes', err); } }
  const box = A.root.querySelector('#ar-hl');
  if (box && scenes.length) {
    try { A.reel = createReel({ box, home, away: { ...away, formation: res.team.formation }, venue: res.def.art || 'night', cup: false, sfx, reduced: () => !!A.app.reducedMotion }); } catch (err) { console.error('[arena] createReel', err); A.reel = null; }
  }
  if (A.reel) {
    box.hidden = false;
    try {
      await A.reel.play(scenes, { seed: hashStr(JSON.stringify(m.scorers)), goal: (i) => {
        if (!alive()) return;
        const g = m.scorers[i]; if (!g) return;
        A.score[g.team === 'DT' ? 0 : 1] += 1;
        const a = A.root.querySelector('#ar-gf'), b = A.root.querySelector('#ar-ga');
        if (a) a.textContent = String(A.score[0]); if (b) b.textContent = String(A.score[1]);
      } });
      if (alive()) await A.reel.end({ score: [m.gf, m.ga], win: -1, pk: m.pk, stats: null });
    } catch (err) { console.error('[arena] film', err); }
  }
  if (!alive()) return;
  endFilm();
  A.shown = true;
  sfx(res.won ? (res.cleared ? 'fanfare' : 'record') : 'miss');
  pickRival();
  draw();
}

async function play() {
  const app = A.app;
  if (A.busy || (A.res && !A.shown)) return;
  const info = G.arenaInfo(app.save, app.now());
  if (!info.team) return;
  A.busy = true;
  try {
    const first = !info.run;
    const ok = await app.confirm({
      title: `${info.next.no}라운드에 ${first ? '입장' : '도전'}할까요?`,
      text: `이기면 ${fmt(info.next.prize)}코인이 쌓여요.${info.pot ? ` 지면 쌓인 ${fmt(info.pot)}코인을 잃어요.` : ` 오늘 ${info.day.used + 1}번째 도전이에요.`}`,
      ok: first ? '입장' : '도전', cancel: '취소',
    });
    if (!ok || !A.root) return;
    endFilm();
    const res = G.playArena(app.save, A.rival, Math.random, app.now());
    if (!res.ok) { sfx('error'); app.toast(res.reason, { kind: 'bad' }); draw(); return; }
    store();
    A.res = res; A.shown = false; A.score = [0, 0];
    sfx('spin');
    draw();
    film(res, A.gen).catch((err) => { console.error('[arena] film', err); A.shown = true; draw(); });
  } finally { A.busy = false; if (A.root && !(A.res && !A.shown)) draw(); }
}

async function cashOut() {
  const app = A.app, run = G.arenaRun(app.save);
  if (A.busy || !run || (A.res && !A.shown)) return;
  A.busy = true;
  try {
    const ok = await app.confirm({ title: '아레나를 포기할까요?', text: `쌓인 ${fmt(run.pot)}코인을 받고 끝내요. 다음에는 1라운드부터 다시 해요.`, ok: '포기하고 받기', cancel: '계속하기' });
    if (!ok || !A.root) return;
    const out = G.arenaCashOut(app.save);
    if (!out.ok) { app.toast(out.reason, { kind: 'bad' }); return; }
    store();
    A.res = null; A.shown = false;
    sfx('coin');
    app.toast(`${fmt(out.coins)}코인을 받았어요`, { kind: 'good' });
    pickRival();
  } finally { A.busy = false; draw(); }
}

export const arenaView = {
  id: 'arena',
  render(root, params, app) {
    A.root = root; A.app = app; A.gen += 1; A.busy = false; A.res = null; A.shown = false; A.pool = undefined; A.rival = null;
    const gen = A.gen;
    root.onclick = (e) => {
      const b = e.target instanceof Element ? e.target.closest('[data-act]') : null;
      if (!b || b.disabled) return;
      if (b.dataset.act === 'home') { sfx('click'); app.go('lobby'); }
      else if (b.dataset.act === 'play') play().catch((err) => console.error('[arena] play', err));
      else if (b.dataset.act === 'out') cashOut().catch((err) => console.error('[arena] out', err));
    };
    draw();
    loadPool(app).then((pool) => { if (gen !== A.gen || !A.root) return; A.pool = pool; pickRival(); draw(); }, () => { if (gen !== A.gen || !A.root) return; A.pool = null; draw(); });
  },
  leave() { A.gen += 1; endFilm(); A.root = null; },
};
