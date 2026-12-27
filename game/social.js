// social.js - 계정: the profile screen and the friends screen (the user's "왼쪽 남는 공간에 계정 표시 넣어(계정에
// 들어가는 정보는 계정 이름, 베스트 VII, 계정 도감, 계정 거래소 매물 같은거), 즉 친추되게 하고 계정 끼리 거래소에도 계정
// 프로필 뜨게", and "거래소를 한칸 위로 올리고 그 밑에 친구 버튼 추가", 2026-12-20).
//
//   profileView  go('profile', { uid?, from? })   uid missing = my own account; from = the screen 뒤로 returns to
//   friendsView  go('friends')
//
// - My own profile is drawn from the save at once (the same document others would read: profile.buildProfile),
//   so it works without the shared store; another account's is read from `profiles/<id>` (profile.js).
// - A friend is made by a request the other accepts (hub.js; the user's "바로 친추 요청 보낼수 있게"): 친구 요청 on a
//   profile, on a 순위표 row, or by friend code; the request waits in the other's 우편함. Friends chat.
//   rankView    go('rank')               플레이어 순위표: the top accounts by 트로피, 베스트 VII 평점 or 도감
//   mailView    go('mail')               우편함: friend requests, chats with something new, 한 판 against my seven (away.js), 공지
//   chatView    go('chat', { uid, from }) one friend's chat
// - 거래소 매물 = that account's open 판매, read from the market (app.salesOf, trade.js).
// - Every value from the shared store is cleaned by profile.readProfile and escaped here.
// Views follow the shell's contract: { id, render(root, params, app), leave(app) }.

import * as L from './logic.js';
import { LEAGUES, trophyText } from './league-data.js';
import { esc, fmt, iconHTML, miniCardHTML, pitchHTML, titleBadgeHTML, coinHTML } from './components.js';
import { leagueBadgeSVG } from './art.js';
import { buildProfile, readProfile, xiEnh, cleanCode, friendCode, CODE_LEN, onlineState, FRIEND_LOOK_MS } from './profile.js';
import { TEXT_MAX, REACTIONS, REPLY_MAX, messageKey } from './inbox.js';
import { friendLabel, refreshFriendNames, keepFriendNames, takeNewest, hubState, onHub, setViewing, threadWith, hasRequestFrom, sendFriendRequest, cancelRequest, deleteThread, acceptRequest, declineRequest, sendChat, toggleReaction, markThreadSeen, markNoticesSeen } from './hub.js';
import { dayText, hiddenAccounts, hideAccount } from './world.js';
import { awayCount, awayDoor, awayMailHTML, mailAway, openMail, playAway, sawMail } from './away.js';
import { avatarHTML, accountHTML, myHTML } from './avatar.js';
import { firebaseProblem, firebaseProblemText, firebaseStatus, retryFirebaseCloud, CLOUD_EVENT } from './cloud-firebase.js';

const ico = (name, size = 20) => iconHTML(name, { size });
const safe = (fn, d) => { try { const v = fn(); return v === undefined ? d : v; } catch (err) { return d; } };
const leagueName = (lv) => { const d = LEAGUES.find((x) => x.lv === lv); return d ? d.name : LEAGUES[0].name; };

/** Whose head stands in my own badge: the player I chose, else my 대표 선수 (logic.faceCard), with the hair they have on the pitch. */
const myFace = (app) => safe(() => L.faceCard(app.save), null);

const headHTML = (title, eng) => `<header class="view-head mt-head">
    <button type="button" data-act="home" aria-label="뒤로">${ico('back', 22)}</button>
    <h1>${esc(title)}</h1>
    <span class="en">${esc(eng)}</span>
  </header>`;
const secHead = (title, eng, id, extra = '') => `<div class="sec-head mt-sec-head"><h2 id="${id}">${esc(title)}</h2><span class="en">${esc(eng)}</span>${extra}</div>`;

function mount(root, cls, html) {
  const top = root.dataset.so === cls ? root.scrollTop : 0;
  root.classList.add('mt-view', 'so-view', cls);
  root.dataset.so = cls;
  root.innerHTML = `<div class="wrap mt-wrap so-wrap">${html}</div>`;
  if (top) root.scrollTop = top;
}

const displayName = (p, fallback = '이름 없는 계정') => (p && p.name ? p.name : fallback);

/**
 * A screen without its shared store: why, in the player's words, and a way back. On the GitHub Pages copy Firebase may
 * have failed (a setting, the network: 다시 연결) or still be starting; `none` is for a copy that has no store at all.
 */
function offlineHTML(none) {
  const p = safe(() => firebaseProblem(), null);
  if (!p) return `<p class="so-none" role="status">${esc(safe(() => firebaseStatus().busy, false) ? '연결하는 중이에요…' : none)}</p>`;
  const t = firebaseProblemText(p);
  const why = [t.title, t.text, t.why].filter(Boolean).join(' ');
  return `<p class="so-none" role="status">연결 안 됨</p><p class="so-hint">인터넷 연결 확인 · 연결되면 바로 열림</p>
    <p><button type="button" class="btn btn-ghost" data-act="reconnect">${ico('reroll', 18)}<span>다시 연결</span></button></p>${why ? `<details class="more"><summary>자세히</summary><p>${esc(why)}</p></details>` : ''}`;
}
/** 다시 연결: one more attempt, then the screen is loaded again (a store that has just come does that itself: onStore). */
async function reconnect(b, load) {
  b.disabled = true;
  const say = b.querySelector('span');
  if (say) say.textContent = '연결하는 중…';
  const had = safe(() => !!window.claude, false);
  let ok = false;
  try { ok = await retryFirebaseCloud(); } catch (err) { ok = false; }
  if (had || !ok) load();
}
/** Loads a screen again when the store comes after the start; returns the end of it. */
function onStore(load) {
  const fn = () => { load().catch((err) => console.error('[social] store', err)); };
  try { window.addEventListener(CLOUD_EVENT, fn); } catch (err) { return () => {}; }
  return () => window.removeEventListener(CLOUD_EVENT, fn);
}

/** Asks for a name in a dialog; resolves the cleaned name or null. first = the request when the game opens. */
async function askName(app, current, { first = false } = {}) {
  let typed = current || '';
  const ok = await app.dialog({
    title: first ? '이름을 정해 주세요' : '계정 이름',
    en: 'NAME',
    body: `<label class="so-field"><span>${first ? '친구·채팅·순위표·거래소에 표시되는 이름. ' : '다른 사람에게 보이는 이름이에요. '}${L.NAME_MAX}자까지 쓸 수 있어요.</span>
      <input id="so-name-in" class="trd-input" type="text" maxlength="${L.NAME_MAX}" autocomplete="off" spellcheck="false" enterkeyhint="done" value="${esc(current || '')}" placeholder="이름"></label>`,
    actions: [
      { label: first ? '나중에' : '취소', kind: 'ghost', value: false },
      { label: '저장', kind: 'primary', value: true },
    ],
    onOpen(dlg, close) {
      const inp = dlg.querySelector('#so-name-in');
      if (!inp) return;
      inp.addEventListener('input', () => { typed = inp.value; });
      inp.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); typed = inp.value; close(true); } });
      try { inp.focus(); inp.select(); } catch (err) { /* ignore */ }
    },
  });
  return ok === true ? typed : null;
}

/**
 * 별명 (the user's "나만 보이는 친구 이름도 커스텀 할수 있게", 2026-12-20): asks what I call this friend and keeps it
 * in my save only; an empty field takes it away. true when it changed.
 */
async function renameFriend(app, uid, realName) {
  const cur = L.friendAlias(app.save, uid);
  let typed = cur;
  const ok = await app.dialog({
    title: '친구 별명',
    en: 'NICKNAME',
    body: `<label class="so-field"><span>${esc(realName)}님을 내 화면에서 부르는 이름이에요. 나에게만 보이고, ${L.NAME_MAX}자까지 쓸 수 있어요. 비워 두면 원래 이름으로 보여요.</span>
      <input id="so-alias-in" class="trd-input" type="text" maxlength="${L.NAME_MAX}" autocomplete="off" spellcheck="false" enterkeyhint="done" value="${esc(cur)}" placeholder="별명"></label>`,
    actions: [
      { label: '취소', kind: 'ghost', value: false },
      { label: '저장', kind: 'primary', value: true },
    ],
    onOpen(dlg, close) {
      const inp = dlg.querySelector('#so-alias-in');
      if (!inp) return;
      inp.addEventListener('input', () => { typed = inp.value; });
      inp.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); typed = inp.value; close(true); } });
      try { inp.focus(); inp.select(); } catch (err) { /* ignore */ }
    },
  });
  if (ok !== true) return false;
  takeNewest(app);
  const r = L.setFriendAlias(app.save, uid, typed);
  if (!r.ok) { app.toast(r.reason, { kind: 'bad', icon: 'info' }); return false; }
  if (r.alias === cur) return false;
  app.commit();
  app.toast(r.alias ? `별명을 ${r.alias}(으)로 정했어요` : '별명을 지웠어요', { kind: 'good', icon: 'check' });
  return true;
}

/** Renames my account (asks, saves, tells the shared store); true when the name changed. */
export async function renameMe(app, { first = false } = {}) {
  const cur = L.profileName(app.save);
  const typed = await askName(app, cur, { first });
  if (typed === null) return false;
  takeNewest(app);
  const r = L.setProfileName(app.save, typed);
  if (!r.ok) { app.toast(r.reason, { kind: 'bad', icon: 'info' }); return false; }
  if (r.name === cur) return false;
  app.commit();
  app.toast(`이름을 ${r.name}(으)로 정했어요`, { kind: 'good', icon: 'check' });
  return true;
}

