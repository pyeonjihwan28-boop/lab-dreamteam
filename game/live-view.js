// live-view.js - the picture of a hand-played match (live.js): the pitch, the players, the ball, the camera, and what
// moves with them (name tags, the gauges under my player, the arrows to team-mates outside the picture, the logo of a
// 플레이스타일 at work). It paints one picture (live-snap.js snapOf) at a time and knows of no key, session or dialog.

import { esc } from './components.js';
import { playerSVG, trimOf } from './highlight.js';
import { STYLE_IDS, styleLogoSVG } from './playstyle.js';
import { FIELD, N, TICK_HZ, SNAP_K, DRIBBLE_CD, TACKLE_R, CATCH_R, SHAKE, SHAKE_MS, shakeAt } from './live-sim.js';
import { HOLD_MS, CHARGE_MS } from './live-input.js';

export const KITS = ['#ffffff', '#ff5a36'];
// The pitch is larger than the screen since 2026-12-21 (the user's "필드 크기를 ... 늘려, 근데 그러면 필드가 한 화면에 다
// 안담기는데 그게 맞아"): VIEW is the whole world (the pitch and its edge), CAM what the screen shows of it - as many
// metres as it showed of the smaller pitch, so the players are as large as they were. The camera follows the ball
// and closes in near a goal (CAM_ZOOM of the view, as the scenes of the other matches do at a shot: the user's "경기시
// 사용하는 카메라 클로즈업도 여기에 긁어와서 사용").
export const VIEW = { x: -5, y: -3, w: FIELD.w + 10, h: FIELD.h + 6 };
export const CAM = { w: 115, h: 74 };
export const CAM_ZOOM = 0.84;
const CAM_NEAR = 34;        // metres from a goal's middle within which the camera closes in
const LINE_K = FIELD.boxX / 16.5;   // the pitch's markings grew with it
/** What the camera wants to show for a ball at (bx, by): { x, y, w, h } inside VIEW. zoom 1 = CAM, less = closer. */
export function camFor(bx, by, zoom = 1) {
  const w = CAM.w * zoom, h = CAM.h * zoom;
  const cl = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  return { x: cl(bx - w / 2, VIEW.x, VIEW.x + VIEW.w - w), y: cl(by - h / 2, VIEW.y, VIEW.y + VIEW.h - h), w, h };
}
/**
 * Where the mark for a player outside the picture stands: null when (x, y) is inside `cam`, else { u, v (0..1 of the
 * picture, kept off its edge), deg (the way from the mark to him, 0 = to the right, clockwise) }.
 */
export function offMark(cam, x, y) {
  const u = (x - cam.x) / cam.w, v = (y - cam.y) / cam.h;
  if (u >= 0 && u <= 1 && v >= 0 && v <= 1) return null;
  const cu = Math.max(0.05, Math.min(0.95, u)), cv = Math.max(0.09, Math.min(0.91, v));
  const deg = (Math.atan2((v - cv) * cam.h, (u - cu) * cam.w) * 180) / Math.PI;
  return { u: cu, v: cv, deg };
}
const SPRITE = 0.85;                // the highlight's player drawing, at this size on the whole pitch
/** How far the player drawing is turned (degrees) for a picture's heading h (snapOf: steps of 2 degrees, 0 = to the right, clockwise): it is drawn facing up. */
export const faceDeg = (h) => h * 2 + 90;
/**
 * At a player's feet the ball is drawn this much further ahead of him (m) than the match has it (.95 m), or it would lie
 * on his face now that he looks where he runs. The step comes and goes within a tenth of a second: no touch and no kick
 * makes the ball jump. (Drawing only; a keeper holds it in his gloves.)
 */
const BALL_AHEAD = 0.85;
const TAG_UP = 1.1;                 // the name tags stand this much higher (m): clear of a ball that is carried upwards

/* ------------------------------------------------------------------ the pitch */

/**
 * Two drawings over each other: the pitch, which never changes (the browser keeps it as a picture), and the
 * players, the ball and my ring, which move every frame. One drawing for both made the whole pitch be painted
 * again 60 times a second (the user's "렉이 좀 걸림", 2026-12-20).
 */
/** How deep a goal's net is drawn (m), and its frame: straight, or bulging by `env` where the ball went in. */
const NET_D = 2.8;
function netPath(x, dir, env, y) {
  const far = x + dir * NET_D;
  return `M${x} ${FIELD.gy0}H${far}Q${(far + dir * 3.4 * env).toFixed(2)} ${y.toFixed(1)} ${far} ${FIELD.gy1}H${x}`;
}

