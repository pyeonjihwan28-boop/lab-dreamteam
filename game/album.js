// album.js - 도감 (the card collection) and the card detail with 강화, 카드 선택권 and 거래소에 팔기 (SPEC 3.12, 3.12b, 3.12c).
// Was part of meta.js until 2026-12-23; meta.js keeps what several of these screens share.
//
// Every card drawn is kept, and the same card again is one more copy. 선수 강화 spends copies and coins for a chance at one
// more star (logic.enhance); 카드 선택권 gives one copy of any card; 거래소에 팔기 shows what the 거래소 would take
// (logic.tradeSellInfo) and opens it with that item: app.go('trade', { sell: { card, enh } }).

import { POS_NAME, TIERS, LAB, LABS, MATCHES, SCORERS, standings } from './data.js';
import { stylesOfCard, styleLogoSVG } from './playstyle.js';
import * as logic from './logic.js';
import * as art from './art.js';
import * as ui from './components.js';
import { esc, fmt, ico, LAB_ORDER, edRank, idxOf, pct, clamp, num, isFast, sfx, pressHeld, clearNew, tierById, copiesOf, enhOf, totalCopies, labelCopies, withCopies, whole, isObj, ownLineHTML, headHTML, mount, bind, brush, pickReady, pickCount, modals } from './meta.js';

const PER_PAGE = 48;

const alb = { lab: '', edition: '', pos: '', tier: '', q: '', owned: false, enh: false, sort: 'ovr', page: 0 };

const SORTS = [
  { id: 'ovr', name: 'OVR 높은 순' },
  { id: 'lab', name: '연구실 순' },
  { id: 'edition', name: '에디션 순' },
];

function albumList(app) {
  const db = app.db;
  const save = app.save;
  const q = alb.q.trim().replace(/\s+/g, '');
  const list = db.cards.filter((c) => (!alb.lab || c.lab === alb.lab)
    && (!alb.edition || c.edition === alb.edition)
    && (!alb.pos || c.pos === alb.pos)
    && (!alb.tier || c.tier === alb.tier)
    && (!alb.owned || logic.has(save, c.id))
    && (!alb.enh || !!enhOf(app, c.id))
    && (!q || c.name.includes(q)));
  const byLab = (a, b) => LAB_ORDER[a.lab] - LAB_ORDER[b.lab];
  const byEd = (a, b) => edRank(a.edition) - edRank(b.edition);
  const byIdx = (a, b) => idxOf(a) - idxOf(b);
  // "OVR 높은 순" follows the OVR each card shows: a card with 강화 stars shows (and sorts by) its
  // enhanced OVR; the 등급 filter keeps the base grade
  const shown = new Map(list.map((c) => {
    const e = logic.has(save, c.id) ? enhOf(app, c.id) : null;
    return [c.id, e ? e.ovr : c.ovr];
  }));
  const cmp = {
    ovr: (a, b) => (shown.get(b.id) - shown.get(a.id)) || byLab(a, b) || byEd(a, b) || byIdx(a, b),
    lab: (a, b) => byLab(a, b) || byEd(a, b) || byIdx(a, b),
    edition: (a, b) => byEd(a, b) || byLab(a, b) || byIdx(a, b),
  }[alb.sort] || ((a, b) => b.ovr - a.ovr);
  return list.sort(cmp);
}

function filtersActive() {
  return !!(alb.lab || alb.edition || alb.pos || alb.tier || alb.q.trim() || alb.owned || alb.enh);
}

function albumBandHTML(app) {
  const db = app.db;
  const save = app.save;
  const n = logic.ownedCount(save);
  const total = db.total;
  const p = pct(n, total);
  const all = Math.max(n, totalCopies(app));
  const extra = all - n;
  const moms = db.cards.filter((c) => c.mom);
  const momOwned = moms.filter((c) => logic.has(save, c.id)).length;
  const legs = db.cards.filter((c) => c.tier === 'leg');
  const legOwned = legs.filter((c) => logic.has(save, c.id)).length;
  const fresh = Array.isArray(save.newIds) ? save.newIds.length : 0;
  const starred = db.cards.filter((c) => enhOf(app, c.id)).length; // cards with 강화 stars
  const labs = LABS.map((l) => {
    const squads = db.squads.filter((s) => s.lab === l.code);
    const tot = squads.reduce((s, q) => s + q.cardIds.length, 0);
    const got = squads.reduce((s, q) => s + num(logic.squadOwnedCount(save, q.id)), 0);
    return `<li class="mt-alb-lab">
      <span class="mt-alb-em">${art.emblemSVG(l.code, { size: 30 })}</span>
      <span class="mt-alb-ln">${esc(l.short)}</span>
      <b class="mt-alb-lc">${got}<small>/${tot}</small></b>
      <span class="mt-meter mt-meter-ink" aria-hidden="true"><i style="width:${pct(got, tot)}%"></i></span>
    </li>`;
  }).join('');
  // 수집 n/84 = distinct cards; 카드 총 m장 = every copy (the same card drawn again is one more copy)
  return `${brush()}
    <div class="mt-alb-main">
      <p class="mt-kicker">/// MY COLLECTION</p>
      <p class="mt-fig"><span class="mt-alb-k">수집</span><b class="mt-big">${n}</b><span class="mt-of">/ ${total}</span><span class="mt-pct">${p}%</span></p>
      <span class="mt-meter mt-meter-ink mt-meter-lg" role="progressbar" aria-label="도감 수집" aria-valuemin="0" aria-valuemax="${total}" aria-valuenow="${n}"><i style="width:${p}%"></i></span>
      <p class="mt-alb-total"><span>카드 총 <b>${fmt(all)}</b>장</span>${extra ? `<small>같은 카드 사본 ${fmt(extra)}장 포함</small>` : ''}</p>
      <p class="mt-slant"><span>MOM ${momOwned}/${moms.length}</span><i>/</i><span>레전드 ${legOwned}/${legs.length}</span>${starred ? `<i>/</i><span>강화 ${starred}</span><i>/</i><span>별 ${fmt(logic.totalStars(save))}/${fmt(total * logic.ENH_MAX)}</span>` : ''}${fresh ? `<i>/</i><span>NEW ${fresh}</span>` : ''}</p>
    </div>
    <ul class="mt-alb-labs" aria-label="연구실별 수집">${labs}</ul>`;
}

