// lab.js - 랩: the game's own helper (the user's "랩 이라는 AI를 만들어서 사용자가 궁금한게 잇으면 알려주게",
// "크레딧 사용은 최소로", "오른쪽 아래에 뜨게 랩 AI", 2026-12-21).
//
// 랩 answers from what is written in this file and from the game's own data (playstyles, leagues, players, the
// save): nothing is sent anywhere and no model is asked, so a question costs nothing and works on every copy of
// the game. A question is matched to a topic by the words in it (`answer`); a playstyle's or a player's name is
// answered from the data; what 랩 does not know it says, with the nearest topics to press.
//
// The button (#lab-fab) floats at the lower right of every screen but the hand-played match; it opens a small
// panel (#lab-panel) with the talk so far, a few questions to press and a box to type in.

import { PLAYSTYLES, BY_PERSON, stylesOf } from './playstyle.js';
import { LEAGUES, PACK_SLOTS, PACK_WAIT_MIN, DUEL } from './league-data.js';
import { buildDB, POS_NAME, OVR_MAX, TIERS, FORMATION_IDS, LAB } from './data.js';
import * as L from './logic.js';
import * as G from './league.js';

export const LAB_NAME = '랩';
export const LAB_INPUT_MAX = 80;
export const LAB_LOG_MAX = 40;

const num = (n) => Math.trunc(Number(n) || 0).toLocaleString('ko-KR');
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
/** A question as it is compared: lower case, no spaces, no marks. */
export function norm(text) {
  return String(text == null ? '' : text).toLowerCase().normalize('NFC').replace(/[\s\p{P}\p{S}]+/gu, '');
}
const waitText = (min) => (min >= 60 ? `${min / 60}시간` : `${min}분`);
const fmtForm = (id) => String(id).split('').join('-');

let dbMemo = null;
const db = () => { if (!dbMemo) { try { dbMemo = buildDB(); } catch { dbMemo = { persons: [], cards: [] }; } } return dbMemo; };

function leagueLine(save) {
  try {
    const i = G.leagueInfo(save);
    return `지금은 ${i.name}이고 트로피는 ${num(i.trophies)}개예요.${i.next ? ` ${i.next.name}까지 ${num(i.toNext)}개 남았어요.` : ''}`;
  } catch { return ''; }
}
function bestLine(save) {
  try {
    const t = G.bestXITeam(save);
    return t ? `지금 베스트 VII의 경기력은 ${num(t.power)}이에요.` : '아직 베스트 VII가 없어요. 드래프트를 한 번 마치면 생겨요.';
  } catch { return ''; }
}

/**
 * What 랩 knows. keys: words that point at the topic (compared without spaces, lower case; a one-letter key
 * counts only when it is the whole question).
 * a: the answer, or a function of the save. go: a button under the answer ({ label, view, params } or { label, modal }).
 */
