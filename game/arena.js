// arena.js - 아레나 (2026-12-26): the screen of the run of rounds that league.js playArena keeps.
// The owner's words: "아레나라는 메뉴를 메인 메뉴에 새로 만들어서 넣어", "1라운드 이기면 다음 라운드로 넘어가는거야", "대결 포기하면 그 금액 받고",
// "기존 그 라운드 승리시 받는 금액의 2배", "입장료 내야되", "라운드별 추천 OVR ... 실제 플레이어 중에 가장 비슷한 플레이어를 그 라운드 상대로".
// "아레나에서 실제 플레이어랑 붙을떄 진짜 온라인으로 플레이하게", "접속한 사람만 만나게": a round against a player is a hand-played online match (live.js) with one who is
// in the game now; when nobody is, or the one asked does not come, the round is an automatic match against a lab team, shown as the matches of the 경기장 are.
import * as G from './league.js';
import { esc, fmt, coinHTML } from './components.js';
import { headHTML } from './meta.js';
import { hashStr } from './data.js';
import { buildScenes } from './highlight.js';
import { createReel } from './view/reel.js';
import { inviteDuel } from './live.js';

const A = { root: null, app: null, gen: 0, busy: false, pool: undefined, me: '', rival: null, res: null, reel: null, score: [0, 0], shown: false, no: new Set() };

const sfx = (name) => { try { A.app.sfx(name); } catch (err) { /* no sound */ } };
const store = () => { try { A.app.store.save(A.app.save); } catch (err) { console.error('[arena] store.save', err); } };

/** The profiles of those who are in the game now (one query, profile.js online()), or null when they cannot be read. */
async function loadPool(app) {
  const ps = app.profiles;
  if (!ps || typeof ps.online !== 'function') return null;
  try {
    const [me, r] = await Promise.all([ps.myId().catch(() => null), ps.online()]);
    A.me = typeof me === 'string' ? me : '';
    return r && r.ok ? r.profiles : null;
  } catch (err) { return null; }
}

/** So many of the nearest are drawn from. */
export const NEAR = 5;
/** Of the accounts in `pool` one of the NEAR nearest to the round's 추천 오버롤 (league.js arenaRival), or null: with only the nearest, twenty people in one round all asked the same one. */
export function drawRival(save, pool, me, rng = Math.random) {
  const near = [];
  for (let left = pool; near.length < NEAR;) {
    const r = G.arenaRival(save, left, me);
    if (!r) break;
    near.push(r);
    left = left.filter((p) => p.uid !== r.uid);
  }
  return near.length ? near[Math.floor(rng() * near.length)] : null;
}
/** The one to meet, and not one who has just said no. */
const pickRival = () => { A.rival = Array.isArray(A.pool) ? drawRival(A.app.save, A.pool.filter((p) => !A.no.has(p.uid)), A.me) : null; };
/** Asks who is here now and picks: as the screen opens, and again for each later round, when others have come and gone. */
function findRival() {
  const gen = A.gen, app = A.app;
  A.pool = undefined; A.rival = null;
  draw();
  loadPool(app).then((pool) => { if (gen !== A.gen || !A.root) return; A.pool = pool; pickRival(); draw(); });
}

function ladderHTML(info) {
  return `<ol class="ar-ladder">${info.rounds.map((r, i) => {
    const done = info.run && i < info.run.k, now = i === info.k && !(info.run && info.run.k >= info.rounds.length);
    return `<li class="ar-step${done ? ' is-done' : ''}${now ? ' is-now' : ''}"><b class="num">${r.no}</b><span class="ar-step-tx"><strong>${r.no}라운드</strong><small>추천 OVR <b class="num">${esc(r.rec)}</b></small></span><span class="ar-step-prize">${done ? '승리' : `+${fmt(r.prize)}`}</span></li>`;
  }).join('')}</ol>`;
}

function rivalHTML(info) {
  if (A.pool === undefined) return '<p class="ar-rival is-wait">상대를 찾는 중이에요</p>';
  const r = A.rival;
  if (!r) return `<p class="ar-rival"><b>연구실 팀</b><small>${A.pool ? '지금 접속 중인 플레이어가 없어서' : '지금은 다른 플레이어를 볼 수 없어서'} 추천 OVR ${esc(info.next.rec)}에 맞춘 연구실 팀과 자동 경기를 해요</small></p>`;
  return `<p class="ar-rival"><b>${esc(r.name)}</b><small>지금 접속 중인 플레이어 · 베스트 VII 경기력 <b class="num">${esc(r.power)}</b> · 수락하면 직접 조작하는 실시간 경기</small></p>`;
}

