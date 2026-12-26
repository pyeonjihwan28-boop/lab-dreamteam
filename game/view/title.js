// view/title.js - the large word of a replay (the owner's "작은 다시보기 텍스트 대신 리플레이 글자 크게 있는 템플릿", 2026-12-25): the blade of the cut stands over the stage for a moment and carries
// the word, then it leaves and the replay is seen; while that runs the same word stands as a sign in a corner. One template for every kind: a new one is a line in TITLES.
//
// The first part is numbers only (tests/view-title.test.js). Title puts them on the stage: show.js asks for it, highlight.css has the look (.sh-title, .sh-sign).

/** What may be written there. latin: the word stands in the narrow type of the numbers. */
export const TITLES = Object.freeze({ replay: Object.freeze({ word: '리플레이' }), hyperlab: Object.freeze({ word: 'HYPERLAB', latin: true }) });

/**
 * How a cut goes (s): `in` the blade comes, it stands over the whole stage from `before` the change of picture until `after` it, `out` it leaves. plain: without a word, it only passes. full: before the replay
 * of a goal; its time comes from the end of the joy and the fast run-up, never from the shot. short: before a slow piece in a stop that is as short as it was: it comes no earlier than the plain one, and the stage is free before the ball is struck.
 */
export const FORMS = Object.freeze({
  // (the word comes and goes more slowly since 2026-12-25: the owner's "하이퍼랩 글자 등장하고 사라지는거 좀 더 느리게", "리플레이도 마찬가지로". full was 0.26/0.3/0.3/0.26.
//  lab: before HYPERLAB of a goal, which has the time for it; short stays as it was for a slow piece in a short stop)
  plain: Object.freeze({ in: 0.26, before: 0, after: 0, out: 0.26 }), full: Object.freeze({ in: 0.36, before: 0.27, after: 0.36, out: 0.52 }), short: Object.freeze({ in: 0.12, before: 0.14, after: 0.08, out: 0.2 }),
  lab: Object.freeze({ in: 0.32, before: 0.24, after: 0.22, out: 0.5 }),
});
/** So long (s) before the change of picture a cut of this form begins, and so long after it it is over. */
export const leadOf = (form) => FORMS[form].in + FORMS[form].before;
export const tailOf = (form) => FORMS[form].after + FORMS[form].out;

/** So far (parts of its own width) the blade goes aside, and it is so much wider than the stage. */
const AWAY = 1.3, WIDE = 1.8;
/** The sign goes away by itself in so long (s; highlight.css sh-sign-out): it sets off so long before the cut, or it would still lie over the next picture. */
export const SIGN_OUT_S = 0.56;
/** The word is never quite still while it stands: so much of the stage's width in a second. */
const DRIFT = 0.022;

/** Where the blade is s seconds after the change of picture: -1 .. 0 it comes, 0 it stands, 0 .. 1 it leaves; null: it is not there. */
export function phaseOf(form, s) {
  const f = FORMS[form]; if (!(s >= -leadOf(form) && s <= tailOf(form))) return null;
  return s < -f.before ? (s + f.before) / f.in : s > f.after ? (s - f.after) / f.out : 0;
}
/** The same as places: { blade (parts of its width), word (parts of the stage's width), seen (0 .. 1, with motion reduced: nothing flies, it fades) }, or null. The word rides on the blade. */
export function placeAt(form, s) {
  const u = phaseOf(form, s); if (u === null) return null;
  const blade = u ? -AWAY * Math.sign(u) * Math.abs(u) ** 1.4 : 0; return { blade, word: blade * WIDE - s * DRIFT, seen: 1 - Math.abs(u), far: Math.abs(u) };
}

/** The title that goes with a shot of the director: { kind, small } or null. A slow piece is a replay; a shot may name another one (title: 'hyperlab', small: '정하람 시점'). */
export const titleOf = (shot) => (!shot ? null : shot.title ? { kind: shot.title, small: shot.small || '' } : shot.kind === 'slow' ? { kind: 'replay', small: '' } : null);

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
/** The word as the stage and the sign have it, with its small second line. */
export const wordHtml = (kind, small = '') => { const t = TITLES[kind]; return `<b${t.latin ? ' class="is-latin"' : ''}>${t.word}</b>${small ? `<small>${esc(small)}</small>` : ''}`; };

/** What it needs on the stage. The sign lies under the blade, the word on it. */
export const SIGN = '<p class="sh-sign" hidden></p>', WORD = '<div class="sh-title"><p></p></div>';

export class Title {
  /** el = the layer of words of the show, with SIGN and WORD in it. */
  constructor(el) { this.word = el.querySelector('.sh-title'); this.text = el.querySelector('.sh-title > p'); this.mark = el.querySelector('.sh-sign'); this.at = null; this.form = 'plain'; this.has = ''; }

  /** The word is written now, before it is seen: so the picture in which the cut begins has nothing to lay out. */
  write(kind, small = '') { const h = wordHtml(kind, small); if (h !== this.has) { this.has = h; this.text.innerHTML = h; } }
  /** The cut at `at` (ms) carries this word. */
  arm(kind, at, { form = 'short', small = '' } = {}) { this.write(kind, small); this.at = at; this.form = form; }
  /** The form of the cut at `at`: that of the word if it is its cut, else a plain one. */
  of(at) { return this.at !== null && at === this.at ? this.form : 'plain'; }
  /** Its cut is moved to `at`. */
  move(from, at) { if (this.at !== null && this.at === from) this.at = at; }

  /** Puts the word where p (placeAt) has it; null: it waits beside the stage. calm: it fades where it stands. */
  put(p, calm = false) {
    const s = this.word.style, to = p ? (calm ? 'none' : `translateX(${(p.word * 100).toFixed(2)}%)`) : '', seen = p && calm ? p.seen.toFixed(3) : '';
    if (s.transform !== to) s.transform = to; if (s.opacity !== seen) s.opacity = seen;
    // (how far it is from its place, 0 .. 1: highlight.css has the word come in wide and large and close up as it arrives, and open again as it leaves - the owner's "등장 애니메이션과 퇴장 애니메이션", 2026-12-25)
    if (s.setProperty) { const far = p && !calm ? p.far.toFixed(3) : '0'; if (this.far !== far) { this.far = far; s.setProperty('--far', far); } }
  }
  /** Painted once in advance, too thin to be seen (show.js rehearse). */
  rehearse(kind = 'replay') { this.write(kind); this.word.style.transform = 'none'; this.word.style.opacity = '.01'; }
  off() { this.at = null; this.put(null); }

  /** The sign in the corner while it runs; without a kind it goes. */
  sign(kind, small = '') {
    if (!kind) { if (!this.mark.hidden) this.mark.hidden = true; return; }
    const h = `<span>${wordHtml(kind, small)}</span>`; if (this.mark.innerHTML !== h) this.mark.innerHTML = h;
    // (was-on: from its first time on it leaves with a motion of its own when it is hidden - highlight.css)
    if (this.mark.hidden && this.mark.classList) this.mark.classList.add('was-on'); this.mark.hidden = false;
  }
  /** It is gone at once: the picture has changed under it, or was cut short. */
  gone() { if (!this.mark.hidden) this.mark.hidden = true; if (this.mark.classList) this.mark.classList.remove('was-on'); }
}