export const LAB_TOPICS = Object.freeze([
  { id: 'start', q: '처음에 뭐부터 해요?', chip: true,
    keys: ['처음', '뭐부터', '뭐해야', '뭘해야', '게임방법', '게임하는법', '어떻게시작', '시작하', '시작해'],
    a: '로비의 플레이를 눌러 드래프트부터 해 보세요. 포메이션을 고르고 일곱 자리를 채우면 팀이 완성돼요. 그 팀으로 경기장에 나가 코인과 트로피를 모으고, 모은 카드는 도감에서 강화해요.',
    go: { label: '튜토리얼 보기', modal: 'tutorial' } },
  { id: 'draft', q: '드래프트는 어떻게 해요?',
    keys: ['드래프트', '스핀', '뽑기', '뽑아', '팀만들', '팀짜', '플레이버튼'],
    a: '로비의 플레이를 누르면 시작돼요. 자리마다 스핀을 돌려 나온 카드 가운데 하나를 골라요. 스핀은 무료이고, 카드를 누르면 가장 좋은 자리에 바로 들어가요. 로비로 나가도 진행 중인 드래프트는 그대로 남아 있어요.' },
  { id: 'reroll', q: '리롤이 뭐예요?',
    keys: ['리롤', '다시뽑', '다시돌', '마음에안'],
    a: '나온 카드가 마음에 들지 않을 때 다시 돌리는 거예요. 드래프트마다 한 번은 무료예요.' },
  { id: 'chem', q: '케미는 어떻게 올려요?',
    keys: ['케미', '연구실끼리', '같은연구실', '조합'],
    a: '같은 연구실 선수끼리 이어지게 놓으면 케미가 올라가요. 평균 OVR과 케미가 높을수록 드래프트 보상 코인이 많아져요. 카드 아래 숫자는 그 카드를 놓았을 때 바뀌는 평균과 케미예요.' },
  { id: 'formation', q: '포메이션은 뭐가 있어요?',
    keys: ['포메이션', '진형', '대형', '전술'],
    a: () => `포메이션은 ${FORMATION_IDS.map(fmtForm).join(', ')} 가운데 골라요. 골키퍼까지 일곱 명이 뛰어요.` },
  { id: 'penalty', q: '페널티킥은 뭐예요?',
    keys: ['페널티', '보너스킥', '2배', '두배'],
    a: '드래프트가 끝나면 보너스 페널티킥을 찰 수 있어요. 골이면 이번 드래프트 코인이 2배, 실패하면 절반이에요.' },
  { id: 'shootout', q: '승부차기는 언제 해요?',
    keys: ['승부차기'],
    a: '토너먼트 경기가 비기면 승부차기를 해요. 차는 방향은 직접 골라요.' },
  { id: 'coins', q: '코인은 어떻게 모아요?', chip: true,
    keys: ['돈', '코인', '돈벌', '돈모', '돈이', '재화'],
    a: (save) => `코인은 드래프트 보상, 경기장에서 이겼을 때 받는 상금, 거래소에서 카드를 판 값으로 모아요. 새 카드를 고르면 보너스도 받아요. 상점과 경기장 입장료에 써요. 지금 가진 코인은 ${num(save && save.coins)}이에요.` },
  { id: 'stadium', q: '경기장은 어떻게 나가요?',
    keys: ['경기장', '출전', '입장료', '상금', '리그전'],
    a: '드래프트로 만든 팀은 경기장에 한 번 출전할 수 있어요. 이기면 상금과 트로피, 승리 팩을 받고, 지면 입장료와 트로피를 잃어요. 베스트 VII는 몇 번이든 나갈 수 있지만 입장료와 보상이 절반이에요.',
    go: { label: '경기장 열기', view: 'stadium', params: { tab: 'stadium' } } },
  { id: 'rec', q: '추천 오버롤이 뭐예요?',
    keys: ['추천오버롤', '추천', '승률', '이길확률'],
    a: '경기장마다 적힌 추천 오버롤은 그 정도면 이길 가능성이 높다는 뜻이에요. 그 옆에 내 팀의 예상 승률도 나와요. 추천 오버롤이 내 팀보다 낮은 경기장부터 나가 보세요.' },
  { id: 'league', q: '리그는 어떻게 올라가요?', chip: true,
    keys: ['리그', '트로피', '승격', '강등', '티어올'],
    a: (save) => `트로피를 모으면 리그가 올라가요. ${LEAGUES.map((l) => `${l.name} ${num(l.min)}`).join(', ')}개부터예요. ${leagueLine(save)}` },
  { id: 'pack', q: '팩은 언제 열려요?',
    keys: ['팩', '승리팩', '보관함', '팩이', '팩은', '팩을', '팩도', '팩언제', '카드팩', '팩열'],
    a: () => `경기에서 이기면 승리 팩을 받아요. 보관함은 ${PACK_SLOTS}칸이고, 등급이 높은 팩일수록 여는 데 오래 걸려요 (${PACK_WAIT_MIN.map(waitText).join(', ')}). 보관함이 꽉 차면 이겨도 새 팩을 받지 못해요.` },
  { id: 'album', q: '도감이 뭐예요?',
    keys: ['도감', '수집', '카드모', '모은카드'],
    a: (save) => { let n = 0; try { n = L.ownedCount(save); } catch { n = 0; } return `얻은 카드는 도감에 모여요. 카드마다 강화 별도 볼 수 있어요. 지금 ${num(n)}종을 모았고, 카드는 모두 ${num(db().cards.length)}종이에요.`; },
    go: { label: '도감 열기', view: 'album' } },
  { id: 'enhance', q: '강화는 어떻게 해요?', chip: true,
    keys: ['강화', '업그레이드', '별다섯', '별개수', '몇성', '5성', '최대오버롤'],
    a: () => `같은 카드가 여러 장 모이면 도감에서 강화할 수 있어요. 별은 다섯 개까지이고, 등급이 높은 카드일수록 별 하나에 오버롤이 더 많이 올라요. 강화한 능력치는 베스트 VII에서 적용돼요. 오버롤은 최대 ${OVR_MAX}이에요.`,
    go: { label: '도감 열기', view: 'album' } },
  { id: 'bestxi', q: '베스트 VII가 뭐예요?',
    keys: ['베스트vii', '베스트7', '베스트세븐', '베스트xi', '베스트11', '베스트일레븐', '베스트', '자동편성'],
    a: (save) => `가진 카드 가운데 가장 강한 팀이 베스트 VII로 자동으로 짜여요. 선수를 누르면 다른 카드로 직접 바꿀 수 있고, 자동 편성으로 되돌릴 수 있어요. 경기장에는 몇 번이든 나갈 수 있지만 입장료와 보상이 절반이에요. ${bestLine(save)}`,
    go: { label: '베스트 VII 열기', view: 'bestxi' } },
  { id: 'tier', q: '카드 등급은 어떻게 나뉘어요?',
    keys: ['등급', '확률', '레어', '희귀'],
    a: () => `카드 등급은 ${TIERS.map((t) => `${t.name}(${t.min}${Number.isFinite(t.max) && t.max < 200 ? `~${t.max}` : ' 이상'})`).join(', ')}이에요. 괄호 안은 오버롤이에요. 확률표에서 등급별로 카드가 나올 확률을 볼 수 있어요.` },
  { id: 'duel', q: '온라인 대전은 어떻게 해요?', chip: true,
    keys: ['온라인대전', '대전', '1대1', '일대일', '상대찾기', '매칭', 'pvp'],
    a: () => `온라인 대전은 접속 중인 상대와 직접 조작해서 겨뤄요. 이기면 코인 ${num(DUEL.coins)}과 트로피 ${num(DUEL.trophies)}개를 얻고, 지면 트로피 ${num(DUEL.lose)}개를 잃어요. 베스트 VII로 나가면 절반이에요. 상대가 없을 때는 컴퓨터와 연습할 수 있어요.`,
    go: { label: '온라인 탭 열기', view: 'stadium', params: { tab: 'online' } } },
  { id: 'controls', q: '조작은 어떻게 해요?', chip: true,
    keys: ['조작', '방향키', '스페이스', '키보드', '단축키', '슛', '슛은', '슛을', '슛이', '슛하', '슈팅', '패스', '태클', '드리블', 'shift', '쉬프트', 'wasd', '게이지'],
    a: '이동은 방향키나 W A S D예요. 스페이스를 짧게 누르면 패스, 길게 누르면 슛이고, 공이 없을 때는 태클이에요. 오래 누를수록 슛 게이지가 차서 더 세게 차요. 앞에 있는 동료 쪽으로 방향을 누른 채 패스하면 스루 패스가 돼요. 공을 가지고 Shift를 누르면 드리블로 수비수를 뚫고 나가요. 터치 화면에서는 화면 아래의 스틱과 버튼을 써요.' },
  { id: 'practice', q: '컴퓨터와 연습할 수 있어요?',
    keys: ['연습', '컴퓨터', '혼자'],
    a: '경기장의 온라인 탭에서 컴퓨터와 연습할 수 있어요. 연습은 보상도 기록도 없어서 마음 편히 조작을 익힐 수 있어요.',
    go: { label: '온라인 탭 열기', view: 'stadium', params: { tab: 'online' } } },
  { id: 'mic', q: '마이크는 어떻게 켜요?',
    keys: ['마이크', '음성', '보이스', '목소리', '통화'],
    a: '두 사람이 하는 대전에서는 마이크 버튼이나 M 키로 마이크를 켤 수 있어요. 처음에는 꺼져 있고, 경기가 끝나면 꺼져요. 상대 소리 버튼으로 상대 목소리를 끌 수도 있어요.' },
  { id: 'cup', q: '토너먼트는 어떻게 해요?',
    keys: ['토너먼트', '8강', '4강', '결승', '우승'],
    a: '토너먼트는 8강, 4강, 결승을 차례로 이겨야 해요. 비기면 승부차기를 해요. 온라인 토너먼트는 다른 계정의 팀과 겨뤄요.',
    go: { label: '토너먼트 열기', view: 'stadium', params: { tab: 'cup' } } },
  { id: 'friendly', q: '친선 경기는 어떻게 해요?',
    keys: ['친선'],
    a: '친구 창에서 친구에게 친선 경기를 신청할 수 있어요. 1대1로 직접 조작하고, 코인도 트로피도 걸지 않아요.',
    go: { label: '친구 열기', view: 'friends' } },
  { id: 'friends', q: '친구는 어떻게 추가해요?',
    keys: ['친구', '친추', '친구코드', '친구요청', '친구추가'],
    a: '친구 창에서 친구 코드로 요청을 보내요. 순위표나 거래소에서 다른 계정을 눌러서도 보낼 수 있어요. 친구와는 채팅과 친선 경기를 할 수 있어요.',
    go: { label: '친구 열기', view: 'friends' } },
  { id: 'chat', q: '채팅은 어떻게 해요?',
    keys: ['채팅', '메시지', '이모티콘', '답글', '대화'],
    a: '친구 창에서 친구를 고르면 채팅할 수 있어요. 메시지 옆의 + 를 누르면 이모티콘을 달거나 답글을 쓸 수 있어요.',
    go: { label: '친구 열기', view: 'friends' } },
  { id: 'mail', q: '우편함에는 뭐가 와요?',
    keys: ['우편함', '메일', '공지', '알림', '이메일'],
    a: '우편함에는 친구 요청, 채팅 알림, 공지가 와요. 로비의 우편함 버튼으로 열어요.',
    go: { label: '우편함 열기', view: 'mail' } },
  { id: 'trade', q: '거래소는 어떻게 써요?',
    keys: ['거래소', '거래', '판매', '팔기', '팔아', '팔려', '팔수', '구매', '사고싶', '살수', '하한', '상한', '요구금액'],
    a: '거래소에서 남는 카드를 코인으로 팔거나 다른 사람의 카드를 살 수 있어요. 카드마다 요구 금액의 하한과 상한이 정해져 있어요. 바로 팔면 값이 적어서, 하한과 상한 중간 값의 절반쯤을 받아요.',
    go: { label: '거래소 열기', view: 'trade' } },
  { id: 'styles', q: '플레이스타일이 뭐예요?', chip: true,
    keys: ['플레이스타일', '스타일', '로고', '특성', '스킬'],
    a: () => `선수마다 플레이스타일이 있어요. 카드의 작은 로고가 그거예요. 직접 조작하는 경기에서 효과가 나오고, 발동되면 그 선수 옆에 로고가 떠요. ${PLAYSTYLES.map((s) => s.name).join(', ')}이 있어요. 이름을 물어보면 하나씩 알려 드려요.` },
  { id: 'scenes', q: '경기는 어떻게 보여 줘요?',
    keys: ['주요장면', '하이라이트', '2d', '결과바로'],
    a: '경기장 경기는 주요 장면을 2D 화면으로 보여 줘요. 결과 바로 보기를 누르면 바로 결과로 넘어가요.' },
  { id: 'music', q: '음악은 어떻게 끄거나 바꿔요?',
    keys: ['노래', '음악', '배경음', 'bgm', '소리', '볼륨'],
    a: '설정에서 배경음과 효과음을 켜고 끌 수 있어요. 설정에서 지금 나오는 노래를 보고 이전 곡, 다음 곡으로 넘길 수도 있어요.',
    go: { label: '설정 열기', modal: 'settings' } },
  { id: 'save', q: '저장은 어떻게 돼요?',
    keys: ['저장', '세이브', '계정', '닉네임', '이름바꾸', '이름정하', '프로필'],
    a: '진행 상황은 자동으로 저장돼요. 로비 왼쪽 위의 계정 표시를 누르면 내 프로필이 열리고, 거기서 이름을 정할 수 있어요.',
    go: { label: '내 프로필 열기', view: 'profile' } },
  { id: 'rank', q: '순위표는 어디서 봐요?',
    keys: ['순위', '랭킹', '순위표', '1등', '일등'],
    a: '로비의 플레이어 순위표에서 다른 계정의 순위를 볼 수 있어요. 계정을 누르면 프로필을 보고 친구 요청을 보낼 수 있어요.',
    go: { label: '순위표 열기', view: 'rank' } },
  { id: 'shop', q: '상점에서는 뭘 사요?',
    keys: ['상점', '아이템', '티켓', '부적', '선택권'],
    a: '상점에서는 코인으로 아이템을 구해요. 가진 아이템은 화면 위쪽 코인 옆에 보여요.',
    go: { label: '상점 열기', view: 'shop' } },
  { id: 'tutorial', q: '튜토리얼을 다시 보고 싶어요',
    keys: ['튜토리얼', '도움말', '가이드', '설명서', '설명다시'],
    a: '튜토리얼은 언제든 다시 볼 수 있어요. 설명만 볼 수도 있고, 실제 화면을 직접 눌러 보며 따라 할 수도 있어요.',
    go: { label: '튜토리얼 보기', modal: 'tutorial' } },
  { id: 'tips', q: '팀을 강하게 만들려면요?', chip: true,
    keys: ['꿀팁', '잘하는법', '이기는법', '강해지', '강하게', '세지', '빨리크', '공략'],
    a: '세 가지를 해 보세요. 첫째, 같은 연구실 선수로 케미를 올려요. 둘째, 같은 카드를 모아 도감에서 강화해요. 셋째, 추천 오버롤이 내 팀보다 낮은 경기장부터 나가 트로피와 승리 팩을 모아요.' },
  { id: 'me', q: '내 상태를 알려 줘요',
    keys: ['내정보', '내상태', '내팀', '내코인', '내트로피', '내리그', '나는지금', '현재상태'],
    a: (save) => { let n = 0; try { n = L.ownedCount(save); } catch { n = 0; } return `코인은 ${num(save && save.coins)}이에요. ${leagueLine(save)} 도감에는 ${num(n)}종이 있어요. ${bestLine(save)}`; } },
  { id: 'who', q: '랩은 누구예요?',
    keys: ['누구', '랩은', '랩이', '너는', '넌뭐', '정체', 'ai야', 'ai니', '인공지능', '사람이야'],
    a: '저는 랩이에요. 이 게임 안에 들어 있는 설명과 자료에서 답을 찾아 알려 주는 도우미예요. 그래서 게임에 관한 것만 답할 수 있고, 질문은 어디로도 보내지 않아요.' },
  { id: 'hello', q: '안녕',
    keys: ['안녕', '하이', 'ㅎㅇ', 'hello', '반가'],
    a: '안녕하세요, 랩이에요. 게임에서 궁금한 걸 물어보세요.' },
  { id: 'thanks', q: '고마워요',
    keys: ['고마', '감사', '땡큐', 'ㄱㅅ', '도움됐'],
    a: '도움이 됐다니 좋아요. 또 궁금한 게 생기면 물어보세요.' },
]);