// ---------------------------------------------------------------------------
// the profile screen
// ---------------------------------------------------------------------------

const P = { gen: 0, root: null, app: null, uid: null, from: 'lobby', me: true, myId: null, p: null, state: 'ready', sales: undefined };

function xiHTML(app, p) {
  if (!p.xi) return '<p class="so-none">베스트 VII 없음</p>';
  return `<div class="so-xi-box">
    <div class="so-xi">${pitchHTML(p.xi.formation, p.xi.ids, { db: app.db, enh: xiEnh(p.xi, app.db) })}</div>
    <p class="so-xi-r"><span>평점</span> <b class="num">${esc(p.xi.rating)}</b></p>
  </div>`;
}

function dexHTML(app, p) {
  const pct = p.dexTotal ? Math.round((p.dexCount / p.dexTotal) * 100) : 0;
  const head = `<p class="so-dex-n"><b class="num">${esc(fmt(p.dexCount))}</b> / ${esc(fmt(p.dexTotal))}장 <span class="so-dex-pct">${esc(pct)}%</span></p>
    <div class="bar so-bar" role="img" aria-label="도감 ${esc(pct)}%"><i style="width:${Math.min(100, pct)}%"></i></div>`;
  if (!p.dex.length) return `${head}<p class="so-none">아직 모은 카드가 없어요.</p>`;
  const cards = p.dex.map((d) => {
    const c = app.db.byId[d.id];
    const enh = d.stars ? { level: d.stars, ovr: c.ovr + d.stars * L.enhGain(d.id), base: c.ovr } : null;
    return `<li class="so-mini">${miniCardHTML(c, enh)}<span class="sr-only">${esc(c.name)} OVR ${esc(enh ? enh.ovr : c.ovr)}${d.stars ? `, 별 ${esc(d.stars)}개` : ''}</span></li>`;
  }).join('');
  return `${head}<ul class="so-dex">${cards}</ul>`;
}

function salesHTML(app, list) {
  if (list === undefined) return '<p class="so-none">거래소 매물을 불러오는 중이에요…</p>';
  if (list === null) return '<p class="so-none">거래소 연결 안 됨</p>';
  if (!list.length) return '<p class="so-none">지금 거래소에 올린 카드가 없어요.</p>';
  const rows = list.map((s) => {
    const c = app.db.byId[s.card];
    if (!c) return '';
    const enh = s.stars ? { level: s.stars, ovr: c.ovr + s.stars * L.enhGain(s.card), base: c.ovr } : null;
    return `<li class="so-sale">
      <span class="so-mini">${miniCardHTML(c, enh)}</span>
      <span class="so-sale-tx"><b>${esc(c.name)}</b><small>${s.stars ? `강화 카드 · 별 ${esc(s.stars)}개` : '일반 사본'}</small></span>
      <span class="so-sale-p">${coinHTML(s.price)}${s.floor ? ' <span class="trd-tag is-floor">하한선</span>' : ''}</span>
    </li>`;
  }).join('');
  return `<ul class="so-sales">${rows}</ul>
    <p class="so-sales-go"><button type="button" class="btn btn-ghost btn-sm" data-act="trade">${ico('shop', 18)}<span>거래소에서 보기</span></button></p>`;
}

function profileHTML(app) {
  const { p, me } = P;
  const title = me ? '내 프로필' : '프로필';
  if (!p && P.state === 'offline') return `${headHTML(title, 'PROFILE')}<section class="mt-sec">${offlineHTML('프로필은 온라인 게임에서만')}</section>`;
  if (!p) {
    const msg = P.state === 'loading' ? '프로필을 불러오는 중이에요…'
      : P.state === 'none' ? '프로필 없음'
        : '불러오기 실패 · 잠시 후 다시';
    return `${headHTML(title, 'PROFILE')}<section class="mt-sec"><p class="so-none" role="status">${esc(msg)}</p>
      ${P.state === 'loading' ? '' : '<p><button type="button" class="btn btn-ghost" data-act="reload">다시 불러오기</button></p>'}</section>`;
  }
  const friend = !me && L.isFriend(app.save, p.uid);
  const name = displayName(p, me ? '이름을 정해 주세요' : '이름 없는 계정');
  const act = me
    ? `<button type="button" class="btn btn-ghost btn-sm" data-act="rename">${p.name ? '이름 바꾸기' : '이름 정하기'}</button> <button type="button" class="btn btn-ghost btn-sm" data-act="title">${ico('crown', 18)}<span>칭호 고르기</span></button>`
    : friend
      ? `<button type="button" class="btn btn-primary btn-sm" data-act="chat">${ico('chat', 18)}<span>채팅</span></button> <button type="button" class="btn btn-ghost btn-sm" data-act="friendly">${ico('ball', 18)}<span>친선 경기</span></button> <button type="button" class="btn btn-ghost btn-sm" data-act="alias">${L.friendAlias(app.save, p.uid) ? '별명 바꾸기' : '별명 정하기'}</button> <button type="button" class="btn btn-ghost btn-sm" data-act="unfriend">친구 삭제</button>`
      : friendBtnHTML(app, p.uid);
  const unhide = !me && hiddenAccounts().has(p.uid) ? ' <button type="button" class="btn btn-ghost btn-sm" data-act="show">숨김 해제</button>' : '';
  // (a friend has 친선 경기, which is the same match when he is not there)
  const door = me || friend ? null : awayDoor(app, p.uid);
  const away = door ? ` <button type="button" class="btn btn-ghost btn-sm" data-act="away">${ico('ball', 18)}<span>베스트 VII로 한 판</span></button><small class="so-away">경기력 나 <b class="num">${esc(door.mine)}</b> · 상대 <b class="num">${esc(door.theirs)}</b></small>` : '';
  const code = me && !P.myId
    ? '<p class="so-code-line">연결되면 친구 코드가 생겨요.</p>'
    : `<p class="so-code-line"><span>친구 코드</span> <b class="so-code num">${esc(p.code)}</b>${me ? ` <button type="button" class="btn btn-ghost btn-sm" data-act="copy">${ico('copy', 18)}<span>코드 복사</span></button>` : ''}</p>`;
  return `${headHTML(title, 'PROFILE')}
    <section class="so-card" aria-label="계정">
      ${me ? `<button type="button" class="so-av-b" data-act="face" title="프로필 선수 바꾸기">${avatarHTML(p.name, { size: 'lg', face: myFace(app) })}<span class="so-av-ed" aria-hidden="true">${ico('reroll', 16)}</span><span class="sr-only">프로필 선수 바꾸기</span></button>` : accountHTML(p.uid, p.name, { size: 'lg', friend })}
      <div class="so-card-tx">
        <p class="so-name"><b>${esc(name)}</b>${friend ? '<span class="so-tag">친구</span>' : ''}${me ? '<span class="so-tag is-me">나</span>' : ''}</p>
        ${friend && L.friendAlias(app.save, p.uid) ? `<p class="so-alias" id="so-alias"><span>별명</span> <b>${esc(L.friendAlias(app.save, p.uid))}</b> <small>나에게만 보여요</small></p>` : ''}
        <p class="so-lg"><span class="so-lg-badge" aria-hidden="true">${leagueBadgeSVG(Math.min(p.lv, LEAGUES.length), { size: 30 })}</span><span>${esc(leagueName(p.lv))}</span><span class="so-tr">${ico('trophy', 16)}<b class="num">${esc(trophyText(p.trophies))}</b></span></p>
        ${p.title ? `<p class="so-title">${titleBadgeHTML(p.title)}</p>` : ''}
        ${code}
      </div>
      <div class="so-card-act">${act}${unhide}${away}</div>
    </section>
    <div class="so-cols">
      <section class="mt-sec" aria-labelledby="so-xi-h">
        ${secHead('베스트 VII', 'BEST VII', 'so-xi-h')}
        ${xiHTML(app, p)}
      </section>
      <section class="mt-sec" aria-labelledby="so-sale-h">
        ${secHead('거래소 매물', 'ON SALE', 'so-sale-h')}
        <div id="so-sales">${salesHTML(app, P.sales)}</div>
      </section>
    </div>
    <section class="mt-sec" aria-labelledby="so-dex-h">
      ${secHead('도감', 'ALBUM', 'so-dex-h')}
      ${dexHTML(app, p)}
    </section>`;
}

/** The 친구 요청 button of an account that is not a friend, in the state the request is in. */
/** Takes back a request I sent and says what happened. */
async function takeBack(app, uid) {
  const r = await cancelRequest(app, uid);
  if (r.ok) app.sfx('click');
  app.toast(r.text, r.ok ? { kind: 'info', icon: 'check' } : { kind: 'bad', icon: 'info' });
  return r.ok;
}

function friendBtnHTML(app, uid, { small = true } = {}) {
  const cls = small ? ' btn-sm' : '';
  if (hasRequestFrom(uid)) return `<button type="button" class="btn btn-primary${cls}" data-act="accept" data-uid="${esc(uid)}">${ico('check', 18)}<span>요청 수락</span></button>`;
  if (L.isRequested(app.save, uid)) return `<button type="button" class="btn btn-ghost${cls}" data-act="unreq" data-uid="${esc(uid)}" title="보낸 친구 요청을 취소해요">요청 취소</button>`;
  return `<button type="button" class="btn btn-primary${cls}" data-act="friend" data-uid="${esc(uid)}">${ico('plus', 18)}<span>친구 요청</span></button>`;
}

