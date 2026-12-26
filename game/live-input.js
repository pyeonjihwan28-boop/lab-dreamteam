// live-input.js - the hands of a hand-played match (live.js): keyboard, touch controls and gamepad, as one message
//   { mx, my, a, b, c, g, l, w, x, r, p, h, s, t, k, kn }   (MATCH_CONTRACT.md "Input"; live-sim.js readInput)
// that goes out whenever something changes. Three things are enough to play, on every device the same three:
//   the way       방향키 or W A S D · the stick · the left stick
//   the kick key  스페이스: with the ball a short press passes, held for HOLD_MS it shoots, without the ball it tackles (the user's
//                 "패스 슈팅 다 스페이스로", "그리고 수비도 스페이스", 2026-12-20)
//   the run key   Shift, held: 전력 질주. With the ball and without, breath or none in defence (live-move.js breathe). Pressed with
//                 the ball where a defender is: 드리블, as ever
// The rest (KEYS) is for those who want it: passes and shots with keys of their own, through balls, lobs, the plans.

import { PAD, padNames, readPad } from './live-pad.js';

/**
 * What can be done, and the keys for it by where they lie (KeyboardEvent.code: the same with 한글 on). Everything stands there
 * twice, for the free hand: on the right (J K L, U I O) for who moves with W A S D, on the left (Z X C, Q E R) for who moves
 * with the arrows. No key means two things (tests/live-input.test.js).
 */
export const KEYS = Object.freeze({
  left: ['ArrowLeft', 'KeyA'], right: ['ArrowRight', 'KeyD'], up: ['ArrowUp', 'KeyW'], down: ['ArrowDown', 'KeyS'],
  kick: ['Space'], run: ['ShiftLeft', 'ShiftRight'],
  pass: ['KeyJ', 'KeyZ'], shot: ['KeyK', 'KeyX'], skill: ['KeyL', 'KeyC'],
  other: ['KeyU', 'KeyQ'], through: ['KeyI', 'KeyE'], lob: ['KeyO', 'KeyR'],
  plans: ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5'], plate: ['KeyT'], pause: ['KeyP', 'Escape'], mic: ['KeyM'],
});
const WHAT = Object.fromEntries(Object.entries(KEYS).flatMap(([what, codes]) => codes.map((c) => [c, what])));
const WAY = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] };
/** The same on a gamepad. The four ways of the cross are four plans; the same once more is the first plan again. */
export const BUTTONS = Object.freeze({
  pass: [PAD.A], shot: [PAD.B, PAD.X], through: [PAD.Y], other: [PAD.LB, PAD.RB], skill: [PAD.LT], run: [PAD.RT],
  plate: [PAD.BACK], pause: [PAD.START], plans: [PAD.UP, PAD.LEFT, PAD.RIGHT, PAD.DOWN],
});
const DOES = Object.fromEntries(Object.entries(BUTTONS).flatMap(([what, l]) => l.map((n) => [n, what])));
const CROSS = { [PAD.UP]: 3, [PAD.LEFT]: 1, [PAD.RIGHT]: 2, [PAD.DOWN]: 4 };   // (압박 · 점유 · 역습 · 수비: PLANS)
/** The one press of a message that each of these is. */
const COUNT = { pass: 'a', skill: 'c', through: 'g', lob: 'l', other: 'w' };

/** Space held this long with the ball is a shot; let go sooner it is a pass (ms). */
export const HOLD_MS = 180;
/**
 * The shot gauge is full after this long (ms); the shot then goes by itself. Its power grows from HOLD_MS on. (900 until
 * 2026-12-23: with a defender coming a full shot took too long to gather; 750 until the user's "슈팅 게이지 더 빨리 차게", the same day.)
 */
