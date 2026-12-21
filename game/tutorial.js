// tutorial.js - 튜토리얼 (the user's "튜토리얼도 나오게" and "메일에서 기존 플레이어도 튜토리얼 다시보게", 2026-12-20;
// made again the same day at "튜토리얼 더 고퀄리티로 제작").
// A walk through the game in one dialog, ten steps. Every step has a scene drawn with the game's own pieces - real
// cards of the 도감, the stadium and menu pictures, the 플레이스타일 logos, a small pitch with a ball that is passed
// around and the keys of the hand-played match -, a title, two short lines and one tip. Above them a bar and
// "3 / 10" say how far it is; under them 건너뛰기, 이전 and 다음 (the arrow keys work too). The scenes move a
// little (base.css, only where the player has not asked for less motion).
// It opens by itself once for a new player (app.js: the lobby, before the first finished draft), and on request
// from the 우편함's 공지 and from 설정. Closing it any way marks it seen (settings.tutorial). It only tells: it
// changes nothing else in the save and presses nothing for the player.

import * as L from './logic.js';
import { esc, iconHTML, cardHTML, starsHTML, coinHTML } from './components.js';
import { menuArtSVG, stadiumArtSVG, packArtSVG, leagueBadgeSVG } from './art.js';
import { PLAYSTYLES, styleLogoSVG } from './playstyle.js';

