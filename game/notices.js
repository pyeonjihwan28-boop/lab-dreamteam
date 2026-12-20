// notices.js - 공지: what the game's owner tells every player (the user's "공지등을 ... 전달되게", 2026-12-20).
// They arrive in everyone's 우편함 with the game itself: add an entry here (newest first) and ship it; an open
// game picks it up with its next automatic update (update.js). id: lower-case letters, digits and "-", never
// reused; t: when it was posted (ms); title and text: plain words, shown escaped.

export const NOTICES = Object.freeze([
  Object.freeze({
    id: 'n-20261220-mailbox',
    t: Date.UTC(2026, 11, 20, 3, 0, 0),
    title: '우편함과 친구 채팅이 생겼어요',
    text: '친구 요청과 채팅 알림, 공지가 우편함으로 와요. 로비 왼쪽 위 계정 표시에서 이름을 정하고, 순위표나 거래소에서 다른 계정을 눌러 친구 요청을 보내 보세요.',
  }),
]);
