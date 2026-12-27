// shop.js - 상점 (items, card packs, 오늘의 스카우트), the reveal of new cards, 쿠폰 and both 확률표 (SPEC 3.13, 3.16, 3.17).
// Was part of meta.js until 2026-12-23.

import { TIERS, LAB } from './data.js';
import * as logic from './logic.js';
import * as TK from './tickets.js';
import { gotTicketsHTML, ticketChances } from './ticket-view.js';
import * as art from './art.js';
import * as ui from './components.js';
import * as league from './league.js';
import { gain, gainHTML, lineup } from './team-gain.js';
import { LEAGUES as LEAGUE_LIST } from './league-data.js';
import { PACK_PACE, packPick, playWalkout, warmWalkout } from './walkout.js';
import { FUN_LINE, esc, fmt, coin, ico, pct, clamp, num, untilMidnight, isFast, sfx, pressHeld, whenAttached, copiesOf, copiesTag, headHTML, secHead, mount, rerender, bind, pickCount, markPaid, modals } from './meta.js';

const INV_OF = (itemId) => (String(itemId).startsWith('reroll') ? 'reroll' : itemId === 'charm' ? 'charm' : itemId === 'mom' ? 'mom' : null);
const INV_NAME = { reroll: '리롤 티켓', charm: '행운 부적', mom: 'MOM 티켓', pick: '카드 선택권' };

function itemHTML(app, it) {
  const save = app.save;
  const price = it.price;
  const afford = num(save.coins) >= price;
  const invKey = INV_OF(it.id);
  const have = invKey ? `<span class="mt-item-own">보유 <b>${fmt(num(save.inv?.[invKey]))}</b></span>` : '';
  // MOM 티켓: its own odds (the odds dialog in its MOM mode; pillar P3, no hidden odds - DEC-0014)
  const odds = it.id === 'mom'
    ? `<button type="button" class="mt-item-odds" data-odds-mode="mom" aria-haspopup="dialog" aria-label="MOM 티켓 확률 보기">${ico('odds', 18)}<span>확률 보기</span></button>`
    : '';
  return `<li class="mt-item">
    <span class="mt-item-ic" aria-hidden="true">${ico(it.icon || 'shop', 30)}</span>
    <div class="mt-item-txt">
      <h3 class="mt-item-name">${esc(it.name)}</h3>
      <p class="mt-item-desc">${esc(it.desc)}</p>
      ${have || odds ? `<p class="mt-item-more">${have}${odds}</p>` : ''}
    </div>
    <button type="button" class="btn ${afford ? 'btn-primary' : 'btn-ghost'} mt-buy" data-buy="${esc(it.id)}"${afford ? '' : ' disabled'} aria-label="${esc(it.name)} ${fmt(price)} 코인${afford ? '에 사기' : ' · 코인 부족'}">
      <span class="mt-buy-p">${coin(price)}</span>${afford ? '' : '<span class="mt-buy-lack">코인 부족</span>'}
    </button>
  </li>`;
}

const PACK_EN = { rook: 'ROOKIE', reg: 'REGULAR', ace: 'ACE', star: 'STAR', leg: 'LEGEND' };

// Crimped foil-packet edges (zigzag top and bottom) as a clip-path polygon.
const PACK_CRIMP = (() => {
  const n = 18;
  const pts = [];
  for (let i = 0; i <= n; i++) pts.push(`${((i * 100) / n).toFixed(2)}% ${i % 2 ? 3.2 : 0}%`);
  for (let i = n; i >= 0; i--) pts.push(`${((i * 100) / n).toFixed(2)}% ${i % 2 ? 96.8 : 100}%`);
  return `polygon(${pts.join(',')})`;
})();

/**
 * A card pack drawn like a sealed foil packet in its grade's card style (루키 charcoal, 주전 paper,
 * 에이스 green, 스타 black with a green frame, 레전드 foil with a moving light band), then its
 * name, what it guarantees and the price.
 */
function packHTML(app, it) {
  const afford = num(app.save.coins) >= it.price;
  const g = Math.max(1, Math.min(5, num(it.pack)));
  const tier = TIERS[g - 1] || TIERS[0];
  const dark = tier.id === 'rook' || tier.id === 'star';
  let streaks = '';
  try { streaks = art.brushSVG({ w: 240, h: 300, color: dark ? '#ffffff' : '#121212' }); } catch (err) { console.error(err); }
  return `<li class="mt-pack pk-${g} pk--${esc(tier.id)}">
    <div class="mt-pk-wrap" aria-hidden="true">
      <div class="mt-pk-art card--${esc(tier.id)}" style="clip-path:${PACK_CRIMP}">
        <span class="mt-pk-streaks">${streaks}</span>
        <span class="mt-pk-frame"></span>
        <span class="mt-pk-shine"></span>
        <span class="mt-pk-top"><b>///</b> LAB CUP</span>
        <span class="mt-pk-tier">${esc(tier.name)}</span>
        <span class="mt-pk-en">${esc(PACK_EN[tier.id] || '')} PACK</span>
        <span class="mt-pk-bars">${'<i></i>'.repeat(g)}${'<i class="is-off"></i>'.repeat(5 - g)}</span>
        <span class="mt-pk-count">3 CARDS</span>
      </div>
    </div>
    <div class="mt-pack-head">
      <h3 class="mt-pack-name">${esc(it.name)}</h3>
      <button type="button" class="mt-pack-odds" data-odds-pack="${g}" aria-label="${esc(it.name)} 등급별 확률 보기">${ico('odds', 18)}<span>확률</span></button>
    </div>
    <p class="mt-pack-desc">${esc(it.desc)}</p>
    <button type="button" class="btn ${afford ? 'btn-primary' : 'btn-ghost'} mt-buy" data-buy="${esc(it.id)}"${afford ? '' : ' disabled'} aria-label="${esc(it.name)} ${fmt(it.price)} 코인${afford ? '에 사기' : ' · 코인 부족'}">
      <span class="mt-buy-p">${coin(it.price)}</span>${afford ? '' : '<span class="mt-buy-lack">코인 부족</span>'}
    </button>
  </li>`;
}