export function pitchSVG() {
  const W = FIELD.w, H = FIELD.h, V = VIEW, MY = H / 2;
  const stripes = [];
  const STRIPES = Math.round(W / 10.5);
  for (let i = 0; i < STRIPES; i++) stripes.push(`<rect x="${i * 10.5}" y="0" width="10.5" height="${H}" fill="${i % 2 ? '#2b8e45' : '#25803d'}"/>`);
  // the goals as in the scenes of the other matches: a dark mouth, a mesh, the frame (which bulges on a goal) and two posts
  const goal = (x, dir, side) => {
    const far = x + dir * NET_D;
    const mesh = [];
    for (let y = FIELD.gy0 + 1.5; y < FIELD.gy1 - 0.5; y += 1.5) mesh.push(`<line x1="${x}" y1="${y}" x2="${far}" y2="${y}"/>`);
    for (let d = 0.9; d < NET_D; d += 0.9) mesh.push(`<line x1="${(x + dir * d).toFixed(2)}" y1="${FIELD.gy0}" x2="${(x + dir * d).toFixed(2)}" y2="${FIELD.gy1}"/>`);
    return `<g class="lv-goal">
      <path d="M${x} ${FIELD.gy0}H${far}V${FIELD.gy1}H${x}Z" fill="#0b1f12" fill-opacity=".55"/>
      <g stroke="#fff" stroke-opacity=".34" stroke-width=".16">${mesh.join('')}</g>
      <path class="lv-net" data-side="${side}" d="${netPath(x, dir, 0, MY)}" fill="none" stroke="#fff" stroke-opacity=".9" stroke-width=".42" stroke-linejoin="round"/>
      <path d="M${x} ${FIELD.gy0}V${FIELD.gy1}" stroke="#fff" stroke-width=".9" stroke-linecap="round"/>
      <circle cx="${x}" cy="${FIELD.gy0}" r=".8" fill="#fff"/><circle cx="${x}" cy="${FIELD.gy1}" r=".8" fill="#fff"/>
    </g>`;
  };
  const box = (x, dir) => `<path d="M${x} ${FIELD.boxY0}H${x + dir * FIELD.boxX}V${FIELD.boxY1}H${x}"/><path d="M${x} ${(MY - 9.16 * LINE_K).toFixed(2)}H${x + dir * 5.5 * LINE_K}V${(MY + 9.16 * LINE_K).toFixed(2)}H${x}"/>`;
  // the boards along both touchlines
  const boards = [];
  for (let i = 0; i < STRIPES; i++) {
    for (const y of [-2.5, H + 0.8]) boards.push(`<rect x="${(i * 10.5 + 0.25).toFixed(2)}" y="${y}" width="10" height="1.7" rx=".3" fill="${i % 2 ? '#181818' : '#232323'}"/><rect x="${(i * 10.5 + 1.6).toFixed(2)}" y="${(y + 0.62).toFixed(2)}" width="${i % 3 ? 4.4 : 6.8}" height=".46" rx=".23" fill="${i % 2 ? '#1ed760' : '#ffffff'}" fill-opacity="${i % 2 ? '.75' : '.5'}"/>`);
  }
  const players = [];
  for (let i = 0; i < N * 2; i++) {
    const side = i < N ? 0 : 1;
    const kit = KITS[side];
    // the outer group is moved, the inner one turned: the shadow stays where the light puts it
    players.push(`<g class="lv-p" data-i="${i}"><ellipse class="lv-p-sh" cx=".4" cy=".7" rx="${(2.6 * SPRITE).toFixed(2)}" ry="${(1.9 * SPRITE).toFixed(2)}" fill="#000" opacity=".3"/><g class="lv-p-in" transform="scale(${SPRITE})">${playerSVG({ key: `p${i}`, team: side ? 'def' : 'att', role: '' }, kit, trimOf(kit))}</g></g>`);
  }
  return `<svg class="lv-pitch" xmlns="http://www.w3.org/2000/svg" viewBox="${V.x} ${V.y} ${V.w} ${V.h}" preserveAspectRatio="xMidYMid meet" aria-hidden="true" focusable="false">
    <defs>
      <radialGradient id="lv-vig" cx="50%" cy="46%" r="78%"><stop offset="55%" stop-color="#000" stop-opacity="0"/><stop offset="100%" stop-color="#000" stop-opacity=".42"/></radialGradient>
      <linearGradient id="lv-sun" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".08"/><stop offset=".6" stop-color="#fff" stop-opacity="0"/></linearGradient>
    </defs>
    <rect x="${V.x}" y="${V.y}" width="${V.w}" height="${V.h}" fill="#1b6a31"/>
    <g>${boards.join('')}</g>
    <g class="lv-grass">${stripes.join('')}</g>
    <rect x="0" y="0" width="${W}" height="${H}" fill="url(#lv-sun)"/>
    <g fill="none" stroke="#f4fff6" stroke-opacity=".88" stroke-width=".45" stroke-linecap="round" stroke-linejoin="round">
      <rect x="0" y="0" width="${W}" height="${H}"/>
      <path d="M${W / 2} 0V${H}"/>
      <circle cx="${W / 2}" cy="${MY}" r="${(9.15 * LINE_K).toFixed(2)}"/>
      ${box(0, 1)}${box(W, -1)}
      <path d="M${FIELD.boxX} ${(MY - 7.31 * LINE_K).toFixed(2)}A${(9.15 * LINE_K).toFixed(2)} ${(9.15 * LINE_K).toFixed(2)} 0 0 1 ${FIELD.boxX} ${(MY + 7.31 * LINE_K).toFixed(2)}"/>
      <path d="M${W - FIELD.boxX} ${(MY - 7.31 * LINE_K).toFixed(2)}A${(9.15 * LINE_K).toFixed(2)} ${(9.15 * LINE_K).toFixed(2)} 0 0 0 ${W - FIELD.boxX} ${(MY + 7.31 * LINE_K).toFixed(2)}"/>
      <path d="M0 1.6A1.6 1.6 0 0 0 1.6 0M${W - 1.6} 0A1.6 1.6 0 0 0 ${W} 1.6M${W} ${H - 1.6}A1.6 1.6 0 0 0 ${W - 1.6} ${H}M1.6 ${H}A1.6 1.6 0 0 0 0 ${H - 1.6}"/>
    </g>
    <circle cx="${W / 2}" cy="${MY}" r=".7" fill="#f4fff6"/><circle cx="${11 * LINE_K}" cy="${MY}" r=".6" fill="#f4fff6"/><circle cx="${W - 11 * LINE_K}" cy="${MY}" r=".6" fill="#f4fff6"/>
    ${goal(0, -1, 0)}${goal(W, 1, 1)}
    <rect x="${V.x}" y="${V.y}" width="${V.w}" height="${V.h}" fill="url(#lv-vig)" pointer-events="none"/>
  </svg><svg class="lv-actors" xmlns="http://www.w3.org/2000/svg" viewBox="${V.x} ${V.y} ${V.w} ${V.h}" preserveAspectRatio="xMidYMid meet" aria-hidden="true" focusable="false">
    <circle class="lv-reach lv-reach-t" r="${TACKLE_R}" fill="#ffd23f" fill-opacity=".16" stroke="#ffd23f" stroke-width=".28" opacity="0"/>
    <circle class="lv-reach lv-reach-c" r="${CATCH_R}" fill="#ffd23f" fill-opacity=".1" stroke="#ffd23f" stroke-width=".28" stroke-dasharray=".7 .5" opacity="0"/>
    <circle class="lv-ring" r="3" fill="none" stroke="#ffd23f" stroke-width=".5" stroke-dasharray="1.6 1" opacity="0"/>
    <g class="lv-players">${players.join('')}</g>
    <line class="lv-trail" x1="0" y1="0" x2="0" y2="0" stroke="#fff" stroke-width=".85" stroke-linecap="round" opacity="0"/>
    <ellipse class="lv-ball-sh" rx="1" ry=".65" fill="#000" opacity=".4"/>
    <g class="lv-ball"><g class="lv-ball-in"><circle r="1" fill="#fff" stroke="#121212" stroke-width=".22"/><path d="M0 -.53L.5 -.16L.31 .43H-.31L-.5 -.16Z" fill="#121212"/><path d="M0 -.53V-1M.5 -.16L.95 -.31M.31 .43L.59 .81M-.31 .43L-.59 .81M-.5 -.16L-.95 -.31" stroke="#121212" stroke-width=".15"/></g></g>
    <rect class="lv-flash" x="${V.x}" y="${V.y}" width="${V.w}" height="${V.h}" fill="#fff" opacity="0" pointer-events="none"/>
  </svg>`;
}