function selectHTML(id, label, all, options, cur) {
  const opts = options.map(([v, t]) => `<option value="${esc(v)}"${v === cur ? ' selected' : ''}>${esc(t)}</option>`).join('');
  return `<label class="mt-sel mt-f-${id.slice(4)}" for="${id}"><span class="mt-sr">${esc(label)}</span>
    <select id="${id}" aria-label="${esc(label)}"><option value="">${esc(all)}</option>${opts}</select></label>`;
}

function albumFiltersHTML(app) {
  const db = app.db;
  const editions = [...new Set(db.squads.map((s) => s.edition))].sort((a, b) => edRank(a) - edRank(b));
  const edLabel = (ed) => (db.squads.find((s) => s.edition === ed) || {}).label || ed;
  const sortOpts = SORTS.map((s) => `<option value="${s.id}"${s.id === alb.sort ? ' selected' : ''}>${esc(s.name)}</option>`).join('');
  return `<div class="mt-filters" role="search" aria-label="도감 필터">
    <label class="mt-q" for="alb-q"><span class="mt-sr">이름 검색</span>
      <input id="alb-q" class="mt-input" type="search" placeholder="이름 검색" autocomplete="off" spellcheck="false" enterkeyhint="search" value="${esc(alb.q)}"></label>
    ${selectHTML('alb-lab', '연구실', '연구실 전체', LABS.map((l) => [l.code, l.short]), alb.lab)}
    ${selectHTML('alb-edition', '에디션', '에디션 전체', editions.map((e) => [e, edLabel(e)]), alb.edition)}
    ${selectHTML('alb-pos', '포지션', '포지션 전체', ['FW', 'MF', 'DF', 'GK'].map((p) => [p, `${p} ${POS_NAME[p]}`]), alb.pos)}
    ${selectHTML('alb-tier', '등급', '등급 전체', TIERS.slice().reverse().map((t) => [t.id, `${t.name} ${t.min}+`]), alb.tier)}
    <label class="mt-sel mt-sort" for="alb-sort"><span class="mt-sr">정렬</span>
      <select id="alb-sort" aria-label="정렬">${sortOpts}</select></label>
    <div class="mt-fctl">
      <label class="switch mt-owned"><input type="checkbox" id="alb-owned"${alb.owned ? ' checked' : ''}><span>보유만</span></label>
      <label class="switch mt-owned mt-enh-only"><input type="checkbox" id="alb-enh"${alb.enh ? ' checked' : ''}><span>강화만</span></label>
      <button type="button" class="btn btn-ghost btn-sm mt-reset" data-act="alb-reset"${filtersActive() ? '' : ' disabled'}>초기화</button>
    </div>
  </div>`;
}

function albumDraw(el, app) {
  const save = app.save;
  const list = albumList(app);
  const pages = Math.max(1, Math.ceil(list.length / PER_PAGE));
  alb.page = clamp(alb.page, 0, pages - 1);
  const slice = list.slice(alb.page * PER_PAGE, (alb.page + 1) * PER_PAGE);
  const fresh = new Set(Array.isArray(save.newIds) ? save.newIds : []);
  const ownedHere = list.filter((c) => logic.has(save, c.id)).length;

  const count = el.querySelector('#mt-alb-count');
  if (count) {
    count.innerHTML = filtersActive()
      ? `<b class="num">${list.length}</b>장 찾음 <span class="mt-dim">· 보유 ${ownedHere}</span>`
      : `전체 <b class="num">${list.length}</b>장 <span class="mt-dim">· 보유 ${ownedHere}</span>`;
  }
  const page = el.querySelector('#mt-alb-page');
  if (page) page.textContent = `${alb.page + 1} / ${pages}`;
  const prev = el.querySelector('#alb-prev');
  const next = el.querySelector('#alb-next');
  if (prev) prev.disabled = alb.page <= 0;
  if (next) next.disabled = alb.page >= pages - 1;
  const reset = el.querySelector('[data-act="alb-reset"]');
  if (reset) reset.disabled = !filtersActive();

  const grid = el.querySelector('#mt-alb-grid');
  if (grid) {
    if (!slice.length) {
      grid.innerHTML = `<div class="mt-empty mt-empty-sm">
        <p class="mt-empty-t">조건에 맞는 카드가 없어요</p>
        <p class="mt-empty-d">필터를 바꾸거나 초기화해 보세요.</p>
        <button type="button" class="btn btn-primary" data-act="alb-reset">필터 초기화</button>
      </div>`;
    } else {
      // Every card says how many the 도감 holds right under it ("보유 N장" / "미보유"); the grid wears
      // no "×N" corner sticker (the card detail and the pack reveal still do).
      grid.innerHTML = slice.map((c) => {
        const owned = logic.has(save, c.id);
        const n = owned ? Math.max(1, copiesOf(app, c.id)) : 0;
        const isNew = owned && fresh.has(c.id);
        // a card with 강화 stars shows them and its enhanced OVR (선수 강화, 2026-12-18)
        const card = ui.cardHTML(c, {
          size: 'sm', owned, button: true, state: isNew ? 'new' : '', badge: isNew ? 'NEW' : '', enh: owned ? enhOf(app, c.id) : null,
        });
        const lv = owned ? Math.max(0, Math.floor(num(logic.enhLevel(save, c.id)))) : 0;
        return `<div class="mt-alb-cell">${owned ? labelCopies(card, n) : card}${ownLineHTML(n, lv)}</div>`;
      }).join('');
    }
  }
  const foot = el.querySelector('#mt-alb-foot');
  if (foot) {
    foot.innerHTML = pages > 1 ? `<div class="mt-pager mt-pager-foot">
      <button type="button" class="btn btn-ghost" data-act="page-prev"${alb.page <= 0 ? ' disabled' : ''}>${ico('chev-left', 20)}<span>이전</span></button>
      <span class="mt-pg-num">${alb.page + 1} / ${pages}</span>
      <button type="button" class="btn btn-ghost" data-act="page-next"${alb.page >= pages - 1 ? ' disabled' : ''}><span>다음</span>${ico('chev-right', 20)}</button>
    </div>` : '';
  }
}