/**
 * 오늘의 스카우트 status for the shop: logic.featuredStatus (bought today / copies / affordable),
 * or the same shape built from featured() if it is missing or throws.
 */
function scoutStatus(app) {
  const now = app.now();
  try {
    if (typeof logic.featuredStatus === 'function') {
      const st = logic.featuredStatus(app.save, now);
      if (Array.isArray(st)) return st.filter((f) => f && app.db.byId[f.id]);
    }
  } catch (err) {
    console.error(err);
  }
  const coins = num(app.save.coins);
  return (logic.featured(now) || []).filter((f) => app.db.byId[f.id]).map((f) => ({
    id: f.id, price: f.price, bought: false, copies: copiesOf(app, f.id), affordable: coins >= f.price,
  }));
}

/**
 * One 오늘의 스카우트 card: buying adds one more copy to the 도감 (also for a card already there),
 * each featured card once per day. Shows the copies you have ("도감 ×2" / "새 카드") and the day's
 * state ("오늘 데려옴").
 */
function featHTML(app, f) {
  const c = app.db.byId[f.id];
  if (!c) return '';
  const bought = !!f.bought;
  const afford = f.affordable != null ? !!f.affordable : num(app.save.coins) >= f.price;
  const copies = Math.max(0, Math.floor(num(f.copies)));
  const lab = LAB[c.lab];
  const own = copies > 0
    ? `<span class="mt-feat-own">도감 <b>×${fmt(copies)}</b></span>`
    : '<span class="mt-feat-own is-new">새 카드</span>';
  const label = bought
    ? `${c.name} 오늘 데려왔어요`
    : `${c.name} ${fmt(f.price)} 코인${afford ? '에 영입' : ' · 코인 부족'}${copies ? `, 도감에 ${copies}장` : ', 새 카드'}`;
  return `<article class="mt-feat-item${bought ? ' is-bought' : ''}">
    <div class="mt-feat-card">${ui.cardHTML(c, { size: 'md', badge: bought ? '오늘 데려옴' : '' })}</div>
    <p class="mt-feat-meta">${esc(lab ? lab.short : '')} · ${esc(c.label)}</p>
    <p class="mt-feat-st">${own}</p>
    <button type="button" class="btn ${bought || !afford ? 'btn-ghost' : 'btn-primary'} btn-block mt-buy" data-feat="${esc(c.id)}"${bought || !afford ? ' disabled' : ''} aria-label="${esc(label)}">
      ${bought ? `${ico('check', 18)}<span>영입 완료</span>` : `<span class="mt-buy-p">${coin(f.price)}</span>${afford ? '' : '<span class="mt-buy-lack">코인 부족</span>'}`}
    </button>
  </article>`;
}