function drawProfile() {
  if (!P.root || !P.root.isConnected) return;
  mount(P.root, 'so-profile', profileHTML(P.app));
}

function localMe(app) {
  return readProfile(buildProfile(app.save, P.myId || 'me', Date.now()), P.myId || 'me', app.db);
}

async function loadProfile(app, { fresh = false } = {}) {
  const gen = ++P.gen;
  const alive = () => gen === P.gen && P.root && P.root.isConnected;
  const profiles = app.profiles;
  if (P.me) {
    P.p = localMe(app);
    P.state = 'ready';
    drawProfile();
    const id = profiles ? await profiles.myId() : null;
    if (!alive()) return;
    if (id && id !== P.myId) { P.myId = id; P.p = localMe(app); drawProfile(); }
    if (profiles && id) profiles.publish(app.save).catch(() => {});
  } else {
    const cached = profiles ? profiles.peek(P.uid) : undefined;
    P.p = cached || null;
    P.state = cached ? 'ready' : 'loading';
    drawProfile();
    const r = profiles ? await profiles.get(P.uid, { fresh }) : { ok: false, reason: 'none' };
    if (!alive()) return;
    if (r.ok) {
      P.p = r.profile;
      P.state = r.profile ? 'ready' : 'none';
      keepFriendNames(app, [[P.uid, r.profile]]);
      if (!alive()) return;
    } else if (!P.p) {
      P.state = r.reason === 'none' ? 'offline' : 'error';
    }
    drawProfile();
  }
  const who = P.me ? P.myId : P.uid;
  let sales = null;
  if (who && typeof app.salesOf === 'function') {
    try { sales = await app.salesOf(who); } catch (err) { sales = null; }
  }
  if (!alive()) return;
  P.sales = sales;
  const box = P.root.querySelector('#so-sales');
  if (box) box.innerHTML = salesHTML(app, P.sales);
}

function goBack(app, from) {
  const to = ['friends', 'trade', 'lobby', 'rank', 'mail', 'day'].includes(from) ? from : 'lobby';
  if (to === 'day') app.go('day', { mode: 'away' }); else app.go(to, to === 'mail' ? { back: true } : undefined);
}

async function onProfileClick(e, app) {
  const b = e.target && e.target.closest ? e.target.closest('[data-act]') : null;
  if (!b || b.disabled) return;
  const act = b.getAttribute('data-act');
  if (act === 'home') { app.sfx('click'); goBack(app, P.from); return; } // the head's button (base.css styles [data-act="home"]): back to where the profile was opened
  if (act === 'reload') { app.sfx('click'); loadProfile(app, { fresh: true }); return; }
  if (act === 'reconnect') { app.sfx('click'); await reconnect(b, () => loadProfile(app)); return; }
  if (act === 'show' && P.p) { hideAccount(P.p.uid, false); app.sfx('click'); app.toast('숨김을 풀었어요', { kind: 'good', icon: 'check' }); drawProfile(); return; }
  if (act === 'trade') { app.sfx('click'); app.go('trade'); return; }
  if (act === 'away' && !P.me && P.p) { await playAway(app, P.p.uid, { from: `profile:${P.from}`, btn: b }); return; }
  if (act === 'rename' && P.me) {
    app.sfx('click');
    if (await renameMe(app)) { P.p = localMe(app); drawProfile(); if (app.profiles) app.profiles.publish(app.save, { force: true }).catch(() => {}); } // a new name is written at once
    return;
  }
  if (act === 'title' && P.me) {
    app.sfx('click');
    if (await app.openModal('titles')) { P.p = localMe(app); drawProfile(); if (app.profiles) app.profiles.publish(app.save, { force: true }).catch(() => {}); } // others see it at once
    return;
  }
  if (act === 'face' && P.me) {
    app.sfx('click');
    if (await facePick(app)) drawProfile();
    return;
  }
  if (act === 'copy' && P.me && P.p) { app.sfx('click'); app.copy(P.p.code); return; }
  if ((act === 'friend' || act === 'accept') && !P.me && P.p) {
    b.disabled = true;
    const r = act === 'accept' ? await acceptRequest(app, P.p.uid) : await sendFriendRequest(app, { uid: P.p.uid, name: displayName(P.p) });
    if (r.ok) app.sfx('place');
    app.toast(r.text, r.ok ? { kind: 'good', icon: 'check' } : { kind: 'bad', icon: 'info' });
    drawProfile();
    return;
  }
  if (act === 'unreq' && !P.me && P.p) {
    b.disabled = true;
    await takeBack(app, P.p.uid);
    drawProfile();
    return;
  }
  if (act === 'chat' && !P.me && P.p) { app.sfx('click'); app.go('chat', { uid: P.p.uid, from: 'profile' }); return; }
  if (act === 'friendly' && !P.me && P.p) { app.sfx('click'); app.go('stadium', { friendly: P.p.uid }); return; }
  if (act === 'alias' && !P.me && P.p) {
    app.sfx('click');
    if (await renameFriend(app, P.p.uid, displayName(P.p))) drawProfile();
    return;
  }
  if (act === 'unfriend' && !P.me && P.p) {
    const { uid } = P.p;
    const ok = await app.confirm({ title: '친구 삭제', text: `${displayName(P.p)}님을 친구 목록에서 지울까요?`, ok: '삭제', danger: true });
    if (!ok) return;
    takeNewest(app);
    if (L.removeFriend(app.save, uid)) { app.commit(); app.toast('친구 목록에서 지웠어요'); }
    drawProfile();
  }
}

export const profileView = {
  id: 'profile',
  render(root, params, app) {
    const uid = params && typeof params.uid === 'string' && params.uid ? params.uid : null;
    P.root = root;
    P.app = app;
    P.from = params && typeof params.from === 'string' ? params.from : 'lobby';
    P.me = !uid || uid === P.myId;
    P.uid = P.me ? null : uid;
    P.p = null;
    P.sales = undefined;
    P.state = 'loading';
    root.onclick = (e) => { onProfileClick(e, app).catch((err) => console.error('[social] profile', err)); };
    const hubOff = onHub(() => { if (!P.me && P.p) drawProfile(); });
    const storeOff = onStore(() => loadProfile(app));
    P.off = () => { hubOff(); storeOff(); };
    loadProfile(app).catch((err) => { console.error('[social] profile', err); P.state = 'error'; drawProfile(); });
  },
  leave() {
    P.gen += 1;
    P.root = null;
    if (P.off) { P.off(); P.off = null; }
  },
};

// ---------------------------------------------------------------------------
// the friends screen
// ---------------------------------------------------------------------------

const F = { gen: 0, root: null, app: null, myId: undefined, profs: new Map(), busy: false, note: '', noteKind: '', code: '', off: null, look: 0 };

/**
 * The open 친구 screen looks at its friends again (the user's "친구 목록도 온라인 인지 오프라인인지 빠르게 업뎃 되게",
 * 2026-12-21): their profiles are read anew and the list is drawn again when somebody has come or gone.
 */
async function lookFriends(app) {
  const root = F.root;
  if (!root || !root.isConnected || F.busy || !app.profiles || !F.myId) return false;
  try { if (document.hidden || document.querySelector('dialog[open]')) return false; } catch (err) { return false; }
  const gen = F.gen;
  const ids = L.friendList(app.save).map((f) => f.id);
  if (!ids.length) return false;
  const on = (p) => (p ? onlineState(p, Date.now()).text : '');
  const got = await app.profiles.getMany(ids, { fresh: true });
  if (gen !== F.gen || F.root !== root || !root.isConnected || F.busy) return false;
  let changed = false;
  for (const [uid, p] of got) {
    if (on(F.profs.get(uid)) !== on(p)) changed = true;
    F.profs.set(uid, p);
  }
  // somebody whose last beat has just grown old reads as gone without a new profile
  if (!changed) { for (const el of root.querySelectorAll('[data-on-uid]')) { if (el.getAttribute('data-on') !== on(F.profs.get(el.getAttribute('data-on-uid')))) changed = true; } }
  if (!changed) return false;
  const inp = root.querySelector('#so-code-in');
  const had = inp && document.activeElement === inp;
  if (inp) F.code = inp.value;
  drawFriends(had ? '#so-code-in' : '');
  return true;
}

