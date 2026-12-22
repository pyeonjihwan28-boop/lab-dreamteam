// playstyle.js - the players' 플레이스타일 (the user, 2026-12-20: "선수별 플레이스타일을 만들고 구현하고 사용할거야").
// Pure module (no DOM). Fourteen styles in six groups, named by the user (twelve at first, then a list of sixteen with
// what each one is known for, of which two were taken out again: "게임 체인저 뺴", "롱 스로 없애"):
//   득점: 감아차기, 데드 볼, 칩 슛, 파워 슛 · 패스: 긴 패스, 예리한 패스 · 볼 컨트롤: 래피드, 테크니컬 ·
//   수비: 가로채기, 견제 · 피지컬: 끈기와 인내, 브루저, 퀵 스텝 · 골키퍼: 긴 스로우
// Who has which is the user's own list (BY_PERSON below): some players have several, most have none, and a
// person keeps his styles on all of his cards. There is no "+" or basic grade of a style (the user: "아 + 하고 기본
// 개념은 없애"). What a style does in the hand-played match is in live-sim.js; `desc` says it in one line.

export const STYLE_GROUPS = Object.freeze([
  { id: 'score', name: '득점' },
  { id: 'pass', name: '패스' },
  { id: 'ball', name: '볼 컨트롤' },
  { id: 'def', name: '수비' },
  { id: 'phys', name: '피지컬' },
  { id: 'gk', name: '골키퍼' },
]);

// `desc` is written for this game: what the style does in a hand-played match, in one line.
export const PLAYSTYLES = Object.freeze([
  { id: 'finesse', group: 'score', name: '감아차기', desc: '슛을 골대 구석으로 정확하게 감아 차요. 골키퍼 손이 덜 닿아요.' },
  { id: 'deadball', group: 'score', name: '데드 볼', desc: '킥오프 뒤 첫 패스가 끊기지 않고 날아가고, 첫 슛이 더 세요.' },
  { id: 'chip', group: 'score', name: '칩 슛', desc: '골키퍼와 가까우면 머리 위로 공을 띄워 넘겨요.' },
  { id: 'power', group: 'score', name: '파워 슛', desc: '박스 밖에서 찬 슛이 훨씬 빠르고 세요.' },
  { id: 'long', group: 'pass', name: '긴 패스', desc: '먼 동료에게 공을 띄워 보내요. 날아가는 동안 끊기지 않아요.' },
  { id: 'sharp', group: 'pass', name: '예리한 패스', desc: '달려 들어가는 동료 앞으로 수비 사이를 가르는 빠르고 정확한 패스를 해요.' },
  { id: 'rapid', group: 'ball', name: '래피드', desc: '공을 몰 때 더 빠르고, 드리블로 치고 나가는 속도가 더 빨라요.' },
  { id: 'tech', group: 'ball', name: '테크니컬', desc: '드리블이 더 오래가고 금방 다시 쓸 수 있고, 공을 잘 뺏기지 않아요.' },
  { id: 'cut', group: 'def', name: '가로채기', desc: '상대 패스를 더 멀리서 끊고, 끊은 공을 놓치지 않아요.' },
  { id: 'jockey', group: 'def', name: '견제', desc: '1대1에서 태클이 더 잘 들어가고, 붙어 있으면 공을 자주 빼앗아요.' },
  { id: 'grit', group: 'phys', name: '끈기와 인내', desc: '공이 없을 때 더 빨리 뛰어 더 넓은 곳을 맡고, 넘어져도 금방 일어나요.' },
  { id: 'bruiser', group: 'phys', name: '브루저', desc: '몸싸움으로 공을 따내고 지켜요. 태클에 맞은 상대가 오래 비틀거려요.' },
  { id: 'quickstep', group: 'phys', name: '퀵 스텝', desc: '공이 있든 없든 출발이 훨씬 빨라 금방 최고 속도에 올라요.' },
  { id: 'gkthrow', group: 'gk', name: '긴 스로우', desc: '골키퍼가 공을 멀리 던져 역습을 시작해요.' },
]);