function albumRender(root, params, app) {
  const el = mount(root, 'mt-album', `
    ${headHTML('도감', 'COLLECTION')}
    <section class="mt-band on-green mt-alb-band" id="mt-alb-band" aria-label="도감 수집 현황">${albumBandHTML(app)}</section>
    ${albumFiltersHTML(app)}
    <div class="mt-alb-tools">
      <p class="mt-alb-count" id="mt-alb-count" aria-live="polite"></p>
      <div class="mt-pager" role="group" aria-label="페이지">
        <button type="button" class="btn btn-ghost btn-sm mt-pg" id="alb-prev" aria-label="이전 페이지">${ico('chev-left', 20)}</button>
        <span class="mt-pg-num" id="mt-alb-page">1 / 1</span>
        <button type="button" class="btn btn-ghost btn-sm mt-pg" id="alb-next" aria-label="다음 페이지">${ico('chev-right', 20)}</button>
      </div>
    </div>
    <div class="mt-alb-grid" id="mt-alb-grid"></div>
    <div id="mt-alb-foot"></div>`);

  const draw = () => albumDraw(el, app);
  const refreshBand = () => {
    const band = el.querySelector('#mt-alb-band');
    if (band) band.innerHTML = albumBandHTML(app);
  };
  const goPage = (d) => {
    alb.page += d;
    sfx(app, 'click');
    draw();
    const tools = el.querySelector('.mt-alb-tools');
    if (tools && tools.scrollIntoView) tools.scrollIntoView({ block: 'start', behavior: isFast(app) ? 'auto' : 'smooth' });
  };
  const resetFilters = () => {
    Object.assign(alb, { lab: '', edition: '', pos: '', tier: '', q: '', owned: false, enh: false, page: 0 });
    for (const id of ['alb-lab', 'alb-edition', 'alb-pos', 'alb-tier']) {
      const s = el.querySelector(`#${id}`);
      if (s) s.value = '';
    }
    const q = el.querySelector('#alb-q');
    if (q) q.value = '';
    const o = el.querySelector('#alb-owned');
    if (o) o.checked = false;
    const eo = el.querySelector('#alb-enh');
    if (eo) eo.checked = false;
    draw();
  };

  draw();
  bind(root, el, {
    app,
    click(e) {
      const t = e.target;
      if (t.closest('#alb-prev')) return goPage(-1);
      if (t.closest('#alb-next')) return goPage(1);
      const act = t.closest('[data-act]');
      if (act) {
        const a = act.dataset.act;
        if (a === 'page-prev') return goPage(-1);
        if (a === 'page-next') return goPage(1);
        if (a === 'alb-reset') return resetFilters();
      }
      const cardBtn = t.closest('#mt-alb-grid [data-id]');
      if (cardBtn) {
        sfx(app, 'click');
        const id = cardBtn.dataset.id;
        Promise.resolve(modals.card(app, id)).finally(() => {
          if (!el.isConnected) return;
          draw();
          refreshBand();
          const again = el.querySelector(`#mt-alb-grid [data-id="${CSS.escape(id)}"]`);
          if (again && document.activeElement === document.body) again.focus({ preventScroll: true });
        });
      }
      return undefined;
    },
    input(e) {
      if (e.target.id === 'alb-q') {
        alb.q = e.target.value;
        alb.page = 0;
        draw();
      }
    },
    change(e) {
      const t = e.target;
      const map = { 'alb-lab': 'lab', 'alb-edition': 'edition', 'alb-pos': 'pos', 'alb-tier': 'tier', 'alb-sort': 'sort' };
      if (map[t.id]) {
        alb[map[t.id]] = t.value || (t.id === 'alb-sort' ? 'ovr' : '');
        alb.page = 0;
        draw();
      } else if (t.id === 'alb-owned') {
        alb.owned = !!t.checked;
        alb.page = 0;
        draw();
      } else if (t.id === 'alb-enh') {
        alb.enh = !!t.checked;
        alb.page = 0;
        draw();
      }
    },
  });
}

export const albumView = {
  id: 'album',
  render: albumRender,
  leave(app) {
    // NEW badges last until the 도감 is left (SPEC 3.12).
    if (clearNew(app)) app.commit();
  },
};

/** The 플레이스타일 row of a card's detail: each style's name, its group and what it does in a hand-played match. Nothing for a player without. */
function styleRow(c) {
  const list = stylesOfCard(c);
  if (!list.length) return '';
  return factRow('플레이스타일', `<ul class="mt-styles">${list.map((st) => `<li>${styleLogoSVG(st.id, { title: false })}<span><b>${esc(st.name)}</b> <span class="mt-dim">${esc(st.groupName)} · ${esc(st.desc)}</span></span></li>`).join('')}</ul>`);
}

function factRow(k, v) {
  return `<div class="mt-fact"><dt>${esc(k)}</dt><dd>${v}</dd></div>`;
}

function personRecordHTML(app, person) {
  const parts = [];
  // Goals are known only for the poster's top-scorer list, so nobody is shown with "0골".
  if (person.goals > 0) parts.push(`대회 ${person.goals}골`);
  if (person.moms > 0) parts.push(`MOM ${person.moms}회`);
  const sc = SCORERS.find((s) => s.person === person.id);
  const row = standings().find((r) => r.code === person.lab);
  const team = row ? `소속팀 리그 ${row.rank}위 · ${row.played}경기 ${row.gf}득점` : '';
  return `${parts.length ? `<b class="mt-rec">${esc(parts.join(' · '))}</b>` : ''}${sc ? ` <span class="mt-tag">득점 ${esc(sc.rankText)}</span>` : ''}${team ? `<span class="mt-rec-team">${esc(team)}</span>` : ''}`;
}