export const CHARGE_MS = 480;
/** A button that only passes (패스 on the screen, A on a pad), held this long: the ball goes high. Longer than a slow tap. */
export const LOB_MS = 260;
/** The ball lost less than this long ago (ms): what was meant for it (드리블) does not become a change of player. */
const JUST_LOST_MS = 400;
/**
 * The stick on the screen, in shares of its reach (REACH px, or its own radius when that is less): nothing inside DEAD, a full
 * run from FULL on, 전력 질주 from RIM until it comes back inside RIM_OFF. The middle follows a thumb that goes on past
 * FOLLOW, so turning round never starts with the long way back; a thumb that lands inside NEAR has found the middle.
 */
const REACH = 58, DEAD = 0.14, FULL = 0.66, RIM = 0.96, RIM_OFF = 0.84, FOLLOW = 1.12, NEAR = 0.35;
/** A finger that slides this far (px) off 패스: a through ball. */
const SWIPE = 26;
/** The right stick flicked past the first, and it counts again once it is back inside the second. */
const FLICK = [0.7, 0.35];

/** What the buttons are called on the device in use, for every word the screen says about them. */
export function namesOf(device, padId = '') {
  if (device === 'pad') { const n = padNames(padId); return { way: '왼쪽 스틱', kick: n[PAD.A], pass: n[PAD.A], shot: n[PAD.B], run: n[PAD.RT], skill: n[PAD.LT], other: n[PAD.LB], through: n[PAD.Y], lob: `${n[PAD.A]} 길게`, plate: n[PAD.BACK], pause: n[PAD.START] }; }
  if (device === 'touch') return { way: '스틱', kick: '패스', pass: '패스', shot: '슛', run: '스틱 끝까지', skill: '드리블', other: '교체', through: '패스 밀기', lob: '패스 길게', plate: '전술', pause: '일시정지' };
  return { way: '방향키', kick: '스페이스', pass: 'J', shot: 'K', run: 'Shift', skill: 'C', other: 'Q', through: 'E', lob: 'R', plate: 'T', pause: 'P' };
}

export class MatchInput {
  /**
   * root = the match screen (it has the stick and the buttons), win its window. What it needs from the screen (those with a ?
   * may be missing):
   *   on()          the match takes keys (false after full time: they are the page's again)
   *   still()?      it stands still (일시정지, the wait for 확인): nothing pressed now is for the play
   *   ball()        my player has the ball in the newest frame
   *   coming()?     ... or a pass is on its way to him: the kick key waits for it like for a ball at his foot
   *   send(msg)     what I press now, to the match
   *   gauge()       the shot being gathered (`charge`) began, ended or was dropped
   *   sig(kind, down) a shown key ('space' the kick key | 'shift' the run key) went down or up, for its tag above the pitch
   *   first()       any key went down (a browser starts held-back sound only then)
   *   ok()?         the kick key or Enter while the match waits for my 확인: true = that was it
   *   pkOpen(), pkChoose(1..3)   승부차기: a way can be chosen now; this one was
   *   pause(), mic()             P and M; mic is null where there is no microphone
   *   plan(0..4, again)?, plate()?   a plan of PLANS chosen (again: chosen once more it goes back to the first), the plate
   *                              with all of them asked for
   *   device(kind, names)?       'keys' | 'touch' | 'pad' is in use from now on, and what its buttons are called (namesOf)
   *   away()?                    the window lost the keyboard, or the page is not seen any more
   *   turned()?                  the pitch is drawn turned by so many quarters, clockwise (an upright phone: 3, my attack runs up)
   *   stir()?                    any key, finger or button went down, whatever it is for
   *   story()                    something is told that Enter, the pad's Back or a press on its words 건너뛰기 may cut short (view/show.js)
   */
  constructor(root, win, host) {
    this.root = root;
    this.win = win;
    this.host = host;
    this.device = 'keys';
    this.names = namesOf('keys');
    this.keys = new Set();                                                   // the direction keys that are down
    this.finger = { id: null, x0: 0, y0: 0, rad: 1, mx: 0, my: 0 };          // the thumb on the stick: where its middle is, its way
    this.pad = { on: false, id: '', down: 0, mx: 0, my: 0, still: true, flick: false, rest: false };
    this.press = { a: 0, b: 0, c: 0, g: 0, l: 0, w: 0, x: 0, r: 0 };
    this.runs = new Set();                                                   // who holds 전력 질주: 'keys' | 'touch' | 'pad'
    this.power = 70;
    this.charge = null;                                                      // the kick being gathered: { kind, by, t0, timer }
    this.hadAt = -1e9;                                                       // when I last had the ball
    this.pkK = 0;                                                            // 승부차기: the way chosen, and the kick it is for
    this.pkN = -1;
    this.plan = -1;                                                          // a plan chosen during the match (live-tactics.js), -1: the one it began with
    this.gone = false;                                                       // the window is not the one that is used
    this.bind();
  }

