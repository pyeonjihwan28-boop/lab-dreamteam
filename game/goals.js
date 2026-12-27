// goals.js - 미션, 이번 주 도전, 업적, 출석 보상 and 칭호 고르기 (SPEC 3.15). Was part of meta.js until 2026-12-23.

import * as logic from './logic.js';
import { weekStatus } from './goal-rules.js';
import { WEEK_REWARD } from './goal-data.js';
import * as TK from './tickets.js';
import { ticketRewardHTML, ticketCellHTML, ticketToast } from './ticket-view.js';
import { takeNewest } from './hub.js';
import { esc, fmt, coin, ico, pct, clamp, num, untilMidnight, sfx, whole, rewardOf, rewardWords, rewardText, rewardSum, rewardHTML, titleOf, titleBadge, rewardToasts, headHTML, secHead, mount, rerender, bind, modals } from './meta.js';

/** tickets: what a claim would bring on top (오늘의 미션, tickets.js), or null. */
function misRowHTML(m, kind, tickets = null) {
  const target = Math.max(1, num(m.target, 1));
  const prog = clamp(num(m.prog), 0, target);
  const p = pct(prog, target);
  const can = !!m.done && !m.claimed;
  const attr = kind === 'm' ? 'data-claim-m' : 'data-claim-a';
  const state = m.claimed ? 'is-claimed' : m.done ? 'is-done' : '';
  const label = m.claimed ? '받음' : m.done ? '받기' : '진행 중';
  // an achievement may give items and a 칭호 instead of coins (DEC-0014: the 베스트 VII goals past 95)
  const r = rewardOf(m, kind !== 'm');
  const items = !!(r.mom || r.pick || r.title);
  const words = kind === 'm' ? `${fmt(r.coins)} 코인${tickets ? ` · ${TK.words(tickets)}` : ''}` : rewardText(m).replace(/^\+/, '');
  return `<li class="mt-mis ${state}${items ? ' has-items' : ''}">
    <span class="mt-mis-ic" aria-hidden="true">${ico(m.claimed ? 'check' : kind === 'm' ? 'mission' : 'trophy', 22)}</span>
    <div class="mt-mis-body">
      <p class="mt-mis-text">${esc(m.text)}</p>
      <div class="mt-mis-prog"><span class="mt-meter" aria-hidden="true"><i style="width:${p}%"></i></span><span class="mt-mis-n">${fmt(prog)} / ${fmt(target)}</span></div>
    </div>
    <div class="mt-mis-side">
      <span class="mt-mis-rw">${items || !r.coins ? rewardHTML(r) || esc(rewardText(m, kind !== 'm')) : coin(r.coins)}${ticketRewardHTML(tickets)}</span>
      <button type="button" class="btn ${can ? 'btn-primary' : 'btn-ghost'} btn-sm mt-claim" ${attr}="${esc(m.id)}"${can ? '' : ' disabled'} aria-label="${esc(m.text)} 보상 ${esc(words)} ${label}">${m.claimed ? ico('check', 16) : ''}<span>${label}</span></button>
    </div>
  </li>`;
}

