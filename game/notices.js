// notices.js - 공지: what the game's owner tells every player (the user's "공지등을 ... 전달되게", 2026-12-20).
// They arrive in everyone's 우편함 with the game itself: add an entry here (newest first) and ship it; an open
// game picks it up with its next automatic update (update.js). id: lower-case letters, digits and "-", never
// reused; t: when it was posted (ms); title and text: plain words, shown escaped. act: 'tutorial' puts a
// "튜토리얼 보기" button under the notice; act: 'lab' puts "랩에게 물어보기" there (lab.js); (the user's "메일에서 기존 플레이어도 튜토리얼 다시보게", 2026-12-20).

export const NOTICES = Object.freeze([
  Object.freeze({
    id: 'n-20261225-faces',
    t: Date.UTC(2026, 11, 25, 2, 42, 0),
    title: '선수 카드에 3D 얼굴 추가',
    text: '선수 카드에 3D로 만든 얼굴이 들어갔어요. 사진 샘플이 없는 선수는 실제 얼굴과 다를 수 있어요. 괜찮으시면 본인 얼굴 사진을 디스코드 DM으로 보내 주세요. 보내 주신 사진으로 더 닮게 고칠게요.',
  }),
  Object.freeze({
    id: 'n-20261223-trophy',
    t: Date.UTC(2026, 11, 23, 2, 0, 0),
    title: '트로피 단위 변경',
    text: '트로피를 200분의 1 단위로 표시 · 얻고 잃는 양, 리그 기준, 시즌 등급, 가진 트로피 모두 같은 비율 · 내 리그는 그대로 · 레전드 리그 기준은 850,000으로 조금 낮아져 더 가까워짐 · 코인은 그대로',
    act: 'lab',
  }),
  Object.freeze({
    id: 'n-20261222-curve',
    t: Date.UTC(2026, 11, 22, 12, 0, 0),
    title: '리그 기준 변경, 레전드 시즌 시작',
    text: '에이스, 스타, 레전드 리그의 기준 트로피 인상 · 내 리그와 진행도, 카드, 별, 코인은 그대로 · 상대 전력은 경기마다 5까지 달라지고, 추천 오버롤보다 강한 팀은 더 강한 상대를 만남 · 같은 토너먼트에 하루 여러 번 나가면 상대 전력 +3씩 · 강화 비용은 ★3부터 인상 · 레전드 리그는 매달 1일 새 시즌',
    act: 'lab',
  }),
  Object.freeze({
    id: 'n-20261221-lab',
    t: Date.UTC(2026, 11, 21, 0, 30, 0),
    title: '도우미 랩 추가',
    text: '화면 오른쪽 아래 랩 버튼으로 질문 · 게임 방법, 조작, 강화, 리그, 플레이스타일, 선수 이름 답변 · 직접 조작 경기 화면 확대 · 다른 탭으로 바꿔도 음악 유지',
    act: 'lab',
  }),
  Object.freeze({
    id: 'n-20261220-tutorial',
    t: Date.UTC(2026, 11, 20, 3, 40, 0),
    title: '튜토리얼 추가',
    text: '게임 방법 10장면 · 여기서 언제든 다시 보기 · 실제 화면에서 직접 눌러 보며 배우기',
    act: 'tutorial',
  }),
  Object.freeze({
    id: 'n-20261220-mailbox',
    t: Date.UTC(2026, 11, 20, 3, 0, 0),
    title: '우편함과 친구 채팅 추가',
    text: '친구 요청, 채팅 알림, 공지는 우편함으로 · 로비 왼쪽 위 계정 표시에서 이름 변경 · 순위표나 거래소에서 계정을 눌러 친구 요청',
  }),
]);