const TOPIC = Object.freeze(Object.fromEntries(LAB_TOPICS.map((t) => [t.id, t])));
const KEYS = LAB_TOPICS.map((t) => ({ t, keys: t.keys.map(norm).filter(Boolean) }));

function styleAnswer(s) {
  const who = [];
  try {
    for (const p of db().persons) { if (stylesOf(p.id).includes(s.id)) who.push(p.name); }
  } catch { /* the names stay out */ }
  return `${s.name}: ${s.desc}${who.length ? ` 가진 선수는 ${who.join(', ')}이에요.` : ''}`;
}
function personAnswer(p) {
  let styles = [];
  try { styles = stylesOf(p.id).map((id) => PLAYSTYLES.find((s) => s.id === id)).filter(Boolean).map((s) => s.name); } catch { styles = []; }
  const lab = LAB[p.lab] ? LAB[p.lab].name : '';
  const cards = db().cards.filter((c) => c.person === p.id);
  const top = cards.reduce((m, c) => Math.max(m, c.ovr), 0);
  return `${p.name}: ${lab ? `${lab}의 ` : ''}${POS_NAME[p.pos] || p.pos}예요. 기본 카드 오버롤은 ${p.base}이고, 카드는 ${cards.length}종 (가장 높은 건 ${top})이에요.${styles.length ? ` 플레이스타일은 ${styles.join(', ')}이에요.` : ''}`;
}