/** The week's prize as a row like an 업적's, for the sums. */
const WEEK_ROW = { rewardItems: WEEK_REWARD };
/** 이번 주 도전: the three goals of the week and their one prize. It has no end, so nothing here counts days down. */
function weekHTML(w, tickets = null) {
  if (!w) return '';
  const can = w.state === 'ready', taken = w.state === 'taken';
  return `<section class="mt-sec mt-week${can ? ' is-ready' : taken ? ' is-taken' : ''}" aria-labelledby="mt-week-h">
      ${secHead(w.name, 'THIS WEEK', 'mt-week-h')}
      <ul class="mt-week-list">${w.goals.map((g) => `<li class="mt-mis mt-week-g${taken ? ' is-claimed' : g.done ? ' is-done' : ''}">
        <span class="mt-mis-ic" aria-hidden="true">${ico(g.done ? 'check' : 'mission', 22)}</span>
        <div class="mt-mis-body"><p class="mt-mis-text">${esc(g.text)}</p>
          <div class="mt-mis-prog"><span class="mt-meter" aria-hidden="true"><i style="width:${g.pct}%"></i></span><span class="mt-mis-n">${fmt(g.n)} / ${fmt(g.of)}</span></div></div>
      </li>`).join('')}</ul>
      <div class="mt-week-foot">
        <p class="mt-week-say">${taken ? esc(w.say) : `<span class="mt-slant mt-slant-sm"><span>${w.done} / ${w.of} 달성</span></span> <span class="mt-dim">기한 없음</span>`}</p>
        <span class="mt-mis-rw">${rewardHTML(rewardOf(WEEK_ROW))}${ticketRewardHTML(tickets)}</span>
        <button type="button" class="btn ${can ? 'btn-primary' : 'btn-ghost'} btn-sm mt-claim" data-act="claim-week"${can ? '' : ' disabled'} aria-label="${esc(w.name)} 보상 ${esc(w.reward)}${tickets ? ` · ${esc(TK.words(tickets))}` : ''} ${taken ? '받음' : can ? '받기' : '진행 중'}">${taken ? ico('check', 16) : ''}<span>${taken ? '받음' : can ? '받기' : '진행 중'}</span></button>
      </div>
    </section>`;
}
const weekOf = (app) => quiet(() => weekStatus(app.save, app.now()), null);

function claimAll(app) {
  const got = [];
  const gotM = [];
  let tickets = null;
  for (const m of logic.missionsToday(app.save, app.now()) || []) {
    if (m.done && !m.claimed) {
      const r = logic.claimMission(app.save, m.id, app.now());
      if (r && r.ok) { gotM.push(m); tickets = TK.sum(tickets, r.tickets); }
    }
  }
  for (const a of logic.achievementList(app.save) || []) {
    if (a.done && !a.claimed) {
      const r = logic.claimAchievement(app.save, a.id);
      if (r && r.ok) got.push(a);
    }
  }
  const w = logic.claimWeek(app.save, app.now());
  if (w.ok) { got.push(w); tickets = TK.sum(tickets, w.tickets); }
  const n = got.length + gotM.length;
  if (n) {
    const sum = rewardSum(got);
    sum.coins += rewardSum(gotM, false).coins;
    sfx(app, sum.coins ? 'coin' : 'buy');
    app.commit();
    const words = rewardWords(Object.assign({}, sum, { titles: [] }), false);
    app.toast(words ? `보상 ${n}개 · ${words}을 받았어요` : `보상 ${n}개를 받았어요`, { kind: 'good', icon: sum.coins ? 'coin' : 'trophy' });
    ticketToast(app, tickets);
    for (const t of sum.titles) {
      sfx(app, 'fanfare');
      app.toast(`칭호 획득! ${t}`, { kind: 'good', icon: ico('crown', 20) });
    }
  }
}