/** The markup of the world (it moves under the stage) and of the arrows at the stage's edge, for the match screen. */
export function worldHTML() {
  return `<div class="lv-world" id="lv-world" style="width:${((VIEW.w / CAM.w) * 100).toFixed(3)}%;height:${((VIEW.h / CAM.h) * 100).toFixed(3)}%">${pitchSVG()}
        <span class="lv-tag" id="lv-tag" hidden></span>
        <span class="lv-tag is-opp" id="lv-tag-opp" hidden></span>
        <div class="lv-gauges" id="lv-gauges" aria-hidden="true" hidden>
          <div class="lv-gauge is-shot" id="lv-gauge-shot"><i><b id="lv-g-shot"></b><u></u></i></div>
          <div class="lv-gauge is-drb" id="lv-gauge-drb"><i><b id="lv-g-drb"></b></i></div>
        </div></div>
        <div class="lv-offs" id="lv-offs" aria-hidden="true">${Array.from({ length: N }, () => '<span class="lv-off" hidden><i></i><b></b></span>').join('')}</div>`;
}

/** How long the logo of a style at work stays beside its player (ms). */
const FX_MS = 1500;

export class MatchDrawing {
  /** In `root` (it has the worldHTML), for side `me`. fxOn() = shaking and flashing are wanted; reduced() = the system's "reduce motion". */
  constructor({ root, me, fxOn, reduced }) {
    this.root = root;
    this.me = me;
    this.fxOn = fxOn;
    this.reduced = reduced;
    this.teams = null;
    this.ang = new Array(N * 2).fill(0);
    this.lead = { x: 0, y: 0, m: 0, t: 0 };   // how far ahead of the picture's place the ball is drawn (BALL_AHEAD)
    this.prev = null;
    const svg = this.$('.lv-actors');
    this.nodes = Array.from(svg.querySelectorAll('.lv-p'));
    this.inner = this.nodes.map((g) => g.querySelector('.lv-p-in'));
    this.ballEl = svg.querySelector('.lv-ball');
    this.ballSh = svg.querySelector('.lv-ball-sh');
    this.ring = svg.querySelector('.lv-ring');
    this.world = this.$('#lv-world');
    this.offEls = Array.from(root.querySelectorAll('#lv-offs .lv-off'));
    this.cam = null;
    this.camMove(camFor(FIELD.w / 2, FIELD.h / 2));
    this.reachT = svg.querySelector('.lv-reach-t');
    this.reachC = svg.querySelector('.lv-reach-c');
    this.ballIn = svg.querySelector('.lv-ball-in');
    this.trail = svg.querySelector('.lv-trail');
    this.flash = svg.querySelector('.lv-flash');
    this.nets = [0, 1].map((side) => root.querySelector(`.lv-net[data-side="${side}"]`));
    this.limb = this.inner.map((g) => this.limbsOf(g));
    this.spin = 0;
    this.hist = [];
    this.goalFx = null;
    // my own players stand out a little: the others' are drawn first
    const box = svg.querySelector('.lv-players');
    for (const g of this.nodes) if ((Number(g.dataset.i) < N ? 0 : 1) === me) box.appendChild(g);
  }