/** Two-letter pieces of a compared text, for the nearest topics when nothing matches. */
function pieces(s) { const out = new Set(); for (let i = 0; i < s.length - 1; i++) out.add(s.slice(i, i + 2)); return out; }
function near(q, n = 3) {
  const a = pieces(q);
  const scored = LAB_TOPICS.filter((t) => !['hello', 'thanks', 'who'].includes(t.id)).map((t) => {
    const b = pieces(norm(`${t.q}${t.keys.join('')}`));
    let hit = 0; for (const x of a) if (b.has(x)) hit += 1;
    return { t, hit };
  }).filter((x) => x.hit > 0).sort((x, y) => y.hit - x.hit);
  const out = scored.slice(0, n).map((x) => x.t.q);
  for (const t of LAB_TOPICS) { if (out.length >= n) break; if (t.chip && !out.includes(t.q)) out.push(t.q); }
  return out;
}

/** The questions offered before anything is asked. */
export function labChips() { return LAB_TOPICS.filter((t) => t.chip).map((t) => t.q); }

/**
 * 랩's answer to a question: { id, text, go, more }. id: a topic's id, 'style:<id>', 'person:<id>', 'empty' or
 * 'unknown'. more: questions to offer under an answer 랩 was not sure of. Nothing but the save is read.
 */