function missionsRender(root, params, app) {
  const now = app.now();
  const ms = logic.missionsToday(app.save, now) || [];
  const ach = logic.achievementList(app.save) || [];
  const ds = logic.dailyStatus(app.save, now) || {};
  const readyM = ms.filter((m) => m.done && !m.claimed);
  const readyA = ach.filter((a) => a.done && !a.claimed);
  const week = weekOf(app);
  const readyW = week && week.state === 'ready' ? [WEEK_ROW] : [];
  const ready = [...readyM, ...readyA, ...readyW];
  const readySum = rewardSum([...readyA, ...readyW]);
  readySum.coins += rewardSum(readyM, false).coins;
  // (each of them as its own row promises it)
  const readyTk = readyM.reduce((a) => TK.sum(a, TK.waiting(app.save, TK.T.mission, 'm', now)), readyW.length ? TK.waiting(app.save, TK.T.week, 'w', now) : null);
  const msDone = ms.filter((m) => m.done).length;
  const achDone = ach.filter((a) => a.done || a.claimed).length; // reached, its reward taken or not
  const title = titleOf(app);

  const el = mount(root, 'mt-missions', `
    ${headHTML('미션', 'MISSIONS')}
    <section class="mt-paper mt-mis-band" aria-label="받을 보상">
      <span class="mt-paper-tag">받을 보상</span>
      <div class="mt-paper-body">
        ${ready.length ? `<p class="mt-ready"><b class="mt-ready-n">${ready.length}</b><span>개</span><span class="mt-ready-c">${rewardHTML(readySum, true)}${ticketRewardHTML(readyTk)}</span></p>
          <button type="button" class="btn btn-dark mt-claim-all" data-act="claim-all">${ico('check', 18)}<span>모두 받기</span></button>`
        : `<p class="mt-ready is-none">지금 받을 보상은 없어요 <span class="mt-dim-ink">미션을 깨면 여기서 받아요</span></p>`}
      </div>
    </section>
    <div class="mt-daily-row${ds.canClaim ? ' is-ready' : ''}">
      <span class="mt-daily-ic" aria-hidden="true">${ico('calendar', 24)}</span>
      <p class="mt-daily-t">${ds.canClaim ? `<b>출석 보상 ${num(ds.day, 1)}일째</b> <span class="mt-daily-c">${coin(num(ds.reward))}</span>${ticketRewardHTML(TK.waiting(app.save, TK.T.attend[num(ds.day, 1)], 'a', now))}` : `<b>오늘 출석 완료</b> <span class="mt-dim">${num(ds.streak)}번째 출석</span>`}</p>
      <button type="button" class="btn ${ds.canClaim ? 'btn-primary' : 'btn-ghost'} btn-sm" data-act="daily">${ds.canClaim ? '받으러 가기' : '출석 보기'}</button>
    </div>
    ${weekHTML(week, TK.waiting(app.save, TK.T.week, 'w', now))}
    <div class="mt-mis-cols">
      <section class="mt-sec" aria-labelledby="mt-daily-h">
        ${secHead('오늘의 미션', 'DAILY', 'mt-daily-h')}
        <p class="mt-sub"><span class="mt-slant mt-slant-sm"><span>${msDone} / ${ms.length} 완료</span></span> <span class="mt-dim">새 미션까지 ${esc(untilMidnight(now))}</span></p>
        <ul class="mt-mis-list">${ms.map((m) => misRowHTML(m, 'm', m.claimed ? null : TK.waiting(app.save, TK.T.mission, 'm', now))).join('')}</ul>
      </section>
      <section class="mt-sec" aria-labelledby="mt-ach-h">
        ${secHead('업적', 'ACHIEVEMENTS', 'mt-ach-h')}
        <p class="mt-sub"><span class="mt-slant mt-slant-sm"><span>${achDone} / ${ach.length} 달성</span></span> <span class="mt-dim">업적 보상은 한 번씩 받아요</span>${titleBadge(title, 'mt-mis-title')}</p>
        <ul class="mt-mis-list">${ach.map((a) => misRowHTML(a, 'a')).join('')}</ul>
      </section>
    </div>`);

  const redraw = () => rerender(root, el, () => missionsRender(root, params, app));
  bind(root, el, {
    app,
    click(e) {
      const m = e.target.closest('[data-claim-m]');
      if (m && !m.disabled) {
        const r = logic.claimMission(app.save, m.dataset.claimM, app.now());
        if (r && r.ok) {
          sfx(app, 'coin');
          app.commit();
          app.toast(`미션 보상 +${fmt(num(r.reward))} 코인`, { kind: 'good', icon: 'coin' });
          ticketToast(app, r.tickets);
        } else {
          sfx(app, 'error');
          app.toast(r?.reason || '아직 받을 수 없어요', { kind: 'bad' });
        }
        redraw();
        return;
      }
      const a = e.target.closest('[data-claim-a]');
      if (a && !a.disabled) {
        const row = (logic.achievementList(app.save) || []).find((x) => x && x.id === a.dataset.claimA);
        const r = logic.claimAchievement(app.save, a.dataset.claimA);
        if (r && r.ok) {
          // coins, MOM 티켓 / 카드 선택권 and a 칭호 (DEC-0014): the row says what it gave
          const sum = rewardSum(row ? [row] : []);
          if (!row) sum.coins = whole(r.reward);
          sfx(app, sum.coins ? 'coin' : 'buy');
          app.commit();
          rewardToasts(app, '업적 보상', sum);
        } else {
          sfx(app, 'error');
          app.toast(r?.reason || '아직 받을 수 없어요', { kind: 'bad' });
        }
        redraw();
        return;
      }
      const act = e.target.closest('[data-act]');
      if (!act) return;
      if (act.dataset.act === 'claim-all') {
        claimAll(app);
        redraw();
      } else if (act.dataset.act === 'claim-week') {
        const r = logic.claimWeek(app.save, app.now());
        if (r.ok) {
          const sum = rewardSum([r]);
          sfx(app, 'buy');
          app.commit();
          rewardToasts(app, '이번 주 도전 보상', sum);
          ticketToast(app, r.tickets);
        } else {
          sfx(app, 'error');
          app.toast(r.reason || '아직 받을 수 없어요', { kind: 'bad' });
        }
        redraw();
      } else if (act.dataset.act === 'daily') {
        sfx(app, 'click');
        Promise.resolve(modals.daily(app)).finally(redraw);
      }
    },
  });
}

