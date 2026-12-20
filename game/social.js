// social.js - 계정: the profile screen and the friends screen (the user's "왼쪽 남는 공간에 계정 표시 넣어(계정에
// 들어가는 정보는 계정 이름, 베스트 XI, 계정 도감, 계정 거래소 매물 같은거), 즉 친추되게 하고 계정 끼리 거래소에도 계정
// 프로필 뜨게", and "거래소를 한칸 위로 올리고 그 밑에 친구 버튼 추가", 2026-12-20).
//
//   profileView  go('profile', { uid?, from? })   uid missing = my own account; from = the screen 뒤로 returns to
//   friendsView  go('friends')
//
// - My own profile is drawn from the save at once (the same document others would read: profile.buildProfile),
//   so it works without the shared store; another account's is read from `profiles/<id>` (profile.js).
// - 친구 추가 is one-way and immediate: by the other's friend code, or from their profile (a 거래소 seller's name
//   opens it). The list lives in my save (logic.addFriend); nobody is asked or told.
// - 거래소 매물 = that account's open 판매, read from the market (app.salesOf, trade.js).
// - Every value from the shared store is cleaned by profile.readProfile and escaped here.
// Views follow the shell's contract: { id, render(root, params, app), leave(app) }.

import * as L from './logic.js';
import { LEAGUES } from './league-data.js';
import { esc, fmt, iconHTML, miniCardHTML, pitchHTML, titleBadgeHTML, coinHTML } from './components.js';
import { leagueBadgeSVG } from './art.js';
import { buildProfile, readProfile, xiEnh, cleanCode, CODE_LEN } from './profile.js';

const ico = (name, size = 20) => iconHTML(name, { size });
const safe = (fn, d) => { try { const v = fn(); return v === undefined ? d : v; } catch (err) { return d; } };
const leagueName = (lv) => { const d = LEAGUES.find((x) => x.lv === lv); return d ? d.name : LEAGUES[0].name; };

/** The round letter badge of an account: the first letter of its name ('?' without a name). */
export function avatarHTML(name, { size = 'md', friend = false } = {}) {
  const ch = Array.from(String(name || '').trim())[0] || '?';
  return `<span class="so-av so-av--${size}${friend ? ' is-friend' : ''}" aria-hidden="true">${esc(ch)}</span>`;
}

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

