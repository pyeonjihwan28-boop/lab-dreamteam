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
import { LEAGUES, PACK_SLOTS, PACK_WAIT_MIN, DUEL, SEASON, CUP_DAY_STEP, OPP_FORM, trophyText } from './league-data.js';
import { buildDB, POS_NAME, OVR_MAX, TIERS, FORMATION_IDS, LAB } from './data.js';
import * as L from './logic.js';
import * as TK from './tickets.js';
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
    return `지금 ${i.name} · 트로피 ${trophyText(i.trophies)}${i.next ? ` · ${i.next.name}까지 ${trophyText(i.toNext)}` : ''}`;
  } catch { return ''; }
}
function bestLine(save) {
  try {
    const t = G.bestXITeam(save);
    return t ? `지금 베스트 VII 경기력 ${num(t.power)}` : '베스트 VII 없음 · 드래프트를 한 번 마치면 생성';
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
    a: '로비의 플레이로 드래프트 시작 · 포메이션 고르고 일곱 자리 채우면 팀 완성 · 그 팀으로 경기장에서 코인과 트로피 획득 · 모은 카드는 도감에서 강화',
    go: { label: '튜토리얼 보기', modal: 'tutorial' } },
  { id: 'draft', q: '드래프트는 어떻게 해요?',
    keys: ['드래프트', '스핀', '뽑기', '뽑아', '팀만들', '팀짜', '플레이버튼'],
    a: '로비의 플레이로 시작 · 자리마다 스핀 후 나온 카드 중 1장 선택 · 스핀은 무료 · 카드를 누르면 가장 좋은 자리로 자동 배치 · 로비로 나가도 진행 중인 드래프트는 유지' },
  { id: 'day', q: '오늘의 드래프트', go: { label: '오늘의 드래프트', view: 'day' },
    keys: ['오늘의드래프트', '데일리', '같은카드', '오늘의조건'],
    a: '하루 한 번, 모두 같은 카드로 일곱 명 고르기 · 오늘 한 모두의 팀과 저절로 한 번씩 경기 · 다음 날 0시에 최종 순위와 새 카드 · 코인은 없고 빠져도 잃는 것 없음' },
  { id: 'reroll', q: '리롤이 뭐예요?',
    keys: ['리롤', '다시뽑', '다시돌', '마음에안'],
    a: '카드가 마음에 안 들 때 다시 뽑기 · 드래프트마다 1회 무료' },
  { id: 'chem', q: '케미는 어떻게 올려요?',
    keys: ['케미', '연구실끼리', '같은연구실', '조합'],
    a: '같은 연구실 선수를 이어 놓으면 케미 상승 · 평균 OVR과 케미가 높을수록 보상 코인 증가 · 카드 아래 숫자 = 놓았을 때 바뀌는 평균과 케미' },
  { id: 'formation', q: '포메이션은 뭐가 있어요?',
    keys: ['포메이션', '진형', '대형', '전술'],
    a: () => `포메이션: ${FORMATION_IDS.map(fmtForm).join(', ')} · 골키퍼 포함 7명` },
  { id: 'penalty', q: '페널티킥은 뭐예요?',
    keys: ['페널티', '보너스킥', '2배', '두배'],
    a: '드래프트 후 보너스 페널티킥 1회 · 골이면 이번 드래프트 코인 2배, 실패하면 절반' },
  { id: 'shootout', q: '승부차기는 언제 해요?',
    keys: ['승부차기'],
    a: '토너먼트에서 비기면 승부차기 · 차는 방향은 직접 선택' },
  { id: 'coins', q: '코인은 어떻게 모아요?', chip: true,
    keys: ['돈', '코인', '돈벌', '돈모', '돈이', '재화'],
    a: (save) => `얻는 곳: 드래프트 보상, 경기장 상금, 거래소 판매, 새 카드 보너스 · 쓰는 곳: 상점, 경기장 입장료 · 지금 ${num(save && save.coins)} 코인` },
  { id: 'stadium', q: '경기장은 어떻게 나가요?',
    keys: ['경기장', '출전', '입장료', '상금', '리그전'],
    a: '경기장은 베스트 VII로 출전 · 승리: 상금, 트로피, 승리 팩 · 패배: 입장료와 트로피 손실 · 한 경기에 고른 난이도의 티켓 1장',
    go: { label: '경기장 열기', view: 'stadium', params: { tab: 'stadium' } } },
  { id: 'rec', q: '추천 오버롤이 뭐예요?',
    keys: ['추천오버롤', '추천', '승률', '이길확률'],
    a: `추천 오버롤 = 이길 가능성이 높은 팀 전력 · 옆에 내 팀 예상 승률 표시 · 추천 오버롤이 내 팀보다 낮은 경기장부터 출전 · 난이도를 올리면 추천 오버롤도 올라감 (보통 = 다음 경기장, 어려움 = 그다음 경기장) · 추천 오버롤보다 강하면 상대도 조금 강해짐 · 상대 전력은 경기마다 ${OPP_FORM}까지 달라짐` },
  { id: 'ticket', q: '티켓은 어디서 나와요?',
    keys: ['티켓은', '경기장티켓', '쉬움티켓', '보통티켓', '어려움티켓', '드래프트티켓', '횟수제한', '몇판', '몇번'],
    a: (save) => `경기장 한 경기 = 고른 난이도의 티켓 1장 · ${TK.everyDay() ? `매일 ${TK.KINDS.map((k) => `${TK.NAME[k]} ${TK.T.day[k]}장`).join(', ')} · 팩, 드래프트, 출석, 미션, 이번 주 도전, 토너먼트 우승에서도` : '승리 팩과 드래프트에서'} · 쉬움 티켓이 ${TK.T.low.e}장보다 적으면 드래프트할 때마다 ${TK.T.draft.e}장 · 드래프트 티켓이 ${TK.T.low.d}장보다 적으면 경기할 때마다 1장 · 지금 ${TK.KINDS.map((k) => `${TK.NAME[k]} ${num(TK.count(save, k))}장`).join(', ')}`,
    go: { label: '경기장 열기', view: 'stadium', params: { tab: 'stadium' } } },
  { id: 'league', q: '리그는 어떻게 올라가요?', chip: true,
    keys: ['리그', '트로피', '승격', '강등', '티어올'],
    a: (save) => `트로피를 모으면 리그 상승 · ${LEAGUES.filter((l) => l.min > 0).map((l) => `${l.name} ${trophyText(l.min)}`).join(', ')}부터 · ${leagueLine(save)}` },
  { id: 'season', q: '레전드 시즌이 뭐예요?',
    keys: ['시즌', '레전드시즌', '시즌등급', '시즌순위', '시즌칭호'],
    a: () => `레전드 리그의 한 달 시즌 (매달 1일 시작) · 레전드 기준을 넘은 트로피로 등급: ${SEASON.ranks.map((r) => r.name).join(', ')} · 한 달에 ${SEASON.least}경기부터 등급 기록 · 시즌이 끝나면 넘은 트로피만 절반으로, 등급은 기록실에 남음 · 골드부터 칭호 · 쉬는 달은 아무것도 줄지 않음` },
  { id: 'pack', q: '팩은 언제 열려요?',
    keys: ['팩', '승리팩', '보관함', '팩이', '팩은', '팩을', '팩도', '팩언제', '카드팩', '팩열'],
    a: () => `이기면 승리 팩 획득 · 보관함 ${PACK_SLOTS}칸 · 등급이 높을수록 여는 데 오래 걸림 (${PACK_WAIT_MIN.map(waitText).join(', ')}) · 꽉 차면 이겨도 새 팩 없음` },
  { id: 'album', q: '도감이 뭐예요?',
    keys: ['도감', '수집', '카드모', '모은카드'],
    a: (save) => { let n = 0; try { n = L.ownedCount(save); } catch { n = 0; } return `얻은 카드는 도감에 보관 · 카드별 강화 별 표시 · 지금 ${num(n)}종 / 전체 ${num(db().cards.length)}종`; },
    go: { label: '도감 열기', view: 'album' } },
  { id: 'enhance', q: '강화는 어떻게 해요?', chip: true,
    keys: ['강화', '업그레이드', '별다섯', '별개수', '몇성', '5성', '최대오버롤'],
    a: () => `같은 카드가 여러 장이면 도감에서 강화 · 별 5개까지, ★3부터 비용이 크게 늘어남 · 등급이 높을수록 별 하나에 오버롤이 더 많이 상승 · 강화 재료 ${L.ENH_MAT_MAX}장까지, 성공 확률 최대 +${L.ENH_MAT_BONUS_MAX}% (재료 OVR이 강화할 선수의 지금 OVR − ${L.ENH_MAT_GAP}보다 높아야 사용 가능) · 강화 능력치는 베스트 VII에 적용 · 오버롤 최대 ${OVR_MAX}`,
    go: { label: '도감 열기', view: 'album' } },
  { id: 'bestxi', q: '베스트 VII가 뭐예요?',
    keys: ['베스트vii', '베스트7', '베스트세븐', '베스트xi', '베스트11', '베스트일레븐', '베스트', '자동편성'],
    a: (save) => `가진 카드 중 가장 강한 팀으로 자동 편성 · 선수를 눌러 직접 교체, 자동 편성으로 복귀 가능 · 경기장 출전은 한 경기에 난이도 티켓 1장 · 온라인 대전은 횟수 제한 없음 · ${bestLine(save)}`,
    go: { label: '베스트 VII 열기', view: 'bestxi' } },
  { id: 'tier', q: '카드 등급은 어떻게 나뉘어요?',
    keys: ['등급', '확률', '레어', '희귀'],
    a: () => `카드 등급 (괄호 안은 오버롤): ${TIERS.map((t) => `${t.name}(${t.min}${Number.isFinite(t.max) && t.max < 200 ? `~${t.max}` : ' 이상'})`).join(', ')} · 등급별 확률은 확률표에서 확인` },
  { id: 'duel', q: '온라인 대전은 어떻게 해요?', chip: true,
    keys: ['온라인대전', '대전', '1대1', '일대일', '상대찾기', '매칭', 'pvp'],
    a: () => '온라인 대전 = 접속 중인 상대와 직접 조작하는 경기 · 신청하는 사람이 코인 내기 금액 선택 (내기 없음 가능) · 이긴 쪽이 건 코인을 모두 가져감 · 트로피 변동 없음 · 동점이면 연장전, 그래도 동점이면 승부차기 · 상대가 없으면 컴퓨터와 연습',
    go: { label: '온라인 탭 열기', view: 'stadium', params: { tab: 'online' } } },
  { id: 'cup4', q: '온라인 토너먼트는 어떻게 해요?',
    keys: ['온라인토너먼트', '4명', '네명', '4인', '네사람'],
    a: '온라인 토너먼트 = 접속 중인 플레이어 3명을 초대해 네 명이 겨루는 실시간 토너먼트 · 모두 수락하면 대진 추첨 · 준결승 2경기와 결승, 모든 경기 직접 조작 · 동점이면 연장전과 승부차기 · 방장이 참가비 선택 (없음 가능), 우승하면 네 명의 참가비를 모두 가져감 · 트로피 변동 없음 · 대진표 화면을 나가면 탈락',
    go: { label: '온라인 탭 열기', view: 'stadium', params: { tab: 'online' } } },
  { id: 'controls', q: '조작은 어떻게 해요?', chip: true,
    keys: ['조작', '방향키', '스페이스', '키보드', '단축키', '슛', '슛은', '슛을', '슛이', '슛하', '슈팅', '패스', '태클', '드리블', 'shift', '쉬프트', 'wasd', '게이지'],
    a: '이동: 방향키 또는 W A S D · 스페이스 짧게 = 패스, 길게 = 슛 (오래 누를수록 강함), 공이 없으면 태클 · 동료 쪽 방향을 누른 채 패스 = 스루 패스 · Shift = 드리블로 수비수 돌파 · 터치 화면은 아래 스틱과 버튼' },
  { id: 'practice', q: '컴퓨터와 연습할 수 있어요?',
    keys: ['연습', '컴퓨터', '혼자'],
    a: '경기장 온라인 탭에서 컴퓨터와 연습 · 보상과 기록 없음',
    go: { label: '온라인 탭 열기', view: 'stadium', params: { tab: 'online' } } },
  { id: 'mic', q: '마이크는 어떻게 켜요?',
    keys: ['마이크', '음성', '보이스', '목소리', '통화'],
    a: '2인 대전에서 마이크 버튼 또는 M 키로 켜기 · 처음엔 꺼짐, 경기가 끝나면 꺼짐 · 상대 소리 버튼으로 상대 목소리 끄기' },
  { id: 'cup', q: '토너먼트는 어떻게 해요?',
    keys: ['토너먼트', '8강', '4강', '결승', '우승'],
    a: `토너먼트 = 8강, 4강, 결승 차례로 승리 · 비기면 승부차기 · 같은 토너먼트에 하루 여러 번 참가하면 상대 전력이 ${CUP_DAY_STEP}씩 상승, 다음 날 처음부터 · 온라인 토너먼트는 네 명이 직접 조작하는 실시간 경기`,
    go: { label: '토너먼트 열기', view: 'stadium', params: { tab: 'cup' } } },
  { id: 'friendly', q: '친선 경기는 어떻게 해요?',
    keys: ['친선'],
    a: '친구 창에서 친선 경기 신청 · 1대1 직접 조작 · 코인과 트로피는 걸지 않음',
    go: { label: '친구 열기', view: 'friends' } },
  { id: 'friends', q: '친구는 어떻게 추가해요?',
    keys: ['친구', '친추', '친구코드', '친구요청', '친구추가'],
    a: '친구 창에서 친구 코드로 요청 · 순위표나 거래소에서 계정을 눌러도 가능 · 친구와는 채팅과 친선 경기',
    go: { label: '친구 열기', view: 'friends' } },
  { id: 'chat', q: '채팅은 어떻게 해요?',
    keys: ['채팅', '메시지', '이모티콘', '답글', '대화'],
    a: '친구 창에서 친구를 고르면 채팅 · 메시지 옆 + 로 이모티콘이나 답글',
    go: { label: '친구 열기', view: 'friends' } },
  { id: 'mail', q: '우편함에는 뭐가 와요?',
    keys: ['우편함', '메일', '공지', '알림', '이메일'],
    a: '우편함 = 친구 요청, 채팅 알림, 공지 · 로비의 우편함 버튼으로 열기',
    go: { label: '우편함 열기', view: 'mail' } },
  { id: 'trade', q: '거래소는 어떻게 써요?',
    keys: ['거래소', '거래', '판매', '팔기', '팔아', '팔려', '팔수', '구매', '사고싶', '살수', '하한', '상한', '요구금액'],
    a: '거래소에서 남는 카드 판매, 다른 사람 카드 구매 · 카드마다 요구 금액 하한과 상한 고정 · 자동 판매는 바로 팔리지만 하한과 상한 중간 값의 절반',
    go: { label: '거래소 열기', view: 'trade' } },
  { id: 'styles', q: '플레이스타일이 뭐예요?', chip: true,
    keys: ['플레이스타일', '스타일', '로고', '특성', '스킬'],
    a: () => `카드의 작은 로고 = 플레이스타일 · 직접 조작 경기에서 발동, 발동 시 선수 옆에 로고 표시 · 종류: ${PLAYSTYLES.map((s) => s.name).join(', ')} · 이름을 물어보면 하나씩 설명` },
  { id: 'scenes', q: '경기는 어떻게 보여 줘요?',
    keys: ['주요장면', '하이라이트', '2d', '결과바로'],
    a: '경기장 리그와 토너먼트는 주요 장면을 2D 화면으로 재생 · 결과 바로 보기로 건너뛰기 · 친선 경기는 직접 하기 또는 자동 경기' },
  { id: 'music', q: '음악은 어떻게 끄거나 바꿔요?',
    keys: ['노래', '음악', '배경음', 'bgm', '소리', '볼륨'],
    a: '설정에서 배경음과 효과음 켜고 끄기 · 지금 나오는 노래 확인, 이전 곡과 다음 곡 이동',
    go: { label: '설정 열기', modal: 'settings' } },
  { id: 'save', q: '저장은 어떻게 돼요?',
    keys: ['저장', '세이브', '계정', '닉네임', '이름바꾸', '이름정하', '프로필'],
    a: '진행 상황은 자동 저장 · 로비 왼쪽 위 계정 표시를 누르면 내 프로필 · 거기서 이름 변경',
    go: { label: '내 프로필 열기', view: 'profile' } },
  { id: 'rank', q: '순위표는 어디서 봐요?',
    keys: ['순위', '랭킹', '순위표', '1등', '일등'],
    a: '로비의 플레이어 순위표에서 다른 계정 순위 확인 · 계정을 누르면 프로필과 친구 요청',
    go: { label: '순위표 열기', view: 'rank' } },
  { id: 'shop', q: '상점에서는 뭘 사요?',
    keys: ['상점', '아이템', '티켓', '부적', '선택권'],
    a: '상점에서 코인으로 아이템 구매 · 가진 아이템은 화면 위쪽 코인 옆에 표시',
    go: { label: '상점 열기', view: 'shop' } },
  { id: 'tutorial', q: '튜토리얼을 다시 보고 싶어요',
    keys: ['튜토리얼', '도움말', '가이드', '설명서', '설명다시'],
    a: '튜토리얼은 언제든 다시 보기 · 설명만 보기 또는 실제 화면에서 직접 따라 하기',
    go: { label: '튜토리얼 보기', modal: 'tutorial' } },
  { id: 'tips', q: '팀을 강하게 만들려면요?', chip: true,
    keys: ['꿀팁', '잘하는법', '이기는법', '강해지', '강하게', '세지', '빨리크', '공략'],
    a: '추천 3가지 · 1. 같은 연구실 선수로 케미 올리기 · 2. 같은 카드를 모아 도감에서 강화 · 3. 추천 오버롤이 내 팀보다 낮은 경기장부터 트로피와 승리 팩 모으기' },
  { id: 'me', q: '내 상태를 알려 줘요',
    keys: ['내정보', '내상태', '내팀', '내코인', '내트로피', '내리그', '나는지금', '현재상태'],
    a: (save) => { let n = 0; try { n = L.ownedCount(save); } catch { n = 0; } return `코인 ${num(save && save.coins)} · ${leagueLine(save)} · 도감 ${num(n)}종 · ${bestLine(save)}`; } },
  { id: 'who', q: '랩은 누구예요?',
    keys: ['누구', '랩은', '랩이', '너는', '넌뭐', '정체', 'ai야', 'ai니', '인공지능', '사람이야'],
    a: '랩 = 게임 안에 들어 있는 설명과 자료에서 답을 찾는 도우미 · 게임에 관한 것만 답변 · 질문은 어디로도 보내지 않음' },
  { id: 'hello', q: '안녕',
    keys: ['안녕', '하이', 'ㅎㅇ', 'hello', '반가'],
    a: '안녕하세요, 랩이에요 · 궁금한 걸 물어보세요' },
  { id: 'thanks', q: '고마워요',
    keys: ['고마', '감사', '땡큐', 'ㄱㅅ', '도움됐'],
    a: '또 궁금한 게 생기면 물어보세요' },
]);