  $(sel) { return this.root.querySelector(sel); }

  /** Who plays: the names of the tags, and the keepers in black and gloves, as in the scenes of the other matches. */
  start(teams) {
    this.teams = teams;
    for (const side of [0, 1]) {
      teams[side].players.forEach((pl, k) => {
        const i = side * N + k, g = this.inner[i];
        if (!pl || pl.pos !== 'GK' || !g) return;
        try {
          g.innerHTML = playerSVG({ key: 'gk', team: side ? 'def' : 'att', role: '' }, KITS[side], trimOf(KITS[side]));
          this.limb[i] = this.limbsOf(g, true);
        } catch (err) { /* he keeps the outfield drawing */ }
      });
    }
  }

  /** A goal in the picture `s`: which net bulges, and where. The one the ball is at (side 1 = the right one). */
  goal(s, tNow) {
    this.goalFx = { t0: tNow, side: s.b[0] / SNAP_K > FIELD.w / 2 ? 1 : 0, y: Math.max(FIELD.gy0 + 1, Math.min(FIELD.gy1 - 1, s.b[1] / SNAP_K)) };
  }

  /** The event `k` shakes the picture, where that is wanted (SHAKE). */
  shakeBy(k, tNow) { if (SHAKE[k] && this.fxOn()) this.shake = { k: SHAKE[k], t0: tNow }; }

