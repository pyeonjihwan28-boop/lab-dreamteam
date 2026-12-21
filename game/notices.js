// notices.js - 공지: what the game's owner tells every player (the user's "공지등을 ... 전달되게", 2026-12-20).
// They arrive in everyone's 우편함 with the game itself: add an entry here (newest first) and ship it; an open
// game picks it up with its next automatic update (update.js). id: lower-case letters, digits and "-", never
// reused; t: when it was posted (ms); title and text: plain words, shown escaped. act: 'tutorial' puts a
// "튜토리얼 보기" button under the notice; act: 'lab' puts "랩에게 물어보기" there (lab.js); (the user's "메일에서 기존 플레이어도 튜토리얼 다시보게", 2026-12-20).

export const NOTICES = Object.freeze([
  Object.freeze({
    id: 'n-20261221-lab',
    t: Date.UTC(2026, 11, 21, 0, 30, 0),
    title: '도우미 랩이 생겼어요',
    text: '화면 오른쪽 아래의 랩 버튼을 누르고 궁금한 걸 물어보세요. 게임 방법, 조작, 강화, 리그, 플레이스타일, 선수 이름까지 알려 드려요. 이번 업데이트로 직접 조작하는 경기 화면이 화면에 꽉 차게 커졌고, 다른 탭으로 바꿔도 음악이 계속 나와요.',
    act: 'lab',
  }),
  Object.freeze({
    id: 'n-20261220-tutorial',
    t: Date.UTC(2026, 11, 20, 3, 40, 0),
    title: '튜토리얼이 생겼어요',
    text: '게임 방법을 열 장면으로 알려 드려요. 여기서 언제든 다시 볼 수 있고, 실제 화면을 직접 눌러 보며 배울 수도 있어요.',
    act: 'tutorial',
  }),
  Object.freeze({
    id: 'n-20261220-mailbox',
    t: Date.UTC(2026, 11, 20, 3, 0, 0),
    title: '우편함과 친구 채팅이 생겼어요',
    text: '친구 요청과 채팅 알림, 공지가 우편함으로 와요. 로비 왼쪽 위 계정 표시에서 이름을 정하고, 순위표나 거래소에서 다른 계정을 눌러 친구 요청을 보내 보세요.',
  }),
]);