const TOPIC = Object.freeze(Object.fromEntries(LAB_TOPICS.map((t) => [t.id, t])));
const KEYS = LAB_TOPICS.map((t) => ({ t, keys: t.keys.map(norm).filter(Boolean) }));

function styleAnswer(s) {
  const who = [];
  try {
    for (const p of db().persons) { if (stylesOf(p.id).includes(s.id)) who.push(p.name); }
  } catch { /* the names stay out */ }
  return `${s.name}: ${s.desc}${who.length ? ` · 보유 선수: ${who.join(', ')}` : ''}`;
}
function personAnswer(p) {
  let styles = [];
  try { styles = stylesOf(p.id).map((id) => PLAYSTYLES.find((s) => s.id === id)).filter(Boolean).map((s) => s.name); } catch { styles = []; }
  const lab = LAB[p.lab] ? LAB[p.lab].name : '';
  const cards = db().cards.filter((c) => c.person === p.id);
  const top = cards.reduce((m, c) => Math.max(m, c.ovr), 0);
  return `${p.name}: ${lab ? `${lab} ` : ''}${POS_NAME[p.pos] || p.pos} · 기본 카드 오버롤 ${p.base} · 카드 ${cards.length}종 (최고 ${top})${styles.length ? ` · 플레이스타일: ${styles.join(', ')}` : ''}`;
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
  return { id: 'unknown', text: '아직 모르는 내용 · 이 게임에 관한 것만 답변 가능 · 아래에서 고르거나 다른 말로 질문', go: null, more: near(q) };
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
    if (!M.log.length) say('lab', '안녕하세요, 랩이에요 · 궁금한 걸 물어보세요 · 선수나 플레이스타일 이름도 가능', { more: labChips() });
    draw();
    const input = M.panel.querySelector('#lab-in');
    try { if (input && !window.matchMedia('(pointer: coarse)').matches) input.focus({ preventScroll: true }); } catch { /* ignore */ }
  } else {
    try { if (M.panel.contains(document.activeElement)) M.fab.focus({ preventScroll: true }); } catch { /* ignore */ }
  }
}
/* ---------------------------------------------------------------- 랩 says something by itself now and then */