/** The steps: id, title, en (the small label), scene (what is drawn), the lines and one tip. */
export const TUTORIAL_STEPS = Object.freeze([
  Object.freeze({
    id: 'hello', title: '연구실 드림팀에 온 걸 환영해요', en: 'WELCOME', scene: 'cards',
    lines: Object.freeze([
      '연구실 선수 카드로 7명짜리 팀을 만들고, 경기장에서 겨루는 게임이에요.',
      '카드를 모으고 강화해서 나만의 베스트 VII를 키워요.',
    ]),
    tip: '설명은 열 장면이에요. 방향키로도 넘길 수 있어요.',
  }),
  Object.freeze({
    id: 'draft', title: '플레이를 눌러 팀을 만들어요', en: 'DRAFT', scene: 'draft',
    lines: Object.freeze([
      '포메이션을 고르고 스핀을 누르면 카드 4장이 나와요. 그중 1장을 고르면 맞는 자리에 들어가요.',
      '7번 고르면 팀이 완성되고, 팀 평점에 따라 코인을 받아요.',
    ]),
    tip: '스핀은 무료예요. 같은 연구실 선수끼리 붙이면 케미가 올라 팀 평점이 높아져요.',
  }),
  Object.freeze({
    id: 'stadium', title: '완성한 팀으로 경기장에 나가요', en: 'STADIUM', scene: 'stadium',
    lines: Object.freeze([
      '이기면 상금 코인과 트로피, 승리 팩을 받아요. 비기면 입장료를 돌려받아요.',
      '트로피가 쌓이면 더 높은 리그와 경기장, 토너먼트가 열려요.',
    ]),
    tip: '지면 입장료와 트로피를 잃어요. 경기장마다 적힌 추천 오버롤을 보고 골라요.',
  }),
  Object.freeze({
    id: 'album', title: '카드는 도감에 모이고 강화돼요', en: 'ALBUM', scene: 'enhance',
    lines: Object.freeze([
      '고른 카드와 팩에서 나온 카드는 모두 도감에 남아요.',
      '같은 카드가 여러 장이면 강화해서 별을 붙여요. 별 하나마다 오버롤이 올라가요.',
    ]),
    tip: '별은 다섯 개까지예요. 등급이 높은 카드일수록 별 하나에 오버롤이 더 많이 올라요.',
  }),
  Object.freeze({
    id: 'bestxi', title: '베스트 VII는 자동으로 짜여요', en: 'BEST VII', scene: 'bestxi',
    lines: Object.freeze([
      '도감에서 가장 강한 카드로 베스트 VII가 알아서 채워져요.',
      '베스트 VII는 입장료와 보상 절반으로 몇 번이든 경기에 나갈 수 있어요.',
    ]),
    tip: '선수를 누르면 다른 카드로 직접 바꿀 수 있고, 자동 편성으로 되돌릴 수 있어요.',
  }),
  Object.freeze({
    id: 'live', title: '온라인 대전은 직접 조작해요', en: 'ONLINE MATCH', scene: 'live',
    lines: Object.freeze([
      '접속 중인 상대와 두 사람이 선수를 직접 움직이는 실시간 경기예요. 친구와는 친선 경기로 붙어요.',
      '공을 가진 선수, 공에 가장 가까운 선수를 내가 움직여요. 나머지는 알아서 뛰어요.',
    ]),
    tip: '상대가 없을 때는 컴퓨터와 연습할 수 있어요. 연습은 보상도 기록도 없어요.',
  }),
  Object.freeze({
    id: 'styles', title: '선수마다 플레이스타일이 있어요', en: 'PLAYSTYLE', scene: 'styles',
    lines: Object.freeze([
      '몇몇 선수는 자기만의 플레이스타일을 가지고 있어요. 카드 앞면과 경기 화면에 로고로 보여요.',
      '직접 조작하는 경기에서 슛, 패스, 드리블, 수비가 그 스타일대로 달라져요.',
    ]),
    tip: '경기 중에 스타일이 발동되면 그 선수 옆에 로고가 떠요.',
  }),
  Object.freeze({
    id: 'coins', title: '코인을 모으고 써요', en: 'COINS', scene: 'coins',
    lines: Object.freeze([
      '출석과 미션, 쿠폰으로 코인을 모아요. 상점에서 카드 팩과 오늘의 스카우트 카드를 살 수 있어요.',
      '경기장에서 받은 승리 팩은 로비의 보관함에서 시간이 지나면 열려요.',
    ]),
    tip: '등급이 높은 팩일수록 여는 데 오래 걸려요. 보관함이 꽉 차면 새 팩을 받지 못해요.',
  }),
  Object.freeze({
    id: 'people', title: '거래하고 친구와 이야기해요', en: 'TRADE & FRIENDS', scene: 'people',
    lines: Object.freeze([
      '거래소에서 남는 카드를 팔거나 다른 사람의 카드를 사요. 자동 판매로 바로 팔 수도 있어요.',
      '순위표나 친구 코드로 친구 요청을 보내고, 친구와 채팅해요. 소식은 우편함에 와요.',
    ]),
    tip: '친구 목록에서 친선 경기를 신청할 수 있어요. 코인도 트로피도 걸지 않아요.',
  }),
  Object.freeze({
    id: 'ready', title: '이제 시작해 볼까요', en: 'READY', scene: 'ready',
    lines: Object.freeze([
      '로비의 플레이 버튼을 눌러 첫 팀을 만들어 보세요.',
      '이 안내는 우편함의 공지와 설정에서 언제든 다시 볼 수 있어요.',
    ]),
    tip: '첫 목표 세 가지를 차례로 해 보면 게임이 손에 익어요.',
  }),
]);

/* ------------------------------------------------------------------ the scenes */

const cardsOf = (app) => {
  try { return app && app.db && Array.isArray(app.db.cards) ? app.db.cards : []; } catch (err) { return []; }
};
/** The best card of a tier (or of any), for the pictures: never a card the scene already shows. */
function pick(cards, tier, used) {
  const pool = cards.filter((c) => c && (!tier || c.tier === tier) && !used.has(c.id)).sort((a, b) => b.ovr - a.ovr);
  const c = pool[0] || cards.find((x) => x && !used.has(x.id)) || null;
  if (c) used.add(c.id);
  return c;
}
const card = (c, o = {}) => (c ? `<span class="tut-card${o.cls ? ` ${o.cls}` : ''}">${cardHTML(c, { size: o.size || 'sm', enh: o.enh || null })}</span>` : '');
const chip = (inner, cls = '') => `<span class="tut-chip${cls ? ` ${cls}` : ''}">${inner}</span>`;
const keycap = (label, wide = false) => `<kbd class="tut-key${wide ? ' is-wide' : ''}">${esc(label)}</kbd>`;
const art = (svg, cls = '') => `<span class="tut-pic${cls ? ` ${cls}` : ''}">${svg}</span>`;