function editionHTML(app, card) {
  const sq = app.db.squadById[card.squad];
  if (!sq || card.edition === 'B') return '<b>기본</b> <span class="mt-dim">대회 기록 전체 기준</span>';
  const m = MATCHES.find((x) => x.no === card.edition);
  const opp = sq.opp && LAB[sq.opp] ? LAB[sq.opp].short : '';
  return `<b>${esc(sq.label)}</b> <span class="mt-res mt-res-${esc(sq.result || '')}">${esc(sq.resultText)}</span>${opp ? ` <span class="mt-dim">vs ${esc(opp)}${m && m.date ? ` · ${esc(m.date)}` : ''}</span>` : ''}`;
}

function cardDetailHTML(app, id, o = {}) {
  const db = app.db;
  const save = app.save;
  const c = db.byId[id];
  if (!c) return '<p class="mt-empty-d">카드를 찾을 수 없어요.</p>';
  const owned = logic.has(save, c.id);
  const lab = LAB[c.lab];
  const tier = tierById(c.tier);
  const pos = `<b class="mt-pos">${esc(c.pos)}</b> ${esc(POS_NAME[c.pos] || '')}`;

  if (!owned) {
    return `<div class="mt-cd is-unowned">
      <div class="mt-cd-card">${ui.cardHTML(c, { size: 'lg', owned: false, cls: 'mt-cd-big' })}</div>
      <div class="mt-cd-hero">
        <p class="mt-kicker mt-green">/// NOT YET</p>
        <h3 class="mt-cd-name">아직 모으지 않은 카드</h3>
        <p class="mt-cd-pos"><b class="mt-pos">${esc(c.pos)}</b> ${esc(POS_NAME[c.pos] || '')}</p>
      </div>
      <div class="mt-cd-body">
        <dl class="mt-facts">
          ${factRow('연구실', ui.labChipHTML(c.lab))}
          ${factRow('에디션', editionHTML(app, c))}
          ${styleRow(c)}
        </dl>
        <p class="mt-cd-how">드래프트에서 ${esc(lab ? lab.short : '')} ${esc(c.label)} 스쿼드로 획득 · 상점의 카드 팩에서도 나옴</p>
        ${pickHTML(app, c)}
      </div>
    </div>`;
  }
  const copies = Math.max(1, copiesOf(app, c.id));
  // 선수 강화: the big card shows its star slots (empty ones too) and its 베스트 VII OVR
  const enh = enhOf(app, c.id, true) || { level: 0, ovr: c.ovr, base: c.ovr, always: true };
  const plus = Math.max(0, num(enh.ovr) - c.ovr);

  const person = db.personById[c.person];
  const eds = (person && Array.isArray(person.cardIds) ? person.cardIds : db.cards.filter((x) => x.person === c.person).map((x) => x.id))
    .map((cid) => db.byId[cid]).filter(Boolean);
  const ownedEds = eds.filter((x) => logic.has(save, x.id)).length;
  const edCards = eds.map((x) => {
    const has = logic.has(save, x.id);
    const cur = x.id === c.id;
    const inner = ui.cardHTML(x, {
      size: 'xs', owned: has, state: cur ? 'selected' : '', button: has && !cur, enh: has ? enhOf(app, x.id) : null,
    });
    return `<div class="mt-cd-ed${cur ? ' is-cur' : ''}">${has ? withCopies(inner, copiesOf(app, x.id)) : inner}</div>`;
  }).join('');
  const copyNote = copies >= 2 ? '같은 카드 사본 포함 · 강하면 베스트 VII에 자동 편성' : '강하면 베스트 VII에 자동 편성';
  // a card that just came in through 카드 선택권 wears NEW in its detail (o.fresh)
  const fresh = !!o.fresh;

  return `<div class="mt-cd${fresh ? ' is-fresh' : ''}">
    <div class="mt-cd-card">${withCopies(ui.cardHTML(c, { size: 'lg', cls: 'mt-cd-big', enh, state: fresh ? 'new' : '', badge: fresh ? 'NEW' : '' }), copies)}</div>
    <div class="mt-cd-hero">
      <div class="mt-cd-top">
        <h3 class="mt-cd-name">${esc(c.name)}</h3>
        ${c.mom ? '<span class="mom-box mt-mom">MOM</span>' : ''}
        ${fresh ? '<span class="mt-cd-new">새 카드 · 도감에 들어갔어요</span>' : ''}
      </div>
      <div class="mt-cd-ovr">
        <b class="mt-big mt-green">${num(enh.ovr, c.ovr)}</b>
        <span class="mt-cd-ovr-l"><span class="mt-ovr-t">OVR</span>${ui.tierBadgeHTML(c.tier)}${plus ? `<span class="mt-cd-plus">기본 ${c.ovr} · 강화 <b>+${plus}</b></span>` : ''}</span>
      </div>
    </div>
    <div class="mt-cd-body">
      <dl class="mt-facts">
        ${factRow('연구실', ui.labChipHTML(c.lab))}
        ${factRow('에디션', editionHTML(app, c))}
        ${factRow('포지션', pos)}
        ${styleRow(c)}
        ${factRow('등급', `<b>${esc(tier.name)}</b> <span class="mt-dim">OVR ${tier.min}–${tier.max}</span>`)}
        ${factRow('대회 기록', personRecordHTML(app, person || { id: c.person, lab: c.lab, goals: 0, moms: 0 }))}
        ${factRow('도감', `<b class="mt-cd-copies">${fmt(copies)}장</b> <span class="mt-dim">${esc(copyNote)}</span>`)}
      </dl>
      ${enhPanelHTML(app, c, o)}
      ${pickHTML(app, c)}
      ${sellPanelHTML(app, c)}
      <div class="mt-cd-eds">
        <p class="mt-mini-head"><span>이 선수의 에디션</span><b>${ownedEds}/${eds.length} 보유</b></p>
        <div class="mt-cd-ed-row">${edCards}</div>
      </div>
    </div>
  </div>`;
}