function resultHTML(res) {
  const m = res.match, pk = m.pk ? ` <small>(승부차기 ${m.pk[0]}:${m.pk[1]})</small>` : '';
  const goals = m.scorers.length ? `<ul class="ar-goals">${m.scorers.map((g) => `<li class="${g.team === 'DT' ? 'is-me' : 'is-opp'}"><span class="num">${esc(g.minute)}'</span> ${esc(g.name)}</li>`).join('')}</ul>` : '';
  const word = !A.shown ? '경기 중' : res.voided ? `${res.round}라운드 무효` : res.again ? `${res.round}라운드 무승부` : res.won ? `${res.round}라운드 승리` : `${res.round}라운드 패배`;
  let line = '';
  if (A.shown) {
    if (res.again) line = `<p class="ar-line">${res.voided ? '연결이 끊겨서 무효가 됐어요' : '비겼어요'}. 이 라운드를 다시 해요. 쌓인 금액은 그대로예요</p>`;
    else if (res.cleared) line = `<p class="ar-line is-good">마지막 라운드까지 이겼어요. ${coinHTML(res.paid)} 받았어요</p>`;
    else if (res.won) line = `<p class="ar-line is-good">+${fmt(res.prize)} · 쌓인 금액 ${coinHTML(res.pot)}</p>`;
    else line = `<p class="ar-line is-bad">${res.lost ? `쌓인 금액 ${fmt(res.lost)}코인을 잃었어요` : '쌓인 금액이 없어서 잃은 코인은 없어요'}</p>`;
  }
  return `<section class="ar-res" aria-live="polite">
    <p class="ar-res-word${A.shown && !res.again ? (res.won ? ' is-good' : ' is-bad') : ''}">${word}</p>
    <p class="ar-score"><span>드림팀</span><b class="num" id="ar-gf">${A.shown ? m.gf : A.score[0]}</b><i>:</i><b class="num" id="ar-ga">${A.shown ? m.ga : A.score[1]}</b><span>${esc(res.opp.short)}</span>${A.shown ? pk : ''}</p>
    ${res.live ? '<p class="ar-live">직접 조작한 실시간 경기</p>' : '<div class="ar-hl st-hl" id="ar-hl" hidden></div>'}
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
      <li>상대는 지금 접속 중인 플레이어 가운데 그 라운드 추천 OVR에 가까운 다섯 명 중 한 명이에요. 수락하면 실시간으로 직접 붙어요</li>
      <li>접속 중인 플레이어가 없거나 응하지 않으면 연구실 팀과 자동 경기를 해요</li>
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
  A.root.innerHTML = `<div class="wrap mt-wrap">${html(A.app)}</div>`;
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
  findRival();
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
      text: `${A.rival ? `${A.rival.name} 님에게 실시간 경기를 신청해요. ` : ''}이기면 ${fmt(info.next.prize)}코인이 쌓여요.${info.pot ? ` 지면 쌓인 ${fmt(info.pot)}코인을 잃어요.` : ` 오늘 ${info.day.used + 1}번째 도전이에요.`}`,
      ok: first ? '입장' : '도전', cancel: '취소',
    });
    if (!ok || !A.root) return;
    endFilm();
    let auto = !A.rival;
    if (A.rival) {
      // a player who is in the game: asked for a hand-played match; live.js books the round and comes back here with it
      const rival = A.rival, live = await inviteDuel(app, { rival, at: G.BESTXI_AT, bet: 0, arena: true });
      if (live.ok) return;
      if (!A.root) return;
      A.no.add(rival.uid); findRival();
      if (live.reason === 'cancel' || live.reason === 'team') return;
      auto = await app.confirm({ title: `${rival.name} 님과 연결되지 않았어요`, text: '이번 라운드를 연구실 팀과 자동 경기로 할까요?', ok: '연구실 팀과 경기', cancel: '닫기' });
      if (!auto || !A.root) return;
    }
    const res = G.playArena(app.save, null, Math.random, app.now());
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
    findRival();
  } finally { A.busy = false; draw(); }
}

export const arenaView = {
  id: 'arena',
  render(root, params, app) {
    A.root = root; A.app = app; A.gen += 1; A.busy = false; A.res = null; A.shown = false; A.pool = undefined; A.rival = null; A.no = new Set();
    // back from a round against a player (live.js): its result; and a round that kicked off there and never ended is lost
    if (params && params.shown && params.shown.arena) { A.res = params.shown; A.shown = true; }
    else { const gone = G.arenaLiveLost(app.save); if (gone) { store(); app.toast(gone.lost ? `끝내지 않은 아레나 경기가 있어서 패배로 기록됐어요 · 쌓인 ${fmt(gone.lost)}코인을 잃었어요` : '끝내지 않은 아레나 경기가 있어서 패배로 기록됐어요', { kind: 'bad' }); } }
    root.onclick = (e) => {
      const b = e.target instanceof Element ? e.target.closest('[data-act]') : null;
      if (!b || b.disabled) return;
      if (b.dataset.act === 'home') { sfx('click'); app.go('lobby'); }
      else if (b.dataset.act === 'play') play().catch((err) => console.error('[arena] play', err));
      else if (b.dataset.act === 'out') cashOut().catch((err) => console.error('[arena] out', err));
    };
    findRival();
  },
  leave() { A.gen += 1; endFilm(); A.root = null; },
};