function shopRender(root, params, app) {
  const save = app.save;
  // the entrance out of a pack paints itself warm while nobody waits for it (walkout.js)
  try { warmWalkout(app, app.db.cards[0]); } catch (err) { /* it only starts a little later */ }
  const all = Array.isArray(logic.SHOP_ITEMS) ? logic.SHOP_ITEMS : [];
  const items = all.filter((it) => !it.pack);
  const packs = all.filter((it) => it.pack);
  const feats = scoutStatus(app);
  const inv = save.inv || {};
  const invChip = (k, ic) => `<li class="${num(inv[k]) ? '' : 'is-zero'}">${ico(ic, 20)}<span>${INV_NAME[k]}</span><b>${fmt(num(inv[k]))}</b></li>`;
  // 카드 선택권 (DEC-0014: from the 베스트 VII goals, used in the 도감 card detail) once the save knows it
  const pickChip = inv.pick != null || pickCount(app) > 0 ? invChip('pick', 'pick') : '';
  const el = mount(root, 'mt-shop', `
    ${headHTML('상점', 'SHOP')}
    <section class="mt-paper mt-wallet" aria-label="보유 코인">
      <span class="mt-paper-tag">보유 코인</span>
      <div class="mt-paper-body">
        <p class="mt-wallet-coins">${ico('coin', 34)}<b class="mt-wallet-n">${fmt(num(save.coins))}</b></p>
        <ul class="mt-wallet-inv">${invChip('reroll', 'ticket')}${invChip('charm', 'charm')}${invChip('mom', 'mom')}${pickChip}</ul>
      </div>
    </section>
    <p class="mt-note">모든 아이템은 게임 코인으로 구매 · 코인은 드래프트, 미션, 출석으로 획득</p>
    ${packs.length ? `<section class="mt-sec mt-packs-sec" aria-labelledby="mt-packs-h">
      ${secHead('카드 팩', 'PACKS', 'mt-packs-h')}
      <p class="mt-sub">높은 등급 팩일수록 좋은 카드 확정 · 뽑은 카드는 모두 도감에, 있는 카드는 사본으로 추가. <span style="white-space:nowrap">도감 <b>${fmt(logic.ownedCount(save))}</b>/${app.db.total}</span></p>
      <ul class="mt-packs">${packs.map((it) => packHTML(app, it)).join('')}</ul>
    </section>` : ''}
    <div class="mt-shop-cols">
      <section class="mt-sec" aria-labelledby="mt-items-h">
        ${secHead('아이템', 'ITEMS', 'mt-items-h')}
        <ul class="mt-items">${items.map((it) => itemHTML(app, it)).join('')}</ul>
      </section>
      <section class="mt-sec mt-feat-sec" aria-labelledby="mt-feat-h">
        ${secHead('오늘의 스카우트', "TODAY'S SCOUT", 'mt-feat-h')}
        <p class="mt-sub"><span class="mt-slant mt-slant-sm"><span>OVR 85+</span><i>/</i><span>3명</span><i>/</i><span>매일 교체</span></span> <span class="mt-dim">새 선수까지 ${esc(untilMidnight(app.now()))}</span></p>
        <p class="mt-note">데려온 카드는 도감에 추가 · 있는 선수도 사본으로 가능 · 선수마다 하루 한 번</p>
        <div class="mt-feat">${feats.map((f) => featHTML(app, f)).join('')}</div>
      </section>
    </div>`);

  const redraw = () => rerender(root, el, () => shopRender(root, params, app));
  bind(root, el, {
    app,
    click(e) {
      if (pressHeld(app, e)) return;
      const b = e.target.closest('[data-buy]');
      if (b && !b.disabled) {
        buyItem(app, b.dataset.buy, redraw);
        return;
      }
      const o = e.target.closest('[data-odds-pack]');
      if (o) {
        sfx(app, 'click');
        packOddsModal(app, Number(o.dataset.oddsPack));
        return;
      }
      const om = e.target.closest('[data-odds-mode]');
      if (om) {
        sfx(app, 'click');
        oddsModal(app, om.dataset.oddsMode);
        return;
      }
      const f = e.target.closest('[data-feat]');
      if (f && !f.disabled) buyFeat(app, f.dataset.feat, redraw);
    },
  });
}

async function buyItem(app, itemId, redraw) {
  const it = (logic.SHOP_ITEMS || []).find((x) => x.id === itemId);
  const was = lineup(app.save);
  const res = logic.buy(app.save, itemId);
  if (!res || !res.ok) {
    sfx(app, 'error');
    app.toast(res?.reason || '살 수 없어요', { kind: 'bad' });
    return;
  }
  markPaid();
  sfx(app, 'buy');
  app.commit();
  redraw();
  if (Array.isArray(res.pack) && res.pack.length) {
    const again = await packReveal(app, { ...res, gain: gain(was, lineup(app.save)) }, itemId);
    if (again === 'again') buyItem(app, itemId, redraw);
  } else {
    app.toast(`${it ? it.name : '아이템'} 구매 완료`, { kind: 'good', icon: it?.icon });
  }
}

async function buyFeat(app, cardId, redraw) {
  const c = app.db.byId[cardId];
  const f = scoutStatus(app).find((x) => x.id === cardId);
  if (!c || !f) return;
  if (f.bought) {
    sfx(app, 'error');
    app.toast('오늘 이미 데려왔어요', { kind: 'bad' });
    return;
  }
  const had = Math.max(0, Math.floor(num(f.copies)));
  const ok = await app.confirm({
    title: '오늘의 스카우트',
    text: `${c.name} (${c.label} · OVR ${c.ovr}) 카드를 ${fmt(f.price)} 코인에 영입할까요? ${had
      ? `도감에 한 장 더 쌓여요 (지금 ${fmt(had)}장).`
      : '도감에 새 카드로 들어가요.'}`,
    ok: '영입하기',
  });
  if (!ok) return;
  const was = lineup(app.save);
  const res = logic.buyFeatured(app.save, cardId, app.now());
  if (!res || !res.ok) {
    sfx(app, 'error');
    app.toast(res?.reason || '영입할 수 없어요', { kind: 'bad' });
    redraw();
    return;
  }
  markPaid();
  sfx(app, 'buy');
  app.commit();
  redraw();
  const isNew = res.isNew != null ? !!res.isNew : !had;
  const copies = Math.max(1, Math.floor(num(res.copies, had + 1)));
  revealDialog(app, {
    title: '스카우트 완료',
    en: "TODAY'S SCOUT",
    items: [{ id: cardId, isNew, copies, note: isNew ? '새 카드 · 도감에 들어갔어요' : `도감 ×${fmt(copies)} · 한 장 더` }],
    summary: isNew
      ? `${c.name} 카드 영입!`
      : `${c.name} 카드 영입 · 도감에 한 장 추가 (${fmt(copies)}장).`,
    better: gain(was, lineup(app.save)),
    actions: [{ label: '확인', kind: 'primary', value: 'ok' }],
  });
}