  /** Everything that still moves by itself comes to rest (the match is over). */
  rest() {
    this.shake = null;
    if (this.goalFx) this.goalFx.t0 = -1e9;   // the net hangs still, the flash is out
    for (const f of this.fx || []) f.el.remove();
    this.fx = null;
  }

  /**
   * A 플레이스타일 at work: its logo pops up beside that player (mine or the other side's) and goes with him for
   * FX_MS. The picture carries the last few; each is shown once (by its counter).
   */
  styleFx(s, tNow) {
    const stage = this.world || this.$('#lv-stage');
    if (!stage) return;
    if (!this.fx) { this.fx = []; this.fxSeen = 0; }
    for (const v of Array.isArray(s.x) ? s.x : []) {
      if (v[0] <= this.fxSeen) continue;
      this.fxSeen = v[0];
      const logos = v[2].map((k) => styleLogoSVG(STYLE_IDS[k])).join('');
      if (!logos) continue;
      const el = this.root.ownerDocument.createElement('span');
      el.className = 'lv-fx';
      el.innerHTML = logos;
      stage.appendChild(el);
      this.fx.push({ i: v[1], t0: tNow, el });
      while (this.fx.length > 6) this.fx.shift().el.remove();
    }
    for (let k = this.fx.length - 1; k >= 0; k--) {
      const f = this.fx[k];
      if (tNow - f.t0 > FX_MS) { f.el.remove(); this.fx.splice(k, 1); continue; }
      const x = s.p[f.i * 2] / SNAP_K, y = s.p[f.i * 2 + 1] / SNAP_K;
      f.el.style.left = `${(((x + 2.7 - VIEW.x) / VIEW.w) * 100).toFixed(2)}%`;
      f.el.style.top = `${(((y - 1.4 - VIEW.y) / VIEW.h) * 100).toFixed(2)}%`;
    }
  }

  /** Puts the world layer so that the stage shows `cam` ({ x, y, w, h } in metres). */
  camMove(cam) {
    this.cam = cam;
    if (!this.world) return;
    const k = CAM.w / cam.w;
    const tx = (-k * (cam.x - VIEW.x) / VIEW.w) * 100, ty = (-k * (cam.y - VIEW.y) / VIEW.h) * 100;
    const key = `${tx.toFixed(3)}|${ty.toFixed(3)}|${k.toFixed(4)}`;
    if (this.world._cam === key) return;
    this.world._cam = key;
    this.world.style.transform = `translate(${tx.toFixed(3)}%, ${ty.toFixed(3)}%) scale(${k.toFixed(4)})`;
  }

  /**
   * The camera of this picture: it goes after the ball (a little ahead of it), and near a goal it closes in, as the
   * scenes of the other matches do at a shot. It eases; at the kick-off and after a jump of the ball it is there
   * at once. With motion reduced it keeps its distance.
   */
  camFollow(s, bx, by, tNow) {
    const last = this.hist.length > 1 ? this.hist[0] : null;
    const dtAll = last ? Math.max(1, tNow - last.t) : 0;
    // where the ball goes: half a second ahead, a few metres at the most
    let lx = 0, ly = 0;
    if (last && s.ph === 'play') {
      lx = Math.max(-9, Math.min(9, ((bx - last.x) / dtAll) * 500));
      ly = Math.max(-6, Math.min(6, ((by - last.y) / dtAll) * 500));
    }
    const gx = bx < FIELD.w / 2 ? 0 : FIELD.w;
    const near = Math.hypot(gx - bx, FIELD.h / 2 - by) < CAM_NEAR && (s.ph === 'play' || s.ph === 'goal');
    const zWant = near && !this.reduced() ? CAM_ZOOM : 1;
    const c = this.camC;
    const dt = c ? Math.min(100, Math.max(0, tNow - c.t)) : 0;
    if (!c || s.ph === 'ready' || Math.hypot(bx - c.bx, by - c.by) > 30) {
      this.camC = { x: bx, y: by, z: s.ph === 'ready' ? 1 : zWant, lx: 0, ly: 0, bx, by, t: tNow };
    } else {
      const kp = 1 - Math.exp(-dt / 160), kl = 1 - Math.exp(-dt / 420), kz = 1 - Math.exp(-dt / 380);
      c.lx += (lx - c.lx) * kl; c.ly += (ly - c.ly) * kl;
      c.x += (bx + c.lx - c.x) * kp; c.y += (by + c.ly - c.y) * kp;
      c.z += (zWant - c.z) * kz;
      c.bx = bx; c.by = by; c.t = tNow;
    }
    const cam = camFor(this.camC.x, this.camC.y, this.camC.z);
    if (this.shake) {
      const ms = tNow - this.shake.t0;
      if (ms >= SHAKE_MS || !this.fxOn()) this.shake = null;
      else { const o = shakeAt(this.shake.k, Math.max(0, ms)); cam.x += o.x; cam.y += o.y; }
    }
    this.camMove(cam);
  }