export function answer(text, save) {
  const q = norm(String(text == null ? '' : text).slice(0, 200));
  if (!q) return { id: 'empty', text: '궁금한 걸 적어 주세요.', go: null, more: labChips().slice(0, 3) };
  let best = null;
  const take = (score, make) => { if (score > 0 && (!best || score > best.score)) best = { score, make }; };
  for (const s of PLAYSTYLES) {
    const k = norm(s.name);
    if (k.length >= 2 && q.includes(k)) take(k.length + 4, () => ({ id: `style:${s.id}`, text: styleAnswer(s), go: null }));
  }
  for (const p of db().persons) {
    const k = norm(p.name);
    if (k.length >= 2 && q.includes(k)) take(k.length + 3, () => ({ id: `person:${p.id}`, text: personAnswer(p), go: null }));
  }
  for (const { t, keys } of KEYS) {
    let score = 0;
    // a one-letter word (팩, 슛) counts only as the whole question: inside other words it means nothing
    for (const k of keys) { if (k.length === 1 ? q === k : q.includes(k)) score += Math.max(2, k.length); }
    if (q === norm(t.q)) score += 100;
    take(score, () => ({ id: t.id, text: typeof t.a === 'function' ? t.a(save) : t.a, go: t.go || null }));
  }
  if (best) {
    let r = null;
    try { r = best.make(); } catch { r = null; }
    if (r && r.text) return { ...r, text: String(r.text).replace(/\s+/g, ' ').trim(), more: [] };
  }
  return { id: 'unknown', text: '그건 아직 잘 모르겠어요. 저는 이 게임에 관한 것만 알아요. 아래에서 골라 보거나 다른 말로 물어봐 주세요.', go: null, more: near(q) };
}