// Rarity flourish of the reveal (pillar P3 "뽑는 손맛"): a 스타 or 레전드 card gets a label and a
// ring burst as it flips (a 레전드 also a second ring, a glow and the fanfare, once per pack).
const FLOURISH = { star: '스타!', leg: '레전드!' };

/**
 * Cards face-down that flip one by one (instant under reduced motion / 빠른 공개, where the rarity
 * label is static and nothing bursts). A 레전드 holds the sequence a moment longer.
 * items: [{ id, isNew, copies, note }]: a card new to the 도감 gets the NEW sticker, a card already
 * there the "×N" sticker (its copies after this pack) once it is face up. open = the id of a card that had its entrance just now
 * (walkout.js): it lies face up from the start, and nothing is celebrated a second time. better = what the cards did to the team
 * (team-gain.js gain): said instead of the summary, once all lie open.
 */
function revealDialog(app, { title, en, items, summary, actions, open = null, better = null, tickets = null }) {
  const db = app.db;
  const fast = isFast(app);
  const cards = items.map((it) => db.byId[it.id]).filter(Boolean);
  const hasBurst = cards.some((c) => FLOURISH[c.tier]);
  const node = document.createElement('div');
  node.className = `mt-dlg mt-reveal${items.length === 1 ? ' is-single' : ''}${fast ? ' is-fast' : ''}${hasBurst ? ' has-burst' : ''}`;
  node.innerHTML = `<div class="mt-reveal-cards">${items.map((it, i) => {
    const c = db.byId[it.id];
    if (!c) return '';
    const label = FLOURISH[c.tier] || '';
    const fx = !label ? '' : `<span class="mt-reveal-ring" aria-hidden="true"></span>${c.tier === 'leg'
      ? '<span class="mt-reveal-ring is-2" aria-hidden="true"></span><span class="mt-reveal-glow" aria-hidden="true"></span>' : ''}`;
    const copies = it.isNew ? 1 : Math.max(2, Math.floor(num(it.copies, 2)));
    return `<div class="mt-reveal-slot${label ? ` has-burst is-${esc(c.tier)}` : ''}${it.id === open ? ' is-shown is-told' : ''}" style="--i:${i}" data-tier="${esc(c.tier)}">
        <div class="mt-reveal-card">
          ${fx}
          ${ui.cardHTML(c, { size: 'md', flip: true, state: it.isNew ? 'new' : '', badge: it.isNew ? 'NEW' : '', cls: it.id === open ? 'is-instant is-revealed' : fast ? 'is-instant' : '' })}
          ${it.isNew ? '' : copiesTag(copies)}
          ${label ? `<span class="mt-reveal-burst" aria-hidden="true">${esc(label)}</span>` : ''}
        </div>
        <p class="mt-reveal-note ${it.isNew ? 'is-new' : 'is-dup'}">${esc(it.note)}</p>
      </div>`;
  }).join('')}</div>
    ${better ? `<div class="mt-reveal-sum">${gainHTML(better)}${tickets ? `<p class="tk-row is-mid">${gotTicketsHTML(tickets, 132)}</p>` : ''}</div>` : `<p class="mt-reveal-sum" role="status">${esc(summary)}</p>${tickets ? `<p class="mt-reveal-sum tk-row is-mid">${gotTicketsHTML(tickets, 132)}</p>` : ''}`}`;

  const slots = [...node.querySelectorAll('.mt-reveal-slot')];
  const flipOf = (slot) => slot.querySelector('.flip') || slot.firstElementChild;
  const show = (slot) => {
    const f = flipOf(slot);
    if (f) f.classList.add('is-revealed');
    slot.classList.add('is-shown');
  };
  const isLeg = (slot) => slot.dataset.tier === 'leg';
  const shut = slots.filter((slot) => !slot.classList.contains('is-told'));
  let started = false;
  const start = () => {
    if (started) return;
    started = true;
    if (fast) {
      slots.forEach(show);
      node.classList.add('is-done');
      if (slots.some(isLeg)) sfx(app, 'fanfare');
      return;
    }
    if (!shut.length) node.classList.add('is-done');
    let fanfared = false;
    let t = 320;
    shut.forEach((slot, i) => {
      setTimeout(() => {
        show(slot);
        if (!node.isConnected) return; // closed early: no more sounds
        if (isLeg(slot) && !fanfared) {
          fanfared = true;
          sfx(app, 'fanfare');
        } else {
          sfx(app, 'reveal');
        }
        if (i === shut.length - 1) {
          setTimeout(() => node.classList.add('is-done'), isLeg(slot) ? 760 : 420);
        }
      }, t);
      t += isLeg(slot) ? 780 : 420; // let a 레전드 land before the next card flips
    });
  };
  if (fast) start();
  whenAttached(node, start);
  return app.dialog({
    title, en, body: node, wide: items.length > 1, actions,
    onOpen: (d) => {
      d.addEventListener('click', (e) => { if (pressHeld(app, e)) e.stopImmediatePropagation(); }, true);
      start();
    },
  });
}