/** The small pitch of the hand-played match: two kits, the ring under my player, a ball that is passed and shot. */
function livePitchSVG() {
  const me = (x, y) => `<circle cx="${x}" cy="${y}" r="3.4" fill="#ffffff" stroke="#121212" stroke-width=".8"/>`;
  const opp = (x, y) => `<circle cx="${x}" cy="${y}" r="3.4" fill="#f3727f" stroke="#121212" stroke-width=".8"/>`;
  return `<svg class="tut-live" viewBox="0 0 160 90" role="img" aria-label="직접 조작하는 경기의 작은 그림">
    <rect width="160" height="90" rx="6" fill="#1f7a3d"/>
    <g fill="#23893f"><rect x="0" width="20" height="90"/><rect x="40" width="20" height="90"/><rect x="80" width="20" height="90"/><rect x="120" width="20" height="90"/></g>
    <g fill="none" stroke="rgba(255,255,255,.75)" stroke-width="1">
      <rect x="5" y="5" width="150" height="80" rx="2"/><line x1="80" y1="5" x2="80" y2="85"/><circle cx="80" cy="45" r="11"/>
      <rect x="5" y="25" width="20" height="40"/><rect x="135" y="25" width="20" height="40"/>
    </g>
    <g stroke="#ffffff" stroke-width="1.6"><line x1="155" y1="36" x2="155" y2="54"/><line x1="5" y1="36" x2="5" y2="54"/></g>
    ${me(34, 45)}${me(58, 24)}${me(62, 66)}${me(96, 40)}${opp(112, 58)}${opp(126, 30)}${opp(148, 45)}
    <circle class="tut-ring" cx="58" cy="24" r="6" fill="none" stroke="#ffd23f" stroke-width="1.2" stroke-dasharray="3 2"/>
    <g class="tut-ball"><circle cx="0" cy="0" r="2.3" fill="#ffffff" stroke="#121212" stroke-width=".7"/></g>
  </svg>`;
}