  $(sel) { return this.root.querySelector(sel); }
  clock() { return this.win.performance && typeof this.win.performance.now === 'function' ? this.win.performance.now() : Date.now(); }
  ask(what, ...a) { return typeof this.host[what] === 'function' ? this.host[what](...a) : undefined; }
  /** The ball is mine, or about to be. */
  mine() { return !!(this.host.ball() || this.ask('coming')); }
  /** ... or was a moment ago. */
  had() { if (this.mine()) this.hadAt = this.clock(); return this.clock() - this.hadAt < JUST_LOST_MS; }
  /** The kick key (Space) is down for a kick. */
  get spaceDown() { return !!this.charge && this.charge.kind === 'kick'; }

  bind() {
    const doc = this.root.ownerDocument, host = this.host, on = (el, type, fn) => { el.addEventListener(type, fn); this.off.push(() => el.removeEventListener(type, fn)); };
    this.off = [];
    this.onKey = (e) => this.key(e);
    on(doc, 'keydown', this.onKey);
    on(doc, 'keyup', this.onKey);
    on(doc, 'visibilitychange', () => { if (doc.hidden) this.leave(); else this.gone = false; });
    on(this.win, 'blur', () => this.leave());
    on(this.win, 'focus', () => { this.gone = false; });
    on(this.root, 'pointerdown', (e) => { this.gone = false; if (e.pointerType === 'touch') this.use('touch'); if (host.on()) { this.ask('stir'); if (this.onSkip(e)) this.skip(); } });   // (a press on the words 건너뛰기 themselves, not anywhere: see skip)

    // every finger is its own: what it holds is let go by itself, wherever it leaves the screen
    const hold = (el, down, up, move) => {
      let id = null;
      el.onpointerdown = (e) => {
        e.preventDefault();
        if (id !== null || (e.pointerType === 'mouse' && e.button > 0)) return;
        id = e.pointerId;
        try { el.setPointerCapture(id); } catch (err) { /* ignore */ }
        if (el.classList) el.classList.add('is-down');
        if (e.pointerType !== 'mouse') this.use('touch');
        host.first();
        down(e);
      };
      const end = (e, kept) => { if (e.pointerId !== id) return; id = null; if (el.classList) el.classList.remove('is-down'); up(kept); };
      el.onpointermove = (e) => { if (e.pointerId === id && move) { move(e); e.preventDefault(); } };
      el.onpointerup = (e) => end(e, true);
      el.onpointercancel = (e) => end(e, false);
      el.onlostpointercapture = (e) => end(e, false);
      el.oncontextmenu = (e) => e.preventDefault();
      this.lets.push(() => { id = null; if (el.classList) el.classList.remove('is-down'); });
    };
    this.lets = [];
    const stick = this.$('#lv-stick');
    hold(stick, (e) => this.thumb(e, true), () => this.thumb(null), (e) => this.thumb(e));
    let from = null;
    hold(this.$('#lv-a'), (e) => { from = [e.clientX, e.clientY]; this.gather('pass', 'finger-a'); }, (kept) => this.kick('finger-a', kept),
      (e) => { if (from && Math.hypot(e.clientX - from[0], e.clientY - from[1]) > SWIPE && this.drop('finger-a')) { from = null; this.count('g'); } });
    hold(this.$('#lv-b'), () => this.gather('shot', 'finger-b'), (kept) => this.kick('finger-b', kept));
    // without the ball there is no 드리블: the same button then gives another player
    hold(this.$('#lv-c'), () => this.at(this.had() ? 'skill' : 'other'), () => {});
  }