/**
 * The pack result: every card is in the 도감 now - a card new to it says NEW, a card it already
 * had says "×N" (its copies after this pack). No coins come back for copies (the user's rule).
 */
function packReveal(app, res, itemId) {
  const pack = res.pack.filter((p) => app.db.byId[p.id]);
  const dups = pack.filter((p) => !p.isNew).length;
  const fresh = pack.length - dups;
  let summary;
  if (!dups) summary = `새 카드 ${fresh}장 도감 등록`;
  else if (!fresh) summary = `${dups}장 모두 보유 카드 · 한 장씩 추가`;
  else summary = `새 카드 ${fresh}장 · ${dups}장은 사본 추가`;
  const item = (logic.SHOP_ITEMS || []).find((x) => x.id === itemId) || (logic.SHOP_ITEMS || []).find((x) => x.pack);
  const canAgain = item && num(app.save.coins) >= item.price;
  const actions = canAgain
    ? [{ label: `한 팩 더 (${fmt(item.price)})`, kind: 'ghost', value: 'again' }, { label: '확인', kind: 'primary', value: 'ok' }]
    : [{ label: '확인', kind: 'primary', value: 'ok' }];
  // the best of its new cards, or a 스타 or 레전드, comes out first, before his card (walkout.js); then the whole pack
  const best = isFast(app) ? null : packPick(pack, (id) => app.db.byId[id]);
  let came = null; // whose entrance it was: his card lies open already
  const open = () => revealDialog(app, {
    title: item ? item.name : '카드 팩',
    en: 'CARD PACK',
    items: pack.map((p) => {
      const copies = Math.max(p.isNew ? 1 : 2, Math.floor(num(p.copies, p.isNew ? 1 : copiesOf(app, p.id))));
      // a card that came with stars says so first (logic.addPackCard)
      const base = p.isNew ? '새 카드' : `한 장 더 · ×${fmt(copies)}`;
      return { id: p.id, isNew: !!p.isNew, copies, note: p.stars ? `★${p.stars} 강화 카드 · ${base}` : base };
    }),
    summary,
    tickets: res.tickets,
    better: res.gain,
    actions,
    open: came,
  });
  if (!best) return open();
  return playWalkout(app, best.card, { ...best, pace: PACK_PACE }).then((how) => { if (how) came = best.card.id; return open(); }, open);
}

/**
 * What a 승리 팩 of the lobby's 보관함 held (res = league.openWinPack, and gain: what it did to the team, team-gain.js): the cards are in the 도감 already.
 */
function winPackModal(app, res) {
  const cards = res.pack.map((p) => {
    const c = app.db.byId[p.id];
    if (!c) return '';
    return `<li class="lob-pk-card"><span aria-hidden="true">${ui.cardHTML(c, { size: 'sm' })}</span><b>${esc(c.name)}</b>${p.stars ? `<em class="pk-stars">★${esc(p.stars)} 강화 카드</em>` : ''}<small class="${p.isNew ? 'is-new' : ''}">${p.isNew ? '새 카드' : `한 장 더 · ×${esc(fmt(p.copies))}`}</small></li>`;
  }).join('');
  const fresh = res.pack.filter((p) => p.isNew).length;
  // the best of its new cards, or a 스타 or 레전드, comes out first, before his card (walkout.js); then the whole pack
  const best = isFast(app) ? null : packPick(res.pack, (id) => app.db.byId[id]);
  const show = () => app.dialog({
    title: res.name,
    en: 'WIN PACK',
    body: `<ul class="lob-pk">${cards}</ul>${res.gain ? gainHTML(res.gain) : `<p class="dlg-text">${fresh ? `새 카드 ${esc(fresh)}장을 포함해 ` : ''}카드 ${esc(res.pack.length)}장이 도감에 들어갔어요.</p>`}${res.tickets ? `<p class="dlg-text tk-row is-mid">${gotTicketsHTML(res.tickets, 132)}</p>` : ''}`,
    actions: [{ label: '확인', kind: 'primary', value: 'ok' }],
  });
  if (!best) return show();
  return playWalkout(app, best.card, { ...best, pace: PACK_PACE }).then(show, show);
}