function friendRowHTML(app, f) {
  const p = F.profs.get(f.id);
  const alias = L.friendAlias(app.save, f.id);
  const real = (p && p.name) || f.name || '';
  const name = alias || real || friendLabel(app.save, f.id);
  // 접속 표시 (2026-12-20): 접속 중, or how long ago the friend was last there
  const on = p ? onlineState(p, Date.now()) : { online: false, text: '' };
  const onHTML = on.text ? `<span class="so-on${on.online ? ' is-on' : ''}" data-on-uid="${esc(f.id)}" data-on="${esc(on.text)}"><i aria-hidden="true"></i>${esc(on.text)}</span>` : '';
  const line = onHTML + (alias && real && real !== alias ? `<span class="so-real">${esc(real)}</span>` : '') + (p
    ? `<span class="so-lg-badge" aria-hidden="true">${leagueBadgeSVG(Math.min(p.lv, LEAGUES.length), { size: 22 })}</span><span>${esc(leagueName(p.lv))}</span>`
      + `<span class="so-tr">${ico('trophy', 14)}<b class="num">${esc(trophyText(p.trophies))}</b></span>`
      + (p.xi ? `<span>평점 <b class="num">${esc(p.xi.rating)}</b></span>` : '')
      + `<span>도감 <b class="num">${esc(p.dexCount)}</b>/${esc(p.dexTotal)}</span>`
    : F.profs.has(f.id) ? '<span>아직 프로필이 없어요</span>' : F.myId === null ? '<span>연결되면 보여요</span>' : '<span>불러오는 중…</span>');
  const th = hubState(app.save).threads.find((x) => x.peer === f.id);
  const unread = th ? th.unread : 0;
  return `<li class="so-li"><button type="button" class="so-row" data-act="open" data-uid="${esc(f.id)}" aria-label="${esc(`${name} 프로필 보기`)}">
    ${accountHTML(f.id, name, { friend: true })}
    <span class="so-row-tx"><b>${esc(name)}</b><small class="so-row-line">${line}</small></span>
  </button><button type="button" class="btn btn-ghost btn-sm so-li-btn so-li-match" data-act="friendly" data-uid="${esc(f.id)}" aria-label="${esc(`${name}님과 친선 경기`)}">${ico('ball', 18)}<span>친선 경기</span></button><button type="button" class="btn btn-ghost btn-sm so-li-btn" data-act="chat" data-uid="${esc(f.id)}" aria-label="${esc(`${name}님과 채팅${unread ? `, 새 메시지 ${unread}개` : ''}`)}">${ico('chat', 18)}<span>채팅</span>${unread ? `<span class="badge" aria-hidden="true">${esc(unread)}</span>` : ''}</button></li>`;
}

function friendsHTML(app) {
  const list = L.friendList(app.save);
  const my = safe(() => (F.myId ? buildProfile(app.save, F.myId).code : ''), '');
  const online = !!F.myId;
  const codeBox = online
    ? `<p class="so-mycode"><b class="so-code num" id="so-mycode">${esc(my)}</b> <button type="button" class="btn btn-ghost btn-sm" data-act="copy">${ico('copy', 18)}<span>코드 복사</span></button></p>
       <p class="so-hint">친구가 이 코드를 입력하면 요청 도착</p>`
    : F.myId === undefined ? '<p class="so-none" role="status">연결하는 중이에요…</p>' : offlineHTML('친구 추가는 온라인 게임에서만');
  const rows = list.length
    ? `<ul class="so-list">${list.map((f) => friendRowHTML(app, f)).join('')}</ul>`
    : '<p class="so-none">친구 없음 · 코드 입력이나 순위표·거래소의 계정에서 요청</p>';
  const sent = safe(() => app.save.social.sent.filter((x) => x && typeof x.id === 'string'), []);
  const sentN = sent.length;
  const sentRows = sent.map((x) => {
    const p = F.profs.get(x.id);
    const name = (p && p.name) || '이름 없는 계정';
    return `<li class="so-li"><button type="button" class="so-row" data-act="open" data-uid="${esc(x.id)}" aria-label="${esc(`${name} 프로필 보기`)}">
      ${accountHTML(x.id, name)}
      <span class="so-row-tx"><b>${esc(name)}</b><small class="so-row-line"><span>친구 코드 <b class="num">${esc(friendCode(x.id))}</b></span><span>수락을 기다리는 중</span></small></span>
    </button><button type="button" class="btn btn-ghost btn-sm so-li-btn" data-act="unreq" data-uid="${esc(x.id)}" aria-label="${esc(`${name}님에게 보낸 친구 요청 취소`)}">요청 취소</button></li>`;
  }).join('');
  const mailN = mailCount(app);
  return `${headHTML('친구', 'FRIENDS')}
    <div class="so-cols">
      <section class="mt-sec" aria-labelledby="so-me-h">
        ${secHead('내 친구 코드', 'MY CODE', 'so-me-h')}
        ${codeBox}
        <p class="so-btns"><button type="button" class="btn btn-ghost btn-sm" data-act="me">${ico('shirt', 18)}<span>내 프로필 보기</span></button>
          <button type="button" class="btn btn-ghost btn-sm" data-act="mail">${ico('mail', 18)}<span>우편함</span>${mailN ? `<span class="badge" aria-hidden="true">${esc(mailN)}</span>` : ''}</button>
          <button type="button" class="btn btn-ghost btn-sm" data-act="rank">${ico('trophy', 18)}<span>순위표</span></button></p>
      </section>
      <section class="mt-sec" aria-labelledby="so-add-h">
        ${secHead('친구 추가', 'ADD', 'so-add-h')}
        <form class="so-add" id="so-add" novalidate>
          <label class="sr-only" for="so-code-in">친구 코드</label>
          <input id="so-code-in" class="trd-input so-code-in" type="text" inputmode="text" autocapitalize="characters" autocomplete="off" spellcheck="false" maxlength="${CODE_LEN + 2}" placeholder="친구 코드 ${CODE_LEN}자" value="${esc(F.code)}"${online ? '' : ' disabled'}>
          <button type="submit" class="btn btn-primary" id="so-add-go"${online && !F.busy ? '' : ' disabled'}>${F.busy ? '찾는 중…' : '요청 보내기'}</button>
        </form>
        <p class="so-note${F.noteKind ? ` is-${F.noteKind}` : ''}" id="so-note" role="status">${esc(F.note || `친구가 우편함에서 수락하면 친구가 돼요.${sentN ? ` 수락을 기다리는 요청 ${sentN}개` : ''}`)}</p>
      </section>
    </div>
    ${sentN ? `<section class="mt-sec" aria-labelledby="so-sent-h">
      ${secHead('보낸 요청', 'SENT', 'so-sent-h', `<span class="so-count num">${esc(sentN)}</span>`)}
      <ul class="so-list" id="so-sent">${sentRows}</ul>
    </section>` : ''}
    <section class="mt-sec" aria-labelledby="so-list-h">
      ${secHead('친구 목록', 'LIST', 'so-list-h', `<span class="so-count num">${esc(list.length)} / ${L.FRIENDS_MAX}</span>`)}
      ${rows}
    </section>`;
}

function drawFriends(focus = '') {
  if (!F.root || !F.root.isConnected) return;
  mount(F.root, 'so-friends', friendsHTML(F.app));
  if (focus) { const el = F.root.querySelector(focus); if (el) { try { el.focus(); } catch (err) { /* ignore */ } } }
}

async function loadFriends(app) {
  const gen = ++F.gen;
  const alive = () => gen === F.gen && F.root && F.root.isConnected;
  drawFriends();
  const profiles = app.profiles;
  const id = profiles ? await profiles.myId() : null;
  if (!alive()) return;
  F.myId = id;
  drawFriends();
  if (!profiles || !id) return;
  profiles.publish(app.save).catch(() => {});
  const sentIds = safe(() => app.save.social.sent.map((x) => x.id), []);
  const got = await profiles.getMany([...L.friendList(app.save).map((f) => f.id), ...sentIds]);
  if (!alive()) return;
  for (const [uid, p] of got) F.profs.set(uid, p);
  keepFriendNames(app, got);
  if (!alive()) return;
  const keep = F.root.querySelector('#so-code-in');
  const had = keep && document.activeElement === keep;
  if (keep) F.code = keep.value;
  drawFriends(had ? '#so-code-in' : '');
}

async function addByCode(app) {
  const inp = F.root.querySelector('#so-code-in');
  const code = cleanCode(inp ? inp.value : F.code);
  F.code = code;
  const say = (note, kind) => { F.note = note; F.noteKind = kind; F.busy = false; drawFriends('#so-code-in'); };
  if (code.length !== CODE_LEN) { say(`친구 코드는 ${CODE_LEN}자예요. 다시 확인해 주세요.`, 'err'); return; }
  if (!app.profiles || !F.myId) { say('연결된 곳에서만 친구를 추가할 수 있어요.', 'err'); return; }
  F.busy = true; F.note = ''; F.noteKind = '';
  drawFriends();
  const gen = F.gen;
  const r = await app.profiles.findByCode(code);
  if (gen !== F.gen || !F.root || !F.root.isConnected) return;
  if (!r.ok) { say('친구를 못 찾음 · 연결 확인 후 다시', 'err'); return; }
  const others = r.profiles.filter((p) => p.uid !== F.myId);
  if (!others.length) {
    say(r.profiles.length ? '내 코드예요. 친구의 코드를 넣어 주세요.' : '없는 코드 · 친구가 게임을 한 번 연 뒤 다시', 'err');
    return;
  }
  let done = 0;
  let last = '';
  let why = '';
  for (const p of others) {
    const a = await sendFriendRequest(app, { uid: p.uid, name: displayName(p) });
    if (a.ok) { done += 1; last = a.text; F.profs.set(p.uid, p); } else why = a.text;
  }
  if (gen !== F.gen || !F.root || !F.root.isConnected) return;
  if (!done) { say(why || '요청을 보내지 못했어요.', 'err'); return; }
  app.sfx('place');
  F.code = '';
  say(`${last}.`, 'ok');
}

