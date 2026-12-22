// live-input.js - the hands of a hand-played match (live.js): the keyboard and the touch controls, as one message
//   { mx, my, a, b, c, x, p, h, k, kn, t }   (live-sim.js readInput says what each field does; s sprint, w switch, g through
//   and l lob are understood by the match and wait for their keys)
// that goes out whenever something changes. What the keys mean:
//   move   방향키 or W A S D / the stick
//   space  everything else (the user's "패스 슈팅 다 스페이스로", "그리고 수비도 스페이스", 2026-12-20): with the ball a short
//          press passes and a press held for HOLD_MS shoots; without the ball a press tackles
//   shift  드리블 (or L, C)
//   (J or Z still pass / tackle and K or X still shoot / tackle; a touch screen has the 패스 and 슛 buttons)

const KEY_DIR = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1], KeyA: [-1, 0], KeyD: [1, 0], KeyW: [0, -1], KeyS: [0, 1] };
const KEY_A = ['KeyJ', 'KeyZ'];
const KEY_B = ['KeyK', 'KeyX'];
/** 드리블 (2026-12-20): Shift, or L / C. */
const KEY_C = ['ShiftLeft', 'ShiftRight', 'KeyL', 'KeyC'];
/** The keys shown above the pitch as they are pressed (the user's "스페이스나 shift누르면 뜨게위에 표시", 2026-12-21). */
const SHIFT_KEYS = ['ShiftLeft', 'ShiftRight'];
/** Space held this long with the ball is a shot; let go sooner it is a pass (ms). */
export const HOLD_MS = 220;
/** The shot gauge is full after this long (ms); the shot then goes by itself. Its power grows from HOLD_MS on. */
export const CHARGE_MS = 900;

export class MatchInput {
  /**
   * root = the match screen (it has the stick and the buttons), win its window. What it needs from the screen:
   *   on()          the match takes keys (false after full time: they are the page's again)
   *   ball()        my player has the ball in the newest frame
   *   send(msg)     what I press now, to the match
   *   gauge()       the shot being gathered (`charge`) began, ended or was dropped
   *   sig(kind, down) a shown key ('space' | 'shift') went down or up, for its tag above the pitch
   *   first()       any key went down (a browser starts held-back sound only then)
   *   pkOpen(), pkChoose(1..3)   승부차기: a way can be chosen now; this one was
   *   pause(), mic()             P and M; mic is null where there is no microphone
   *   story()                    something is told that any key or touch may cut short (view/show.js): it is 건너뛰기 then
   */
  constructor(root, win, host) {
    this.root = root;
    this.win = win;
    this.host = host;
    this.keys = new Set();
    this.stick = { mx: 0, my: 0, id: null };
    this.press = { a: 0, b: 0, c: 0, x: 0 };
    this.power = 70;
    this.charge = null;       // the shot being gathered: { t0, timer }
    this.spaceDown = false;
    this.pkK = 0;             // 승부차기: the way chosen, and the kick it is for
    this.pkN = -1;
    this.plan = -1;           // a plan chosen during the match (live-tactics.js), -1: the one it began with
    this.bind();
  }

  $(sel) { return this.root.querySelector(sel); }
  clock() { return this.win.performance && typeof this.win.performance.now === 'function' ? this.win.performance.now() : Date.now(); }

  bind() {
    const doc = this.root.ownerDocument, host = this.host;
    this.onKey = (e) => {
      // after full time the keys are the page's again: Space presses the button that has the focus
      if (!host.on()) return;
      const down = e.type === 'keydown';
      if (down && (e.altKey || e.ctrlKey || e.metaKey)) return;
      const t = e.target;
      if (t && t.closest && t.closest('input, textarea, select, dialog')) {
        // a key let go in a dialog is let go (nothing is kicked with it): else the player would run on afterwards
        if (!down) { if (this.keys.delete(e.code)) this.push(); if (e.code === 'Space') this.spaceDown = false; }
        return;
      }
      if (down && !e.repeat) { host.first(); if (e.code !== 'KeyP' && e.code !== 'KeyM') this.skip(); }
      if (host.pkOpen()) {
        const k = e.code === 'KeyW' || e.code === 'ArrowUp' ? 1 : e.code === 'Space' ? 2 : e.code === 'KeyS' || e.code === 'ArrowDown' ? 3 : 0;
        if (k) { e.preventDefault(); if (down && !e.repeat) host.pkChoose(k); return; }
      }
      if (KEY_DIR[e.code]) { if (down) this.keys.add(e.code); else this.keys.delete(e.code); e.preventDefault(); this.push(); return; }
      if (e.code === 'Space') { e.preventDefault(); if (!e.repeat) { host.sig('space', down); this.space(down); } return; }
      if (KEY_B.includes(e.code)) { e.preventDefault(); if (down && !e.repeat) this.chargeStart(true); else if (!down) this.chargeEnd(); return; }
      if (e.code === 'KeyP') { if (down && !e.repeat) { e.preventDefault(); host.pause(); } return; }
      // M: my microphone on and off (a match between two people)
      if (e.code === 'KeyM') { if (down && !e.repeat && host.mic()) e.preventDefault(); return; }
      if (SHIFT_KEYS.includes(e.code) && !e.repeat) host.sig('shift', down);
      if (!down || e.repeat) { if (KEY_A.includes(e.code) || KEY_C.includes(e.code)) e.preventDefault(); return; }
      if (KEY_A.includes(e.code)) { this.press.a += 1; e.preventDefault(); this.push(); }
      else if (KEY_C.includes(e.code)) { this.press.c += 1; e.preventDefault(); this.push(); }
    };
    this.onBlur = () => this.letGo();
    doc.addEventListener('keydown', this.onKey);
    doc.addEventListener('keyup', this.onKey);
    this.win.addEventListener('blur', this.onBlur);
    this.onTouch = () => { if (host.on()) this.skip(); };
    this.root.addEventListener('pointerdown', this.onTouch);
    const stick = this.$('#lv-stick');
    const knob = this.$('#lv-knob');
    const move = (e) => {
      const r = stick.getBoundingClientRect();
      const rad = Math.max(1, r.width / 2);
      let x = (e.clientX - (r.left + rad)) / rad, y = (e.clientY - (r.top + r.height / 2)) / rad;
      const l = Math.hypot(x, y);
      if (l > 1) { x /= l; y /= l; }
      this.stick.mx = Math.abs(x) < 0.12 && Math.abs(y) < 0.12 ? 0 : x;
      this.stick.my = Math.abs(x) < 0.12 && Math.abs(y) < 0.12 ? 0 : y;
      knob.style.transform = `translate(${(x * rad * 0.55).toFixed(1)}px, ${(y * rad * 0.55).toFixed(1)}px)`;
      this.push();
    };
    stick.onpointerdown = (e) => { this.stick.id = e.pointerId; try { stick.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ } move(e); e.preventDefault(); };
    stick.onpointermove = (e) => { if (this.stick.id === e.pointerId) { move(e); e.preventDefault(); } };
    const up = (e) => {
      if (this.stick.id !== e.pointerId) return;
      this.stick.id = null; this.stick.mx = 0; this.stick.my = 0;
      knob.style.transform = '';
      this.push();
    };
    stick.onpointerup = up;
    stick.onpointercancel = up;
    this.$('#lv-a').onpointerdown = (e) => { this.press.a += 1; e.preventDefault(); this.push(); };
    const bBtn = this.$('#lv-b');
    bBtn.onpointerdown = (e) => { e.preventDefault(); this.chargeStart(true); };
    bBtn.onpointerup = () => this.chargeEnd();
    bBtn.onpointercancel = () => this.chargeEnd();
    bBtn.onpointerleave = () => this.chargeEnd();
    this.$('#lv-c').onpointerdown = (e) => { this.press.c += 1; e.preventDefault(); this.push(); };
  }