  /**
   * My team-mates outside the picture: an arrow at the edge that points to each, with his name (the user's "화면 내에
   * 없는 우리팀 선수는 화살표로 표시 이름이랑 같이", 2026-12-21).
   */
  paintOffs(s) {
    const els = this.offEls;
    if (!els || !els.length || !this.cam) return;
    const show = s.ph === 'play' && !!this.teams;
    for (let k = 0; k < N; k++) {
      const el = els[k];
      if (!el) continue;
      const i = this.me * N + k;
      const m = show ? offMark(this.cam, s.p[i * 2] / SNAP_K, s.p[i * 2 + 1] / SNAP_K) : null;
      if (!m) { if (!el.hidden) el.hidden = true; continue; }
      if (el._k !== k || !el._named) {
        const pl = this.teams[this.me].players[k];
        el.lastChild.textContent = pl ? pl.name : '';
        el._k = k; el._named = true;
      }
      el.style.left = `${(m.u * 100).toFixed(1)}%`;
      el.style.top = `${(m.v * 100).toFixed(1)}%`;
      el.firstChild.style.transform = `rotate(${m.deg.toFixed(0)}deg)`;
      if (el.hidden) el.hidden = false;
    }
  }

  limbsOf(g, gk = false) {
    const q = (sel) => (g ? g.querySelector(sel) : null);
    return { f1: q('.hl-p-f1'), f2: q('.hl-p-f2'), h1: q('.hl-p-h1'), h2: q('.hl-p-h2'), gk, ph: 0, k: '', px: 0, py: 0 };
  }