function codesModal(app) {
  const node = document.createElement('div');
  node.className = 'mt-dlg mt-codes';
  const usedHTML = () => {
    const used = Array.isArray(app.save.codes) ? app.save.codes : [];
    return used.length
      ? `<p class="mt-codes-used"><span class="mt-dim">사용한 코드</span> ${used.map((c) => `<span class="chip mt-chip">${esc(c)}</span>`).join(' ')}</p>`
      : '';
  };
  node.innerHTML = `
    <p class="mt-codes-hint">처음이라면 <b class="mt-green">LABCUP</b>을 입력해 보세요</p>
    <div class="mt-codes-row">
      <label class="mt-sr" for="code-input">쿠폰 코드</label>
      <input id="code-input" class="mt-input mt-code-in" type="text" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="24" placeholder="코드 입력" enterkeyhint="done" autofocus>
      <button type="button" id="code-go" class="btn btn-primary">입력</button>
    </div>
    <p class="mt-codes-msg" id="mt-code-msg" role="status" aria-live="polite"></p>
    <div class="mt-codes-usedwrap">${usedHTML()}</div>`;
  const input = node.querySelector('#code-input');
  const msg = node.querySelector('#mt-code-msg');
  const submit = () => {
    const raw = input.value;
    if (!raw.trim()) {
      msg.className = 'mt-codes-msg is-bad';
      msg.textContent = '코드를 입력해 주세요';
      input.focus();
      return;
    }
    const r = logic.redeemCode(app.save, raw) || { ok: false, msg: '없는 코드예요' };
    msg.className = `mt-codes-msg ${r.ok ? 'is-good' : 'is-bad'}`;
    msg.textContent = r.msg || (r.ok ? '코드를 사용했어요' : '없는 코드예요');
    if (r.ok) {
      sfx(app, 'coin');
      app.commit();
      app.toast(r.msg || '코드를 사용했어요', { kind: 'good', icon: 'code' });
      input.value = '';
      node.querySelector('.mt-codes-usedwrap').innerHTML = usedHTML();
    } else {
      sfx(app, 'error');
      input.select();
    }
  };
  node.onclick = (e) => {
    if (e.target.closest('#code-go')) submit();
  };
  node.onkeydown = (e) => {
    if (e.key === 'Enter' && e.target === input) {
      e.preventDefault();
      submit();
    }
  };
  whenAttached(node, () => {
    try { input.focus({ preventScroll: true }); } catch (err) { /* ignore */ }
  });
  return app.dialog({ title: '쿠폰 코드', en: 'CODE', body: node, actions: [{ label: '닫기', kind: 'ghost', value: 'close' }] });
}

/** "강화 카드: ★1 3% · ..." under a pack's odds (pillar P3: no hidden odds); '' where packs give none. */
/** The 티켓 that come on top of the cards, with their chances (tickets.js). */
function packTicketsLine(grade) {
  const own = ticketChances(TK.T.shop), won = ticketChances(TK.T.pack[grade]);
  return own ? `<p class="mt-odds-desc mt-pkstars" id="mt-pktickets"><b>상점 팩</b> · ${own}<br><b>승리 팩, 토너먼트 팩</b> · ${won}</p>` : '';
}

function packStarsLine() {
  const odds = Array.isArray(logic.PACK_STAR_ODDS) ? logic.PACK_STAR_ODDS : [];
  if (!odds.length) return '';
  const pct = (p) => `${Math.round(p * 10000) / 100}%`;
  return `<p class="mt-odds-desc mt-pkstars" id="mt-pkstars"><b>강화 카드</b> · 카드 한 장마다 ${odds.map((p, i) => `★${i + 1} ${pct(p)}`).join(' · ')}</p>`;
}

const ODDS_MODES = [
  { id: 'base', name: '기본' },
  { id: 'charm', name: '행운 부적' },
  { id: 'mom', name: 'MOM 티켓' },
];

function oddsDesc(app, mode) {
  const sq = app.db.squads;
  if (mode === 'charm') return '행운 부적: 강한 스쿼드 확률 상승 · 드래프트마다 1개 사용';
  if (mode === 'mom') return `MOM 티켓: MOM이 나온 경기 스쿼드 ${sq.filter((s) => s.mom).length}개 중 하나 · 카드 4장 중 1장은 그 경기 MOM 카드 100%`;
  return `기본 스핀: ${sq.length}개 스쿼드(연구실 × 에디션) 동일 확률`;
}