// ---------- the button and the panel ----------

const FACE = '<svg viewBox="0 0 32 32" width="26" height="26" aria-hidden="true" focusable="false"><rect x="5" y="8" width="22" height="17" rx="6" fill="currentColor"/><path d="M16 8V4" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/><circle cx="16" cy="3.4" r="2" fill="currentColor"/><circle cx="12" cy="16" r="2.2" fill="var(--lab-eye, #1ed760)"/><circle cx="20" cy="16" r="2.2" fill="var(--lab-eye, #1ed760)"/><path d="M12.5 20.6h7" stroke="var(--lab-eye, #1ed760)" stroke-width="1.8" stroke-linecap="round"/></svg>';
const SEND = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M4 12l16-7-6 16-3-7z"/></svg>';
const CLOSE = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true" focusable="false"><path d="M6 6l12 12M18 6L6 18"/></svg>';

const M = { app: null, fab: null, panel: null, log: [], open: false, n: 0 };

function msgHTML(m) {
  if (m.who === 'me') return `<p class="lab-msg is-me">${esc(m.text)}</p>`;
  const go = m.go ? `<button type="button" class="btn btn-sm lab-go" data-go="${m.n}">${esc(m.go.label)}</button>` : '';
  const more = m.more && m.more.length ? `<span class="lab-more">${m.more.map((q) => `<button type="button" class="lab-chip" data-q="${esc(q)}">${esc(q)}</button>`).join('')}</span>` : '';
  return `<div class="lab-msg is-lab"><p>${esc(m.text)}</p>${go}${more}</div>`;
}
function draw() {
  const box = M.panel && M.panel.querySelector('#lab-log');
  if (!box) return;
  box.innerHTML = M.log.map(msgHTML).join('');
  try { box.scrollTop = box.scrollHeight; } catch { /* no layout */ }
}
function say(who, text, extra = {}) {
  M.n += 1;
  M.log.push({ who, text: String(text), n: M.n, go: extra.go || null, more: extra.more || [] });
  if (M.log.length > LAB_LOG_MAX) M.log.splice(0, M.log.length - LAB_LOG_MAX);
}
/** Ask 랩 (the typed box, a chip, or a test): both lines go into the talk. Returns the answer. */
export function ask(text) {
  const t = String(text == null ? '' : text).replace(/\s+/g, ' ').trim().slice(0, LAB_INPUT_MAX);
  if (!t) return null;
  const r = answer(t, M.app ? M.app.save : null);
  say('me', t);
  say('lab', r.text, { go: r.go, more: r.more });
  draw();
  return r;
}
function follow(go) {
  const app = M.app;
  if (!app || !go) return;
  try { app.sfx('click'); } catch { /* no sound */ }
  setOpen(false);
  try {
    if (go.modal) app.openModal(go.modal);
    else if (go.view) app.go(go.view, go.params || {});
  } catch (err) { console.error('[lab] go', err); }
}
function setOpen(on) {
  M.open = !!on;
  if (!M.panel || !M.fab) return;
  M.panel.hidden = !M.open;
  M.fab.setAttribute('aria-expanded', M.open ? 'true' : 'false');
  M.fab.classList.toggle('is-open', M.open);
  if (M.open) {
    if (!M.log.length) say('lab', '안녕하세요, 랩이에요. 게임에서 궁금한 걸 물어보세요. 선수나 플레이스타일 이름을 적어도 돼요.', { more: labChips() });
    draw();
    const input = M.panel.querySelector('#lab-in');
    try { if (input && !window.matchMedia('(pointer: coarse)').matches) input.focus({ preventScroll: true }); } catch { /* ignore */ }
  } else {
    try { if (M.panel.contains(document.activeElement)) M.fab.focus({ preventScroll: true }); } catch { /* ignore */ }
  }
}
export function openLab() { setOpen(true); }
export function closeLab() { setOpen(false); }
export function labOpen() { return M.open; }

