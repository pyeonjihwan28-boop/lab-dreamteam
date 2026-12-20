// tutorial.js - 튜토리얼 (the user's "튜토리얼도 나오게" and "메일에서 기존 플레이어도 튜토리얼 다시보게", 2026-12-20).
// A short walk through the game in one dialog: a picture, a title and two or three lines a step, with 이전 / 다음
// and the dots of the steps. It opens by itself once for a new player (app.js: the lobby, before the first
// finished draft), and on request from the 우편함's 공지 and from 설정. Closing it any way marks it seen
// (settings.tutorial). It only tells: it changes nothing else in the save and presses nothing for the player.

import * as L from './logic.js';
import { esc, iconHTML } from './components.js';
import { menuArtSVG } from './art.js';

/** The steps: id, title, en (the small label), art (a menu picture) or icon, and the lines. */
export const TUTORIAL_STEPS = Object.freeze([
  Object.freeze({
    id: 'hello', title: '연구실 드림팀에 온 걸 환영해요', en: 'WELCOME', icon: 'star',
    lines: Object.freeze([
      '연구실 선수 카드로 7명짜리 팀을 만들고, 경기장에서 겨루는 게임이에요.',
      '순서대로 한 번 훑어보면 바로 시작할 수 있어요.',
    ]),
  }),
  Object.freeze({
    id: 'draft', title: '플레이를 눌러 팀을 만들어요', en: 'DRAFT', icon: 'spin',
    lines: Object.freeze([
      '포메이션을 고른 뒤 스핀을 누르면 카드 4장이 나와요. 그중 1장을 골라 자리에 넣어요.',
      '7번 고르면 팀이 완성되고, 팀 평점에 따라 코인을 받아요.',
      '스핀은 무료예요. 케미가 높을수록 팀 평점이 올라가요.',
    ]),
  }),
  Object.freeze({
    id: 'stadium', title: '완성한 팀으로 경기장에 나가요', en: 'STADIUM', art: 'tour',
    lines: Object.freeze([
      '이기면 상금 코인과 트로피, 승리 팩을 받아요. 비기면 입장료를 돌려받아요.',
      '트로피가 쌓이면 더 높은 리그와 경기장이 열려요.',
      '지면 입장료와 트로피를 잃으니, 팀 경기력에 맞는 경기장을 골라요.',
    ]),
  }),
  Object.freeze({
    id: 'album', title: '카드는 도감에 모이고 강화돼요', en: 'ALBUM', art: 'album',
    lines: Object.freeze([
      '고른 카드와 팩에서 나온 카드는 모두 도감에 남아요.',
      '같은 카드가 여러 장이면 강화해서 더 강하게 만들 수 있어요.',
      '도감의 가장 강한 카드로 베스트 XI가 자동으로 짜여요. 베스트 XI는 입장료와 보상 절반으로 몇 번이든 출전해요.',
    ]),
  }),
  Object.freeze({
    id: 'coins', title: '코인을 모으고 써요', en: 'COINS', art: 'shop',
    lines: Object.freeze([
      '출석과 미션, 쿠폰으로 코인을 모아요.',
      '상점에서 카드 팩과 오늘의 스카우트 카드를 살 수 있어요.',
      '경기장에서 받은 승리 팩은 로비의 보관함에서 시간이 지나면 열려요.',
    ]),
  }),
  Object.freeze({
    id: 'people', title: '거래하고 친구와 이야기해요', en: 'TRADE & FRIENDS', art: 'friends',
    lines: Object.freeze([
      '거래소에서 남는 카드를 팔거나 다른 사람의 카드를 사요. 자동 판매로 바로 팔 수도 있어요.',
      '순위표나 친구 코드로 친구 요청을 보내고, 친구와 채팅해요.',
      '이 안내는 우편함의 공지와 설정에서 언제든 다시 볼 수 있어요.',
    ]),
  }),
]);

function artHTML(step) {
  if (step.art) {
    try { return `<span class="tut-art" aria-hidden="true">${menuArtSVG(step.art)}</span>`; } catch (err) { /* the icon below */ }
  }
  return `<span class="tut-art is-icon" aria-hidden="true">${iconHTML(step.icon || 'star', { size: 56 })}</span>`;
}

function stepHTML(i) {
  const steps = TUTORIAL_STEPS;
  const s = steps[i];
  const last = i === steps.length - 1;
  return `<div class="tut" data-step="${esc(s.id)}">
    ${artHTML(s)}
    <p class="tut-en" aria-hidden="true">${esc(s.en)}</p>
    <h3 class="tut-h" id="tut-h" tabindex="-1">${esc(s.title)}</h3>
    <ul class="tut-lines">${s.lines.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>
    <p class="tut-dots" role="img" aria-label="${esc(`${steps.length}단계 중 ${i + 1}단계`)}">${steps.map((x, k) => `<i${k === i ? ' class="is-on"' : ''}></i>`).join('')}</p>
    <div class="tut-nav">
      <button type="button" class="btn btn-ghost" data-tut="prev"${i === 0 ? ' disabled' : ''}>이전</button>
      <button type="button" class="btn btn-primary" data-tut="${last ? 'done' : 'next'}" id="tut-next">${last ? '시작하기' : '다음'}</button>
    </div>
  </div>`;
}

let open = false;

/** Whether the tutorial should open by itself: not seen yet and no finished draft (a new player). */
export function tutorialDue(save) {
  try {
    return !!save && !(save.settings && save.settings.tutorial === true) && !((Number(save.stats && save.stats.drafts) || 0) > 0);
  } catch (err) {
    return false;
  }
}

/**
 * Opens the tutorial at its first step. Resolves 'done' (the last step's 시작하기), 'skip' (closed early) or null
 * (already open / no dialog). Either way the save remembers that it was seen.
 */
export async function openTutorial(app) {
  if (open || !app || typeof app.dialog !== 'function') return null;
  open = true;
  let i = 0;
  let result = 'skip';
  try {
    await app.dialog({
      title: '튜토리얼',
      en: 'HOW TO PLAY',
      body: stepHTML(0),
      onOpen(d, close) {
        d.classList.add('tut-dlg');
        const body = d.querySelector('.dlg-body');
        const draw = () => {
          body.innerHTML = stepHTML(i);
          const h = body.querySelector('#tut-next');
          if (h) { try { h.focus({ preventScroll: true }); } catch (err) { /* ignore */ } }
        };
        body.addEventListener('click', (e) => {
          const b = e.target && e.target.closest ? e.target.closest('[data-tut]') : null;
          if (!b || b.disabled) return;
          const act = b.getAttribute('data-tut');
          if (act === 'done') { result = 'done'; close('done'); return; }
          if (act === 'next' && i < TUTORIAL_STEPS.length - 1) i += 1;
          else if (act === 'prev' && i > 0) i -= 1;
          else return;
          try { app.sfx('tick'); } catch (err) { /* no sound */ }
          draw();
        });
      },
    });
  } catch (err) {
    console.error('[tutorial]', err);
  } finally {
    open = false;
    try {
      if (app.save && L.setSetting(app.save, 'tutorial', true)) app.commit();
    } catch (err) {
      console.error('[tutorial] save', err);
    }
  }
  return result;
}