  /** The device that is played with now. */
  use(kind, id = '') {
    if (kind === this.device && (kind !== 'pad' || id === this.pad.id)) return;
    this.device = kind;
    if (kind === 'pad') this.pad.id = id;
    this.names = namesOf(kind, id);
    this.ask('device', kind, this.names);
  }

  /* ---------------------------------------------------------------- the keyboard */

  key(e) {
    const host = this.host, down = e.type === 'keydown', what = WHAT[e.code], fresh = down && !e.repeat;
    // after full time the keys are the page's again: Space presses the button that has the focus
    if (!host.on() || (down && (e.altKey || e.ctrlKey || e.metaKey))) return;
    const t = e.target;
    if (t && t.closest && t.closest('input, textarea, select, dialog')) {
      // a key let go in a dialog is let go (nothing is kicked with it): else the player would run on afterwards
      if (!down) { if (this.keys.delete(e.code)) this.push(); if (what === 'run') this.run('keys', false); this.drop(e.code); }
      return;
    }
    if (fresh) {
      this.gone = false;
      this.ask('stir');
      host.first();
      this.use('keys');
      if ((what === 'kick' || e.code === 'Enter') && this.ask('ok')) { e.preventDefault(); return; }
      // (건너뛰기 is Enter alone since 2026-12-25. Any key did it before, and who went on pressing the keys of the match after a goal never saw the replay: the owner's "리플레이 바로 넘어가는 문제")
      if (e.code === 'Enter' || e.code === 'NumpadEnter') this.skip();
    }
    if (host.pkOpen()) {
      // (왼쪽 · 오른쪽 of the goal as the kicker sees it: live.js pkSide; the keys up and down still choose the side of the goal that is up or down on the screen)
      if ((what === 'left' || what === 'right') && host.pkSide) { e.preventDefault(); if (fresh) host.pkSide(what === 'left' ? -1 : 1); return; }
      const k = what === 'up' ? 1 : what === 'kick' ? 2 : what === 'down' ? 3 : 0;
      if (k) { e.preventDefault(); if (fresh) host.pkChoose(k); return; }
    }
    // M: my microphone on and off (a match between two people)
    if (what === 'mic') { if (fresh && host.mic()) e.preventDefault(); return; }
    // some keyboards and input methods swallow Shift's own message, and a window that had lost the keyboard knows nothing of a
    // Shift still held: every other key says whether it is down, pressed, held or let go ("shift안눌릴떄 있는 문제", 2026-12-23)
    if (what !== 'run' && e.shiftKey === true && !this.runs.has('keys')) { this.runs.add('keys'); this.push(); }
    if (!what) return;
    e.preventDefault();
    if (e.repeat) {
      // a key that is held and that nobody here knows of any more (the window had lost the keyboard for a moment): it is down again
      if (WAY[what] && !this.keys.has(e.code)) { this.keys.add(e.code); this.push(); } else if (what === 'run' && !this.runs.has('keys')) { this.runs.add('keys'); this.push(); }
      return;
    }
    if (WAY[what]) { if (down) this.keys.add(e.code); else this.keys.delete(e.code); this.push(); return; }
    if (what === 'kick') { host.sig('space', down); if (down) this.gather('kick', e.code); else this.kick(e.code); return; }
    if (what === 'run') { if (!down && e.shiftKey === true) return; host.sig('shift', down); this.run('keys', down); return; }   // (the other Shift is still down)
    if (what === 'shot') { if (down) this.gather('shot', e.code); else this.kick(e.code); return; }
    if (!down) return;
    if (what === 'pause') host.pause();
    else if (what === 'plans') this.ask('plan', KEYS.plans.indexOf(e.code));
    else if (what === 'plate') this.ask('plate');
    else this.at(what);
  }