  /** Nothing is pressed any more (the window lost the keyboard, a question stands over the match). No kick comes of it. */
  letGo() {
    this.keys.clear();
    this.stick.mx = 0; this.stick.my = 0; this.stick.id = null;
    const knob = this.$('#lv-knob');
    if (knob) knob.style.transform = '';
    this.spaceDown = false;
    this.host.sig('', false);
    this.chargeDrop();
  }

  /**
   * The space key does everything but running. Without the ball: a tackle at once. With the ball the shot gauge
   * starts to fill: let go within HOLD_MS it is a pass, later it is a shot whose power is how full the gauge was
   * (full after CHARGE_MS, and then the shot goes by itself).
   */
  space(down) {
    if (down) {
      if (this.spaceDown) return;
      this.spaceDown = true;
      this.chargeStart(false);
      return;
    }
    if (!this.spaceDown) return;
    this.spaceDown = false;
    this.chargeEnd();
  }

  /** shotOnly (the 슛 key or button): there is no pass in it, so the gauge starts where the shot starts. */
  chargeStart(shotOnly) {
    if (this.charge) return;
    if (!this.host.ball()) { this.press[shotOnly ? 'b' : 'a'] += 1; this.push(); return; }
    const lead = shotOnly ? HOLD_MS : 0;
    this.charge = { t0: this.clock() - lead, timer: setTimeout(() => this.chargeEnd(true), CHARGE_MS - lead) };
    this.push();   // the leg goes back at once
    this.host.gauge();
  }

  /** The kick being gathered, for the picture: { power (how full the gauge is, 0..1), shot (let go now it is a shot) }, or null. */
  hand(now) {
    if (!this.charge) return null;
    const ms = Math.max(0, now - this.charge.t0);
    return { power: Math.min(1, ms / CHARGE_MS), shot: ms >= HOLD_MS };
  }

  chargeEnd(full = false) {
    const ch = this.charge;
    if (!ch) return;
    clearTimeout(ch.timer);
    this.charge = null;
    const dt = full ? CHARGE_MS : this.clock() - ch.t0;
    if (dt < HOLD_MS) this.press.a += 1;
    else { this.power = Math.round(Math.max(0, Math.min(1, (dt - HOLD_MS) / (CHARGE_MS - HOLD_MS))) * 100); this.press.b += 1; }
    this.push();
    this.host.gauge();
  }

  /** Lets go of the gauge without a kick (the window lost the keyboard, the screen closes). */
  chargeDrop() {
    if (this.charge) { clearTimeout(this.charge.timer); this.charge = null; }
    this.push();
    this.host.gauge();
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

  /** What I press right now, to the match. */
  push() {
    let mx = this.stick.mx, my = this.stick.my;
    if (!mx && !my) {
      for (const k of this.keys) { mx += KEY_DIR[k][0]; my += KEY_DIR[k][1]; }
      const l = Math.hypot(mx, my);
      if (l > 1) { mx /= l; my /= l; }
    }
    this.host.send({ mx, my, a: this.press.a, b: this.press.b, c: this.press.c, x: this.press.x, p: this.power, h: this.charge ? 1 : 0, k: this.pkK, kn: this.pkN, t: this.plan });
  }

  destroy() {
    const doc = this.root.ownerDocument;
    this.chargeDrop();
    doc.removeEventListener('keydown', this.onKey);
    doc.removeEventListener('keyup', this.onKey);
    this.win.removeEventListener('blur', this.onBlur);
    this.root.removeEventListener('pointerdown', this.onTouch);
  }
}
