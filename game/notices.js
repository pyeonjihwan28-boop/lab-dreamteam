// notices.js - 공지: what the game's owner tells every player (the user's "공지등을 ... 전달되게", 2026-12-20).
// They arrive in everyone's 우편함 with the game itself: add an entry here (newest first) and ship it; an open
// game picks it up with its next automatic update (update.js). id: lower-case letters, digits and "-", never
// reused; t: when it was posted (ms); title and text: plain words, shown escaped. act: 'tutorial' puts a
// "튜토리얼 보기" button under the notice (the user's "메일에서 기존 플레이어도 튜토리얼 다시보게", 2026-12-20).

export const NOTICES = Object.freeze([
  Object.freeze({
    id: 'n-20261220-tutorial',
    t: Date.UTC(2026, 11, 20, 3, 40, 0),
    title: '튜토리얼이 생겼어요',
    text: '게임 방법을 여섯 단계로 알려 드려요. 새로 온 사람에게는 처음에 한 번 나오고, 여기서는 언제든 다시 볼 수 있어요.',
    act: 'tutorial',
  }),
  Object.freeze({
    id: 'n-20261220-mailbox',
    t: Date.UTC(2026, 11, 20, 3, 0, 0),
    title: '우편함과 친구 채팅이 생겼어요',
    text: '친구 요청과 채팅 알림, 공지가 우편함으로 와요. 로비 왼쪽 위 계정 표시에서 이름을 정하고, 순위표나 거래소에서 다른 계정을 눌러 친구 요청을 보내 보세요.',
  }),
]);
