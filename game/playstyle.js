// playstyle.js - the players' 플레이스타일 (the user, 2026-12-20: "선수별 플레이스타일을 만들고 구현하고 사용할거야").
// Pure module (no DOM). Fifteen styles in six groups, named by the user (twelve at first, then a list of sixteen with
// what each one is known for, of which 게임 체인저 was taken out again: "게임 체인저 뺴"):
//   득점: 감아차기, 데드 볼, 칩 슛, 파워 슛 · 패스: 긴 패스, 예리한 패스 · 볼 컨트롤: 래피드, 테크니컬 ·
//   수비: 가로채기, 견제 · 피지컬: 끈기와 인내, 롱 스로, 브루저, 퀵 스텝 · 골키퍼: 긴 스로우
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
  { id: 'deadball', group: 'score', name: '데드 볼', desc: '킥오프와 스로인 뒤 첫 패스가 끊기지 않고 날아가고, 첫 슛이 더 세요.' },
  { id: 'chip', group: 'score', name: '칩 슛', desc: '골키퍼와 가까우면 머리 위로 공을 띄워 넘겨요.' },
  { id: 'power', group: 'score', name: '파워 슛', desc: '박스 밖에서 찬 슛이 훨씬 빠르고 세요.' },
  { id: 'long', group: 'pass', name: '긴 패스', desc: '먼 동료에게 공을 띄워 보내요. 날아가는 동안 끊기지 않아요.' },
  { id: 'sharp', group: 'pass', name: '예리한 패스', desc: '달려 들어가는 동료 앞으로 수비 사이를 가르는 빠르고 정확한 패스를 해요.' },
  { id: 'rapid', group: 'ball', name: '래피드', desc: '공을 몰 때 더 빠르고, 드리블로 치고 나가는 속도가 더 빨라요.' },
  { id: 'tech', group: 'ball', name: '테크니컬', desc: '드리블이 더 오래가고 금방 다시 쓸 수 있고, 공을 잘 뺏기지 않아요.' },
  { id: 'cut', group: 'def', name: '가로채기', desc: '상대 패스를 더 멀리서 끊고, 끊은 공을 놓치지 않아요.' },
  { id: 'jockey', group: 'def', name: '견제', desc: '1대1에서 태클이 더 잘 들어가고, 붙어 있으면 공을 자주 빼앗아요.' },
  { id: 'grit', group: 'phys', name: '끈기와 인내', desc: '공이 없을 때 더 빨리 뛰어 더 넓은 곳을 맡고, 넘어져도 금방 일어나요.' },
  { id: 'lthrow', group: 'phys', name: '롱 스로', desc: '스로인을 아주 멀리 던져요. 날아가는 동안 끊기지 않아요.' },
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
 *   신동호·육민정: 전종우(예리한 패스), 김규승(긴 패스, 끈기와 인내, 롱 스로, 브루저, 퀵 스텝), 김주영(테크니컬)
 *   김광호·이상문: 김현빈(감아차기), 편지환(감아차기, 칩 슛, 테크니컬), 김성국(데드 볼)
 *   강승환·현지우: 천서준(래피드, 퀵 스텝), 이석진(예리한 패스), 신모수(긴 스로우), 박준현(끈기와 인내, 브루저), 남경모(브루저)
 */
export const BY_PERSON = Object.freeze({
  PP2: ['tech'],
  PP4: ['power', 'rapid'],
  SY0: ['sharp'],
  SY1: ['long', 'grit', 'lthrow', 'bruiser', 'quickstep'],   // 퀵 스텝 added a moment later ("김규승에도 퀵스텝")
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
