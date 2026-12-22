// view/match-view.js - the picture of a match: createMatchView(box, options) draws what a frame says (live-snap.js frameOf)
// into `box`, for the hand-played match (live.js) and for whoever else has frames. MATCH_CONTRACT.md "View" is the
// agreement; everything that moves with the pitch is in here (names at the feet, the gauges under my man, the marks for men
// outside the picture), and nothing about keys, sessions or dialogs.
//
// The drawing inside is still today's SVG: the ground is one picture that never changes (ground.js), the players, the ball
// and my ring are another over it. (One drawing for both made the whole pitch be painted again 60 times a second: the user's
// "렉이 좀 걸림", 2026-12-20.)

import { esc } from '../components.js';
import { STYLE_IDS, styleLogoSVG } from '../playstyle.js';
import { FIELD, N, TACKLE_R, CATCH_R, HARD, ARC_H } from '../live-sim.js';
import { playerSVG, trimOf } from './figure.js';
import { WORLD, netPath, pitchLines, pitchSVG } from './ground.js';
import { CAM, Camera, camFor, offMark } from './camera.js';

/** The shirts, home and away, when nobody says otherwise. */
export const KITS = Object.freeze([Object.freeze({ shirt: '#ffffff' }), Object.freeze({ shirt: '#ff5a36' })]);

const SPRITE = 0.85;                // the highlight's player drawing, at this size on the whole pitch
/** How far the player drawing is turned (degrees) for a man who looks along `dir` (rad, 0 = to the right, clockwise): it is drawn facing up. */
export const faceDeg = (dir) => (dir * 180) / Math.PI + 90;
/**
 * At a player's feet the ball is drawn this much further ahead of him (m) than the match has it (.95 m), or it would lie
 * on his face now that he looks where he runs. The step comes and goes within a tenth of a second: no touch and no kick
 * makes the ball jump. (Drawing only; a keeper holds it in his gloves.)
 */
const BALL_AHEAD = 0.85;
const TAG_UP = 1.1;                 // the name tags stand this much higher (m): clear of a ball that is carried upwards
/** How long the logo of a style at work stays beside its player (ms). */
const LOGO_MS = 1500;
/** The acts in which a boot swings at the ball. */
const KICKS = new Set(['charge', 'pass', 'long', 'shot', 'finesse', 'volley', 'punt']);
/** Where the kicking boot is in an act: -1 (drawn back) .. 1 (through the ball), 0 = where it stands. */
export function swingOf(act) {
  if (!act || !KICKS.has(act.kind)) return 0;
  if (act.kind === 'charge') return -Math.min(1, act.t / 0.12);
  if (act.t < act.hit) return -Math.sin((Math.PI * act.t) / act.hit / 2);
  return Math.cos((Math.PI / 2) * Math.min(1, (act.t - act.hit) / Math.max(0.05, act.len - act.hit)));
}
const pct = (v) => `${v.toFixed(2)}%`;