  /** Paints the picture `s` as it stands at `tNow` (ms); `charge` = the shot being gathered ({ t0 } in the same clock) or null. */
  paint(s, tNow, charge) {
    const prev = this.prev;
    for (let i = 0; i < N * 2; i++) {
      const x = s.p[i * 2] / SNAP_K, y = s.p[i * 2 + 1] / SNAP_K;
      // where he looks comes from the match itself (the sprite is drawn facing up); the screen only eases into it
      const want = faceDeg(s.h[i]);
      if (prev) {
        const d = ((((want - this.ang[i]) % 360) + 540) % 360) - 180;
        this.ang[i] += d * 0.4;
      } else {
        this.ang[i] = want;
      }
      const g = this.nodes[i];
      if (g) {
        g.setAttribute('transform', `translate(${x.toFixed(2)} ${y.toFixed(2)})`);
        if (this.inner[i]) this.inner[i].setAttribute('transform', `rotate(${this.ang[i].toFixed(1)}) scale(${SPRITE})`);
        const stun = (s.s >> i) & 1;
        if (g._stun !== stun) { g._stun = stun; g.classList.toggle('is-stun', !!stun); }
      }
      // boots and hands swing with the ground he covers (about a stride every 2.4 m), and rest when he stands
      const lb = this.limb[i];
      if (lb && lb.f1) {
        const mv = prev ? Math.hypot(x - lb.px, y - lb.py) : 0;
        lb.px = x; lb.py = y;
        let sw = 0;
        if (mv > 0.012 && mv < 3) { lb.ph += mv * 2.6; sw = Math.sin(lb.ph) * Math.min(1.75, 0.5 + mv * 10); }
        const k = sw.toFixed(1);
        if (lb.k !== k) {
          lb.k = k;
          lb.f1.setAttribute('cy', (-sw).toFixed(2));
          lb.f2.setAttribute('cy', sw.toFixed(2));
          if (!lb.gk && lb.h1 && lb.h2) { lb.h1.setAttribute('cy', (sw * 0.55).toFixed(2)); lb.h2.setAttribute('cy', (-sw * 0.55).toFixed(2)); }
        }
      }
    }
    const bx = s.b[0] / SNAP_K, by = s.b[1] / SNAP_K;
    const o = s.b[2], ld = this.lead;
    const feet = o >= 0 && s.ph === 'play' && !(this.limb[o] && this.limb[o].gk);
    if (feet) { const dx = bx - s.p[o * 2] / SNAP_K, dy = by - s.p[o * 2 + 1] / SNAP_K, l = Math.hypot(dx, dy); if (l > 0.3) { ld.x = dx / l; ld.y = dy / l; } }
    ld.m += ((feet ? BALL_AHEAD : 0) - ld.m) * (1 - Math.exp(-Math.min(200, tNow - ld.t) / 40));
    ld.t = tNow;
    const ballX = bx + ld.x * ld.m, ballY = by + ld.y * ld.m;
    // in the air (a 긴 패스, a throw, a 칩 슛) the ball is bigger and leaves its shadow
    const air = (s.a || 0) / 100;
    this.ballEl.setAttribute('transform', air > 0.01 ? `translate(${ballX.toFixed(2)} ${(ballY - air * 1.6).toFixed(2)}) scale(${(1 + air * 0.55).toFixed(3)})` : `translate(${ballX.toFixed(2)} ${ballY.toFixed(2)})`);
    // the ball rolls, and a hard one leaves a streak
    const last = this.hist.length ? this.hist[this.hist.length - 1] : null;
    const moved = last ? Math.hypot(bx - last.x, by - last.y) : 0;
    if (moved > 0.005 && this.ballIn) { this.spin = (this.spin + moved * 28) % 360; this.ballIn.setAttribute('transform', `rotate(${this.spin.toFixed(0)})`); }
    const speed = last && tNow > last.t ? (moved / (tNow - last.t)) * 1000 : 0;
    this.hist.push({ x: bx, y: by, t: tNow });
    while (this.hist.length > 2 && tNow - this.hist[0].t > 90) this.hist.shift();
    if (this.trail) {
      const from = this.hist[0];
      const on = s.b[2] < 0 && s.ph === 'play' && speed > 15 && moved < 6 && Math.hypot(bx - from.x, by - from.y) < 8;
      if (on) {
        this.trail.setAttribute('x1', from.x.toFixed(2)); this.trail.setAttribute('y1', from.y.toFixed(2));
        this.trail.setAttribute('x2', bx.toFixed(2)); this.trail.setAttribute('y2', by.toFixed(2));
      }
      const op = on ? (speed > 26 ? '.55' : '.28') : '0';
      if (this.trail._op !== op) { this.trail._op = op; this.trail.setAttribute('opacity', op); }
    }
    // a goal: the net bulges where the ball went in and swings back, and the pitch flashes once
    const fx = this.goalFx;
    if (fx) {
      const tau = tNow - fx.t0, net = this.nets[fx.side];
      const done = tau > 1500;
      const env = done ? 0 : Math.exp(-tau / 380) * (0.62 + 0.38 * Math.cos(tau / 75));
      if (net) net.setAttribute('d', netPath(fx.side ? FIELD.w : 0, fx.side ? 1 : -1, env, fx.y));
      if (this.flash) this.flash.setAttribute('opacity', done || !this.fxOn() ? '0' : (0.3 * Math.exp(-tau / 150)).toFixed(3));
      if (done) this.goalFx = null;
    }
    this.ballSh.setAttribute('cx', (ballX + 0.3 + air * 1.1).toFixed(2));
    this.ballSh.setAttribute('cy', (ballY + 0.45 + air * 0.8).toFixed(2));
    this.camFollow(s, bx, by, tNow);
    this.paintOffs(s);
    const c = s.ctl[this.me];
    const cx = s.p[c * 2] / SNAP_K, cy = s.p[c * 2 + 1] / SNAP_K;
    this.ring.setAttribute('cx', cx.toFixed(2));
    this.ring.setAttribute('cy', cy.toFixed(2));
    this.ring.setAttribute('opacity', s.ph === 'over' ? '0' : '.95');
    // the yellow circles round my player: how far his tackle reaches while the other side has the ball, and from
    // how far he gets a ball that nobody has (live-sim TACKLE_R, CATCH_R)
    if (this.reachT && this.reachC) {
      const own = s.b[2];
      const play = s.ph === 'play';
      const theirs = own >= 0 && Math.floor(own / N) !== this.me;
      for (const [el, on] of [[this.reachT, play && theirs], [this.reachC, play && own < 0]]) {
        el.setAttribute('cx', cx.toFixed(2));
        el.setAttribute('cy', cy.toFixed(2));
        el.setAttribute('opacity', on ? '1' : '0');
      }
    }
    const tag = this.$('#lv-tag');
    if (tag && this.teams) {
      const pl = this.teams[this.me].players[c - this.me * N];
      // his name and his 플레이스타일
      // his name and the logos of his 플레이스타일 (logos, not names: the user's "이름 말고 로고")
      const name = pl ? pl.name : '';
      const key = pl ? `${c}|${name}` : '';
      if (tag._key !== key) {
        tag._key = key;
        tag.innerHTML = `<b>${esc(name)}</b>${pl && Array.isArray(pl.ps) ? pl.ps.map((id) => styleLogoSVG(id)).join('') : ''}`;
      }
      tag.hidden = !name || s.ph === 'over';
      tag.style.left = `${(((cx - VIEW.x) / VIEW.w) * 100).toFixed(2)}%`;
      tag.style.top = `${(((cy - TAG_UP - VIEW.y) / VIEW.h) * 100).toFixed(2)}%`;
    }
    // the opponent who has the ball: his name over him too (the user's "상대가 볼 잡으면 볼 잡은 상대 선수 이름 뜨게", 2026-12-20)
    const otag = this.$('#lv-tag-opp');
    if (otag && this.teams) {
      const o = Array.isArray(s.b) ? s.b[2] : -1;
      const opp = 1 - this.me;
      const theirs = Number.isInteger(o) && o >= opp * N && o < (opp + 1) * N;
      const pl = theirs ? this.teams[opp].players[o - opp * N] : null;
      const name = pl ? pl.name : '';
      const key = pl ? `${o}|${name}` : '';
      if (otag._key !== key) {
        otag._key = key;
        otag.innerHTML = pl ? `<b>${esc(name)}</b>${Array.isArray(pl.ps) ? pl.ps.map((id) => styleLogoSVG(id)).join('') : ''}` : '';
      }
      otag.hidden = !name || s.ph === 'over';
      if (pl) {
        otag.style.left = `${(((s.p[o * 2] / SNAP_K - VIEW.x) / VIEW.w) * 100).toFixed(2)}%`;
        otag.style.top = `${(((s.p[o * 2 + 1] / SNAP_K - TAG_UP - VIEW.y) / VIEW.h) * 100).toFixed(2)}%`;
      }
    }
    this.styleFx(s, tNow);
    this.gauges(s, tNow, charge);
    this.prev = s;
  }

