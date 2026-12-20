// playstyle.js - the players' 플레이스타일 (the user, 2026-12-20: "선수별 플레이스타일을 만들고 구현하고 사용할거야").
// Pure module (no DOM). Twelve styles in six groups, in the user's own words:
//   득점: 칩 슛, 파워 슛 · 패스: 긴 패스, 예리한 패스 · 볼 컨트롤: 래피드, 테크니컬 · 수비: 가로채기, 견제 ·
//   피지컬: 끈기와 인내, 롱 스로, 브루저 · 골키퍼: 긴 스로우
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

export const PLAYSTYLES = Object.freeze([
  { id: 'chip', group: 'score', name: '칩 슛', desc: '골키퍼와 가까우면 공을 띄워 넘겨요. 골키퍼가 막기 훨씬 어려워요.' },
  { id: 'power', group: 'score', name: '파워 슛', desc: '슛이 더 빠르고 세요.' },
  { id: 'long', group: 'pass', name: '긴 패스', desc: '먼 동료에게 공을 띄워 보내요. 날아가는 동안 끊기지 않아요.' },
  { id: 'sharp', group: 'pass', name: '예리한 패스', desc: '패스가 더 빠르고 정확하고, 스루 패스가 더 좁은 틈으로 통해요.' },
  { id: 'rapid', group: 'ball', name: '래피드', desc: '공을 몰 때 더 빠르고, 드리블이 더 빨라요.' },
  { id: 'tech', group: 'ball', name: '테크니컬', desc: '드리블이 더 오래가고 금방 다시 쓸 수 있고, 공을 잘 뺏기지 않아요.' },
  { id: 'cut', group: 'def', name: '가로채기', desc: '상대의 패스를 더 멀리서, 더 자주 끊어요.' },
  { id: 'jockey', group: 'def', name: '견제', desc: '태클이 더 잘 들어가고, 붙어 있으면 공을 자주 빼앗아요.' },
  { id: 'grit', group: 'phys', name: '끈기와 인내', desc: '넘어져도 금방 일어나고, 태클을 더 자주 할 수 있어요.' },
  { id: 'lthrow', group: 'phys', name: '롱 스로', desc: '스로인을 아주 멀리 던져요. 날아가는 동안 끊기지 않아요.' },
  { id: 'bruiser', group: 'phys', name: '브루저', desc: '몸싸움에 강해요. 공을 잘 지키고, 태클에 맞은 상대가 오래 비틀거려요.' },
  { id: 'gkthrow', group: 'gk', name: '긴 스로우', desc: '골키퍼가 공을 멀리 있는 동료에게 빠르게 던져요.' },
]);

export const STYLE_IDS = Object.freeze(PLAYSTYLES.map((s) => s.id));
export const STYLE = Object.freeze(Object.fromEntries(PLAYSTYLES.map((s) => [s.id, s])));
const GROUP = Object.fromEntries(STYLE_GROUPS.map((g) => [g.id, g]));

/**
 * The user's list (2026-12-20), by person id (data.js: lab code + member index). Everybody else has none.
 *   박재현·박남규: 김지우(테크니컬), 민길현(파워 슛, 래피드)
 *   신동호·육민정: 전종우(예리한 패스), 김규승(긴 패스, 끈기와 인내, 롱 스로, 브루저), 김주영(테크니컬)
 *   김광호·이상문: 편지환(칩 슛, 테크니컬)
 *   강승환·현지우: 천서준(래피드), 이석진(예리한 패스), 신모수(긴 스로우), 박준현(끈기와 인내, 브루저), 남경모(브루저)
 */
export const BY_PERSON = Object.freeze({
  PP2: ['tech'],
  PP4: ['power', 'rapid'],
  SY0: ['sharp'],
  SY1: ['long', 'grit', 'lthrow', 'bruiser'],
  SY2: ['tech'],
  KL1: ['chip', 'tech'],
  KH0: ['rapid'],
  KH1: ['sharp'],
  KH2: ['gkthrow'],
  KH3: ['grit', 'bruiser'],
  KH5: ['bruiser'],
});

/** At most this many styles on one player (what the match accepts from the other browser). */
export const STYLES_MAX = 4;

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