/**
 * 선수 강화 panel of the card detail (the user's requests of 2026-12-18): the stars now, OVR base ->
 * with the stars and the next star's OVR, the next attempt's cost (copies of this card + coins, with
 * what the player holds) and its success chance, "강화하기 ★n → ★n+1" (disabled with the reason when it
 * cannot be done), "최대 강화" at ENH_MAX, and what a failure costs. Numbers from logic.enhanceInfo.
 */
/**
 * 강화 재료 of the 선수 강화 panel: the five places and the cards in them (a press takes one out). A press on an
 * empty green place opens the window to put a card in (#enh-mat-win; the user's "초록색 누르면 넣는 창 뜨게",
 * 2026-12-21): it stays up while cards go in and closes when the places are full, at 닫기 or at a press beside it.
 */
function enhMatsHTML(app, c, mats, open) {
  const db = app.db;
  const max = num(logic.ENH_MAT_MAX, 5);
  const cap = num(logic.ENH_MAT_BONUS_MAX, 20);
  let nowOvr = c.ovr;
  try { nowOvr = num(logic.enhancedOvr(app.save, c.id), c.ovr); } catch (err) { nowOvr = c.ovr; }
  let filled = 0;
  try { filled = num(logic.enhMatBonus(app.save, c.id, mats)); } catch (err) { filled = 0; }
  const ptsOf = (m) => { try { return num(logic.enhMatPoints(nowOvr, m.ovr)); } catch (err) { return 0; } };
  let list = [];
  try { list = logic.enhMaterialList(app.save, c.id, mats) || []; } catch (err) { console.error(err); list = []; }
  const inHTML = Array.from({ length: max }, (_, i) => {
    const m = db.byId[mats[i]];
    if (!m) return '<li class="mt-mat-slot is-empty"><button type="button" data-act="mat-open" aria-label="강화 재료 넣기"><i aria-hidden="true">+</i></button></li>';
    return `<li class="mt-mat-slot"><button type="button" data-act="mat-out" data-i="${i}" aria-label="${esc(`${m.name} ${m.label} 빼기`)}"><b>${esc(m.name)}</b><span>OVR ${m.ovr} · <em>+${ptsOf(m)}%</em></span><i aria-hidden="true">×</i></button></li>`;
  }).join('');
  const full = mats.length >= max;
  let min = 0;
  try { min = num(logic.enhMatMinOvr(app.save, c.id)); } catch (err) { min = 0; }
  const listHTML = !list.length
    ? `<p class="mt-mat-none">${mats.length ? '더 넣을 카드 없음' : `OVR ${min} 이상인 남는 카드 없음`}</p>`
    : `<ul class="mt-mat-list is-cards">${list.map((x) => {
      const m = db.byId[x.id];
      if (!m) return '';
      // the card itself, not a line of words (the user's "이렇게 텍스트 말고 카드 사진 나오게", 2026-12-21); a span, as it stands in a button
      const pic = ui.cardHTML(m, { size: 'sm' }).replace(/^<div /, '<span ').replace(/<\/div>$/, '</span>');
      return `<li><button type="button" data-act="mat-in" data-id="${esc(m.id)}" aria-label="${esc(`${m.name} ${m.label} OVR ${m.ovr} 넣기, 게이지 ${num(x.points)}%, 남는 사본 ${fmt(x.left)}장`)}">${pic}<strong class="mt-mat-pts">+${num(x.points)}%</strong><em>남는 사본 ${fmt(x.left)}장</em></button></li>`;
    }).join('')}</ul>`;
  const pick = !open || full ? '' : `<div class="mt-mat-win" id="enh-mat-win" role="dialog" aria-modal="true" aria-label="강화 재료 넣기">
        <div class="mt-mat-win-box">
          <p class="mt-mat-win-head"><b>강화 재료 넣기</b><span>${mats.length} / ${max} · <b class="mt-mat-fill">+${filled}%</b> / ${cap}%</span><button type="button" class="btn btn-ghost btn-sm" data-act="mat-close" id="enh-mat-close">닫기</button></p>
          ${listHTML}
        </div>
      </div>`;
  return `<div class="mt-mat" id="enh-mat">
      <p class="mt-mat-head"><b>강화 재료</b><span>${mats.length} / ${max} · 게이지 <b class="mt-mat-fill">+${filled}%</b> / ${cap}%</span></p>
      <span class="mt-meter mt-mat-meter" role="img" aria-label="${esc(`재료 게이지 ${filled}%, 최대 ${cap}%`)}"><i style="width:${clamp(Math.round((filled / Math.max(1, cap)) * 100), 0, 100)}%"></i></span>
      <ul class="mt-mat-in">${inHTML}</ul>
      ${pick}
      <p class="mt-mat-note">OVR <b>${min}</b> 이상인 카드만 · 한 장이 (재료 OVR − 이 선수 OVR ${nowOvr}) + 5% · 성공해도 실패해도 사라짐</p>
    </div>`;
}