  /**
   * The two gauges: the shot while the key is held, and the wait for the next dribble (full = ready). They sit
   * right under my player who has the ball and go with him (the user's "게이지 소유 선수 에 뜨게", 2026-12-20: in a
   * corner of the pitch before); without the ball there is nothing to show.
   */
  gauges(s, tNow, charge) {
    const shot = this.$('#lv-g-shot'), drb = this.$('#lv-g-drb'), box = this.$('#lv-gauges');
    if (!shot || !drb || !box) return;
    const c = s ? s.ctl[this.me] : -1;
    const mine = !!s && s.ph !== 'over' && s.b[2] === c;
    if (box.hidden === mine) box.hidden = !mine;
    if (mine) {
      box.style.left = `${((((s.p[c * 2] / SNAP_K) - VIEW.x) / VIEW.w) * 100).toFixed(2)}%`;
      box.style.top = `${((((s.p[c * 2 + 1] / SNAP_K) + 3.1 - VIEW.y) / VIEW.h) * 100).toFixed(2)}%`;
    }
    const r = charge ? Math.max(0, Math.min(1, (tNow - charge.t0) / CHARGE_MS)) : 0;
    shot.style.width = `${(r * 100).toFixed(1)}%`;
    shot.parentNode.parentNode.classList.toggle('is-on', !!charge);
    shot.parentNode.parentNode.classList.toggle('is-shot-now', !!charge && r >= HOLD_MS / CHARGE_MS);
    const cd = s && Array.isArray(s.d) ? s.d[this.me] || 0 : 0;
    const full = Math.round(DRIBBLE_CD * TICK_HZ);
    drb.style.width = `${(Math.max(0, Math.min(1, 1 - cd / full)) * 100).toFixed(1)}%`;
    drb.parentNode.parentNode.classList.toggle('is-ready', cd <= 0);
  }
}