async function onFriendsClick(e, app) {
  const b = e.target && e.target.closest ? e.target.closest('[data-act]') : null;
  if (!b || b.disabled) return;
  const act = b.getAttribute('data-act');
  if (act === 'home') { app.sfx('click'); app.go('lobby'); return; }
  if (act === 'reconnect') { app.sfx('click'); await reconnect(b, () => loadFriends(app)); return; }
  if (act === 'me') { app.sfx('click'); app.go('profile', { from: 'friends' }); return; }
  if (act === 'copy') { app.sfx('click'); const el = F.root.querySelector('#so-mycode'); if (el) app.copy(el.textContent.trim()); return; }
  if (act === 'open') { app.sfx('click'); app.go('profile', { uid: b.getAttribute('data-uid'), from: 'friends' }); return; }
  if (act === 'chat') { app.sfx('click'); app.go('chat', { uid: b.getAttribute('data-uid'), from: 'friends' }); return; }
  // 친선 경기 (the user's "친선경기는 친구 창에서 요청", 2026-12-20): the stadium screen plays it against this friend's 베스트 XI
  if (act === 'friendly') { app.sfx('click'); app.go('stadium', { friendly: b.getAttribute('data-uid') }); return; }
  if (act === 'mail') { app.sfx('click'); app.go('mail'); return; }
  if (act === 'unreq') {
    b.disabled = true;
    await takeBack(app, b.getAttribute('data-uid'));
    drawFriends();
    return;
  }
  if (act === 'rank') { app.sfx('click'); app.go('rank'); }
}

export const friendsView = {
  id: 'friends',
  render(root, params, app) {
    F.root = root;
    F.app = app;
    F.note = '';
    F.noteKind = '';
    F.busy = false;
    root.onclick = (e) => { onFriendsClick(e, app).catch((err) => console.error('[social] friends', err)); };
    root.addEventListener('submit', (e) => {
      if (!e.target || e.target.id !== 'so-add') return;
      e.preventDefault();
      addByCode(app).catch((err) => { console.error('[social] add', err); F.busy = false; drawFriends(); });
    });
    root.addEventListener('input', (e) => {
      if (e.target && e.target.id === 'so-code-in') {
        const v = cleanCode(e.target.value);
        if (e.target.value !== v) e.target.value = v;
        F.code = v;
      }
    });
    const hubOff = onHub(() => {
      if (!F.root || !F.root.isConnected || F.busy) return;
      const inp = F.root.querySelector('#so-code-in');
      const had = inp && document.activeElement === inp;
      if (inp) F.code = inp.value;
      drawFriends(had ? '#so-code-in' : '');
    });
    const storeOff = onStore(() => loadFriends(app));
    F.off = () => { hubOff(); storeOff(); };
    loadFriends(app).catch((err) => console.error('[social] friends', err));
    if (F.look) clearInterval(F.look);
    F.look = app.fast === true ? 0 : setInterval(() => { lookFriends(app).catch((err) => console.error('[social] look', err)); }, FRIEND_LOOK_MS);
  },
  leave() {
    F.gen += 1;
    F.root = null;
    if (F.look) { clearInterval(F.look); F.look = 0; }
    if (F.off) { F.off(); F.off = null; }
  },
};

// ---------------------------------------------------------------------------
// 플레이어 순위표
// ---------------------------------------------------------------------------

const RANK_TABS = [
  { id: 'tr', name: '트로피', value: (p) => trophyText(p.trophies), unit: '트로피' },
  { id: 'r', name: '베스트 VII 평점', value: (p) => (p.xi ? String(p.xi.rating) : '-'), unit: '평점' },
  { id: 'n', name: '도감', value: (p) => `${p.dexCount}/${p.dexTotal}`, unit: '도감' },
];
const R = { gen: 0, root: null, app: null, by: 'tr', list: null, state: 'loading', myId: undefined, off: null };

function rankRowHTML(app, p, i, tab) {
  const me = p.uid === R.myId;
  const friend = !me && L.isFriend(app.save, p.uid);
  const name = displayName(p);
  const side = me ? '<span class="so-tag is-me">나</span>' : friend ? '<span class="so-tag">친구</span>' : friendBtnHTML(app, p.uid);
  return `<li class="so-li so-rank-row${me ? ' is-me' : ''}${i < 3 ? ` is-top${i + 1}` : ''}">
    <span class="so-rank-n num" aria-label="${i + 1}위">${i + 1}</span>
    <button type="button" class="so-row" data-act="open" data-uid="${esc(p.uid)}" aria-label="${esc(`${i + 1}위 ${name} 프로필 보기`)}">
      ${me ? myHTML(app) : accountHTML(p.uid, p.name, { friend })}
      <span class="so-row-tx"><b>${esc(name)}</b><small class="so-row-line"><span class="so-lg-badge" aria-hidden="true">${leagueBadgeSVG(Math.min(p.lv, LEAGUES.length), { size: 22 })}</span><span>${esc(leagueName(p.lv))}</span></small></span>
      <span class="so-rank-v"><b class="num">${esc(tab.value(p))}</b><small>${esc(tab.unit)}</small></span>
    </button>
    <span class="so-rank-side">${side}</span>
  </li>`;
}

function rankHTML(app) {
  const tab = RANK_TABS.find((t) => t.id === R.by) || RANK_TABS[0];
  const tabs = `<div class="so-tabs" role="tablist" aria-label="순위 기준">${RANK_TABS.map((t) => `<button type="button" role="tab" class="so-tab${t.id === tab.id ? ' is-on' : ''}" aria-selected="${t.id === tab.id}" data-act="tab" data-by="${t.id}">${esc(t.name)}</button>`).join('')}</div>`;
  let body;
  if (R.state === 'loading' && !R.list) body = '<p class="so-none" role="status">순위표를 불러오는 중이에요…</p>';
  else if (R.state === 'offline' || (R.state === 'error' && !R.list && safe(() => firebaseProblem(), null))) body = offlineHTML('순위표는 온라인 게임에서만');
  else if (R.state === 'error' && !R.list) body = '<p class="so-none" role="status">순위표를 불러오지 못했어요.</p><p><button type="button" class="btn btn-ghost" data-act="reload">다시 불러오기</button></p>';
  else if (!R.list || !R.list.length) body = '<p class="so-none">순위표가 비어 있음</p>';
  else {
    const mine = R.list.findIndex((p) => p.uid === R.myId);
    body = `<p class="so-hint">${mine >= 0 ? `내 순위 <b class="num">${mine + 1}</b>위` : '내 계정은 아직 이 순위표에 없어요'} · 계정을 누르면 프로필이 열려요</p>
      <ol class="so-list so-rank">${R.list.map((p, i) => rankRowHTML(app, p, i, tab)).join('')}</ol>`;
  }
  return `${headHTML('플레이어 순위표', 'RANKING')}
    <section class="mt-sec" aria-label="순위표">${tabs}${body}</section>`;
}

function drawRank() {
  if (!R.root || !R.root.isConnected) return;
  mount(R.root, 'so-rankv', rankHTML(R.app));
}

async function loadRank(app, { fresh = false } = {}) {
  const gen = ++R.gen;
  const alive = () => gen === R.gen && R.root && R.root.isConnected;
  R.state = 'loading';
  R.list = null;
  drawRank();
  const profiles = app.profiles;
  const id = profiles ? await profiles.myId() : null;
  if (!alive()) return;
  R.myId = id;
  if (!profiles || !id) { R.state = 'offline'; drawRank(); return; }
  // my own row is current before the list is read
  try { await profiles.publish(app.save); } catch (err) { /* the list as it is */ }
  const r = await profiles.top(R.by, { fresh });
  if (!alive()) return;
  if (r.ok) { R.list = r.profiles; R.state = 'ready'; } else R.state = r.reason === 'none' ? 'offline' : 'error';
  drawRank();
}

async function onRankClick(e, app) {
  const b = e.target && e.target.closest ? e.target.closest('[data-act]') : null;
  if (!b || b.disabled) return;
  const act = b.getAttribute('data-act');
  if (act === 'home') { app.sfx('click'); app.go('lobby'); return; }
  if (act === 'reload') { app.sfx('click'); loadRank(app, { fresh: true }); return; }
  if (act === 'reconnect') { app.sfx('click'); await reconnect(b, () => loadRank(app, { fresh: true })); return; }
  if (act === 'tab') { app.sfx('tick'); R.by = b.getAttribute('data-by') || 'tr'; loadRank(app); return; }
  if (act === 'open') { app.sfx('click'); app.go('profile', { uid: b.getAttribute('data-uid'), from: 'rank' }); return; }
  if (act === 'friend' || act === 'accept') {
    const uid = b.getAttribute('data-uid');
    const p = (R.list || []).find((x) => x.uid === uid);
    if (!p) return;
    b.disabled = true;
    const r = act === 'accept' ? await acceptRequest(app, uid) : await sendFriendRequest(app, { uid, name: displayName(p) });
    if (r.ok) app.sfx('place');
    app.toast(r.text, r.ok ? { kind: 'good', icon: 'check' } : { kind: 'bad', icon: 'info' });
    drawRank();
    return;
  }
  if (act === 'unreq') {
    b.disabled = true;
    await takeBack(app, b.getAttribute('data-uid'));
    drawRank();
  }
}

export const rankView = {
  id: 'rank',
  render(root, params, app) {
    R.root = root;
    R.app = app;
    root.onclick = (e) => { onRankClick(e, app).catch((err) => console.error('[social] rank', err)); };
    const hubOff = onHub(() => drawRank());
    const storeOff = onStore(() => loadRank(app));
    R.off = () => { hubOff(); storeOff(); };
    loadRank(app).catch((err) => { console.error('[social] rank', err); R.state = 'error'; drawRank(); });
  },
  leave() {
    R.gen += 1;
    R.root = null;
    if (R.off) { R.off(); R.off = null; }
  },
};

// ---------------------------------------------------------------------------
// 우편함
// ---------------------------------------------------------------------------