  /* ---------------------------------------------------------------- the stick on the screen */

  /** The thumb is here now (first: it has just come down), or off the glass (e = null). */
  thumb(e, first = false) {
    const f = this.finger, stick = this.$('#lv-stick'), knob = this.$('#lv-knob');
    if (!e) {
      f.id = null; f.mx = f.my = 0;
      knob.style.transform = '';
      this.rim(false);
      this.push();
      return;
    }
    if (first) {
      const r = stick.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
      f.id = e.pointerId;
      f.rad = Math.max(1, Math.min(REACH, r.width / 2));
      const near = Math.hypot(e.clientX - x, e.clientY - y) < f.rad * NEAR;
      f.x0 = near ? e.clientX : x; f.y0 = near ? e.clientY : y;
    }
    let x = (e.clientX - f.x0) / f.rad, y = (e.clientY - f.y0) / f.rad;
    const l = Math.hypot(x, y);
    if (l > FOLLOW) { const back = (l - FOLLOW) / l; f.x0 += x * back * f.rad; f.y0 += y * back * f.rad; }
    if (l > 1) { x /= l; y /= l; }
    const v = l < DEAD ? 0 : Math.min(1, (l - DEAD) / (FULL - DEAD)), m = Math.min(1, l) || 1;
    f.mx = (x / m) * v; f.my = (y / m) * v;
    knob.style.transform = `translate(${(x * f.rad * 0.7).toFixed(1)}px, ${(y * f.rad * 0.7).toFixed(1)}px)`;
    this.rim(l >= (this.runs.has('touch') ? RIM_OFF : RIM));
    this.push();
  }
  /** The stick is at its rim: he sprints, and the stick shows it. */
  rim(on) {
    if (this.runs.has('touch') === on) return;
    const stick = this.$('#lv-stick');
    if (stick.classList) stick.classList.toggle('is-run', on);
    if (on) this.runs.add('touch'); else this.runs.delete('touch');
  }

  /* ---------------------------------------------------------------- the gamepad */