function enhPanelHTML(app, c, o = {}) {
  let info = null;
  try { info = logic.enhanceInfo(app.save, c.id); } catch (err) { console.error(err); }
  if (!info) return '';
  const tier = tierById(c.tier);
  const lv = Math.max(0, Math.floor(num(info.level)));
  const max = Math.max(1, Math.floor(num(info.max, 5)));
  const base = num(info.base, c.ovr);
  const now = num(info.ovr, base);
  const stars = ui.starsHTML(lv, { cls: 'mt-enh-stars', label: `강화 ${lv}단계 (최대 ${max}단계)` });
  const ovrLine = lv
    ? `<span>OVR <b>${base}</b></span><i aria-hidden="true">→</i><span class="mt-sr">에서</span><span><b class="mt-green">${now}</b> <em>+${now - base}</em></span>`
    : `<span>OVR <b>${base}</b></span>`;
  let body;
  if (!info.next) {
    body = `<p class="mt-enh-maxed">${ico('check', 18)}<span><b>최대 강화</b> · 별 ${max}개를 모두 채웠어요</span></p>`;
  } else {
    const cost = num(info.next.copies);
    const coins = num(info.next.coins);
    const haveC = num(info.have && info.have.copies);
    const haveK = num(info.have && info.have.coins);
    const base = Math.round(num(info.rate) * 100);
    // 강화 재료 (2026-12-21): up to five other cards, each +4 points; chosen in the panel under the cost
    const mats = (Array.isArray(o.mats) ? o.mats : []).filter((id) => app.db.byId[id]);
    let rate = base;
    try { rate = Math.round(logic.enhRateWith(lv, logic.enhMatBonus(app.save, c.id, mats)) * 100); } catch (err) { rate = base; }
    const matHTML = base >= 100 ? '' : enhMatsHTML(app, c, mats, !!o.matOpen);
    const lack = (bad) => (bad ? ' class="is-lack"' : '');
    body = `<p class="mt-enh-next">다음 <b>★${lv + 1}</b> · OVR <b>${num(info.nextOvr)}</b> <em>+${num(info.gain)}</em></p>
      <dl class="mt-enh-cost">
        <div class="mt-enh-row"><dt>비용</dt><dd><b>사본 ${fmt(cost)}장 + ${fmt(coins)} 코인</b>
          <span class="mt-enh-have">보유 <span${lack(haveC < cost + 1)}>사본 ${fmt(haveC)}장</span> · <span${lack(haveK < coins)}>${fmt(haveK)} 코인</span></span></dd></div>
        <div class="mt-enh-row"><dt>성공률</dt><dd><b class="mt-enh-rate">${rate}%</b>${rate > base ? `<small class="mt-enh-plus">재료 +${rate - base}%</small>` : ''}<span class="mt-meter mt-enh-meter" aria-hidden="true"><i style="width:${clamp(rate, 0, 100)}%"></i></span></dd></div>
      </dl>
      ${matHTML}
      <button type="button" class="btn btn-primary btn-block mt-enh-go" id="enh-go" data-act="enhance"${info.can ? '' : ' disabled aria-describedby="enh-why"'}>${ico('star', 20)}<span>강화하기 ★${lv} → ★${lv + 1}</span></button>
      ${info.can ? '' : `<p class="mt-enh-why" id="enh-why">${esc(info.reason)}</p>`}`;
  }
  return `<section class="mt-enh${info.next ? '' : ' is-max'}" aria-labelledby="mt-enh-h" tabindex="-1">
    <p class="mt-mini-head"><span id="mt-enh-h">선수 강화</span><b>ENHANCE</b></p>
    <div class="mt-enh-now">${stars}<span class="mt-enh-lv"><b>★${lv}</b> / ${max}</span></div>
    <p class="mt-enh-ovr">${ovrLine}</p>
    ${body}
  </section>`;
}

const sellReady = () => typeof logic.tradeSellInfo === 'function';

/** "카드 선택권으로 받기 (n장 보유)" while the player holds a 카드 선택권 (any card, owned or not). */
function pickHTML(app, c) {
  const n = pickCount(app);
  if (!(n > 0) || !pickReady()) return '';
  const owned = logic.has(app.save, c.id);
  return `<section class="mt-pick" aria-label="카드 선택권">
    <button type="button" class="btn btn-primary btn-block mt-pick-go" id="pick-go" data-act="use-pick">${ico('pick', 20)}<span>카드 선택권으로 받기 (${fmt(n)}장 보유)</span></button>
    <p class="mt-pick-note">선택권 1장으로 이 카드를 ${owned ? '한 장 더' : '바로'} 획득 · 레전드도 가능</p>
  </section>`;
}

/** logic.tradeSellInfo for a card in the 도감 (null when it is not in it or logic cannot say); never throws. */
function sellInfo(app, c) {
  if (!sellReady() || !c || !logic.has(app.save, c.id)) return null;
  try {
    const info = logic.tradeSellInfo(app.save, c.id);
    return isObj(info) && isObj(info.plain) ? info : null;
  } catch (err) {
    console.error(err);
    return null;
  }
}

/** The particle after "★n" (n read 영 일 이 삼 사 오 육 칠 팔 구: a final consonant for 0 1 3 6 7 8). */
const starJosa = (n, withFinal, without) => ([0, 1, 3, 6, 7, 8].includes(Math.abs(Math.trunc(n)) % 10) ? withFinal : without);

/**
 * One item of 거래소에 팔기: its name (`head`, ready HTML), what it is (`body`), a note, then its button
 * [data-act="sell-market"][data-enh] - disabled, with the bank's reason under it (aria-describedby), when
 * the item cannot be sold now.
 */
function sellItemHTML(it) {
  const id = `sell-${it.kind}`;
  const note = it.note ? `<p class="mt-sell-note" id="${id}-note">${esc(it.note)}</p>` : '';
  const desc = it.ok ? (it.note ? ` aria-describedby="${id}-note"` : '') : ` disabled aria-describedby="${id}-why"`;
  return `<div class="mt-sell-item is-${it.kind}${it.ok ? '' : ' is-no'}">
    <p class="mt-sell-k">${it.head}</p>
    ${it.body || ''}
    ${note}
    <button type="button" class="btn ${it.ok ? 'btn-primary' : 'btn-ghost'} btn-block mt-sell-go" id="${id}-go" data-act="sell-market" data-enh="${whole(it.enh)}"${desc}>${ico('coin', 20)}<span>${esc(it.label)}</span></button>
    ${it.ok ? '' : `<p class="mt-sell-why" id="${id}-why">${esc(it.reason || '지금은 팔 수 없어요')}</p>`}
  </div>`;
}

/**
 * 거래소에 팔기 section of an owned card's detail (the user's decision of 2026-12-19), from logic.tradeSellInfo:
 * the 강화 카드 when the card has stars (its star row and "+k" like the 도감 card, "1장 · OVR x", "팔면 ★n도 함께
 * 넘어가요", 강화 카드 팔기) and the 일반 사본 ("일반 사본 n장" / 일반 사본 팔기; "사본 n장" / 사본 팔기 at ★0),
 * then how the price works. '' for a card that is not in the 도감.
 */