function oddsModal(app, mode = 'base') {
  let cur = ODDS_MODES.some((m) => m.id === mode) ? mode : 'base';
  const node = document.createElement('div');
  node.className = 'mt-dlg mt-odds';
  const segHTML = ODDS_MODES.map((m) => `<label class="mt-seg-opt"><input type="radio" name="odds-mode" id="odds-${m.id}" value="${m.id}"${m.id === cur ? ' checked' : ''}><span>${esc(m.name)}</span></label>`).join('');
  node.innerHTML = `
    <div class="seg mt-seg" role="radiogroup" aria-label="스핀 종류">${segHTML}</div>
    <p class="mt-odds-desc" id="mt-odds-desc"></p>
    <ul class="mt-odds-bars" id="mt-odds-bars" aria-live="polite"></ul>
    <div class="mt-odds-lg" id="mt-odds-lg" hidden></div>
    ${TK.ON ? `<p class="mt-odds-desc" id="mt-odds-tk">${ticketChances(TK.T.find)} · 드래프트를 끝낼\u00a0때</p>` : ''}
    <button type="button" class="btn btn-ghost btn-block mt-odds-packs" data-act="pack-odds">${ico('pack', 20)}<span>카드 팩 확률 보기</span></button>`;
  const draw = () => {
    let rows = [];
    let luck = 1;
    try { luck = typeof logic.draftLuck === 'function' ? num(logic.draftLuck(app.save)) || 1 : 1; } catch (err) { luck = 1; }
    // MOM 티켓: the grade of the MOM card the ticket always gives; the other three cards are shown under it
    const momMode = cur === 'mom';
    let restRows = [];
    try {
      // with the player's 리그 보너스 (logic.draftLuck), so the table is what this player's spins really give
      rows = logic.oddsTable(momMode ? 'momCard' : cur, luck) || [];
      if (momMode) restRows = logic.oddsTable('momRest', luck) || [];
    } catch (err) {
      console.error(err);
    }
    const sum = rows.reduce((s, r) => s + num(r.p), 0);
    const scale = sum > 1.5 ? 1 : 100; // accept p as a fraction or as a percentage
    const byTier = Object.fromEntries(rows.map((r) => [r.tier, Number.isFinite(r.pct) ? r.pct : num(r.p) * scale]));
    node.querySelector('#mt-odds-desc').textContent = oddsDesc(app, cur) + (luck > 1 ? ` · 내 리그 보너스: 에이스 이상 ×${luck}` : '');
    const rowOf = (t, v) => `<li class="mt-odds-row${v <= 0 ? ' is-zero' : ''}">
        <span class="mt-odds-t">${ui.tierBadgeHTML(t.id)}<span class="mt-odds-r">${t.min}–${t.max}</span></span>
        <span class="mt-odds-bar" aria-hidden="true"><i style="width:${clamp(v, 0, 100)}%"></i></span>
        <b class="mt-odds-p">${v.toFixed(1)}%</b>
      </li>`;
    const sure = momMode ? `<li class="mt-odds-row is-sure" id="mt-odds-mom">
        <span class="mt-odds-t"><b class="mt-odds-mom">MOM 카드</b><span class="mt-odds-r">4장 중 1장</span></span>
        <span class="mt-odds-bar" aria-hidden="true"><i style="width:100%"></i></span>
        <b class="mt-odds-p">100%</b>
      </li>
      <li class="mt-odds-sub">MOM 카드의 등급</li>` : '';
    const restPct = Object.fromEntries(restRows.map((r) => [r.tier, Number.isFinite(r.pct) ? r.pct : num(r.p) * 100]));
    const rest = momMode ? `<li class="mt-odds-sub" id="mt-odds-rest">나머지 3장의 등급</li>${TIERS.slice().reverse().map((t) => rowOf(t, restPct[t.id] || 0)).join('')}` : '';
    node.querySelector('#mt-odds-bars').innerHTML = sure + TIERS.slice().reverse().map((t) => {
      const v = byTier[t.id] || 0;
      return `<li class="mt-odds-row${v <= 0 ? ' is-zero' : ''}">
        <span class="mt-odds-t">${ui.tierBadgeHTML(t.id)}<span class="mt-odds-r">${t.min}–${t.max}</span></span>
        <span class="mt-odds-bar" aria-hidden="true"><i style="width:${clamp(v, 0, 100)}%"></i></span>
        <b class="mt-odds-p">${v.toFixed(1)}%</b>
      </li>`;
    }).join('') + rest;
    // every league's 리그 보너스 beside the table, mine marked (the user's "티어 따라 확률 좋아지는데 옆에 티어 각각
    // 표시하게", 2026-12-21): the factor on 에이스 or better, and what it makes of this table
    const lg = node.querySelector('#mt-odds-lg');
    if (lg) {
      let list = [];
      try {
        const table = Array.isArray(logic.DRAFT_LUCK) ? logic.DRAFT_LUCK : [];
        let myLv = 0;
        try { myLv = num(league.leagueInfo(app.save).lv); } catch (err) { myLv = 0; }
        if (!momMode && table.length > 1) {
          list = LEAGUE_LIST.map((d) => {
            const k = num(table[d.lv]) || 1;
            const rs = logic.oddsTable(cur, k) || [];
            const high = rs.filter((r) => r.tier === 'ace' || r.tier === 'star' || r.tier === 'leg').reduce((a, r) => a + (Number.isFinite(r.pct) ? r.pct : num(r.p) * 100), 0);
            return { name: d.name, k, high, me: d.lv === myLv };
          });
        }
      } catch (err) { console.error(err); list = []; }
      lg.hidden = !list.length;
      lg.innerHTML = list.length ? `<p class="mt-odds-lg-h"><b>리그 보너스</b><span>에이스 이상이 나올 확률</span></p>
        <ul class="mt-odds-lgs">${list.map((x) => `<li class="${x.me ? 'is-me' : ''}"><b>${esc(x.name)}</b><span>×${esc(x.k)}</span><em>${x.high.toFixed(1)}%</em>${x.me ? '<i>내 리그</i>' : ''}</li>`).join('')}</ul>` : '';
    }
  };
  draw();
  node.onchange = (e) => {
    if (e.target.name === 'odds-mode' && e.target.checked) {
      cur = e.target.value;
      sfx(app, 'click');
      draw();
    }
  };
  node.onclick = (e) => {
    if (!e.target.closest('[data-act="pack-odds"]')) return;
    sfx(app, 'click');
    packOddsModal(app, 1);
  };
  return app.dialog({ title: '확률표', en: 'ODDS', body: node, actions: [{ label: '닫기', kind: 'ghost', value: 'close' }] });
}