/**
 * 말풍선 (the user's "랩이 가끔씩 말풍선으로 말하게", 2026-12-21): now and then a short line comes up over 랩's button -
 * a tip, or a word on how the player's own game stands - stays LAB_SAY_SHOW_MS and goes. A press on it opens 랩
 * with the question that belongs to it. Not while 랩 is open, not in a draft (it lay over the buttons of the result) nor in the shop (over the packs' names), not in a hand-played match or the tutorial (the
 * button is away there), not in the play-through tests. q = the question a press asks.
 */
export const LAB_SAY_SHOW_MS = 7000;
export const LAB_SAY_FIRST_MS = 25000;
export const LAB_SAY_EVERY_MS = Object.freeze([70000, 130000]);
export const LAB_SAYS = Object.freeze([
  { t: '궁금한 건 저를 눌러 물어보세요', q: '처음에 뭐부터 해요?' },
  { t: '리그가 오르면 드래프트에서 에이스 이상이 더 잘 나와요', q: '리그 올라가려면' },
  { t: '팩의 카드는 가끔 강화된 채로 나와요 · 최대 ★5', q: '팩 언제 열려' },
  { t: '강화 재료를 넣으면 강화 확률이 최대 20% 올라요', q: '강화 어떻게 해?' },
  { t: '온라인 대전은 베스트 VII로 횟수 제한 없이 가능', q: '온라인 대전' },
  { t: '직접 조작 경기에서 P = 일시정지', q: '스페이스 누르면 뭐해' },
  { t: '스페이스 짧게 패스 · 길게 슛 · Shift 드리블', q: '스페이스 누르면 뭐해' },
  { t: '남는 카드는 거래소에서 팔 수 있어요', q: '거래소' },
  { t: '상대가 없으면 컴퓨터와 연습해 보세요', q: '컴퓨터랑 연습' },
  { t: '친구와는 친선 경기 · 기록에 남지 않아요', q: '친선 경기' },
  { t: '베스트 VII는 선수를 눌러 직접 바꿀 수 있어요', q: '베스트 VII' },
  { t: '오늘의 드래프트는 모두 같은 카드로 해요', q: '오늘의 드래프트' },
  { t: '오늘도 한 판 어때요?', q: '드래프트 어떻게 해' },
]);
/** The line for now: one that fits the save where there is one (coins for a pack, the day's matches), else a tip. */
export function pickSay(save, rng = Math.random) {
  const own = [];
  try {
    if (save) {
      const coins = Number(save.coins) || 0;
      const pack = L.SHOP_ITEMS.filter((i) => i.pack && i.price <= coins).pop();
      if (pack) own.push({ t: `코인 ${num(coins)} · ${pack.name}을 살 수 있어요`, q: '상점' });
      if (TK.ON && save.bestXI) own.push(TK.canPlay(save, 2) ? { t: `어려움 티켓 ${TK.shown(TK.count(save, 'h'))}장 · 강한 상대에 도전`, q: '경기장 티켓' } : { t: `쉬움 티켓 ${TK.shown(TK.count(save, 'e'))}장 있어요`, q: '경기장 티켓' });
    }
  } catch { /* the tips will do */ }
  const r = Math.max(0, Math.min(0.999999, Number(rng()) || 0));
  // a line about the player's own game half of the time, when there is one
  if (own.length && r < 0.5) return own[Math.floor((r / 0.5) * own.length)];
  const k = own.length ? (r - 0.5) / 0.5 : r;
  return LAB_SAYS[Math.floor(k * LAB_SAYS.length)];
}
function hideSay() {
  if (M.sayHide) { clearTimeout(M.sayHide); M.sayHide = 0; }
  if (M.bubble) M.bubble.hidden = true;
}
/** Shows a line over the button now (false where it may not: 랩 open, the button away). */
export function labSay(line) {
  const b = M.bubble;
  if (!b || M.open || !line || !line.t) return false;
  try {
    const view = document.body.getAttribute('data-view');
    if (view === 'live' || view === 'draft' || view === 'shop' || document.getElementById('coach') || document.querySelector('dialog[open]')) return false;
  } catch { return false; }
  M.sayQ = line.q || '';
  b.querySelector('span').textContent = line.t;
  b.hidden = false;
  if (M.sayHide) clearTimeout(M.sayHide);
  M.sayHide = setTimeout(hideSay, LAB_SAY_SHOW_MS);
  return true;
}
function saySoon(first) {
  if (M.sayT) clearTimeout(M.sayT);
  const [lo, hi] = LAB_SAY_EVERY_MS;
  const wait = first ? LAB_SAY_FIRST_MS : lo + Math.random() * (hi - lo);
  M.sayT = setTimeout(() => {
    try { if (!document.hidden) labSay(pickSay(M.app ? M.app.save : null)); } catch (err) { console.error('[lab] say', err); }
    saySoon(false);
  }, wait);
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
  // 말풍선: a line over the button now and then
  const bubble = document.createElement('button');
  bubble.type = 'button';
  bubble.id = 'lab-say';
  bubble.className = 'lab-say';
  bubble.hidden = true;
  bubble.setAttribute('aria-label', '랩의 한마디 · 누르면 랩이 열려요');
  bubble.innerHTML = '<span></span>';
  document.body.appendChild(bubble);
  M.bubble = bubble;
  bubble.addEventListener('click', () => {
    const q = M.sayQ;
    hideSay();
    try { app.sfx('click'); } catch { /* no sound */ }
    setOpen(true);
    if (q) ask(q);
  });
  if (app.fast !== true) saySoon(true);
  fab.addEventListener('click', () => { try { app.sfx('click'); } catch { /* no sound */ } hideSay(); setOpen(!M.open); });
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