// awTop = 한 판 stood unread when the screen was opened: over the rest, else under the chats (what comes while it is open moves no button); awAll = all its rows
const M = { root: null, app: null, off: null, fresh: new Set(), awTop: false, awAll: false };
/** What is unread in the 우편함: the number on its button. */
export const mailCount = (app) => hubState(app.save).unread.total + safe(() => awayCount(app), 0);
const timeText = (t) => { try { return new Date(t).toLocaleTimeString('ko-KR', { hour: 'numeric', minute: '2-digit' }); } catch (err) { return ''; } };
/** The end of a chat's row: the hour of a message of today, the day of an older one. */
const whenText = (t, now) => (dayText(t) === dayText(now) ? timeText(t) : dayText(t));

function mailHTML(app) {
  const st = hubState(app.save);
  const wait = '<p class="so-none">연결되면 보여요</p>';   // no store: nobody can say that nothing has come
  const reqs = st.requests.length
    ? `<ul class="so-list">${st.requests.map((r) => `<li class="so-li so-req">
        <button type="button" class="so-row" data-act="open" data-uid="${esc(r.from)}" aria-label="${esc(`${r.name || '이름 없는 계정'} 프로필 보기`)}">
          ${accountHTML(r.from, r.name)}
          <span class="so-row-tx"><b>${esc(r.name || '이름 없는 계정')}</b><small class="so-row-line"><span>친구 요청 · ${esc(dayText(r.t))}</span><span>친구 코드 <b class="num">${esc(friendCode(r.from))}</b></span></small></span>
        </button>
        <span class="so-req-acts"><button type="button" class="btn btn-primary btn-sm" data-act="accept" data-uid="${esc(r.from)}">수락</button><button type="button" class="btn btn-ghost btn-sm" data-act="decline" data-uid="${esc(r.from)}">거절</button></span>
      </li>`).join('')}</ul>`
    : st.ok ? '<p class="so-none">받은 친구 요청이 없어요.</p>' : wait;
  const chats = st.threads.length
    ? `<ul class="so-list">${st.threads.map((t) => `<li class="so-li"><button type="button" class="so-row" data-act="chat" data-uid="${esc(t.peer)}" aria-label="${esc(`${t.name}님과 채팅${t.unread ? `, 새 메시지 ${t.unread}개` : ''}`)}">
        ${accountHTML(t.peer, t.name, { friend: true })}
        <span class="so-row-tx"><b>${esc(t.name)}</b><small class="so-row-line"><span class="so-prev">${t.last.mine ? '나: ' : ''}${esc(t.last.text)}</span></small></span>
        <span class="so-row-end"><small>${esc(whenText(t.last.t, Date.now()))}</small>${t.unread ? `<span class="badge" aria-hidden="true">${esc(t.unread)}</span>` : ''}</span>
      </button><button type="button" class="btn btn-ghost btn-sm so-li-btn" data-act="clear" data-uid="${esc(t.peer)}" aria-label="${esc(`${t.name}님과의 대화 지우기`)}">삭제</button></li>`).join('')}</ul>`
    : st.ok ? '<p class="so-none">메시지 없음 · 친구 화면에서 채팅 시작</p>' : wait;
  const notices = st.notices.length
    ? `<ul class="so-notices">${st.notices.map((n) => `<li class="so-notice${M.fresh.has(n.id) ? ' is-new' : ''}">
        <p class="so-notice-h"><b>${esc(n.title)}</b>${M.fresh.has(n.id) ? '<span class="so-tag">NEW</span>' : ''}<small>${esc(dayText(n.t))}</small></p>
        <p class="so-notice-t">${esc(n.text)}</p>
        ${n.act === 'tutorial' ? `<p class="so-notice-acts"><button type="button" class="btn btn-primary btn-sm" data-act="tutorial">${ico('info', 18)}<span>튜토리얼 보기</span></button></p>` : n.act === 'lab' ? `<p class="so-notice-acts"><button type="button" class="btn btn-primary btn-sm" data-act="lab">${ico('info', 18)}<span>랩에게 물어보기</span></button></p>` : ''}
      </li>`).join('')}</ul>`
    : '<p class="so-none">공지가 없어요.</p>';
  const offline = !st.ok && safe(() => firebaseProblem(), null) ? `<section class="mt-sec">${offlineHTML('')}</section>` : '';
  const matches = safe(() => awayMailHTML(app, M.awAll), '');
  return `${headHTML('우편함', 'MAIL')}
    ${offline}
    ${M.awTop ? matches : ''}
    <div class="so-cols">
      <section class="mt-sec" aria-labelledby="so-req-h">
        ${secHead('친구 요청', 'REQUESTS', 'so-req-h', st.requests.length ? `<span class="so-count num">${esc(st.requests.length)}</span>` : '')}
        ${reqs}
      </section>
      <section class="mt-sec" aria-labelledby="so-chat-h">
        ${secHead('채팅', 'CHATS', 'so-chat-h', st.unread.chats ? `<span class="so-count num">새 메시지 ${esc(st.unread.chats)}</span>` : '')}
        ${chats}
      </section>
    </div>
    ${M.awTop ? '' : matches}
    <section class="mt-sec" aria-labelledby="so-notice-h">
      ${secHead('공지', 'NOTICE', 'so-notice-h')}
      ${notices}
    </section>`;
}

function drawMail() {
  if (!M.root || !M.root.isConnected) return;
  mount(M.root, 'so-mail', mailHTML(M.app));
  lookMail();
}
/** The rows of 한 판 are in the window: they have been read. */
function lookMail() {
  const el = M.root && !document.hidden && M.root.querySelector('.aw-rows');
  const r = el && typeof el.getBoundingClientRect === 'function' ? el.getBoundingClientRect() : null;
  if (r && r.height > 0 && r.top < window.innerHeight - 60 && r.bottom > 60) safe(() => sawMail(M.app, M.awAll));
}

async function onMailClick(e, app) {
  const b = e.target && e.target.closest ? e.target.closest('[data-act]') : null;
  if (!b || b.disabled) return;
  const act = b.getAttribute('data-act');
  const uid = b.getAttribute('data-uid');
  if (act === 'home') { app.sfx('click'); app.go('lobby'); return; }
  if (act === 'open' || act === 'away-who') { app.sfx('click'); app.go('profile', { uid, from: 'mail' }); return; }
  if (act === 'chat') { app.sfx('click'); app.go('chat', { uid, from: 'mail' }); return; }
  if (act === 'tutorial') { app.sfx('click'); app.openModal('tutorial'); return; }
  if (act === 'lab') { app.sfx('click'); if (typeof app.openLab === 'function') app.openLab(); return; }
  if (act === 'clear') { await clearChat(app, uid); return; }
  if (act === 'away-play') { await playAway(app, uid, { from: 'mail', btn: b }); return; }
  if (act === 'away-all') { app.sfx('click'); M.awAll = true; drawMail(); return; }
  if (act === 'reconnect') { app.sfx('click'); await reconnect(b, drawMail); return; }
  if (act === 'accept' || act === 'decline') {
    b.disabled = true;
    const r = act === 'accept' ? await acceptRequest(app, uid) : await declineRequest(app, uid);
    if (r.ok && act === 'accept') app.sfx('place');
    app.toast(r.text, r.ok ? { kind: act === 'accept' ? 'good' : 'info', icon: 'check' } : { kind: 'bad', icon: 'info' });
    drawMail();
  }
}

export const mailView = {
  id: 'mail',
  render(root, params, app) {
    M.root = root;
    M.app = app;
    // the 공지 not opened before wear NEW while this screen is up; opening the screen is reading them
    M.fresh = new Set(hubState(app.save).notices.filter((n) => !n.seen).map((n) => n.id));
    root.onclick = (e) => { onMailClick(e, app).catch((err) => console.error('[social] mail', err)); };
    root.onscroll = lookMail;
    // (back from a 한 판 or a profile that was opened here: the rows stand where they stood)
    if (!(params && params.back)) { openMail(); M.awAll = false; M.awTop = safe(() => awayCount(app), 0) > 0; }
    const ask = () => mailAway(app, () => { if (M.root === root) drawMail(); });
    M.off = onHub(() => { drawMail(); ask(); });
    drawMail();
    ask();
    markNoticesSeen(app);
    refreshFriendNames(app); // the nicknames friends have now (a change redraws through the hub)
  },
  leave() {
    M.root = null;
    if (M.off) { M.off(); M.off = null; }
  },
};

// ---------------------------------------------------------------------------
// 채팅
// ---------------------------------------------------------------------------

// tool = the key of the message whose 이모티콘 / 답글 row is open; reply = the message being answered ({ from, t, text });
// lastKey = the newest message drawn (a new one scrolls the log down, an 이모티콘 does not)
const C = { root: null, app: null, off: null, peer: null, from: 'friends', busy: false, note: '', tool: null, reply: null, lastKey: '' };

/** Who can see a chat on this host, said under the field (the store's rules differ: inbox.js). */
function chatNote() {
  let fb = false;
  try { fb = !!(window.claude && window.claude.firebase === true); } catch (err) { fb = false; }
  return fb
    ? `최대 ${TEXT_MAX}자 · 상대와 게임 관리자만 볼 수 있음`
    : `최대 ${TEXT_MAX}자 · 다른 참여자도 볼 수 있음. 비밀은 쓰지 마세요`;
}