  /** Once for every picture (live.js frame): a pad says nothing by itself, it has to be asked. */
  poll() {
    const p = this.pad, g = readPad(this.win), host = this.host;
    if (this.host.ball()) this.hadAt = this.clock();
    if (!g) { if (p.on) this.padOff(false); return; }
    // the match has just got the pad (back): what is held now was pressed for something else
    const was = p.still ? ~0 : p.down, still = !p.on || this.gone || !host.on() || !!this.ask('still');
    if (still && !p.still) this.padOff(true);
    p.on = true; p.down = g.down; p.still = still;
    if (still) return;
    const went = g.down & ~was, gone = was & ~g.down, far = Math.hypot(g.stick.x, g.stick.y) > 0.3;
    if (went || far) this.use('pad', g.pad.id);
    if (went || (far && !this.far)) this.ask('stir'); this.far = far;
    if (went) { host.first(); if (went & (1 << PAD.BACK)) this.skip(); }   // (on a pad the Back button alone)
    for (let n = 0; n < 16; n++) { if ((went >> n) & 1) this.button(n, true); else if ((gone >> n) & 1) this.button(n, false); }
    // 승부차기: a stick that was at rest and is pushed up or down now has chosen
    if (!host.pkOpen()) p.rest = false; else if (!far) p.rest = true; else if (p.rest && Math.abs(g.stick.x) > 0.6 && host.pkSide) { p.rest = false; host.pkSide(g.stick.x < 0 ? -1 : 1); } else if (p.rest && Math.abs(g.stick.y) > 0.6) { p.rest = false; host.pkChoose(g.stick.y < 0 ? 1 : 3); }
    const r = Math.hypot(g.right.x, g.right.y);
    if (r > FLICK[0] && !p.flick) { p.flick = true; this.at(this.had() ? 'skill' : 'other'); } else if (r < FLICK[1]) p.flick = false;
    if (Math.abs(g.stick.x - p.mx) + Math.abs(g.stick.y - p.my) > 0.02 || (!g.stick.x && !g.stick.y && (p.mx || p.my))) { p.mx = g.stick.x; p.my = g.stick.y; this.push(); }
  }
  /** Nothing on the pad is held any more. here: it is still there, only not for the match. */
  padOff(here) {
    const p = this.pad;
    p.on = here; p.still = true; p.mx = p.my = 0; p.flick = false;
    this.runs.delete('pad');
    if (this.charge && typeof this.charge.by === 'number') this.drop();
    this.push();
  }
  button(n, down) {
    const what = DOES[n], host = this.host;
    if (down && host.pkOpen()) {
      const k = n === PAD.UP ? 1 : n === PAD.DOWN ? 3 : what === 'pass' ? 2 : 0;
      if (k) { host.pkChoose(k); return; }
    }
    if (what === 'pass' || what === 'shot') { if (what === 'pass') host.sig('space', down); if (down) this.gather(what, n); else this.kick(n); return; }
    if (what === 'run') { host.sig('shift', down); this.run('pad', down); return; }
    if (!down || !what) return;
    if (what === 'pause') host.pause();
    else if (what === 'plans') this.ask('plan', CROSS[n], true);
    else if (what === 'plate') this.ask('plate');
    else this.at(what);
  }

  /* ---------------------------------------------------------------- what a press means */

  /** One more press of this kind (the letters of the message). Nothing pressed while the match stands still is played later. */
  count(k) { if (this.ask('still')) return; this.press[k] += 1; this.push(); }
  /** Something that is done at the press. A kick takes the place of the one being gathered; a gauge fills on through a 드리블. */
  at(what) { if (what !== 'skill' && what !== 'other') this.drop(); this.count(COUNT[what]); }

  /** The run key: he sprints as long as it is down, with the ball or without (another player is KEYS.other; a tap was that too until 2026-12-23). */
  run(by, down) {
    if (down) {
      if (this.runs.has(by)) return;
      this.runs.add(by);
      if (this.ask('still')) this.push(); else this.count('r');
    } else if (this.runs.delete(by)) this.push();
  }

