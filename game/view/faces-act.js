// view/faces-act.js - what the face of a man does, moment by moment (the user's "슈팅할떄나 이럴때 얼굴 애니메이션 퀄리티 높게 만들어", 2026-12-25):
// which expressions he wears and how strongly. It follows from the act his body plays (its contact above all), from what has just happened to him,
// and from a life of his own: he blinks, and now and then something passes over his face. heads.js draws it, from the pictures of `act`.
//
// Time in here is the time of the match (dt = seconds of it since the last picture): in a replay at two fifths of the speed the face goes at two
// fifths too, and in a pause it stands. Looks only: nothing in the match reads any of this.
//
// Every expression goes quickly to where the moment wants it (attack) and slowly away again (release), never by more than STEP in one sixtieth of a second. At
// any moment no more than two have a part, and together no more than one whole face; the lids shut on top of that.

/** The places in a list of parts, 0 .. 1 each: teeth set, a shout, pain or regret, lids shut, joy. The first four are the rows of an `act` sheet, joy is on the sheet of the calm ones. */
export const EFFORT = 0, SHOUT = 1, REGRET = 2, BLINK = 3, JOY = 4, KINDS = 5;
/** The most any of them moves in 1/60 s of the match. */
export const STEP = 0.2;
/** How fast each comes and goes (s), and its greatest speed on the way out (parts a second). */
const INTO = [0.018, 0.034, 0.06, 0.016, 0.085], OUT_OF = [0.085, 0.1, 0.2, 0.034, 0.16], FALL = [6, 6, 3.4, 11, 4];
/** Kicks and the like: how much effort at the contact, and how much voice or breath after it. */
const POWER = { shot: [1, 0.85], volley: [1, 0.85], finesse: [0.88, 0.6], header: [1, 0.55], long: [0.72, 0.4], punt: [0.92, 0.55], punch: [1, 0.6], throw: [0.45, 0.25], pass: [0.3, 0.1] };
const HARD = { tackle: 1, slide: 1, dive: 1, block: 1 };
const AT_GOAL = { shot: 1, volley: 1, finesse: 1 };

/** A head that turns this fast (rad/s) is thrown round. */
const SWING = 3.2;

const lim = (v, a, b) => (v < a ? a : v > b ? b : v), soft = (t) => { const k = lim(t, 0, 1); return k * k * (3 - 2 * k); };
/** A hill: up from `a` within `up`, down again within `down` before `b`. */
const hill = (t, a, b, up, down) => soft((t - a) / up) * (1 - soft((t - b + down) / down));
/** 0 .. 1 by chance, but the same every time: of a man (seed) and a number. */
const luck = (seed, n) => { const v = Math.sin((seed * 91.17 + n * 12.9898 + 4.7) * 3.1) * 43758.5453; return v - Math.floor(v); };

/** The face of one man. w = the parts now (KINDS of them), to be read and not kept. */
export class Mien {
  constructor(seed = 0) { this.seed = seed; this.w = new Float32Array(KINDS); this.x = new Float64Array(KINDS); this.to = new Float64Array(KINDS); this.from = new Float64Array(KINDS); this.n = 0; this.place(); }

  /** A kick-off, a cut: what was on his face is gone, and what belongs there now is there at once. */
  place() {
    this.x.fill(0); this.w.fill(0); this.snap = true; this.kick = ''; this.since = 9; this.breath = 0; this.hurt = 0; this.shown = 0; this.felt = -1; this.feltT = 9; this.feltW = 0; this.feltL = 0;
    this.begins = 0; this.lids = -1; this.open = 9; this.swung = false; this.next = 0.4 + 3 * luck(this.seed, this.n += 1); this.whim = -1; this.whimIn = 2 + 6 * luck(this.seed, this.n += 1); this.whimL = 1; this.whimK = 0; this.call = 1 + 6 * luck(this.seed, this.n += 1); this.lungs = this.seed * 9; this.was = '';
  }

  /** Something happened that goes to his heart: kind, how much, after how long (s), for how long. A smaller one does not take the place of a greater. */
  feel(kind, much, after = 0.15, long = 0.9) { if (this.feltT < this.feltL && much < this.feltW) return; this.felt = kind; this.feltW = much; this.feltT = -after; this.feltL = long; }

  want(k, v) { if (v > this.to[k]) this.to[k] = v; }