/** Asks for a name in a dialog; resolves the cleaned name or null. */
async function askName(app, current) {
  let typed = current || '';
  const ok = await app.dialog({
    title: '계정 이름',
    en: 'NAME',
    body: `<label class="so-field"><span>다른 사람에게 보이는 이름이에요. ${L.NAME_MAX}자까지 쓸 수 있어요.</span>
      <input id="so-name-in" class="trd-input" type="text" maxlength="${L.NAME_MAX}" autocomplete="off" spellcheck="false" enterkeyhint="done" value="${esc(current || '')}" placeholder="이름"></label>`,
    actions: [
      { label: '취소', kind: 'ghost', value: false },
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

/** Renames my account (asks, saves, tells the shared store); true when the name changed. */
export async function renameMe(app) {
  const cur = L.profileName(app.save);
  const typed = await askName(app, cur);
  if (typed === null) return false;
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
  if (!p.xi) return '<p class="so-none">아직 베스트 XI가 없어요. 첫 드래프트를 마치면 생겨요.</p>';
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
  if (list === null) return '<p class="so-none">거래소에 연결되지 않아 매물을 볼 수 없어요.</p>';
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
  if (!p) {
    const msg = P.state === 'loading' ? '프로필을 불러오는 중이에요…'
      : P.state === 'none' ? '이 계정은 아직 프로필이 없어요. 게임을 한 번 열면 생겨요.'
        : P.state === 'offline' ? '연결된 곳에서만 다른 계정의 프로필을 볼 수 있어요.'
          : '프로필을 불러오지 못했어요. 잠시 후 다시 해 보세요.';
    return `${headHTML(title, 'PROFILE')}<section class="mt-sec"><p class="so-none" role="status">${esc(msg)}</p>
      ${P.state === 'loading' ? '' : '<p><button type="button" class="btn btn-ghost" data-act="reload">다시 불러오기</button></p>'}</section>`;
  }
  const friend = !me && L.isFriend(app.save, p.uid);
  const name = displayName(p, me ? '이름을 정해 주세요' : '이름 없는 계정');
  const act = me
    ? `<button type="button" class="btn btn-ghost btn-sm" data-act="rename">${p.name ? '이름 바꾸기' : '이름 정하기'}</button>`
    : friend
      ? `<button type="button" class="btn btn-ghost btn-sm" data-act="unfriend">친구 삭제</button>`
      : `<button type="button" class="btn btn-primary btn-sm" data-act="friend">${ico('plus', 18)}<span>친구 추가</span></button>`;
  const code = me && !P.myId
    ? '<p class="so-code-line">연결되면 친구 코드가 생겨요.</p>'
    : `<p class="so-code-line"><span>친구 코드</span> <b class="so-code num">${esc(p.code)}</b>${me ? ` <button type="button" class="btn btn-ghost btn-sm" data-act="copy">${ico('copy', 18)}<span>코드 복사</span></button>` : ''}</p>`;
  return `${headHTML(title, 'PROFILE')}
    <section class="so-card" aria-label="계정">
      ${avatarHTML(p.name, { size: 'lg', friend })}
      <div class="so-card-tx">
        <p class="so-name"><b>${esc(name)}</b>${friend ? '<span class="so-tag">친구</span>' : ''}${me ? '<span class="so-tag is-me">나</span>' : ''}</p>
        <p class="so-lg"><span class="so-lg-badge" aria-hidden="true">${leagueBadgeSVG(Math.min(p.lv, LEAGUES.length), { size: 30 })}</span><span>${esc(leagueName(p.lv))}</span><span class="so-tr">${ico('trophy', 16)}<b class="num">${esc(fmt(p.trophies))}</b></span></p>
        ${p.title ? `<p class="so-title">${titleBadgeHTML(p.title)}</p>` : ''}
        ${code}
      </div>
      <div class="so-card-act">${act}</div>
    </section>
    <div class="so-cols">
      <section class="mt-sec" aria-labelledby="so-xi-h">
        ${secHead('베스트 XI', 'BEST XI', 'so-xi-h')}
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
      if (r.profile && r.profile.name && L.noteFriendName(app.save, P.uid, r.profile.name)) app.commit();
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
  const to = ['friends', 'trade', 'lobby'].includes(from) ? from : 'lobby';
  app.go(to);
}

async function onProfileClick(e, app) {
  const b = e.target && e.target.closest ? e.target.closest('[data-act]') : null;
  if (!b || b.disabled) return;
  const act = b.getAttribute('data-act');
  if (act === 'home') { app.sfx('click'); goBack(app, P.from); return; } // the head's button (base.css styles [data-act="home"]): back to where the profile was opened
  if (act === 'reload') { app.sfx('click'); loadProfile(app, { fresh: true }); return; }
  if (act === 'trade') { app.sfx('click'); app.go('trade'); return; }
  if (act === 'rename' && P.me) {
    app.sfx('click');
    if (await renameMe(app)) { P.p = localMe(app); drawProfile(); if (app.profiles) app.profiles.publish(app.save, { force: true }).catch(() => {}); } // a new name is written at once
    return;
  }
  if (act === 'copy' && P.me && P.p) { app.sfx('click'); app.copy(P.p.code); return; }
  if (act === 'friend' && !P.me && P.p) {
    const r = L.addFriend(app.save, P.p.uid, P.p.name, Date.now(), P.myId || '');
    if (!r.ok) { app.toast(r.reason, { kind: 'bad', icon: 'info' }); return; }
    app.sfx('place');
    app.commit();
    app.toast(`${displayName(P.p)}님을 친구로 추가했어요`, { kind: 'good', icon: 'check' });
    drawProfile();
    return;
  }
  if (act === 'unfriend' && !P.me && P.p) {
    const ok = await app.confirm({ title: '친구 삭제', text: `${displayName(P.p)}님을 친구 목록에서 지울까요?`, ok: '삭제', danger: true });
    if (!ok) return;
    if (L.removeFriend(app.save, P.p.uid)) { app.commit(); app.toast('친구 목록에서 지웠어요'); }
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
    loadProfile(app).catch((err) => { console.error('[social] profile', err); P.state = 'error'; drawProfile(); });
  },
  leave() {
    P.gen += 1;
    P.root = null;
  },
};

// ---------------------------------------------------------------------------
// the friends screen
// ---------------------------------------------------------------------------

const F = { gen: 0, root: null, app: null, myId: undefined, profs: new Map(), busy: false, note: '', noteKind: '', code: '' };

function friendRowHTML(app, f) {
  const p = F.profs.get(f.id);
  const name = (p && p.name) || f.name || '이름 없는 계정';
  const line = p
    ? `<span class="so-lg-badge" aria-hidden="true">${leagueBadgeSVG(Math.min(p.lv, LEAGUES.length), { size: 22 })}</span><span>${esc(leagueName(p.lv))}</span>`
      + `<span class="so-tr">${ico('trophy', 14)}<b class="num">${esc(fmt(p.trophies))}</b></span>`
      + (p.xi ? `<span>평점 <b class="num">${esc(p.xi.rating)}</b></span>` : '')
      + `<span>도감 <b class="num">${esc(p.dexCount)}</b>/${esc(p.dexTotal)}</span>`
    : F.profs.has(f.id) ? '<span>아직 프로필이 없어요</span>' : F.myId === null ? '<span>연결되면 보여요</span>' : '<span>불러오는 중…</span>';
  return `<li><button type="button" class="so-row" data-act="open" data-uid="${esc(f.id)}" aria-label="${esc(`${name} 프로필 보기`)}">
    ${avatarHTML(name, { friend: true })}
    <span class="so-row-tx"><b>${esc(name)}</b><small class="so-row-line">${line}</small></span>
    <span class="so-row-go" aria-hidden="true">${ico('chev-right', 20)}</span>
  </button></li>`;
}

function friendsHTML(app) {
  const list = L.friendList(app.save);
  const my = safe(() => (F.myId ? buildProfile(app.save, F.myId).code : ''), '');
  const online = !!F.myId;
  const codeBox = online
    ? `<p class="so-mycode"><b class="so-code num" id="so-mycode">${esc(my)}</b> <button type="button" class="btn btn-ghost btn-sm" data-act="copy">${ico('copy', 18)}<span>코드 복사</span></button></p>
       <p class="so-hint">친구가 이 코드를 넣으면 나를 친구로 추가해요.</p>`
    : `<p class="so-none" role="status">${F.myId === undefined ? '연결하는 중이에요…' : '친구 추가는 claude.ai나 GitHub 페이지처럼 연결된 곳에서 쓸 수 있어요.'}</p>`;
  const rows = list.length
    ? `<ul class="so-list">${list.map((f) => friendRowHTML(app, f)).join('')}</ul>`
    : '<p class="so-none">아직 친구가 없어요. 친구 코드를 넣거나, 거래소에서 판매자 이름을 눌러 추가해 보세요.</p>';
  return `${headHTML('친구', 'FRIENDS')}
    <div class="so-cols">
      <section class="mt-sec" aria-labelledby="so-me-h">
        ${secHead('내 친구 코드', 'MY CODE', 'so-me-h')}
        ${codeBox}
        <p><button type="button" class="btn btn-ghost btn-sm" data-act="me">${ico('shirt', 18)}<span>내 프로필 보기</span></button></p>
      </section>
      <section class="mt-sec" aria-labelledby="so-add-h">
        ${secHead('친구 추가', 'ADD', 'so-add-h')}
        <form class="so-add" id="so-add" novalidate>
          <label class="sr-only" for="so-code-in">친구 코드</label>
          <input id="so-code-in" class="trd-input so-code-in" type="text" inputmode="text" autocapitalize="characters" autocomplete="off" spellcheck="false" maxlength="${CODE_LEN + 2}" placeholder="친구 코드 ${CODE_LEN}자" value="${esc(F.code)}"${online ? '' : ' disabled'}>
          <button type="submit" class="btn btn-primary" id="so-add-go"${online && !F.busy ? '' : ' disabled'}>${F.busy ? '찾는 중…' : '추가'}</button>
        </form>
        <p class="so-note${F.noteKind ? ` is-${F.noteKind}` : ''}" id="so-note" role="status">${esc(F.note || '수락을 기다리지 않고 바로 추가돼요.')}</p>
      </section>
    </div>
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
  const got = await profiles.getMany(L.friendList(app.save).map((f) => f.id));
  if (!alive()) return;
  let renamed = false;
  for (const [uid, p] of got) {
    F.profs.set(uid, p);
    if (p && p.name && L.noteFriendName(app.save, uid, p.name)) renamed = true;
  }
  if (renamed) app.commit();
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
  if (!r.ok) { say('친구를 찾지 못했어요. 연결을 확인하고 다시 해 보세요.', 'err'); return; }
  const others = r.profiles.filter((p) => p.uid !== F.myId);
  if (!others.length) {
    say(r.profiles.length ? '내 코드예요. 친구의 코드를 넣어 주세요.' : '이 코드의 계정을 찾지 못했어요. 친구가 게임을 한 번 연 뒤에 다시 해 보세요.', 'err');
    return;
  }
  let added = 0;
  let last = '';
  let why = '';
  for (const p of others) {
    const a = L.addFriend(app.save, p.uid, p.name, Date.now(), F.myId);
    if (a.ok) { added += 1; last = displayName(p); F.profs.set(p.uid, p); } else why = a.reason;
  }
  if (!added) { say(why || '추가하지 못했어요.', 'err'); return; }
  app.sfx('place');
  app.commit();
  F.code = '';
  say(`${last}님을 친구로 추가했어요.`, 'ok');
}

async function onFriendsClick(e, app) {
  const b = e.target && e.target.closest ? e.target.closest('[data-act]') : null;
  if (!b || b.disabled) return;
  const act = b.getAttribute('data-act');
  if (act === 'home') { app.sfx('click'); app.go('lobby'); return; }
  if (act === 'me') { app.sfx('click'); app.go('profile', { from: 'friends' }); return; }
  if (act === 'copy') { app.sfx('click'); const el = F.root.querySelector('#so-mycode'); if (el) app.copy(el.textContent.trim()); return; }
  if (act === 'open') { app.sfx('click'); app.go('profile', { uid: b.getAttribute('data-uid'), from: 'friends' }); }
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
    loadFriends(app).catch((err) => console.error('[social] friends', err));
  },
  leave() {
    F.gen += 1;
    F.root = null;
  },
};

/** The lobby's account chip (lobby.js parts): the avatar, my name, a line under it. */
export function meChipHTML(app) {
  const name = L.profileName(app.save);
  const title = safe(() => L.titleOf(app.save), '');
  return `${avatarHTML(name)}<span class="lob-me-tx"><b>${esc(name || '이름 정하기')}</b><small>${esc(title || '내 프로필')}</small></span><span class="sr-only">내 프로필 열기</span>`;
}