function actorsSVG(kits) {
  const players = [];
  for (let i = 0; i < N * 2; i++) {
    const side = i < N ? 0 : 1, shirt = kits[side].shirt;
    // the outer group is moved, the inner one turned: the shadow stays where the light puts it
    players.push(`<g class="lv-p" data-i="${i}"><ellipse class="lv-p-sh" cx=".4" cy=".7" rx="${(2.6 * SPRITE).toFixed(2)}" ry="${(1.9 * SPRITE).toFixed(2)}" fill="#000" opacity=".3"/><g class="lv-p-in" transform="scale(${SPRITE})">${playerSVG({ key: `p${i}`, team: side ? 'def' : 'att', role: '' }, shirt, trimOf(shirt))}</g></g>`);
  }
  const V = WORLD;
  return `<svg class="lv-actors" xmlns="http://www.w3.org/2000/svg" viewBox="${V.x} ${V.y} ${V.w} ${V.h}" preserveAspectRatio="xMidYMid meet" aria-hidden="true" focusable="false">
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

/** The markup of the world (it moves under the stage) and of the marks at the stage's edge. */
const worldHTML = (kits) => `<div class="lv-world" id="lv-world" style="width:${((WORLD.w / CAM.w) * 100).toFixed(3)}%;height:${((WORLD.h / CAM.h) * 100).toFixed(3)}%">${pitchSVG()}${actorsSVG(kits)}
        <span class="lv-tag" id="lv-tag" hidden></span>
        <span class="lv-tag is-opp" id="lv-tag-opp" hidden></span>
        <div class="lv-gauges" id="lv-gauges" aria-hidden="true" hidden>
          <div class="lv-gauge is-shot" id="lv-gauge-shot"><i><b id="lv-g-shot"></b><u></u></i></div>
          <div class="lv-gauge is-drb is-ready" id="lv-gauge-drb"><i><b id="lv-g-drb"></b></i></div>
        </div></div>
        <div class="lv-offs" id="lv-offs" aria-hidden="true">${Array.from({ length: N }, () => '<span class="lv-off" hidden><i></i><b></b></span>').join('')}</div>`;

/**
 * A view of a match in `box` (it puts its own elements first in it and leaves the others alone). options:
 *   me        my side 0 | 1: the ring, the names, the gauges and the marks are my men's (-1: nobody's, for a scene)
 *   kits      [home, away], each { shirt: '#rrggbb' }
 *   venue     where it is played: a key of the venue table (lawn dirt cage turf track roof stand bowl final court night derby hall)
 *   quality   'auto' | 'high' | 'low'
 *   reduced() the system asks for less motion        fx()  shaking and flashing are wanted
 * What it can do:
 *   setTeams([home, away])  who plays (live-sim liveTeam): names, 플레이스타일, who is a keeper
 *   setFrame(frame)         the moment to draw next. Beside what frameOf() gives, a frame may carry: hand = the kick being
 *                           gathered { power 0..1, shot }, cam = where a story's picture stands { x, y, zoom }, story = 1:
 *                           a story is told, nothing marks my men
 *   cue(event)              something happened at the moment that is drawn (an event of the frame, told once)
 *   draw(now)               paints it (now in ms); phase 'over' is painted at rest: nothing moves by itself any more
 *   resize()                the box has another size      destroy()  takes everything away again
 * While it lives it says in window.__ldtView what is on the screen (publish() below).
 */
export function createMatchView(box, options = {}) { return new MatchView(box, options); }

class MatchView {
  constructor(box, { me = 0, kits = KITS, reduced = () => false, fx = () => true } = {}) {
    this.box = box;
    this.me = me;
    this.kits = kits;
    this.reduced = reduced;
    this.fx = fx;
    this.teams = null;
    this.f = null;
    const own = box.ownerDocument.createElement('template');
    own.innerHTML = worldHTML(kits);
    this.own = Array.from(own.content.children);
    box.prepend(own.content);
    this.world = this.$('#lv-world');
    const svg = this.$('.lv-actors');
    this.nodes = Array.from(svg.querySelectorAll('.lv-p'));
    this.inner = this.nodes.map((g) => g.querySelector('.lv-p-in'));
    this.limb = this.inner.map((g) => this.limbsOf(g));
    this.ballEl = svg.querySelector('.lv-ball');
    this.ballIn = svg.querySelector('.lv-ball-in');
    this.ballSh = svg.querySelector('.lv-ball-sh');
    this.ring = svg.querySelector('.lv-ring');
    this.reachT = svg.querySelector('.lv-reach-t');
    this.reachC = svg.querySelector('.lv-reach-c');
    this.trail = svg.querySelector('.lv-trail');
    this.flash = svg.querySelector('.lv-flash');
    this.nets = [0, 1].map((side) => this.$(`.lv-net[data-side="${side}"]`));
    this.offs = Array.from(this.box.querySelectorAll('#lv-offs .lv-off'));
    // my own players stand out a little: the others' are drawn first
    const men = svg.querySelector('.lv-players');
    for (const g of this.nodes) if ((Number(g.dataset.i) < N ? 0 : 1) === me) men.appendChild(g);
    this.men = this.nodes.map(() => ({ x: 0, y: 0, deg: 0, ph: 0, sw: 0, kick: 0, act: '' }));   // as drawn
    this.ball = { x: FIELD.w / 2, y: FIELD.h / 2 };
    this.lead = { x: 0, y: 0, m: 0 };   // how far ahead of the picture's place the ball is drawn (BALL_AHEAD)
    this.turn = 0;                      // how far the ball has rolled round (degrees)
    this.path = [];                     // where it was in the last 90 ms
    this.net = null;                    // a net that swings: { t0, side, y }
    this.logos = [];                    // { i, t0, el }
    this.cues = [];
    this.t = null;
    this.camera = new Camera({ reduced, fx });
    this.show(camFor(FIELD.w / 2, FIELD.h / 2));
    this.publish();
  }

  $(sel) { return this.box.querySelector(sel); }

  /** Who plays: the names of the tags, and the keepers in black and gloves, as in the scenes of the other matches. */
  setTeams(teams) {
    this.teams = teams;
    for (const side of [0, 1]) {
      const shirt = this.kits[side].shirt;
      teams[side].players.forEach((pl, k) => {
        const i = side * N + k;
        if (!pl || pl.pos !== 'GK') return;
        this.inner[i].innerHTML = playerSVG({ key: 'gk', team: side ? 'def' : 'att', role: '' }, shirt, trimOf(shirt));
        this.limb[i] = this.limbsOf(this.inner[i], true);
      });
    }
  }
  limbsOf(g, gk = false) {
    const q = (sel) => g.querySelector(sel);
    return { f1: q('.hl-p-f1'), f2: q('.hl-p-f2'), h1: q('.hl-p-h1'), h2: q('.hl-p-h2'), gk, k: '' };
  }

  setFrame(f) { this.f = f; }
  cue(ev) { this.cues.push(ev); }
  resize() { /* the drawing is as wide as its box by itself */ }

  draw(now) {
    const f = this.f;
    if (!f) return;
    const dt = this.t === null ? 0 : Math.min(200, Math.max(0, now - this.t));
    for (const ev of this.cues) this.told(ev, now);
    this.cues = [];
    f.players.forEach((p, i) => this.man(i, p, dt));
    this.rollBall(f, dt, now);
    this.goalNet(f, now);
    this.show(this.camera.follow(f, now));
    this.paintOffs(f);
    this.mine(f);
    this.styleLogos(f, now);
    this.t = now;
  }

  /** Something happened: the camera may shake, a net bulges, a logo pops up beside its player. */
  told(ev, now) {
    this.camera.cue(ev, now);
    if (ev.name === 'net') this.net = { t0: now, side: ev.x > FIELD.w / 2 ? 1 : 0, y: Math.max(FIELD.gy0 + 1, Math.min(FIELD.gy1 - 1, ev.y)) };
    if (ev.name === 'style' && ev.actor >= 0) {
      const el = this.box.ownerDocument.createElement('span');
      el.className = 'lv-fx';
      el.innerHTML = STYLE_IDS.filter((id, k) => (ev.extra >> k) & 1).map((id) => styleLogoSVG(id)).join('');
      this.world.appendChild(el);
      this.logos.push({ i: ev.actor, t0: now, el });
      while (this.logos.length > 6) this.logos.shift().el.remove();
    }
  }

  man(i, p, dt) {
    const m = this.men[i], g = this.nodes[i], lb = this.limb[i];
    m.x = p.x; m.y = p.y;
    // where he looks comes from the match itself (the sprite is drawn facing up); the screen only eases into it
    const want = faceDeg(p.dir);
    m.deg += this.t === null ? want - m.deg : ((((want - m.deg) % 360) + 540) % 360 - 180) * (1 - Math.exp(-dt / 32));
    g.setAttribute('transform', `translate(${m.x.toFixed(2)} ${m.y.toFixed(2)})`);
    this.inner[i].setAttribute('transform', `rotate(${m.deg.toFixed(1)}) scale(${SPRITE})`);
    m.act = p.act ? p.act.kind : '';
    if (g._stun !== (m.act === 'stumble')) { g._stun = m.act === 'stumble'; g.classList.toggle('is-stun', g._stun); }
    // boots and hands swing with the ground he covers (about a stride every 2.4 m), and rest when he stands
    const v = Math.hypot(p.vx, p.vy);
    m.sw = 0;
    if (v > 0.7) { m.ph += (v * dt * 2.6) / 1000; m.sw = Math.sin(m.ph) * Math.min(1.75, 0.5 + v / 6); }
    // a kick: the right boot goes back and through the ball
    m.kick = swingOf(p.act);
    const f1 = -m.sw * (m.kick ? 0.3 : 1), f2 = m.kick ? -m.kick * 1.9 : m.sw, key = `${f1.toFixed(1)}|${f2.toFixed(1)}`;
    m.f1 = f1; m.f2 = f2;
    if (!lb.f1 || lb.k === key) return;
    lb.k = key;
    lb.f1.setAttribute('cy', f1.toFixed(2));
    lb.f2.setAttribute('cy', f2.toFixed(2));
    if (!lb.gk && lb.h1 && lb.h2) { lb.h1.setAttribute('cy', (m.sw * 0.55).toFixed(2)); lb.h2.setAttribute('cy', (-m.sw * 0.55).toFixed(2)); }
  }

  rollBall(f, dt, now) {
    const b = f.ball, o = b.owner, ld = this.lead, own = o >= 0 ? f.players[o] : null;
    const feet = !!own && f.phase === 'play' && !this.limb[o].gk;
    if (feet) { const dx = b.x - own.x, dy = b.y - own.y, l = Math.hypot(dx, dy); if (l > 0.3) { ld.x = dx / l; ld.y = dy / l; } }
    ld.m += ((feet ? BALL_AHEAD : 0) - ld.m) * (1 - Math.exp(-dt / 40));
    const x = b.x + ld.x * ld.m, y = b.y + ld.y * ld.m;
    // in the air (a 긴 패스, a throw, a 칩 슛) the ball is bigger and leaves its shadow
    const air = Math.min(1.5, b.z / ARC_H);
    this.ball = { x, y: y - air * 1.6 };
    this.ballEl.setAttribute('transform', `translate(${x.toFixed(2)} ${this.ball.y.toFixed(2)})${air > 0.01 ? ` scale(${(1 + air * 0.55).toFixed(3)})` : ''}`);
    this.ballSh.setAttribute('cx', (x + 0.3 + air * 1.1).toFixed(2));
    this.ballSh.setAttribute('cy', (y + 0.45 + air * 0.8).toFixed(2));
    // it rolls, and a hard one leaves a streak
    const v = Math.hypot(b.vx, b.vy);
    if (v > 0.3 && f.phase !== 'over') { this.turn = (this.turn + (v * dt * 28) / 1000) % 360; this.ballIn.setAttribute('transform', `rotate(${this.turn.toFixed(0)})`); }
    this.path.push({ x: b.x, y: b.y, t: now });
    while (this.path.length > 2 && now - this.path[0].t > 90) this.path.shift();
    const from = this.path[0], on = o < 0 && f.phase === 'play' && v > HARD / 3 && Math.hypot(b.x - from.x, b.y - from.y) < 8;
    if (on) {
      this.trail.setAttribute('x1', from.x.toFixed(2)); this.trail.setAttribute('y1', from.y.toFixed(2));
      this.trail.setAttribute('x2', b.x.toFixed(2)); this.trail.setAttribute('y2', b.y.toFixed(2));
    }
    const op = on ? (v > 26 ? '.55' : '.28') : '0';
    if (this.trail._op !== op) { this.trail._op = op; this.trail.setAttribute('opacity', op); }
  }

  /** A goal: the net bulges where the ball went in and swings back, and the pitch flashes once. */
  goalNet(f, now) {
    const n = this.net;
    if (!n) return;
    const tau = now - n.t0, done = tau > 1500 || f.phase === 'over';
    const env = done ? 0 : Math.exp(-tau / 380) * (0.62 + 0.38 * Math.cos(tau / 75));
    this.nets[n.side].setAttribute('d', netPath(n.side ? FIELD.w : 0, n.side ? 1 : -1, env, n.y));
    this.flash.setAttribute('opacity', done || !this.fx() ? '0' : (0.3 * Math.exp(-tau / 150)).toFixed(3));
    if (done) this.net = null;
  }

  /** Puts the world so that the box shows `cam` ({ x, y, w, h } in metres). */
  show(cam) {
    this.cam = cam;
    const k = CAM.w / cam.w;
    const css = `translate(${((-k * (cam.x - WORLD.x)) / WORLD.w * 100).toFixed(3)}%, ${((-k * (cam.y - WORLD.y)) / WORLD.h * 100).toFixed(3)}%) scale(${k.toFixed(4)})`;
    if (this.css === css) return;
    this.css = css;
    this.world.style.transform = css;
  }

  /** Puts an element of the world at (x, y) in metres. */
  put(el, x, y) { el.style.left = pct(((x - WORLD.x) / WORLD.w) * 100); el.style.top = pct(((y - WORLD.y) / WORLD.h) * 100); }

  /**
   * My team-mates outside the picture: an arrow at the edge that points to each, with his name (the user's "화면 내에
   * 없는 우리팀 선수는 화살표로 표시 이름이랑 같이", 2026-12-21).
   */
  paintOffs(f) {
    const show = f.phase === 'play' && !f.story && !!this.teams && this.me >= 0;
    this.offs.forEach((el, k) => {
      const p = f.players[this.me * N + k], m = show ? offMark(this.cam, p.x, p.y) : null;
      if (el.hidden !== !m) el.hidden = !m;
      if (!m) return;
      if (!el._named) { el.lastChild.textContent = this.teams[this.me].players[k].name; el._named = true; }
      el.style.left = `${(m.u * 100).toFixed(1)}%`;
      el.style.top = `${(m.v * 100).toFixed(1)}%`;
      el.firstChild.style.transform = `rotate(${m.deg.toFixed(0)}deg)`;
    });
  }

  /** What shows whom I steer: the ring, the reach circles, the names, the gauges; none of it at the end and in a story. */
  mine(f) {
    const me = this.me;
    if (me < 0) return;
    const c = f.ctl[me], p = f.players[c], own = f.ball.owner, play = f.phase === 'play' && !f.story;
    this.quiet = f.phase === 'over' || !!f.story;
    this.ring.setAttribute('cx', p.x.toFixed(2));
    this.ring.setAttribute('cy', p.y.toFixed(2));
    this.ring.setAttribute('opacity', this.quiet ? '0' : '.95');
    // the yellow circles round my player: how far his tackle reaches while the other side has the ball, and from
    // how far he gets a ball that nobody has (live-sim TACKLE_R, CATCH_R)
    const theirs = own >= 0 && Math.floor(own / N) !== me;
    for (const [el, on] of [[this.reachT, play && theirs], [this.reachC, play && own < 0]]) {
      el.setAttribute('cx', p.x.toFixed(2));
      el.setAttribute('cy', p.y.toFixed(2));
      el.setAttribute('opacity', on ? '1' : '0');
    }
    this.tag('#lv-tag', c, f);
    // the opponent who has the ball: his name over him too (the user's "상대가 볼 잡으면 볼 잡은 상대 선수 이름 뜨게", 2026-12-20)
    this.tag('#lv-tag-opp', theirs ? own : -1, f);
    this.gauges(f, c);
  }
  /** The name of player i and the logos of his 플레이스타일 (logos, not names: the user's "이름 말고 로고") at his place. */
  tag(sel, i, f) {
    const el = this.$(sel), pl = this.teams && i >= 0 ? this.teams[Math.floor(i / N)].players[i % N] : null;
    if (el._i !== (pl ? i : -1)) {
      el._i = pl ? i : -1;
      el.innerHTML = pl ? `<b>${esc(pl.name)}</b>${(pl.ps || []).map((id) => styleLogoSVG(id)).join('')}` : '';
    }
    el.hidden = !pl || this.quiet;
    if (pl) this.put(el, f.players[i].x, f.players[i].y - TAG_UP);
  }
  /**
   * The two gauges: the shot while the key is held, and the wait for the next dribble (full = ready). They sit
   * right under my player who has the ball and go with him (the user's "게이지 소유 선수 에 뜨게", 2026-12-20: in a
   * corner of the pitch before); without the ball there is nothing to show.
   */
  gauges(f, c) {
    const box = this.$('#lv-gauges'), shot = this.$('#lv-gauge-shot'), drb = this.$('#lv-gauge-drb');
    const mine = !this.quiet && f.ball.owner === c;
    if (box.hidden === mine) box.hidden = !mine;
    if (mine) this.put(box, f.players[c].x, f.players[c].y + 3.1);
    const hand = f.hand || null, ready = f.drb[this.me];
    this.$('#lv-g-shot').style.width = `${((hand ? hand.power : 0) * 100).toFixed(1)}%`;
    shot.classList.toggle('is-on', !!hand);
    shot.classList.toggle('is-shot-now', !!hand && hand.shot);
    this.$('#lv-g-drb').style.width = `${(ready * 100).toFixed(1)}%`;
    drb.classList.toggle('is-ready', ready >= 1);
  }

  /** The logos of the 플레이스타일 at work go with their players for LOGO_MS (mine and the other side's). */
  styleLogos(f, now) {
    this.logos = this.logos.filter((l) => {
      if (now - l.t0 > LOGO_MS || f.phase === 'over') { l.el.remove(); return false; }
      this.put(l.el, f.players[l.i].x + 2.7, f.players[l.i].y - 1.4);
      return true;
    });
  }

  /**
   * window.__ldtView: what is on the screen right now, read from the drawing's own numbers (metres on the pitch; MATCH_CONTRACT.md
   * "What the view says of itself"). For tests; the game itself never reads it.
   */
  publish() {
    const win = this.box.ownerDocument.defaultView;
    if (!win) return;
    const boot = (m, x, y) => { const a = (m.deg * Math.PI) / 180, k = SPRITE; return [m.x + (x * Math.cos(a) - y * Math.sin(a)) * k, m.y + (x * Math.sin(a) + y * Math.cos(a)) * k]; };
    this.said = win.__ldtView = {
      drawn: () => ({ players: this.men.map((m) => ({ x: m.x, y: m.y, deg: m.deg })), ball: { ...this.ball } }),
      view: () => { const r = this.box.getBoundingClientRect(), c = this.cam; return { stage: [r.left, r.top, r.width, r.height], x: c.x, y: c.y, w: c.w, h: c.h, k: r.width / c.w }; },
      sizes: () => ({ ball: 1.11, body: 2.6 }),
      pose: (i) => { const m = this.men[i]; return m.kick ? `${m.act} ${m.kick.toFixed(1)}` : m.act === 'stumble' ? m.act : ''; },
      feet: (i) => { const m = this.men[i]; return [boot(m, -0.85, m.f1 || 0), boot(m, 0.85, m.f2 || 0)]; },
      me: () => (this.f && this.me >= 0 ? this.f.ctl[this.me] : -1),
      hideActors: (on) => { this.$('.lv-actors').style.visibility = on ? 'hidden' : ''; return true; },
      pitchLines, hud: () => [],
    };
  }

  destroy() {
    const win = this.box.ownerDocument.defaultView;
    if (win && win.__ldtView === this.said) delete win.__ldtView;
    for (const el of this.own) el.remove();
  }
}