  /**
   * dt seconds of the match later. o = what is known of him: { act (of the frame, or null), effort 0..1 how fast he runs, tired 0..1, ready 0..1 (a keeper who sees a
   * shot coming), aims (kicker or keeper of a penalty), waits (before a kick-off), meets (the ball is almost there), near 0..1 (he has the ball, with the goal before him), open (his team has the ball and he has not), turns (how fast his head turns, rad/s) }.
   */
  go(dt, o, calm = false) {
    const T = this.to, a = o.act, kind = a ? a.kind : '', new1 = kind !== this.was || (a && a.t < this.shown - 0.05); T.fill(0); this.shown = a ? a.t : 0; this.was = kind;
    this.since += dt; this.lungs += dt * (4.5 + 3 * o.effort); this.hurt = Math.max(0, this.hurt - dt); this.feltT += dt;
    this.begins = new1 && a && dt > 0 ? lim(1 - a.t / dt, 0, 1) : 0;   // (so far on in this picture the act began: before that he did not know of it)
    let fixed = 0;   // (his eyes are fixed on something: he does not blink)
    if (new1) { this.n += 1; this.glad = this.sorry = a ? a.t : 0; if (kind) this.breath = 0.55 + 0.45 * luck(this.seed, this.n); } else { this.glad += dt; this.sorry += dt; }

    // (who goes for the next ball has done with the last one: no regret on the face of a man who heads)
    if (new1 && (POWER[kind] || HARD[kind])) { this.feltW = 0; this.hurt = 0; }
    if (POWER[kind]) { this.kick = kind; this.since = a.t - Math.max(0, a.hit); }
    // (a kick goes on in his face when his legs have done with it, until he does something else)
    else if (kind && kind !== 'getup') this.kick = '';
    if (this.kick) {
      const s = this.since, [e, voice] = POWER[this.kick];
      // the brows gather while he goes for it, all of it round the contact, then the air goes out of him
      this.want(EFFORT, e * (s < 0.075 ? (s < -0.13 ? 0.35 + 0.3 * soft((s + 0.5) / 0.35) : 1) : 1 - soft((s - 0.075) / 0.24)));
      this.want(SHOUT, voice * this.breath * hill(s, 0.1, 0.8, 0.14, 0.42));
      // (who heads a ball shuts his eyes for a moment)
      if (this.kick === 'header') this.want(BLINK, 0.75 * hill(s, -0.06, 0.12, 0.05, 0.08)); else if (s < 0.2) fixed = 1;
      // and as long as the ball is on its way: hope, the brows up and the mouth a little open
      if (AT_GOAL[this.kick]) { const h = hill(s, 0.45, 2.2, 0.3, 0.6); this.want(SHOUT, 0.17 * h); this.want(REGRET, 0.2 * h); fixed = Math.max(fixed, h > 0.5 && s < 1.2 ? 1 : 0); }
      if (s > 2.3) this.kick = '';
    }
    const t = a ? a.t : 0, s = a ? a.t - Math.max(0, a.hit) : 0;
    switch (kind) {
      case 'charge': fixed = 1; this.want(EFFORT, 0.28 + 0.4 * soft(t / 0.6)); break;
      case 'tackle': this.want(EFFORT, 0.85 * (1 - soft((s - 0.1) / 0.3))); fixed = 1; break;
      case 'slide': this.want(EFFORT, 0.95 * (1 - soft((s - 0.25) / 0.4))); this.want(SHOUT, 0.3 * hill(s, 0.3, 0.9, 0.2, 0.3)); fixed = 1; break;
      case 'block': this.want(EFFORT, 0.7 * (1 - soft((s - 0.1) / 0.25))); this.want(BLINK, 0.9 * (1 - soft((s - 0.05) / 0.1))); break;
      case 'trap': this.want(EFFORT, 0.22); fixed = 1; break;
      case 'skill': this.want(EFFORT, 0.3); break;
      case 'stumble': this.want(SHOUT, 0.4 * hill(t, 0, 0.35, 0.05, 0.25)); this.want(REGRET, 0.55 * hill(t, 0.08, 0.6, 0.15, 0.25)); break;
      case 'fall': if (new1) this.hurt = 1.5; this.want(SHOUT, 0.7 * hill(t, 0, 0.3, 0.05, 0.2)); break;
      case 'dive': this.want(EFFORT, s < 0.16 ? 0.95 : 0.95 * (1 - soft((s - 0.16) / 0.35))); this.want(SHOUT, 0.42 * this.breath * hill(s, 0.2, 0.9, 0.2, 0.4)); fixed = s < 0.2 ? 1 : 0; break;
      case 'catch': this.want(EFFORT, 0.6 * (1 - soft((s - 0.06) / 0.25))); this.want(SHOUT, 0.28 * hill(s, 0.16, 0.9, 0.2, 0.4)); break;
      case 'parry': this.want(EFFORT, 0.9 * (1 - soft((s - 0.1) / 0.3))); fixed = 1; break;
      case 'cheer': this.rejoice(this.glad, a.v ? 0.05 + 0.32 * this.seed : 0.02, !a.v, calm); break;
      case 'sad': this.mourn(this.sorry, 0.08 + 0.4 * this.seed); break;
      default:
    }
    // who has been glad stays so until the match goes on, and who is shown from near for what he feels, shows it (actors.js: glad, mood)
    if (kind !== 'cheer' && kind !== 'sad') { if (o.glad || o.mood === 'joy') this.want(JOY, 0.96); else if (o.mood === 'regret') this.want(REGRET, 0.85); else if (o.mood) this.want(EFFORT, 0.4); }
    // (down on the grass it hurts, less and less until he has got up)
    if (this.hurt > 0 && kind !== 'cheer') { const h = this.hurt < 1.36 ? soft(this.hurt / 0.6) : 0; this.want(REGRET, 0.95 * h); if (h > 0.5) this.want(SHOUT, 0); }
    // what has just happened to him: it comes a moment late and stays a while
    if (this.feltT > 0 && this.feltT < this.feltL + 0.7 && kind !== 'cheer' && kind !== 'sad') { const h = this.feltW * hill(this.feltT, 0, this.feltL + 0.7, 0.18, 0.7); this.want(this.felt, h); if (this.felt === JOY) this.want(SHOUT, 0.5 * h * hill(this.feltT, 0, 0.7, 0.12, 0.35)); }
    if (!kind || kind === 'skill' || kind === 'trap') {
      // a sprint: the mouth a little open, in the time of his breath
      const run = soft((o.effort - 0.42) / 0.4), air = 0.5 + 0.5 * Math.sin(this.lungs);
      this.want(SHOUT, run * (0.12 + 0.1 * air) + o.tired * (0.14 + 0.12 * air)); this.want(EFFORT, 0.12 * run);
      if (o.meets) this.want(EFFORT, 0.24);
      // the goal is near and the ball is his: the brows are down before he shoots
      if (o.near > 0.02) this.want(EFFORT, 0.42 * o.near);
      if (o.ready > 0.02) { this.want(EFFORT, 0.45 * o.ready); if (o.ready > 0.5) fixed = 1; }
      if (o.waits) this.want(EFFORT, 0.14);
      // a penalty: he gathers himself, lets a long breath go and gathers himself again
      if (o.aims) { this.want(EFFORT, 0.42 - 0.3 * hill((this.lungs * 0.2 + this.seed) % 3, 0.6, 1.8, 0.4, 0.5)); this.want(SHOUT, 0.2 * hill((this.lungs * 0.2 + this.seed) % 3, 0.7, 1.7, 0.35, 0.45)); }
      // he wants the ball: a call now and then
      if (o.open && !calm) { if ((this.call -= dt) < 0) { if (this.call < -0.55) this.call = 5 + 9 * luck(this.seed, this.n += 1); else this.want(SHOUT, 0.66 * hill(-this.call, 0, 0.55, 0.1, 0.25)); } }
      if (!calm) this.fancy(dt);
    }
    this.swing(o.turns || 0, calm);
    this.blink(dt, fixed, calm);
    this.follow(dt, calm);
    return this.w;
  }