/** Put 랩 on the page (once). app: { save, go, openModal, sfx }. */
export function mountLab(app) {
  M.app = app;
  if (typeof document === 'undefined' || document.getElementById('lab-fab')) return;
  const fab = document.createElement('button');
  fab.type = 'button';
  fab.id = 'lab-fab';
  fab.className = 'lab-fab';
  fab.setAttribute('aria-label', '도우미 랩에게 물어보기');
  fab.setAttribute('aria-expanded', 'false');
  fab.setAttribute('aria-controls', 'lab-panel');
  fab.innerHTML = `${FACE}<span>${LAB_NAME}</span>`;
  const panel = document.createElement('section');
  panel.id = 'lab-panel';
  panel.className = 'lab-panel';
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-label', '도우미 랩');
  panel.hidden = true;
  panel.innerHTML = `<header class="lab-head"><span class="lab-face" aria-hidden="true">${FACE}</span><span class="lab-title"><b>${LAB_NAME}</b><small>게임 도우미</small></span><button type="button" class="lab-x" id="lab-close" aria-label="랩 닫기">${CLOSE}</button></header>
    <div class="lab-log" id="lab-log" role="log" aria-live="polite" tabindex="0"></div>
    <form class="lab-form" id="lab-form" autocomplete="off"><label class="sr-only" for="lab-in">랩에게 물어볼 말</label><input type="text" id="lab-in" class="lab-in" maxlength="${LAB_INPUT_MAX}" placeholder="궁금한 걸 물어보세요" enterkeyhint="send"><button type="submit" class="lab-send" id="lab-send" aria-label="보내기">${SEND}</button></form>`;
  document.body.appendChild(panel);
  document.body.appendChild(fab);
  M.fab = fab; M.panel = panel;
  fab.addEventListener('click', () => { try { app.sfx('click'); } catch { /* no sound */ } setOpen(!M.open); });
  panel.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b || !panel.contains(b)) return;
    if (b.id === 'lab-close') { setOpen(false); return; }
    if (b.dataset.q) { ask(b.dataset.q); return; }
    if (b.dataset.go) { const m = M.log.find((x) => String(x.n) === b.dataset.go); if (m) follow(m.go); }
  });
  panel.querySelector('#lab-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const input = panel.querySelector('#lab-in');
    const t = input.value;
    input.value = '';
    ask(t);
  });
  // the game's keys (a match, the tutorial's arrows) are not for what is typed here
  panel.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); setOpen(false); } e.stopPropagation(); });
  panel.addEventListener('keyup', (e) => { e.stopPropagation(); });
}