export const STYLE_IDS = Object.freeze(PLAYSTYLES.map((s) => s.id));
export const STYLE = Object.freeze(Object.fromEntries(PLAYSTYLES.map((s) => [s.id, s])));
const GROUP = Object.fromEntries(STYLE_GROUPS.map((g) => [g.id, g]));

/**
 * The user's list (2026-12-20, the second one, sent with the new styles), by person id (data.js: lab code + member
 * index). Everybody else has none.
 *   박재현·박남규: 김지우(테크니컬), 민길현(파워 슛, 래피드)
 *   신동호·육민정: 전종우(예리한 패스), 김규승(긴 패스, 끈기와 인내, 브루저, 퀵 스텝; 롱 스로 as well until that style was taken out), 김주영(테크니컬)
 *   김광호·이상문: 김현빈(감아차기), 편지환(감아차기, 칩 슛, 테크니컬), 김성국(데드 볼)
 *   강승환·현지우: 천서준(래피드, 퀵 스텝), 이석진(예리한 패스), 신모수(긴 스로우), 박준현(끈기와 인내, 브루저), 남경모(브루저)
 */
export const BY_PERSON = Object.freeze({
  PP2: ['tech'],
  PP4: ['power', 'rapid'],
  SY0: ['sharp'],
  SY1: ['long', 'grit', 'bruiser', 'quickstep'],   // 퀵 스텝 added a moment later ("김규승에도 퀵스텝"); 롱 스로 is gone
  SY2: ['tech'],
  KL0: ['finesse'],
  KL1: ['finesse', 'chip', 'tech'],
  KL3: ['deadball'],
  KH0: ['rapid', 'quickstep'],
  KH1: ['sharp'],
  KH2: ['gkthrow'],
  KH3: ['grit', 'bruiser'],
  KH5: ['bruiser'],
});

/** At most this many styles on one player (what the match accepts from the other browser). */
export const STYLES_MAX = 6;

/** A list of style ids, cleaned: known ones only, each once, at most STYLES_MAX. */
export function cleanStyles(raw) {
  const out = [];
  for (const id of Array.isArray(raw) ? raw : []) {
    if (typeof id === 'string' && STYLE_IDS.includes(id) && !out.includes(id) && out.length < STYLES_MAX) out.push(id);
  }
  return out;
}

/** The style ids of a person ([] for one without, or an unknown one). */
export function stylesOf(personId) {
  return typeof personId === 'string' && Object.prototype.hasOwnProperty.call(BY_PERSON, personId) ? BY_PERSON[personId].slice() : [];
}

/** { id, group, groupName, name, desc } of a style id, or null. */
export function styleInfo(id) {
  const s = typeof id === 'string' && Object.prototype.hasOwnProperty.call(STYLE, id) ? STYLE[id] : null;
  return s ? { ...s, groupName: GROUP[s.group].name } : null;
}

/** The same for every style of a card ({ person }): a list, empty when he has none. */
export function stylesOfCard(card) {
  return card && typeof card === 'object' ? stylesOf(card.person).map(styleInfo).filter(Boolean) : [];
}

// ---------------------------------------------------------------------------
// The logos (the user's "이름 말고 로고", 2026-12-20): a round badge per style, drawn for this game. The ring has the
// colour of the style's group; the sign inside is white. 24 x 24, colours inside the drawing (it sits on cards of
// every colour and on the pitch).
// ---------------------------------------------------------------------------

export const GROUP_COLOR = Object.freeze({ score: '#fbf8ee', pass: '#fbf8ee', ball: '#fbf8ee', def: '#fbf8ee', phys: '#fbf8ee', gk: '#fbf8ee' });