  /**
   * A kick key goes down. Without the ball it is a tackle at once. With it, or while it is on its way to my man, the leg goes
   * back now and what comes of it is known when the key is let go: 'kick' (the key that does everything) a pass or, from
   * HOLD_MS on, a shot whose power is how full the gauge was; 'shot' always the shot, so its gauge starts where the shot
   * starts; 'pass' a pass, or a lob from LOB_MS on. A full gauge kicks by itself.
   */
  gather(kind, by) {
    this.drop();   // the last press counts
    if (this.ask('still')) return;
    if (!this.mine()) { this.count(kind === 'shot' ? 'b' : 'a'); return; }
    const lead = kind === 'shot' ? HOLD_MS : 0;
    this.charge = { kind, by, t0: this.clock() - lead, timer: setTimeout(() => this.kick(by, true, true), kind === 'pass' ? LOB_MS : CHARGE_MS - lead) };
    this.push();
    this.host.gauge();
  }
  /** The key is let go (or the gauge is full): the kick. kept = false: it was taken away from the finger, nothing is kicked. */
  kick(by, kept = true, full = false) {
    const ch = this.charge;
    if (!ch || ch.by !== by) return;
    if (!kept) { this.drop(); return; }
    clearTimeout(ch.timer);
    this.charge = null;
    const ms = full ? CHARGE_MS : this.clock() - ch.t0;
    if (ch.kind === 'pass') this.count(ms >= LOB_MS ? 'l' : 'a');
    else if (ms < HOLD_MS) this.count('a');
    else { this.power = Math.round(Math.max(0, Math.min(1, (ms - HOLD_MS) / (CHARGE_MS - HOLD_MS))) * 100); this.count('b'); }
    this.host.gauge();
  }
  /** Lets go of the gauge without a kick. by: only that key's. Returns whether there was one. */
  drop(by) {
    if (!this.charge || (by !== undefined && this.charge.by !== by)) return false;
    clearTimeout(this.charge.timer);
    this.charge = null;
    this.push();
    this.host.gauge();
    return true;
  }
  /** The kick being gathered, for the picture: { power (how full the gauge is, 0..1), shot (let go now it is a shot) }, or null. */
  hand(now) {
    const ch = this.charge;
    if (!ch || ch.kind === 'pass') return null;
    const ms = Math.max(0, now - ch.t0);
    return { power: Math.min(1, ms / CHARGE_MS), shot: ms >= HOLD_MS };
  }

  /** A way is held, on any device. */
  get moving() { return this.keys.size > 0 || !!(this.finger.mx || this.finger.my) || !!(this.pad.mx || this.pad.my); }

  /** The window lost the keyboard, or the page is not seen: nobody knows any more what is held. */
  leave() { this.gone = true; if (this.host.on()) { this.letGo(); this.ask('away'); } }
  /** Nothing is pressed any more (the window lost the keyboard, a question stands over the match). No kick comes of it. */
  letGo() {
    this.keys.clear();
    for (const f of this.lets) f();
    this.thumb(null);
    this.runs.clear();
    if (this.pad.on) this.padOff(true);
    this.host.sig('', false);
    if (!this.drop()) { this.push(); this.host.gauge(); }
  }

  /** Is this press on the words 건너뛰기? They may lie under the stick, which is not seen while a story is told (left-handed, a phone held sideways). */
  onSkip(e) {
    const t = e.target; if (!t || !t.closest) return false; if (t.closest('.sh-skip')) return true;
    if (!t.closest('.lv-pad') || !this.host.story()) return false;
    const w = this.$('.sh-skip'), r = w && !w.hidden && w.getBoundingClientRect(); return !!r && r.width > 0 && e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
  }
  /** 건너뛰기, while there is something to cut short. */
  skip() { if (this.host.story()) { this.press.x += 1; this.push(); } }

  /** Another plan from now on (a code of live-tactics.js). */
  setPlan(code) {
    this.plan = code;
    this.push();
  }

  /** 승부차기: the way for the kick number `n`. */
  pick(k, n) {
    this.pkK = k;
    this.pkN = n;
    this.push();
  }

  /** What I press right now, to the match. The thumb comes before the pad and the pad before the keys. */
  push() {
    const f = this.finger, p = this.pad;
    let mx = f.mx, my = f.my;
    if (!mx && !my) { mx = p.mx; my = p.my; }
    if (!mx && !my) {
      for (const k of this.keys) { const w = WAY[WHAT[k]]; mx += w[0]; my += w[1]; }
      const l = Math.hypot(mx, my);
      if (l > 1) { mx /= l; my /= l; }
    }
    // what is up on the glass is a way on the pitch
    for (let q = (this.ask('turned') || 0) & 3; q > 0; q--) [mx, my] = [my, -mx];
    this.host.send({ mx, my, ...this.press, p: this.power, h: this.charge ? 1 : 0, s: this.runs.size ? 1 : 0, k: this.pkK, kn: this.pkN, t: this.plan });
  }

  destroy() {
    this.drop();
    for (const f of this.off) f();
    this.off = [];
  }
}