  /** Before his card, or wherever he only stands: much = how much of `kind` (EFFORT, JOY) he shows. */
  rest(dt, kind, much) { this.to.fill(0); this.want(kind, much); this.fancy(dt); this.begins = 0; this.blink(dt, 0, false); this.follow(dt, false); return this.w; }

  /** Joy and shouts by turns, each man in his own time; the scorer shouts first and longest. */
  rejoice(t, late, scorer, calm) {
    if (t < late) return;
    if (calm) { this.want(JOY, 0.85); return; }
    const long = scorer ? 1.9 : 1.6 + 0.9 * this.seed, u = t - late, first = scorer ? 1.15 : 0.55 + 0.4 * this.seed, k = Math.floor((u - first) / long), v = u < first ? hill(u, 0, first, 0.08, 0.3) : hill(u - first - k * long, long - 0.35 - 0.45 * luck(this.seed, k + 0.5), long, 0.16, 0.2) * (0.6 + 0.4 * luck(this.seed, k));
    this.want(SHOUT, 0.95 * v); this.want(JOY, 1 - 0.95 * v);
  }

  /** It hurts; it goes a little and comes back, now and then with anger, and the eyes shut for longer. */
  mourn(t, late) {
    if (t < late) { this.want(REGRET, 0.25); return; }
    const u = t - late, p = 3 + 1.6 * this.seed, w = (u % p) / p, angry = luck(this.seed, 3) > 0.55 ? hill(w, 0.42, 0.72, 0.08, 0.1) : 0;
    this.want(REGRET, (u < 1.1 ? 0.95 : 0.7 + 0.22 * Math.sin(u * 1.7 + this.seed * 6)) * (1 - 0.85 * angry)); this.want(EFFORT, 0.6 * angry); this.want(BLINK, 0.9 * hill(w, 0.18, 0.36, 0.05, 0.06));
  }