function sellPanelHTML(app, c) {
  const info = sellInfo(app, c);
  if (!info) return '';
  const level = whole(info.level);
  const base = num(info.base, c.ovr);
  const ovr = num(info.ovr, base);
  const items = [];
  const st = level > 0 && isObj(info.starred) ? info.starred : null;
  if (st) {
    const plus = Math.max(0, ovr - base);
    items.push(sellItemHTML({
      kind: 'enh', enh: level, ok: !!st.ok, reason: st.reason, label: '강화 카드 팔기',
      head: '강화 카드',
      body: `<p class="mt-sell-what"><span class="mt-sell-st" role="img" aria-label="${esc(`강화 ${level}단계, OVR +${plus}`)}">${ui.starsHTML(level, { label: false })}${plus ? `<em>+${plus}</em>` : ''}</span><span class="mt-sell-n">1장 · OVR <b>${ovr}</b></span></p>`,
      note: `팔면 ★${level}도 함께 넘어가요`,
    }));
  }
  const pl = info.plain;
  const count = whole(pl.count);
  const ok = !!pl.ok && count > 0;
  items.push(sellItemHTML({
    kind: 'plain', enh: 0, ok, reason: pl.reason || '팔 수 있는 일반 사본이 없어요',
    label: level > 0 ? '일반 사본 팔기' : '사본 팔기',
    head: level > 0 ? `일반 사본 <b>${fmt(count)}장</b>` : `사본 <b>${fmt(whole(info.copies))}장</b>`,
    note: level > 0 && ok ? `별 없이 넘어가요 · 내 ★${level}${starJosa(level, '은', '는')} 그대로예요` : '',
  }));
  return `<section class="mt-sell" aria-labelledby="mt-sell-h" tabindex="-1">
    <p class="mt-mini-head"><span id="mt-sell-h">거래소에 팔기</span><b>SELL</b></p>
    <div class="mt-sell-items">${items.join('')}</div>
    <p class="mt-sell-line">요구 금액은 거래소에서 설정 · 팔리면 코인 입금</p>
  </section>`;
}