function dailyModal(app) {
  const node = document.createElement('div');
  node.className = 'mt-dlg mt-daily';
  const draw = () => {
    const st = logic.dailyStatus(app.save, app.now()) || {};
    const rewards = Array.isArray(logic.DAILY_REWARDS) ? logic.DAILY_REWARDS : [];
    const day = clamp(num(st.day, 1), 1, rewards.length || 7);
    const doneUpTo = st.canClaim ? day - 1 : day;
    node.innerHTML = `
      <p class="mt-daily-lead">${st.canClaim
    ? `<b class="mt-green">${day}일째</b> 출석 보상을 받을 수 있어요`
    : '오늘 출석 보상을 받았어요. 내일 또 만나요'}</p>
      <ol class="mt-strip" aria-label="7일 출석 보상">${rewards.map((r, i) => {
    const d = i + 1;
    const state = d <= doneUpTo ? (d === day && !st.canClaim ? 'is-today is-done' : 'is-done') : (d === day && st.canClaim ? 'is-today' : '');
    const tk = TK.T.attend[d], had = d <= doneUpTo, on = TK.ON && tk && (had || d !== day || TK.waiting(app.save, tk, 'a', app.now())) ? tk : null;
    const label = `${d}일째 ${fmt(r)} 코인${on ? ` · ${TK.words(on)}` : ''}${d <= doneUpTo ? ' 받음' : d === day && st.canClaim ? ' 오늘' : ''}`;
    return `<li class="mt-day ${state}${d === rewards.length ? ' is-big' : ''}" aria-label="${esc(label)}">
          <span class="mt-day-d">DAY ${d}</span>
          <span class="mt-day-ic">${ico(d <= doneUpTo ? 'check' : 'coin', d === rewards.length ? 30 : 24)}</span>
          <b class="mt-day-r">${fmt(r)}</b>${on ? ticketCellHTML(on) : ''}
        </li>`;
  }).join('')}</ol>
      <p class="mt-daily-streak"><span class="mt-slant mt-slant-sm"><span>${num(st.streak)}번째 출석</span></span> <span class="mt-dim">7일을 채우면 다시 1일째 · 하루 쉬어도 이어짐</span></p>`;
    claim.className = `btn ${st.canClaim ? 'btn-primary' : 'btn-ghost'}`;
    claim.disabled = !st.canClaim;
    claim.innerHTML = st.canClaim ? `<span>받기</span> ${coin(num(st.reward))}` : '<span>내일 다시 받을 수 있어요</span>';
  };
  // 받기 stands beside 닫기 under the scrolling part: on a low window it lay below the edge and only 닫기 was seen (2026-12-26)
  const claim = document.createElement('button');
  claim.type = 'button';
  claim.id = 'daily-claim';
  draw();
  claim.onclick = () => {
    if (claim.disabled) return;
    const r = logic.claimDaily(app.save, app.now());
    if (r && r.ok) {
      sfx(app, 'coin');
      app.commit();
      app.toast(`출석 보상 ${num(r.day, 1)}일째 · ${fmt(num(r.reward))} 코인`, { kind: 'good', icon: 'coin' });
      ticketToast(app, r.tickets);
    } else {
      sfx(app, 'error');
    }
    draw();
    // a button that is off cannot keep the focus: 닫기 beside it takes it
    const next = claim.disabled ? claim.parentElement && claim.parentElement.querySelector('[data-dlg-i]') : claim;
    if (next) next.focus({ preventScroll: true });
  };
  return app.dialog({
    title: '출석 보상',
    en: 'DAILY',
    body: node,
    actions: [{ label: '닫기', kind: 'ghost', value: 'close' }],
    onOpen: (d) => { (d.querySelector('.dlg-actions') || node).appendChild(claim); },
  });
}