const DOT = (x, y, r = 1.5) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#fff" stroke="none"/>`;
const GLYPH = Object.freeze({
  // a ball curled round into the corner
  finesse: `<path d="M6.8 16.2C7.2 10.6 11 7.2 16.8 7.2"/><path d="M13.9 5.3L17.2 7.2L14.5 9.9"/>${DOT(6.8, 17)}`,
  // the ball placed on its spot
  deadball: '<circle cx="12" cy="10.2" r="3.5"/><path d="M12 13.7V17.4M7.6 17.4H16.4"/>',
  // over the keeper
  chip: '<path d="M5.6 16.4C7.8 6.2 16.2 6.2 18.4 16.4"/><path d="M15.7 14.7L18.4 16.5L19.6 13.6"/><path d="M12 12.8V17"/>',
  // a bolt
  power: '<path d="M13.3 4.8L7.6 13H11.3L10.4 19.2L16.4 10.7H12.6Z" fill="#fff" stroke="none"/>',
  // a long ball through the air
  long: '<path d="M5 15.6Q11.5 3.6 18.6 11.6" stroke-dasharray="2.3 2.1"/><path d="M15.3 11.4L18.8 12L19.2 8.5"/>',
  // between two defenders
  sharp: `<path d="M5.8 17.6L17.4 6.6"/><path d="M13.2 6.3H17.7V10.8"/>${DOT(8, 8.8)}${DOT(16, 15.6)}`,
  // the ball at speed
  rapid: '<path d="M5.2 9H10.6M4.2 12H9.6M5.2 15H10.6"/><circle cx="15.4" cy="12" r="3.1"/>',
  // in and out
  tech: `<path d="M5.6 16.6L9.4 9.2L13 15L16.6 8.2"/>${DOT(17.4, 6.9, 1.6)}`,
  // a pass stopped
  cut: '<path d="M5 12H12.2"/><path d="M9.4 9.2L12.4 12L9.4 14.8"/><path d="M15.6 6.6V17.4" stroke-width="2.6"/>',
  // a shield
  jockey: '<path d="M12 5.2L17.8 7.3V11.8C17.8 15.3 15.3 17.8 12 19C8.7 17.8 6.2 15.3 6.2 11.8V7.3Z"/>',
  // a pulse that goes on
  grit: '<path d="M4.6 12.6H8.4L10.4 8L13.5 16.6L15.5 12.6H19.4"/>',
  // weights
  bruiser: '<path d="M8.6 12H15.4"/><rect x="5.3" y="8.5" width="3.3" height="7" rx="1" fill="#fff" stroke="none"/><rect x="15.4" y="8.5" width="3.3" height="7" rx="1" fill="#fff" stroke="none"/>',
  // off the mark
  quickstep: '<path d="M6.6 7.6L11 12L6.6 16.4"/><path d="M12.6 7.6L17 12L12.6 16.4"/>',
  // out of the keeper's hand
  gkthrow: '<path d="M5.6 13.4C5.6 17 8 18.6 10.8 18.6"/><circle cx="9.4" cy="13" r="2.3"/><path d="M12.8 10.4Q16 6 19 9.6"/><path d="M16.4 10.3L19.2 9.9L19 7"/>',
});

/** The logo of a style as an <svg> string ('' for an unknown id). cls is added to its class; title names it for a screen reader. */
export function styleLogoSVG(id, { cls = '', title = true } = {}) {
  const s = styleInfo(id);
  if (!s || !Object.prototype.hasOwnProperty.call(GLYPH, s.id)) return '';
  const label = title ? ` role="img" aria-label="${s.name}"` : ' aria-hidden="true"';
  return `<svg class="ps-logo${cls ? ` ${cls}` : ''}" data-style="${s.id}" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"${label} focusable="false">`
    + `<circle cx="12" cy="12" r="10.9" fill="#0e100f" stroke="${GROUP_COLOR[s.group]}" stroke-width="1.7"/>`
    + `<g fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${GLYPH[s.id]}</g></svg>`;
}

/** The logos of a card's styles in a row ('' when he has none). */
export function styleLogosHTML(card, cls = '') {
  const list = stylesOfCard(card);
  return list.length ? `<span class="ps-logos${cls ? ` ${cls}` : ''}" aria-label="플레이스타일 ${list.map((x) => x.name).join(', ')}">${list.map((x) => styleLogoSVG(x.id, { title: false })).join('')}</span>` : '';
}