/** The picture of a step: HTML for the .tut-scene box. Anything that fails falls back to an icon. */
function sceneHTML(step, app) {
  const cards = cardsOf(app);
  const used = new Set();
  try {
    switch (step.scene) {
      case 'cards': {
        const a = pick(cards, 'star', used), b = pick(cards, 'leg', used), c = pick(cards, 'ace', used);
        if (!a || !b || !c) break;
        return `<div class="tut-fan">${card(a, { cls: 'is-l' })}${card(b, { cls: 'is-m' })}${card(c, { cls: 'is-r' })}</div>`;
      }
      case 'draft': {
        const four = [pick(cards, 'reg', used), pick(cards, 'star', used), pick(cards, 'ace', used), pick(cards, 'rook', used)];
        if (four.some((x) => !x)) break;
        return `<div class="tut-offer">${four.map((c, i) => card(c, { size: 'xs', cls: i === 1 ? 'is-pick' : '' })).join('')}</div>
          <p class="tut-pips" role="img" aria-label="일곱 번 고르면 팀이 완성돼요">${[0, 1, 2, 3, 4, 5, 6].map((i) => `<i style="--i:${i}"></i>`).join('')}</p>`;
      }
      case 'stadium':
        return `${art(stadiumArtSVG('night'), 'is-wide')}
          <p class="tut-row">${chip(`${coinHTML(500)}`)}${chip(`${iconHTML('trophy', { size: 18 })}<span>트로피</span>`)}${chip(`<span class="tut-pack">${packArtSVG(3)}</span><span>승리 팩</span>`)}${chip(`<span class="tut-badge">${leagueBadgeSVG(3, { size: 26 })}</span><span>리그 승격</span>`)}</p>`;
      case 'enhance': {
        const c = pick(cards, 'star', used);
        if (!c) break;
        const gain = Number(L.enhGain(c.id)) || 0;
        return `<div class="tut-up">${card(c)}<span class="tut-arrow" aria-hidden="true">${iconHTML('chev-right', { size: 28 })}</span>${card(c, { cls: 'is-glow', enh: { level: 5, ovr: c.ovr + 5 * gain, base: c.ovr } })}</div>
          <p class="tut-row">${chip(`${starsHTML(1, { label: false })}<span>+${gain}</span>`)}${chip(`${starsHTML(5, { label: false })}<span>+${gain * 5}</span>`, 'is-gold')}</p>`;
      }
      case 'bestxi':
        return `${art(menuArtSVG('bestxi'), 'is-wide')}
          <p class="tut-row">${chip(`${iconHTML('star', { size: 18 })}<span>가장 강한 카드로 자동</span>`)}${chip(`${iconHTML('formation', { size: 18 })}<span>선수 눌러 교체</span>`)}${chip(`${iconHTML('reroll', { size: 18 })}<span>자동 편성</span>`)}</p>`;
      case 'live':
        return `${livePitchSVG()}
          <ul class="tut-keys" aria-label="조작 키">
            <li>${keycap('←')}${keycap('↑')}${keycap('↓')}${keycap('→')}<span>또는 W A S D로 이동</span></li>
            <li>${keycap('Space', true)}<span>짧게 패스, 길게 슛, 공이 없으면 태클</span></li>
            <li>${keycap('Shift', true)}<span>드리블로 수비수를 뚫기</span></li>
          </ul>`;
      case 'styles':
        return `<ul class="tut-styles" aria-label="플레이스타일 ${PLAYSTYLES.length}가지">${PLAYSTYLES.map((s) => `<li>${styleLogoSVG(s.id)}<span>${esc(s.name)}</span></li>`).join('')}</ul>`;
      case 'coins':
        return `${art(menuArtSVG('shop'), 'is-wide')}
          <p class="tut-row is-packs" role="img" aria-label="승리 팩 다섯 등급">${[1, 2, 3, 4, 5].map((g) => `<span class="tut-pack is-big" style="--i:${g - 1}">${packArtSVG(g)}</span>`).join('')}</p>`;
      case 'people':
        return `<div class="tut-two">${art(menuArtSVG('trade'))}${art(menuArtSVG('friends'))}</div>
          <p class="tut-row">${chip(`${iconHTML('coin', { size: 18 })}<span>거래소</span>`)}${chip(`${iconHTML('chat', { size: 18 })}<span>채팅</span>`)}${chip(`${iconHTML('mail', { size: 18 })}<span>우편함</span>`)}</p>`;
      case 'ready':
        return `<ol class="tut-goals" aria-label="첫 목표 세 가지">
            <li><b>1</b><span>플레이로 첫 팀 만들기</span></li>
            <li><b>2</b><span>경기장에서 첫 승 거두기</span></li>
            <li><b>3</b><span>같은 카드 두 장으로 첫 강화하기</span></li>
          </ol>`;
      default:
        break;
    }
  } catch (err) {
    console.error('[tutorial] scene', err);
  }
  return `<span class="tut-pic is-icon" aria-hidden="true">${iconHTML('star', { size: 56 })}</span>`;
}