/** "12.3%", "<0.1%" for a tiny non-zero chance (p in 0..1, one decimal like oddsTable). */
function oddsPct(p) {
  const v = num(p) * 100;
  if (!(v > 0)) return '0%';
  if (v < 0.05) return '<0.1%';
  return `${v.toFixed(1)}%`;
}

/**
 * 카드 팩 확률 (pillar P3: no hidden odds): for one of the 5 graded packs (segmented 루키 … 레전드),
 * the grade odds of the guaranteed card ("확정 1장") and of each of the other two ("나머지 2장"),
 * from logic.packOdds. Grades that never come out of that pack are left out.
 */
function packOddsModal(app, grade = 1) {
  const packs = (Array.isArray(logic.SHOP_ITEMS) ? logic.SHOP_ITEMS : []).filter((it) => it.pack);
  let cur = clamp(Math.round(num(grade, 1)) || 1, 1, Math.max(1, packs.length));
  const node = document.createElement('div');
  node.className = 'mt-dlg mt-odds mt-pkodds';
  const short = (it) => String(it.name || '').replace(/\s*팩$/, '');
  const segHTML = packs.map((it) => `<label class="mt-seg-opt"><input type="radio" name="pack-odds" id="pack-odds-${esc(it.pack)}" value="${esc(it.pack)}"${it.pack === cur ? ' checked' : ''}><span>${esc(short(it))}</span></label>`).join('');
  node.innerHTML = `
    <div class="seg mt-seg mt-pkodds-seg" role="radiogroup" aria-label="카드 팩">${segHTML}</div>
    <div class="mt-pkodds-body" id="mt-pkodds-body" aria-live="polite"></div>
    <p class="mt-note">한 팩에 같은 카드는 한 장만 · 뽑은 카드는 모두 도감에, 있는 카드는 사본으로 추가</p>
    <p class="mt-note">${esc(FUN_LINE)}</p>`;
  const draw = () => {
    const it = packs.find((x) => x.pack === cur) || packs[0];
    let odds = null;
    try {
      odds = typeof logic.packOdds === 'function' ? logic.packOdds(cur) : null;
    } catch (err) {
      console.error(err);
    }
    const body = node.querySelector('#mt-pkodds-body');
    if (!body) return;
    if (!it || !odds || !Array.isArray(odds.guaranteed) || !Array.isArray(odds.others)) {
      body.innerHTML = '<p class="mt-empty-d">확률을 불러오지 못했어요.</p>';
      return;
    }
    const byTier = (rows) => Object.fromEntries(rows.map((r) => [r.tier, num(r.p)]));
    const g = byTier(odds.guaranteed);
    const o = byTier(odds.others);
    const rows = TIERS.slice().reverse().filter((t) => (g[t.id] || 0) > 0 || (o[t.id] || 0) > 0);
    const cell = (p) => (p > 0
      ? `<b class="mt-pkodds-p">${esc(oddsPct(p))}</b>`
      : '<b class="mt-pkodds-p is-zero" aria-hidden="true">–</b><span class="mt-sr">0%</span>');
    body.innerHTML = `
      <p class="mt-odds-desc mt-pkodds-desc"><b>${esc(it.name)}</b> · ${coin(it.price)}<br>${esc(it.desc)}</p>
      ${packStarsLine()}${packTicketsLine(cur)}
      <table class="mt-pkodds-t">
        <caption class="mt-sr">${esc(it.name)} 등급별 확률</caption>
        <thead><tr><th scope="col">등급</th><th scope="col">확정 1장</th><th scope="col">나머지 2장</th></tr></thead>
        <tbody>${rows.map((t) => `<tr>
          <th scope="row"><span class="mt-odds-t">${ui.tierBadgeHTML(t.id)}<span class="mt-odds-r">${t.min}–${t.max}</span></span></th>
          <td>${cell(g[t.id] || 0)}</td>
          <td>${cell(o[t.id] || 0)}</td>
        </tr>`).join('')}</tbody>
      </table>
      <p class="mt-odds-foot">확정 1장은 팩 이름의 등급 이상으로 나오는 카드, 나머지 2장은 다른 두 장 각각이 그 등급일 확률이에요.</p>`;
  };
  draw();
  node.onchange = (e) => {
    if (e.target.name === 'pack-odds' && e.target.checked) {
      cur = Number(e.target.value) || 1;
      sfx(app, 'click');
      draw();
    }
  };
  return app.dialog({ title: '카드 팩 확률', en: 'PACK ODDS', body: node, actions: [{ label: '닫기', kind: 'ghost', value: 'close' }] });
}

export const shopView = { id: 'shop', render: shopRender };

Object.assign(modals, {
  codes(app) {
    return codesModal(app);
  },
  /** An opened 승리 팩 (lobby.js openSlot). */
  pack(app, res) {
    return winPackModal(app, res);
  },
  odds(app, mode = 'base') {
    return oddsModal(app, mode);
  },
  /** 카드 팩 확률 for grade 1..5 (루키 팩 … 레전드 팩). */
  packOdds(app, grade = 1) {
    return packOddsModal(app, grade);
  },
});