  /** Nothing in particular: something passes over a face at rest. */
  fancy(dt) {
    if (this.whim < 0) { if ((this.whimIn -= dt) < 0) { this.whim = 0; this.whimL = 0.9 + 1.1 * luck(this.seed, this.n += 1); this.whimK = Math.floor(4 * luck(this.seed, this.n += 1)); } return; }
    this.whim += dt; if (this.whim > this.whimL) { this.whim = -1; this.whimIn = 4 + 8 * luck(this.seed, this.n += 1); return; }
    this.want([EFFORT, SHOUT, REGRET, JOY][this.whimK], [0.2, 0.12, 0.18, 0.24][this.whimK] * hill(this.whim, 0, this.whimL, 0.3, 0.4));
  }

  /** Who throws his head round shuts his eyes on the way, about every second time (the user's "뛰거나 걸을때도 사람처럼 눈 깜빡이게", 2026-12-25). turns = how fast his head turns (rad/s). */
  swing(turns, calm) {
    if (turns < SWING * 0.5) { this.swung = false; return; }
    if (this.swung || turns < SWING) return;
    this.swung = true; if (!calm && this.open > 1.2 && luck(this.seed, this.n += 1) < 0.5) this.next = 0;
  }

  /** Lids: every 2 to 6 s, now and then twice; not while his eyes are fixed. */
  blink(dt, fixed, calm) {
    this.open += dt;
    if (this.lids >= 0) { this.open = 0; this.lids += dt; if (fixed) this.lids = 1; if (this.lids < 0.085) this.want(BLINK, 1); else this.lids = -1; return; }
    if (fixed) { this.next = Math.max(this.next, 0.25); return; }
    if ((this.next -= dt) > 0) return;
    this.lids = 0; this.want(BLINK, 1); const twice = !calm && luck(this.seed, this.n += 1) < 0.14; this.next = twice ? 0.3 : (2 + 4 * luck(this.seed, this.n += 1)) * (calm ? 1.5 : 1);
  }

  /** The face goes after what is wanted of it, as fast as a face can. */
  follow(dt, calm) {
    const x = this.x, T = this.to, w = this.w, less = calm ? 0.6 : 1;
    // (in small steps, and what is wanted goes over from that of the last picture: so it comes out the same with 60 pictures a second, with 144 and in slow motion)
    const n = this.snap ? 1 : Math.max(1, Math.ceil(dt / 0.0042)), h = dt / n;
    for (let k = 0; k < KINDS; k++) {
      const end = lim(k === BLINK ? T[k] : T[k] * less, 0, 1), was = this.from[k]; this.from[k] = end;
      if (this.snap) { x[k] = k === BLINK ? 0 : end; continue; }
      const eUp = 1 - Math.exp(-h / INTO[k]), eDown = 1 - Math.exp(-h / OUT_OF[k]), up = STEP * 60 * h, down = FALL[k] * h;
      for (let i = 1; i <= n; i++) { const by = (this.begins ? (i / n > this.begins + 1e-6 ? end : was) : was + ((end - was) * i) / n) - x[k]; x[k] += by > 0 ? Math.min(by * eUp, up) : Math.max(by * eDown, -down); }
    }
    this.snap = false;
    // the third of them (and what lies under it) is taken from all: two are left, and none of them jumps when another takes its place
    let a = 0, b = 0, c = 0; for (let k = 0; k < KINDS; k++) if (k !== BLINK) { const v = x[k]; if (v > a) { c = b; b = a; a = v; } else if (v > b) { c = b; b = v; } else if (v > c) c = v; }
    let sum = 0; for (let k = 0; k < KINDS; k++) if (k !== BLINK) sum += (w[k] = Math.max(0, x[k] - c));
    if (sum > 1) for (let k = 0; k < KINDS; k++) if (k !== BLINK) w[k] /= sum;
    w[BLINK] = x[BLINK];
  }
}