function stepHTML(i, app) {
  const steps = TUTORIAL_STEPS;
  const s = steps[i];
  const last = i === steps.length - 1;
  const pct = Math.round(((i + 1) / steps.length) * 100);
  return `<div class="tut" data-step="${esc(s.id)}">
    <div class="tut-top">
      <p class="tut-bar" role="img" aria-label="${esc(`${steps.length}단계 중 ${i + 1}단계`)}"><i style="width:${pct}%"></i></p>
      <p class="tut-count num" aria-hidden="true"><b>${i + 1}</b> / ${steps.length}</p>
    </div>
    <div class="tut-scene is-${esc(s.scene)}">${sceneHTML(s, app)}</div>
    <p class="tut-en" aria-hidden="true">${esc(s.en)}</p>
    <h3 class="tut-h" id="tut-h" tabindex="-1">${esc(s.title)}</h3>
    <ul class="tut-lines">${s.lines.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>
    <p class="tut-tip">${iconHTML('info', { size: 18 })}<span>${esc(s.tip)}</span></p>
    ${i === 0 ? `<div class="tut-try">
      <p><b>직접 해 보며 배울 수 있어요</b><span>실제 화면에서 드래프트 한 번과 베스트 VII 경기를 차례로 안내해 드려요.</span></p>
      <button type="button" class="btn btn-primary" data-tut="coach" id="tut-coach">${iconHTML('play', { size: 20 })}<span>직접 해 보기</span></button>
    </div>` : ''}
    <div class="tut-nav">
      ${last ? '<button type="button" class="btn btn-ghost tut-skip" data-tut="done" id="tut-close">닫기</button>' : '<button type="button" class="btn btn-ghost tut-skip" data-tut="skip">건너뛰기</button>'}
      <button type="button" class="btn btn-ghost" data-tut="prev"${i === 0 ? ' disabled' : ''}>이전</button>
      <button type="button" class="btn ${i === 0 ? 'btn-ghost' : 'btn-primary'}" data-tut="${last ? 'coach' : 'next'}" id="tut-next">${last ? '직접 해 보기' : i === 0 ? '설명 먼저 보기' : '다음'}</button>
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
 * Opens the tutorial at its first step. Resolves 'coach' (직접 해 보기: the hands-on walk of coach.js starts),
 * 'done' (the last step's 닫기), 'skip' (건너뛰기 or closed early) or null (already open / no dialog). Either way the save remembers that it was seen.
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
      body: stepHTML(0, app),
      onOpen(d, close) {
        d.classList.add('tut-dlg');
        const body = d.querySelector('.dlg-body');
        const draw = () => {
          body.innerHTML = stepHTML(i, app);
          const h = body.querySelector('#tut-next');
          if (h) { try { h.focus({ preventScroll: true }); } catch (err) { /* ignore */ } }
        };
        const move = (by) => {
          const n = i + by;
          if (n < 0 || n > TUTORIAL_STEPS.length - 1) return false;
          i = n;
          try { app.sfx('tick'); } catch (err) { /* no sound */ }
          draw();
          return true;
        };
        body.addEventListener('click', (e) => {
          const b = e.target && e.target.closest ? e.target.closest('[data-tut]') : null;
          if (!b || b.disabled) return;
          const act = b.getAttribute('data-tut');
          if (act === 'done') { result = 'done'; close('done'); return; }
          if (act === 'coach') { result = 'coach'; close('coach'); return; }
          if (act === 'skip') { close('skip'); return; }
          if (act === 'next') move(1);
          else if (act === 'prev') move(-1);
        });
        // the arrow keys turn the pages too
        d.addEventListener('keydown', (e) => {
          if (e.altKey || e.ctrlKey || e.metaKey) return;
          if (e.key === 'ArrowRight') { if (move(1)) e.preventDefault(); }
          else if (e.key === 'ArrowLeft') { if (move(-1)) e.preventDefault(); }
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
  // 직접 해 보기: the coach (coach.js) takes over on the real screens
  if (result === 'coach') {
    try { if (typeof app.startCoach === 'function') app.startCoach(); } catch (err) { console.error('[tutorial] coach', err); }
  }
  return result;
}