const quiet = (fn, d) => { try { const v = fn(); return v === undefined ? d : v; } catch (err) { return d; } };

/**
 * 칭호 고르기 (the user's "칭호 시스템 활성화 시키기", 2026-12-21): every 칭호 with the achievement that leaves it; the
 * ones I have can be worn, or the best one by itself (자동), or none. true when what I wear changed.
 */
async function titlesModal(app) {
  const rows = quiet(() => logic.titleList(app.save), []);
  const choice = quiet(() => logic.titleChoice(app.save), '');
  const before = quiet(() => logic.titleOf(app.save), '');
  const best = rows.filter((r) => r.have).pop();
  const row = (val, name, sub, o = {}) => `<li><button type="button" class="so-ttl${o.on ? ' is-on' : ''}${o.lock ? ' is-lock' : ''}" data-ttl="${esc(val)}"${o.lock ? ' disabled' : ''} aria-pressed="${o.on ? 'true' : 'false'}">`
    + `<span class="so-ttl-ic" aria-hidden="true">${ico(o.icon || (o.lock ? 'lock' : 'crown'), 20)}</span><span class="so-ttl-tx"><b>${esc(name)}</b><small>${esc(sub)}</small></span>`
    + `<span class="so-ttl-st">${o.on ? '착용 중' : o.lock ? '잠김' : '달기'}</span></button></li>`;
  let picked;
  const ok = await app.dialog({
    title: '칭호 고르기',
    en: 'TITLE',
    body: `<p class="so-ttl-lead">얻은 칭호 <b class="num">${rows.filter((r) => r.have).length} / ${rows.length}</b> · 업적 보상을 받으면 생김</p>
      <ul class="so-ttls" id="so-ttls">
        ${row('', '자동', best ? `가장 높은 칭호 · 지금 ${best.name}` : '가장 높은 칭호', { on: choice === '', icon: 'star' })}
        ${row(logic.TITLE_NONE, '칭호 없음', '표시하지 않기', { on: choice === logic.TITLE_NONE, icon: 'close' })}
        ${rows.map((r) => row(r.name, r.name, r.how, { on: choice === r.name && r.have, lock: !r.have })).join('')}
      </ul>`,
    actions: [{ label: '닫기', kind: 'ghost', value: false }],
    onOpen(dlg, close) {
      const box = dlg.querySelector('#so-ttls');
      if (!box) return;
      box.addEventListener('click', (e) => {
        const b = e.target && e.target.closest ? e.target.closest('[data-ttl]') : null;
        if (!b || b.disabled) return;
        picked = b.getAttribute('data-ttl');
        close(true);
      });
    },
  });
  if (ok !== true || picked === undefined) return false;
  takeNewest(app);
  const r = logic.setTitle(app.save, picked);
  if (!r.ok) { app.toast(r.reason, { kind: 'bad', icon: 'info' }); return false; }
  app.commit();
  app.toast(picked === logic.TITLE_NONE ? '칭호 표시 끔' : r.title ? `칭호 ${r.title} 착용` : '아직 얻은 칭호 없음', { kind: 'good', icon: 'check' });
  return r.title !== before || picked !== choice;
}

export const missionsView = { id: 'missions', render: missionsRender };

Object.assign(modals, {
  daily(app) {
    return dailyModal(app);
  },
  /** 칭호 고르기 (the profile's button): true when what I wear changed. */
  titles(app) {
    return titlesModal(app);
  },
});