/**
 * 이모티콘 (the user's "채팅에 이모티콘도 되게", 2026-12-20): the tray under the log puts one into the message at the
 * caret; typed ones work the same. A message of one to three emoticons and nothing else is drawn large, without
 * a bubble. They are plain characters of the message: nothing new is stored.
 */
const EMOTES = ['😀', '😂', '🤣', '😊', '😍', '😎', '🥳', '🤔', '😴', '😭', '😡', '😱', '👍', '👎', '👏', '🙌', '🙏', '💪', '🔥', '💯', '❤️', '🎉', '⚽', '🥅', '🏆', '🥇', '⭐', '👀'];
const EMO_ONLY = /^(?:\p{Extended_Pictographic}(?:\uFE0F|\u200D\p{Extended_Pictographic}|[\u{1F3FB}-\u{1F3FF}])*\s?){1,3}$/u;
const emoOnly = (text) => { try { return EMO_ONLY.test(String(text).trim()); } catch (err) { return false; } };

function emoTrayHTML() {
  return EMOTES.map((e) => `<button type="button" class="so-emo-b" data-act="emo-pick" data-e="${esc(e)}" aria-label="${esc(`이모티콘 ${e} 넣기`)}">${esc(e)}</button>`).join('');
}

/** Puts `text` into the message field at the caret (at most TEXT_MAX letters in all); true when it went in. */
function insertAtCaret(inp, text) {
  const v = String(inp.value || '');
  let a = v.length, b = v.length;
  try { if (typeof inp.selectionStart === 'number') { a = inp.selectionStart; b = typeof inp.selectionEnd === 'number' ? inp.selectionEnd : a; } } catch (err) { /* at the end */ }
  const next = v.slice(0, a) + text + v.slice(b);
  if (Array.from(next).length > TEXT_MAX) return false;
  inp.value = next;
  try { inp.focus({ preventScroll: true }); inp.setSelectionRange(a + text.length, a + text.length); } catch (err) { /* ignore */ }
  return true;
}

/** Who wrote a message of this chat, as the quote of a 답글 names them. */
function writerName(app, from) {
  return from === C.peer ? friendLabel(app.save, C.peer) : '나';
}

/**
 * One message with what hangs on it (the user's "디스코드 처럼 그 채팅 자체에 이모티콘 달수 있게&채팅에 답글 달수 잇게",
 * 2026-12-20): the quote of a 답글 over the bubble (pressing it goes to the answered message), a small + beside
 * the bubble that opens the row of 이모티콘 and 답글 under it, and the 이모티콘 that are on as chips with their
 * count (mine marked; pressing a chip puts mine on or takes it off).
 */
function msgHTML(app, m) {
  const k = m.key;
  const open = C.tool === k;
  const quote = m.re
    ? `<button type="button" class="so-quote" data-act="quote" data-k="${esc(messageKey(m.re.from, m.re.t))}" aria-label="${esc(`${writerName(app, m.re.from)}의 메시지에 단 답글. 그 메시지로 가기`)}">${ico('chat', 14)}<b>${esc(writerName(app, m.re.from))}</b><span>${esc(m.re.text || '메시지')}</span></button>`
    : '';
  const chips = m.rx.map((x) => `<button type="button" class="so-rx-chip${x.mine ? ' is-mine' : ''}" data-act="rx" data-k="${esc(k)}" data-e="${esc(x.e)}" aria-pressed="${x.mine ? 'true' : 'false'}" aria-label="${esc(`이모티콘 ${x.e} ${x.n}개${x.mine ? ', 내가 달았어요. 누르면 내 것을 떼요' : '. 누르면 나도 달아요'}`)}"><span class="so-rx-pill"><span aria-hidden="true">${esc(x.e)}</span><b class="num">${esc(x.n)}</b></span></button>`).join('');
  const tray = open
    ? `<span class="so-msg-tray" role="group" aria-label="이모티콘 달기와 답글">${REACTIONS.map((e) => `<button type="button" class="so-emo-b" data-act="rx" data-k="${esc(k)}" data-e="${esc(e)}" aria-label="${esc(`이모티콘 ${e} 달기`)}">${esc(e)}</button>`).join('')}<button type="button" class="btn btn-ghost btn-sm so-reply-btn" data-act="reply" data-k="${esc(k)}">답글</button></span>`
    : '';
  return `<div class="so-msg-w${m.mine ? ' is-mine' : ''}" data-k="${esc(k)}">${quote}
    <p class="so-msg${m.mine ? ' is-mine' : ''}${emoOnly(m.text) ? ' is-emo' : ''}"><span class="so-msg-b">${esc(m.text)}</span><small>${esc(timeText(m.t))}</small><span class="sr-only">${m.mine ? ' 내가 보냄' : ' 받음'}</span><button type="button" class="so-msg-more" data-act="more" data-k="${esc(k)}" aria-expanded="${open ? 'true' : 'false'}" aria-label="이모티콘 달기와 답글">${ico('plus', 16)}</button></p>${chips ? `<span class="so-rx" role="group" aria-label="달린 이모티콘">${chips}</span>` : ''}${tray}</div>`;
}

function chatLogHTML(app) {
  const msgs = threadWith(C.peer, app.save);
  if (!msgs.length) return `<p class="so-none so-chat-empty">${hubState(app.save).ok ? '메시지 없음' : '연결되면 보여요'}</p>`;
  let day = '';
  return msgs.map((m) => {
    const d = dayText(m.t);
    const head = d !== day ? `<p class="so-chat-day">${esc(d)}</p>` : '';
    day = d;
    return `${head}${msgHTML(app, m)}`;
  }).join('');
}

/** The bar over the field while a 답글 is being written: whose message, how it starts, and the way out. */
function replyBarHTML(app) {
  const r = C.reply;
  if (!r) return '';
  return `<span class="so-reply-tx"><b>${esc(`${writerName(app, r.from)}에게 답글`)}</b><span>${esc(r.text)}</span></span><button type="button" class="so-reply-x" data-act="reply-x" aria-label="답글 취소">${ico('close', 18)}</button>`;
}

function chatHTML(app) {
  const f = L.friendList(app.save).find((x) => x.id === C.peer);
  if (!f) {
    return `${headHTML('채팅', 'CHAT')}<section class="mt-sec"><p class="so-none" role="status">친구와만 채팅할 수 있어요.</p></section>`;
  }
  const name = friendLabel(app.save, f.id);
  const online = hubState(app.save).ok;
  return `${headHTML(name, 'CHAT')}
    <section class="so-chat" aria-label="${esc(`${name}님과 채팅`)}">
      <p class="so-chat-tools">${accountHTML(f.id, name, { friend: true })}<button type="button" class="btn btn-ghost btn-sm" data-act="clear" id="so-chat-clear">대화 지우기</button></p>
      <div class="so-chat-log" id="so-chat-log" role="log" aria-live="polite">${chatLogHTML(app)}</div>
      <div class="so-emo" id="so-emo" role="group" aria-label="이모티콘"${C.emo ? '' : ' hidden'}>${emoTrayHTML()}</div>
      <div class="so-reply" id="so-reply"${C.reply ? '' : ' hidden'}>${replyBarHTML(app)}</div>
      <form class="so-chat-form" id="so-chat-form" novalidate>
        <button type="button" class="btn btn-ghost so-emo-btn" id="so-emo-btn" data-act="emo" aria-label="이모티콘" aria-controls="so-emo" aria-expanded="${C.emo ? 'true' : 'false'}"${online ? '' : ' disabled'}><span aria-hidden="true">😀</span></button>
        <label class="sr-only" for="so-chat-in">메시지</label>
        <input id="so-chat-in" class="trd-input" type="text" maxlength="${TEXT_MAX}" autocomplete="off" enterkeyhint="send" placeholder="${online ? '메시지를 적어 주세요' : '연결되면 보낼 수 있어요'}"${online ? '' : ' disabled'}>
        <button type="submit" class="btn btn-primary" id="so-chat-go"${online ? '' : ' disabled'}>보내기</button>
      </form>
      <p class="so-note${C.note ? ' is-err' : ''}" id="so-chat-note" role="status">${esc(C.note || chatNote())}</p>
    </section>`;
}

/** Asks, then takes the whole talk with one friend out of my box (theirs stays); true when it went. */
async function clearChat(app, peer) {
  if (!peer) return false;
  const name = friendLabel(app.save, peer);
  const ok = await app.confirm({ title: '대화 지우기', text: `${name}님과 주고받은 메시지를 내 화면에서 모두 지울까요? 상대의 화면에는 남고, 되돌릴 수 없어요.`, ok: '지우기', danger: true });
  if (!ok) return false;
  const r = await deleteThread(app, peer);
  if (r.ok) app.sfx('click');
  app.toast(r.text, r.ok ? { kind: 'info', icon: 'check' } : { kind: 'bad', icon: 'info' });
  return r.ok;
}

function scrollChat() {
  const log = C.root && C.root.querySelector('#so-chat-log');
  if (log) { try { log.scrollTop = log.scrollHeight; } catch (err) { /* ignore */ } }
}