function openCardModal(app, cardId) {
  const db = app.db;
  let id = db.byId[cardId] ? cardId : null;
  let fresh = null; // a card that just came in new through 카드 선택권: its detail wears NEW
  let closeDlg = null; // the dialog's close(value) (app.dialog's onOpen)
  let sellTo = null; // 거래소에 팔기: the 거래소's params, used once the dialog has closed for it
  let mats = [];      // 강화 재료 chosen for the next attempt (card ids, one per copy)
  let matOpen = false; // the list to add from is open
  const node = document.createElement('div');
  node.className = 'mt-dlg mt-cd-wrap';
  const draw = () => {
    if (clearNew(app, id)) app.commit();
    node.innerHTML = id ? cardDetailHTML(app, id, { fresh: fresh === id, mats, matOpen }) : '<p class="mt-empty-d">카드를 찾을 수 없어요.</p>';
    // the title follows the card: an unowned card can come in through 카드 선택권 (then its 상점 가기
    // action has nothing left to do)
    const dlg = node.closest('dialog');
    const h = dlg ? dlg.querySelector('.dlg-head h2') : null;
    const has = !!id && logic.has(app.save, id);
    if (h && id) h.textContent = has ? '선수 카드' : '미보유 카드';
    const shop = has && dlg ? dlg.querySelector('#cd-shop') : null;
    if (shop) shop.hidden = true;
  };
  const focusIn = (...sels) => {
    for (const sel of sels) {
      const el = node.querySelector(sel);
      if (el) { try { el.focus({ preventScroll: false }); } catch (err) { /* ignore */ } return; }
    }
  };
  // 카드 선택권 (DEC-0014): a confirm that says what it costs and what comes in, then one copy of this
  // card; the header chips, the copies, the panels and (after the dialog) the 도감 grid update
  let pending = false;
  const gained = (c, res) => {
    app.commit();
    fresh = res.isNew ? c.id : null;
    draw();
    sfx(app, c.tier === 'leg' ? 'fanfare' : 'reveal');
    const copies = Math.max(1, whole(res.copies) || copiesOf(app, c.id));
    app.toast(`카드 선택권으로 ${c.name} ${c.label} 카드를 받았어요 · ${res.isNew ? '새 카드' : `도감 ${fmt(copies)}장`}`, { kind: 'good', icon: 'pick' });
  };
  const usePickNow = async () => {
    const c = id ? db.byId[id] : null;
    if (!c || pending || !pickReady()) return;
    const n = pickCount(app);
    if (!(n > 0)) {
      sfx(app, 'error');
      app.toast('카드 선택권이 없어요', { kind: 'bad' });
      draw();
      return;
    }
    pending = true;
    try {
      const had = logic.has(app.save, c.id) ? copiesOf(app, c.id) : 0;
      const ok = await app.confirm({
        title: '카드 선택권',
        text: `카드 선택권 1장으로 ${c.name} (${c.label} · ${tierById(c.tier).name} · OVR ${c.ovr}) 카드를 받을까요? ${had
          ? `도감에 한 장 더 쌓여요 (지금 ${fmt(had)}장).` : '도감에 새 카드로 들어가요.'} 남는 선택권 ${fmt(n - 1)}장.`,
        ok: '선택권 쓰기',
      });
      if (!ok || !node.isConnected) return;
      let res = null;
      try { res = logic.usePick(app.save, c.id); } catch (err) { console.error(err); }
      if (!res || !res.ok) {
        sfx(app, 'error');
        app.toast((res && res.reason) || '카드 선택권을 쓸 수 없어요', { kind: 'bad' });
        draw();
        return;
      }
      gained(c, res);
      focusIn('#pick-go', '.mt-cd-card');
    } finally {
      pending = false;
    }
  };
  // 거래소에 팔기 (the user's decision of 2026-12-19): the item as logic sees it right now (a stale detail never
  // sends a refused item), then the detail closes and the 거래소 opens with it - app.go('trade', { sell: { card,
  // enh } }) once the dialog is gone (enh = the stars that go with the card, 0 = a 일반 사본)
  const sellNow = (enh) => {
    const c = id ? db.byId[id] : null;
    if (!c || pending) return;
    const info = sellInfo(app, c);
    const level = info ? whole(info.level) : 0;
    const item = !info ? null : enh > 0 ? (enh === level ? info.starred : null) : info.plain;
    if (!isObj(item) || !item.ok || (!(enh > 0) && !(whole(item.count) > 0))) {
      sfx(app, 'error');
      app.toast((isObj(item) && item.reason) || '지금은 이 카드를 팔 수 없어요', { kind: 'bad' });
      draw();
      return;
    }
    sfx(app, 'click');
    sellTo = { sell: { card: c.id, enh: enh > 0 ? level : 0 } };
    if (typeof closeDlg === 'function') closeDlg('sell');
  };
  // 선수 강화: one attempt per click (a short lock stops an accidental double click from paying twice),
  // then the header coins and the copies count update at once; a new star pops in (sfx 'record'), a
  // failure shakes the stars (sfx 'miss'); both static under reduced motion (components.css)
  let busy = false;
  const enhanceNow = () => {
    const c = id ? db.byId[id] : null;
    if (!c || busy) return;
    busy = true;
    setTimeout(() => { busy = false; }, 450);
    let res = null;
    const used = mats.slice();
    mats = [];
    try { res = logic.enhance(app.save, c.id, Math.random, app.now(), used); } catch (err) { console.error(err); }
    if (!res || !res.ok) {
      sfx(app, 'error');
      app.toast((res && res.reason) || '강화할 수 없어요', { kind: 'bad' });
      draw();
      return;
    }
    app.commit();
    draw();
    const rows = node.querySelectorAll('.mt-cd-card .stars, .mt-enh .stars');
    if (res.success) {
      sfx(app, 'record');
      for (const row of rows) {
        const star = row.children[res.level - 1];
        if (star) star.classList.add('is-pop');
      }
      app.toast(`${c.name} ${c.label} ★${res.level} 강화 성공! · OVR ${res.before} → ${res.ovr}`, { kind: 'good', icon: 'star' });
    } else {
      sfx(app, 'miss');
      for (const row of rows) row.classList.add('is-shake');
      app.toast(`강화 실패 · 사본 ${fmt(res.spent.copies)}장과 ${fmt(res.spent.coins)} 코인${res.spent.mats ? `, 재료 ${fmt(res.spent.mats)}장` : ''}을 썼어요 (${res.level ? `★${res.level}` : '별 없음'} 유지)`, { kind: 'bad' });
    }
    const next = node.querySelector('#enh-go:not([disabled])') || node.querySelector('.mt-enh');
    if (next) { try { next.focus({ preventScroll: true }); } catch (err) { /* ignore */ } }
  };
  draw();
  // the window's first card (or its 닫기) takes the focus, without the page jumping
  const matFocus = () => {
    const el = node.querySelector('#enh-mat-win [data-act="mat-in"]') || node.querySelector('#enh-mat-close');
    if (el) { try { el.focus({ preventScroll: true }); } catch (err) { /* no focus, no harm */ } }
  };
  node.onclick = (e) => {
    if (pressHeld(app, e)) return; // 선택권 쓰기 pressed twice must not reach 강화하기 behind the question
    const go = e.target.closest('[data-act="enhance"]');
    if (go) {
      if (!go.disabled) enhanceNow();
      return;
    }
    const matIn = e.target.closest('[data-act="mat-in"]');
    if (matIn) {
      if (db.byId[matIn.dataset.id] && mats.length < num(logic.ENH_MAT_MAX, 5)) {
        mats.push(matIn.dataset.id);
        matOpen = mats.length < num(logic.ENH_MAT_MAX, 5); // the window stays up until the places are full
        sfx(app, 'place');
        draw();
        matFocus();
      }
      return;
    }
    // a green place: the window to put a card in
    if (e.target.closest('[data-act="mat-open"]')) { matOpen = true; sfx(app, 'click'); draw(); matFocus(); return; }
    // 닫기, or a press beside the window
    if (e.target.closest('[data-act="mat-close"]') || (e.target.id === 'enh-mat-win')) { matOpen = false; sfx(app, 'click'); draw(); return; }
    const matOut = e.target.closest('[data-act="mat-out"]');
    if (matOut) {
      const i = whole(matOut.dataset.i);
      if (i >= 0 && i < mats.length) { mats.splice(i, 1); sfx(app, 'click'); draw(); }
      return;
    }
    const pk = e.target.closest('[data-act="use-pick"]');
    if (pk) {
      if (!pk.disabled) { sfx(app, 'click'); usePickNow(); }
      return;
    }
    const sell = e.target.closest('[data-act="sell-market"]');
    if (sell) {
      if (!sell.disabled) sellNow(whole(sell.dataset.enh));
      return;
    }
    const b = e.target.closest('.mt-cd-ed button[data-id]');
    if (!b || !db.byId[b.dataset.id]) return;
    id = b.dataset.id;
    mats = [];
    matOpen = false;
    sfx(app, 'click');
    draw();
    const cur = node.querySelector('.mt-cd-card');
    if (cur && cur.scrollIntoView) cur.scrollIntoView({ block: 'nearest' });
  };
  const c = id ? db.byId[id] : null;
  const owned = c && logic.has(app.save, c.id);
  const actions = owned
    ? [{ label: '닫기', kind: 'primary', value: 'ok' }]
    : [{ label: '상점 가기', kind: 'ghost', value: 'shop', id: 'cd-shop' }, { label: '닫기', kind: 'primary', value: 'ok' }];
  const dlg = app.dialog({
    title: owned ? '선수 카드' : '미보유 카드', en: 'PLAYER CARD', body: node, wide: true, actions,
    onOpen: (d, close) => { closeDlg = close; },
  });
  if (!closeDlg && dlg && typeof dlg.close === 'function') closeDlg = dlg.close;
  return Promise.resolve(dlg).then((v) => {
    if (v === 'shop') app.go('shop');
    else if (v === 'sell' && sellTo) app.go('trade', sellTo); // the detail is closed: then the 거래소
    return v;
  });
}

Object.assign(modals, {
  card(app, cardId) {
    return openCardModal(app, cardId);
  },
});