/** keep = the log stays where it is scrolled (an 이모티콘 or a row opened); a new last message always scrolls down. */
function drawChat({ whole = false, keep = false } = {}) {
  if (!C.root || !C.root.isConnected) return;
  const log = C.root.querySelector('#so-chat-log');
  const msgs = threadWith(C.peer, C.app.save);
  const lastKey = msgs.length ? msgs[msgs.length - 1].key : '';
  const fresh = lastKey !== C.lastKey;
  C.lastKey = lastKey;
  if (C.reply && !msgs.some((m) => m.from === C.reply.from && m.t === C.reply.t)) C.reply = null; // the answered message is gone
  if (C.tool && !msgs.some((m) => m.key === C.tool)) C.tool = null;
  let top = 0;
  if (whole || !log) {
    mount(C.root, 'so-chatv', chatHTML(C.app));
  } else {
    // new messages: only the log is redrawn, the field keeps what is being typed
    top = log.scrollTop;
    log.innerHTML = chatLogHTML(C.app);
    const note = C.root.querySelector('#so-chat-note');
    if (note) { note.textContent = C.note || chatNote(); note.classList.toggle('is-err', !!C.note); }
    const bar = C.root.querySelector('#so-reply');
    if (bar) { bar.innerHTML = replyBarHTML(C.app); bar.hidden = !C.reply; }
  }
  if (whole || !log || fresh || !keep) scrollChat();
  else { const now = C.root.querySelector('#so-chat-log'); if (now) { try { now.scrollTop = top; } catch (err) { /* ignore */ } } }
}

/** The message of the open chat with this key, or null. */
function chatMsg(app, key) {
  return threadWith(C.peer, app.save).find((m) => m.key === key) || null;
}

async function submitChat(app) {
  if (C.busy) return;
  const inp = C.root.querySelector('#so-chat-in');
  if (!inp) return;
  const text = inp.value;
  if (!text.trim()) return;
  C.busy = true;
  const r = await sendChat(app, C.peer, text, { re: C.reply });
  C.busy = false;
  if (!C.root || !C.root.isConnected) return;
  if (r.ok) {
    C.note = '';
    C.reply = null;
    const cur = C.root.querySelector('#so-chat-in');
    if (cur && cur.value === text) cur.value = '';
  } else {
    C.note = r.text;
  }
  drawChat();
  const again = C.root.querySelector('#so-chat-in');
  if (again) { try { again.focus(); } catch (err) { /* ignore */ } }
}

export const chatView = {
  id: 'chat',
  render(root, params, app) {
    C.root = root;
    C.app = app;
    C.peer = params && typeof params.uid === 'string' ? params.uid : null;
    C.from = params && typeof params.from === 'string' ? params.from : 'friends';
    C.note = '';
    C.busy = false;
    C.emo = false;
    C.tool = null;
    C.reply = null;
    C.lastKey = '';
    setViewing(C.peer);
    root.onclick = (e) => {
      const any = e.target && e.target.closest ? e.target.closest('[data-act]') : null;
      if (any && !any.disabled && any.getAttribute('data-act') === 'emo') {
        // the tray opens and closes in place: the field keeps what is being typed
        C.emo = !C.emo;
        app.sfx('tick');
        const tray = root.querySelector('#so-emo');
        if (tray) tray.hidden = !C.emo;
        any.setAttribute('aria-expanded', C.emo ? 'true' : 'false');
        scrollChat();
        return;
      }
      if (any && !any.disabled && any.getAttribute('data-act') === 'clear') {
        clearChat(app, C.peer).then(() => drawChat()).catch((err) => console.error('[social] clear', err));
        return;
      }
      const act = any && !any.disabled ? any.getAttribute('data-act') : '';
      if (act === 'more') {
        // the row of 이모티콘 and 답글 under one message, one at a time
        const k = any.getAttribute('data-k');
        C.tool = C.tool === k ? null : k;
        app.sfx('tick');
        drawChat({ keep: true });
        const again = Array.from(root.querySelectorAll('.so-msg-more')).find((x) => x.getAttribute('data-k') === k);
        if (again) { try { again.focus({ preventScroll: true }); } catch (err) { /* ignore */ } }
        return;
      }
      if (act === 'rx') {
        const m = chatMsg(app, any.getAttribute('data-k'));
        if (!m) return;
        C.tool = null;
        toggleReaction(app, C.peer, m, any.getAttribute('data-e') || '').then((r) => {
          if (!C.root || !C.root.isConnected) return;
          if (r.ok) app.sfx('tick');
          C.note = r.ok ? '' : r.text;
          drawChat({ keep: true });
        }).catch((err) => console.error('[social] reaction', err));
        return;
      }
      if (act === 'reply') {
        const m = chatMsg(app, any.getAttribute('data-k'));
        if (!m) return;
        C.reply = { from: m.from, t: m.t, text: Array.from(m.text).slice(0, REPLY_MAX).join('') };
        C.tool = null;
        app.sfx('click');
        drawChat({ keep: true });
        const inp = root.querySelector('#so-chat-in');
        if (inp && !inp.disabled) { try { inp.focus({ preventScroll: true }); } catch (err) { /* ignore */ } }
        return;
      }
      if (act === 'reply-x') {
        C.reply = null;
        app.sfx('click');
        drawChat({ keep: true });
        return;
      }
      if (act === 'quote') {
        // to the answered message, when it is still in the log
        const k = any.getAttribute('data-k');
        const el = Array.from(root.querySelectorAll('.so-msg-w')).find((x) => x.getAttribute('data-k') === k);
        if (el) {
          try { el.scrollIntoView({ block: 'center', behavior: app.reducedMotion ? 'auto' : 'smooth' }); } catch (err) { /* ignore */ }
          el.classList.add('is-flash');
          setTimeout(() => { try { el.classList.remove('is-flash'); } catch (err) { /* ignore */ } }, 1600);
        } else {
          C.note = '원래 메시지는 이 대화에 남아 있지 않아요.';
          drawChat({ keep: true });
        }
        return;
      }
      if (any && any.getAttribute('data-act') === 'emo-pick') {
        const inp = root.querySelector('#so-chat-in');
        if (!inp || inp.disabled) return;
        if (insertAtCaret(inp, any.getAttribute('data-e') || '')) app.sfx('tick');
        else { C.note = `한 번에 ${TEXT_MAX}자까지 보낼 수 있어요.`; drawChat(); }
        return;
      }
      const b = e.target && e.target.closest ? e.target.closest('[data-act="home"]') : null;
      if (!b) return;
      app.sfx('click');
      if (C.from === 'profile') app.go('profile', { uid: C.peer, from: 'friends' });
      else if (C.from === 'mail') app.go('mail', { back: true });
      else app.go('friends');
    };
    root.addEventListener('submit', (e) => {
      if (!e.target || e.target.id !== 'so-chat-form') return;
      e.preventDefault();
      submitChat(app).catch((err) => { console.error('[social] chat', err); C.busy = false; });
    });
    C.off = onHub(() => {
      const field = root.querySelector('#so-chat-in');
      drawChat({ keep: true, whole: !!field && field.disabled && hubState(app.save).ok });   // whole: the store has come, the field opens
      if (C.peer) markThreadSeen(app, C.peer);
    });
    drawChat({ whole: true });
    refreshFriendNames(app).then((changed) => { if (changed && C.root && C.root.isConnected) { const h = C.root.querySelector('.view-head h1'); if (h) h.textContent = friendLabel(app.save, C.peer); } });
    if (C.peer) markThreadSeen(app, C.peer);
    const inp = root.querySelector('#so-chat-in');
    if (inp && !inp.disabled) { try { inp.focus({ preventScroll: true }); } catch (err) { /* ignore */ } }
  },
  leave() {
    setViewing(null);
    C.root = null;
    if (C.off) { C.off(); C.off = null; }
  },
};

/** 프로필 선수 고르기: 자동 (the 대표 선수) or any player I have a card of (the user's "또는 직접 바꿀수 있게", 2026-12-23). true when it changed. */
async function facePick(app) {
  const now = L.faceChoice(app.save), star = safe(() => L.starCard(app.save), null), rows = safe(() => L.facesOf(app.save), []);
  const one = (val, card, name, sub) => `<li><button type="button" class="so-fc${now === val ? ' is-on' : ''}" data-face="${esc(val)}" aria-pressed="${now === val}">${avatarHTML(name, { size: 'lg', face: card })}<b>${esc(name)}</b><small>${esc(sub)}</small></button></li>`;
  let picked;
  const ok = await app.dialog({
    title: '프로필 선수',
    en: 'PLAYER',
    body: rows.length
      ? `<ul class="so-fcs" id="so-fcs">${one('', star && star.card, '자동', '대표 선수')}${rows.map((r) => one(r.person, r.card, r.card.name, `OVR ${r.ovr}`)).join('')}</ul>`
      : '<p class="so-none">드래프트에서 카드를 모으면 고를 수 있어요.</p>',
    actions: [{ label: '닫기', kind: 'ghost', value: false }],
    onOpen(dlg, close) {
      const box = dlg.querySelector('#so-fcs');
      if (box) box.addEventListener('click', (e) => { const b = e.target.closest('[data-face]'); if (b) { picked = b.getAttribute('data-face'); close(true); } });
    },
  });
  if (ok !== true || picked === undefined || picked === now) return false;
  takeNewest(app);
  const r = L.setFace(app.save, picked);
  if (!r.ok) { app.toast(r.reason, { kind: 'bad', icon: 'info' }); return false; }
  app.commit();
  app.sfx('place');
  return true;
}

/** The lobby's account chip (lobby.js parts): the avatar, my name, a line under it. */
export function meChipHTML(app) {
  const name = L.profileName(app.save);
  const title = safe(() => L.titleOf(app.save), '');
  return `${avatarHTML(name, { face: myFace(app) })}<span class="lob-me-tx"><b>${esc(name || '이름 정하기')}</b><small>${esc(title || '내 프로필')}</small></span><span class="sr-only">내 프로필 열기</span>`;
}
