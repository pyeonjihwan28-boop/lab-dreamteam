import { createPov } from './pov.js';
// view/match-view.js - the picture of a match: createMatchView(box, options) paints what a frame says (live-snap.js frameOf)
// into one canvas in `box`, for the hand-played match (live.js) and for whoever else has frames. MATCH_CONTRACT.md "View" is the
// agreement. In here: the canvas and its scale, the order of drawing, and what is painted for the hand that plays (the ring, the
// names, the gauges, the marks for men outside the picture). How a body stands comes from actors.js, how it is printed from
// figure.js, the place itself from scenery.js. Nothing about keys, sessions or dialogs.
//
// Every man is drawn anew in every picture: 14 bodies of some thirty flat shapes take 1 to 2 ms, and no sheet of ready poses
// could keep a planted foot on its blade of grass. (The SVG before this was 24 KB of markup for shapes without legs.)

import { FIELD, HAND_R, N, TACKLE_R, landing, shirtNo } from '../live-sim.js';
import { GATE, ROW } from './lineup.js';
import { inTunnel, tunnelBack, tunnelFront, tunnelShade } from './tunnel.js';
import { CHARGE_MS, HOLD_MS } from '../live-input.js';
import { GOLD, FIELD as GREEN, INK, LAB, PAPER } from '../palette.js';
import { personOf } from '../faces.js';
import { STYLE_IDS, styleLogoSVG } from '../playstyle.js';
import { Actors } from './actors.js';
import { CAM, Camera, camFor } from './camera.js';
import { Closeups, kitOf, sheetOf } from './closeup.js';
import { FRAMES } from './direct.js';
import { BALL_PX, KY, MAN, SHADE_W, drawBall, drawMan, inksOf, shadeMan, shadowsAt } from './figure.js';
import { pitchLines } from './ground.js';
import { frontHeads, headComing, headFrame, headOf, isSharp, sharpHead } from './heads.js';
import { createScenery } from './scenery.js';

/** The shirts, mine and the rival's, when nobody says otherwise. figure.js KIT knows what else belongs to an id. */
export const KITS = Object.freeze([Object.freeze({ id: 'DT', shirt: PAPER }), Object.freeze({ id: 'KL', shirt: LAB.KL })]);
/** Behind a man seen from near: the far side of the ground, the middle of it at this height (m). */
const BACK_Y = -4.6;
/** Only a ball that goes higher than this (m) has a landing mark. */
const HIGH = 1.6;
/**
 * The spot where the ball comes down, from picture to picture: was = the one before (or null), b = the ball of the frame, dt (ms).
 * { x, y, t (s until then), n (pictures it is known) }, or null. The speed in a frame is the difference of two places and so
 * never quite the same: worked out anew each time the mark trembled ("낙화 지점 흔들림", 2026-12-23). It stays where it is
 * while the ball flies on as it did, only made surer, and moves when the ball has clearly got another way (a touch, a bounce).
 */
export function fallOf(was, b, dt) {
  const peak = b.vz > 0 ? b.z + (b.vz * b.vz) / 19.62 : b.z;
  if (!was && peak < HIGH) return null;
  const at = landing({ x: b.x, y: b.y, z: b.z, vx: b.vx, vy: b.vy, vz: b.vz, side: b.spin.side, back: b.spin.back }, 0), fresh = { x: at.x, y: at.y, t: at.t, n: 1, off: 0 };
  if (!was) return at.t < 0.1 ? null : fresh;
  const left = was.t - dt / 1000, other = Math.hypot(at.x - was.x, at.y - was.y) > 1.5 || Math.abs(at.t - left) > 0.3;
  if (other) return was.off < 2 ? { ...was, t: Math.max(0, left), off: was.off + 1 } : peak < HIGH || at.t < 0.1 ? null : fresh;
  if (at.t < 0.05) return null;
  const n = was.n + 1, k = 1 / Math.min(n, 24);
  return { x: was.x + (at.x - was.x) * k, y: was.y + (at.y - was.y) * k, t: left + (at.t - left) * Math.max(k, 0.12), n, off: 0 };
}
/** A way he looks (rad, 0 = to the right, clockwise) as degrees from "up", as `__ldtView.drawn()` says it. */
export const faceDeg = (dir) => (dir * 180) / Math.PI + 90;

/** The least a standing man takes on the screen (px): on a phone, and on a screen that has the room. A small stage shows less of the pitch instead. */
const MAN_PX = [46, 58.5], ROOM = 700;
/** Never more than two picture points to a point of the screen: a phone has three, nobody sees the third, all pay for it. */
const DPR_MAX = 2;
/** How long the logo of a style at work stays beside its player (ms). */
const LOGO_MS = 1500;
/** From this share of the gauge on the ball is shot, not passed (live-input.js: a tap is a pass). */
const SHOT_FROM = HOLD_MS / CHARGE_MS;
/** The dribble gauge while it fills. */
const DRY = '#b3b3b3';
/** Names and gauge stand on dark pills as the bars of the menus do; the other side's man with the ball on a red one. */
const PLATE = 'rgba(18,18,18,.86)', PLATE_OPP = 'rgba(122,24,34,.92)';
const pill = (c, x, y, w, h) => { const r = h / 2; c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); };
const TAU = Math.PI * 2, NONE = [];

/**
 * A view of a match in `box` (it puts its own elements first in it and leaves the others alone). options:
 *   me        my side 0 | 1: the ring, the names, the gauges and the marks are my men's (-1: nobody's, for a scene)
 *   kits      [home, away], each { id: 'DT' | 'KH' | 'SY' | 'KL' | 'PP', shirt: '#rrggbb' }
 *   venue     where it is played: a key of the venue table (venues.js)
 *   cup       a cup is won here: the end is celebrated with paper from the roof
 *   quality   'auto' (gets plainer when the machine is slow) | 'high' | 'low'
 *   reduced() the system asks for less motion        fx()  shaking and flashing are wanted
 *   man       the men stand at least so many px tall (0: what the size of the box gives)
 *   named     for a scene (me -1): an arrow over whoever has the ball, and his name beside him
 * What it can do:
 *   setTeams([home, away])  who plays (live-sim liveTeam): names, hair and build, numbers, who is a keeper
 *   setFrame(frame)         the moment to draw next. Beside what frameOf() gives, a frame may carry: hand = the kick being
 *                           gathered { power 0..1, shot }, cam = where a story's picture stands { x, y, zoom }, story = 1:
 *                           a story is told, nothing marks my men, marks = the passes of a replay [{ n, x, y, x2, y2, u (0..1 how far)}],
 *                           tense = 0..1 the last seconds of a close match, gate = 1: the tunnel at the far touchline stands there, names = 0..1 and stars = [who leads each side]: their names under the boots of the row (lineup.js)
 *   cue(event)              something happened at the moment that is drawn (an event of the frame, told once)
 *   draw(now)               paints it (now in ms); phase 'over' is painted at rest: nothing moves by itself any more
 *   resize()                the box has another size      destroy()  takes everything away again
 * While it lives it says in window.__ldtView what is on the screen (publish() below).
 */
export function createMatchView(box, options = {}) { return new MatchView(box, options); }

class MatchView {
  constructor(box, { me = 0, kits = KITS, venue = 'night', cup = false, quality = 'auto', reduced = () => false, fx = () => true, cover = null, man = 0, named = false } = {}) {
    const doc = this.doc = box.ownerDocument, win = this.win = doc.defaultView || globalThis;
    this.box = box; this.me = me; this.kits = kits; this.venue = venue; this.cup = cup; this.quality = quality; this.reduced = reduced; this.fx = fx; this.cover = cover; this.least = man; this.named = named; this.roof = 0; this.roofed = '';
    this.teams = null; this.f = null; this.cues = []; this.noises = []; this.logos = []; this.flash = null; this.hidden = false; this.t = 0; this.dt = 0; this.boxes = []; this.marked = {};
    this.fine = quality !== 'low'; this.slow = 0; this.sprites = new Map(); this.words = new Map(); this.places = {}; this.thin = []; this.nos = Array(2 * N).fill(0);
    this.bodies = Array.from({ length: 2 * N }, () => [0, 0, 0, 0, 0]);
    const canvas = this.canvas = doc.createElement('canvas');
    canvas.className = 'lv-canvas'; canvas.setAttribute('aria-hidden', 'true'); canvas.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;display:block;pointer-events:none';
    // where the gauges are, for whoever points at them (coach.js): nothing to see, it only has a place
    const spot = this.spot = doc.createElement('div'); spot.id = 'lv-gauges'; spot.setAttribute('aria-hidden', 'true'); spot.hidden = true; spot.style.cssText = 'position:absolute;pointer-events:none';
    box.prepend(canvas, spot);
    // (jsdom has canvases without a brush and complains when it is asked for one)
    this.ctx = win.CanvasRenderingContext2D ? canvas.getContext('2d', { alpha: false }) : null;
    this.actors = new Actors({ reduced });
    this.camera = new Camera({ reduced, fx, me });
    this.closeups = new Closeups({ doc, sheet: (w, h) => this.sheet(w, h) }); if (!this.ctx) this.closeups.can = false;

    this.stand();
    this.ink = [0, 1].map((s) => [inksOf(kits[s].id || (s ? 'KL' : 'DT'), kits[s].shirt), inksOf(s === Math.max(0, me) ? 'GKme' : 'GKopp')]);
    this.dyes = this.ink.map((l) => l.map(kitOf));
    this.see = camFor(FIELD.w / 2, FIELD.h / 2);
    // a phone that ran out of memory throws the pictures away and says so when there is room again: everything is painted anew
    this.back = () => { if (!this.ctx) return; this.scenery.destroy(); this.stand(); this.closeups.lost(); this.words.clear(); this.glass = null; this.W = 0; this.resize(); };
    if (this.ctx && canvas.addEventListener) canvas.addEventListener('contextrestored', this.back);
    // what was written before the letters had arrived is written again
    this.fresh = () => this.words.clear();
    if (doc.fonts && doc.fonts.addEventListener) doc.fonts.addEventListener('loadingdone', this.fresh);
    if (win.ResizeObserver) { this.watch = new win.ResizeObserver(() => this.resize()); this.watch.observe(box); }
    this.points();
    this.resize();
    this.publish();
  }

  stand() { this.scenery = createScenery({ venue: this.venue, inks: this.kits.map((k) => k.shirt), me: this.me, cup: this.cup, quality: this.quality, reduced: this.reduced, canvas: (w, h) => this.sheet(w, h) }); }

  /** The page went to a screen with other points, or was made larger with Ctrl +: the box may keep its size, the picture must not. */
  points() {
    if (this.dots) this.dots.removeEventListener('change', this.onDots);
    this.onDots = () => { this.resize(); this.points(); };
    this.dots = this.ctx && this.win.matchMedia ? this.win.matchMedia(`(resolution: ${this.win.devicePixelRatio || 1}dppx)`) : null;
    if (this.dots && this.dots.addEventListener) this.dots.addEventListener('change', this.onDots); else this.dots = null;
  }

  /** An empty canvas, or null where nothing can be drawn. */
  sheet(w, h) { if (!this.ctx) return null; const c = this.doc.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; }

  /** Who plays: names, numbers, hair and build. */
  preparePov(piece) {
    if (!this.ctx || !this.teams || this.reduced()) return;
    if (!this.pov) this.pov = createPov(this);
    if (this.piece !== piece) {
      this.piece = piece;
      this.pov.begin(piece);
      this.loadingPov = true;
    }
  }

  setTeams(teams) {
    if (this.pov) { this.pov.destroy(); this.pov = this.piece = null; this.loadingPov = false; }
    this.teams = teams; this.actors.setTeams(teams);
    for (let i = 0; i < 2 * N; i++) { const t = teams[Math.floor(i / N)]; this.nos[i] = t && t.players[i % N] ? shirtNo(t, i % N) : 0; }
  }
  setFrame(f) { this.f = f; }
  /** Another opponent on the same ground: the shirts change, the place and its people stay as they are painted. */
  dress(kits) {
    this.kits = kits; this.ink = [0, 1].map((s) => [inksOf(kits[s].id || (s ? 'KL' : 'DT'), kits[s].shirt), inksOf(s === Math.max(0, this.me) ? 'GKme' : 'GKopp')]); this.dyes = this.ink.map((l) => l.map(kitOf));
    this.scenery.dress(kits.map((k) => k.shirt));
  }
  cue(ev) { this.cues.push(ev); }

  /** The box has another size: the canvas, the scale, the pictures of the place. */
  resize() {
    const W = this.box.clientWidth || 0, H = this.box.clientHeight || 0, all = Math.min(DPR_MAX, this.win.devicePixelRatio || 1), dpr = this.slow > 1 ? Math.max(Math.min(1, all), all * 0.7) : all;   // (never less than one point to a point of the screen, or the faces are mud)
    if (W === this.W && H === this.H && dpr === this.dpr) return;
    this.W = W; this.H = H; this.dpr = dpr;
    if (!this.ctx || !W || !H) return;
    this.canvas.width = Math.round(W * dpr); this.canvas.height = Math.round(H * dpr);
    this.words.clear();
    this.k0 = Math.max(W / CAM.w, H / CAM.h, Math.max(this.least, MAN_PX[W >= ROOM ? 1 : 0]) / MAN);
    this.scenery.fit(this.k0 * dpr, dpr);
    if (this.f) { this.look(this.f, this.t); this.paint(); }
  }

  draw(now) {
    const f = this.f;
    if (!f) return;
    if (!this.watch && (this.box.clientWidth !== this.W || this.box.clientHeight !== this.H)) this.resize();
    const t0 = this.quality === 'auto' && this.ctx ? performance.now() : 0;
    for (const ev of this.cues) this.told(ev, f, now);
    this.cues = [];
    this.dt = Math.min(100, Math.max(0, now - this.t)); this.t = now;
    if (f.pov) this.preparePov(f.pov);
    if (this.loadingPov && this.pov.warm(2)) this.loadingPov = false;
    if (f.pov && this.ctx && this.W && this.H && !this.reduced()) {
      for (const e of f.povCues || []) this.pov.cue(e);
      this.spot.hidden = true;
      this.paint();
      this.dt = 0;
      return;
    }
    this.actors.update(f, now);
    for (const m of this.actors.marks) { this.scenery.cue({ name: "mark", actor: m.i, ...m }, f, now); this.noises.push(m); }
    this.look(f, now);
    if (this.ctx && this.W && this.H && !this.warmed) { this.warmed = true; this.closeups.warm(); }
    this.paint(); this.closeups.tidy();
    this.dt = 0;
    if (t0) this.pace(performance.now() - t0);
  }

  /** A machine that needs more than half of its time for the picture gets a plainer one: first the small things go, then a third of the points. */
  pace(ms) {
    this.ms = this.ms === undefined ? ms : this.ms + (ms - this.ms) * 0.04; this.n = (this.n || 0) + 1;
    if (this.n < 90 || this.ms < 7.5 || this.slow > 1) return;
    this.n = 0; this.slow += 1; this.ms = 5; this.fine = false;
    if (this.slow > 1) this.resize();
  }

  /** Something happened: the camera may shake, a net bulges, a logo pops up beside its player. */
  told(ev, f, now) {
    this.actors.hear(ev); this.camera.cue(ev, now); this.scenery.cue(ev, f, now);
    if (ev.name === 'net' && !ev.again && this.fx() && !this.reduced()) this.flash = now;
    if (ev.name === 'style' && ev.actor >= 0) { this.logos.push({ i: ev.actor, t0: now, ids: STYLE_IDS.filter((id, k) => (ev.extra >> k) & 1) }); if (this.logos.length > 6) this.logos.shift(); }
  }

  /* ---------------------------------------------------------------- what part of the pitch shows */

  /**
   * The camera says what shows: as much of the pitch as CAM on a screen with room, less on a small one, where the men would be
   * ants. The picture stays inside the world.
   */
  look(f, now) { const s = this.size(); this.see = this.camera.follow(f, now, s.w, s.h); }
  /** Is the large face of man i here? A close-up of him before that would be a blurred one. */
  sharp(i) { const m = this.actors.men[i]; return !m || !m.who || isSharp(m.who); }
  /**
   * Man i from near (direct.js): the camera goes to him in the match, then his close-up takes over (closeup.js), in a mood of the director. canNear() he has a head that can be seen from there, bring() fetches the
   * files, nearing() makes both ready, near() the head is (and is kept), pictured() his close-up is, late() it is still on its way, facing() to which side he looks in it (1 right, -1 left, 0 there is none).
   */
  who(i) { const t = this.teams && this.teams[Math.floor(i / N)], p = t && t.players[i % N]; return p ? { person: personOf(p.id), kit: this.dyes[Math.floor(i / N)][p.pos === 'GK' ? 1 : 0] } : { person: '', kit: this.dyes[0][0] }; }
  whoIs(i) { const m = this.actors.men[i]; return (m && m.who) || ''; }
  canNear(i) { return !!headOf(this.whoIs(i)); }
  bring(i, mood) { if (this.whoIs(i)) sharpHead(this.whoIs(i)); if (this.closeups.has(this.who(i).person, mood)) this.closeups.bring(this.who(i).person, mood); }
  nearing(i, mood) { const s = this.size(), w = this.who(i); this.soon(i, Math.max(FRAMES.face.w / s.w, FRAMES.face.h / s.h)); if (this.closeups.has(w.person, mood)) this.closeups.soon(w.person, mood, w.kit, this.H * this.dpr); }
  near(i, mood) { const w = this.whoIs(i); if (!w || !isSharp(w)) return false; sharpHead(w); this.pictured(i, mood); return true; }
  pictured(i, mood) { const w = this.who(i); return this.closeups.has(w.person, mood) && this.closeups.ready(w.person, mood, w.kit); }
  late(i, mood) { return this.closeups.has(this.who(i).person, mood) && !this.pictured(i, mood); }
  facing(i, mood) { const e = this.closeups.can && sheetOf(this.who(i).person, mood); return e ? e.look || 1 : 0; }
  /** What will be behind man i in the shot with this number, a step of it: made while the blade of the cut comes in. Without a mood: all of it, now. */
  behind(i, shot, mood) {
    const m = this.actors.men[i]; if (!m || !this.ctx || !this.W || !this.H) return;
    this.closeups.behind(shot, this.canvas.width, this.canvas.height, (g, s, K) => {
      const cam = { ...s, x: Math.max(-14, Math.min(FIELD.w + 14 - s.w, m.x - s.w / 2)), y: BACK_Y - s.h / 2 };
      g.setTransform(K, 0, 0, K, -cam.x * K, -cam.y * K); g.fillStyle = INK; g.fillRect(cam.x, cam.y, cam.w, cam.h); this.scenery.under(g, cam, this.f, this.t);
    }, mood === undefined ? null : { ...this.who(i), mood });
  }
  goalFrame(i) { return headFrame(this.actors.men[i].j); }
  prepareHands(i, gesture) { this.closeups.hands.prepare(this.closeups, this.who(i).person, gesture); }

  /** A shot of one man from near, over the whole stage: f.near = { i, shot, mood, kind, t }. */
  portrait(c, f) {
    const w = this.who(f.near.i), n = f.near; this.behind(n.i, n.shot);
    // (what lies over the top of the stage is measured once for a shot, and when the stage has changed)
    const key = `${n.shot} ${this.W} ${this.H}`; if (this.roofed !== key) { this.roofed = key; this.roof = this.cover ? Math.max(0, Math.min(this.H * 0.25, this.cover())) : 0; }
    // The anchor is measured on the pitch, after solving this frame's joints and camera.
    // Freeze it as the pitch disappears. Normalised coordinates also survive a DPR change.
    let anchor;
    if (n.gesture) {
      const v = this.see, h = this.goalFrame(n.i), fresh = this.goalShot !== n.shot;
      // (his face lies on his head as long as it is shown: measured anew for every picture; only the side he looks to stays)
      {
        const side = fresh ? h.side : this.anchor.side;
        this.goalShot = n.shot;
        this.anchor = { x: (h.x - v.x) / v.w, y: (h.y - v.y) / v.h, h: h.h / v.h, side, tilt: h.tilt };
      }
      anchor = this.anchor;
    }
    return this.closeups.draw(c, this.canvas.width, this.canvas.height, { ...n, ...w, anchor, top: this.roof * this.dpr }, this.reduced());
  }
  /** Before his photo comes, the pitch round his head gets darker (f.dusk = { i, k 0 .. 1 }): the light is on him, and the darker ground of the photo is no jump (the owner's "확대에서 사진으로 넘어가는 구간", 2026-12-25). */
  dusk(c, f) {
    const d = f.dusk, v = this.see, h = d && d.k > 0 && v && this.actors.men[d.i] ? this.goalFrame(d.i) : null; if (!h || !(h.h > 0)) return;
    const W = this.canvas.width, H = this.canvas.height, x = (h.x - v.x) / v.w * W, y = (h.y - v.y) / v.h * H, r = h.h / v.h * H, g = c.createRadialGradient(x, y, r * 0.9, x, y, Math.max(W, H) * 0.8);
    g.addColorStop(0, 'rgba(7,28,17,0)'); g.addColorStop(0.45, `rgba(7,28,17,${0.42 * d.k})`); g.addColorStop(1, `rgba(7,28,17,${0.74 * d.k})`);
    c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1; c.fillStyle = g; c.fillRect(0, 0, W, H); c.restore();
  }
  /** ... and while it comes or goes: laid over the match. */
  over(c, f) {
    const p = this.pass && this.pass.width === this.canvas.width && this.pass.height === this.canvas.height ? this.pass : (this.pass = this.sheet(this.canvas.width, this.canvas.height)), g = p && p.getContext('2d'); if (!g || !this.portrait(g, f)) return;
    const a = f.near.a, goal = f.near.gesture, k = goal && this.closeups.place;
    if (k) {
      // Only his head, with its own outline: hair, face and chin, cut softly at the neck. It is there at once and whole (his drawn head is left out, match()). Then his hands, over everything.
      const W = p.width, H = p.height;
      g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = 'destination-in'; g.translate(k.x, k.y); g.rotate(k.tilt || 0);
      const cut = g.createLinearGradient(0, k.size * 0.5, 0, k.size * 0.64); cut.addColorStop(0, 'rgba(0,0,0,1)'); cut.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = cut; g.fillRect(-4 * W, -4 * H, 8 * W, 8 * H); g.restore();
      c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1; c.drawImage(p, 0, 0);
      // (not before the picture is near him: from far his hands would stand in the grass below him)
      if (f.near.t > 0) this.closeups.hands.draw(c, k, W, H, goal, f.near.t * Math.max(1, Math.min(1.18, 1.46 / f.near.s)));
      return;
    }
    const u = goal ? Math.max(0, Math.min(1, (a - 0.17) / 0.66)) : a;
    c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = u * u * (3 - 2 * u); c.drawImage(p, 0, 0); c.globalAlpha = 1;
    if (goal && a > 0 && a < 1) {
      // A short focus pull hides the different eye spacing of the two drawings.
      // Downsample once, with no full-size filter or synchronous pixel readback.
      const h = 132, w = Math.round(h * p.width / p.height), focus = this.defocus;
      const small = focus && focus.width === w ? focus : (this.defocus = this.sheet(w, h));
      const blur = small && small.getContext('2d');
      if (blur) {
        blur.imageSmoothingQuality = 'high';
        blur.filter = 'blur(1.8px)';
        blur.drawImage(this.canvas, 0, 0, w, h);
        c.globalAlpha = Math.sin(Math.PI * a) ** 2; c.drawImage(small, 3, 3, w - 6, h - 6, 0, 0, p.width, p.height); c.globalAlpha = 1;
      }
    }
  }
  /** The colour of the shirt man i wears (a keeper has one of his own). */
  shirtOf(i) { const p = this.teams && this.teams[Math.floor(i / N)].players[i % N]; return this.ink[Math.floor(i / N)][p && p.pos === 'GK' ? 1 : 0].shirt[0]; }
  /** How much of the pitch the box shows at the usual distance: { w, h } in metres. */
  size() { return this.W && this.H ? { w: this.W / this.k0, h: this.H / this.k0 } : { w: CAM.w, h: CAM.h }; }
  /** For a story: where the picture stands now, as a `cam` { x, y, zoom }; where it will stand when the match itself is shown at the frame f; and where man i is drawn. */
  eye() { const v = this.see; return { x: v.x + v.w / 2, y: v.y + v.h / 2, zoom: v.w / this.size().w }; }
  home(f) { const s = this.size(), v = new Camera({ reduced: this.reduced, fx: () => 0, me: this.me }).follow({ ...f, cam: undefined }, 0, s.w, s.h); return { x: v.x + v.w / 2, y: v.y + v.h / 2, zoom: v.w / s.w }; }
  /** How often a foot of man i has come down on the grass so far, as drawn: his steps are heard when they are seen. */
  steps(i) { return (i >= 0 && this.actors.men[i].trod) || 0; }
  standsAt(i) { const m = this.actors.men[i]; return { x: m.x, y: m.y }; }
  /** From when on the picture may go near the scorer (s after the goal): his act is done as far as it needs the whole of him. NaN: nobody celebrates. */
  nearFrom() { return this.actors.nearFrom(); }
  /** What was heard of the bodies in a celebration since it was asked last: [{ do, p, i, x }] (match-sound.js mark). */
  heard() { return this.noises.length ? this.noises.splice(0) : NONE; }
  /** The camera goes near man i soon, as far as `zoom`: what is needed for his face is made meanwhile. */
  soon(i, zoom) { const m = this.actors.men[i]; if (m && m.who && zoom > 0) sharpHead(m.who, (m.u * this.k0 * this.dpr) / zoom); }
  /** These men will be seen from the front and from near, all of them (lineup.js): their faces are made ready, the first ones first; nobody: they are let go again. */
  fronts(men) { frontHeads(men.map((i) => this.whoIs(i)).filter(Boolean)); }
  /** Somebody's head is still on its way: until it is here he is drawn without his face. */
  waits() { return this.actors.men.some((m) => m.who && headComing(m.who)); }
  /** The middle of the head of man i as drawn. */
  headOf(i) { const j = this.actors.men[i].j; return { x: j.x[3], y: j.y[3] }; }
  /** From the pitch to the box (px). */
  px(x) { return (x - this.see.x) * (this.W / this.see.w); }
  py(y) { return (y - this.see.y) * (this.H / this.see.h); }

  /* ---------------------------------------------------------------- painting */

  /** The picture of the state as it stands: painting it again changes nothing. */
  paint() {
    if (this.f?.pov && this.pov && this.ctx && !this.reduced()) {
      this.pov.draw(this.ctx, this.canvas.width, this.canvas.height, this.f, this.t);
      return;
    }
    this.match(); if (this.f && this.f.dusk && this.ctx && this.W && this.H) this.dusk(this.ctx, this.f);
    if (this.f && this.f.near && (this.f.near.a < 1 || this.f.near.gesture) && this.ctx && this.W && this.H) this.over(this.ctx, this.f);
  }
  match() {
    const c = this.ctx, f = this.f;
    if (!f) return;
    if (!c || !this.W || !this.H) { this.sign(f, null); return; }
    if (f.near && f.near.a >= 1 && !f.near.gesture && this.portrait(c, f)) { c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0); this.sign(f, c); return; }
    const v = this.see, K = this.canvas.width / v.w, A = this.actors, B = A.ball;
    c.setTransform(K, 0, 0, K, -v.x * K, -v.y * K); c.globalAlpha = 1;
    // (after a goal the men run in the picture only: the light has to find the scorer where he is drawn)
    const at = A.party && A.party.who >= 0 ? { ...f, players: f.players.map((p, i) => ({ ...p, x: A.men[i].x, y: A.men[i].y, vx: A.men[i].vx, vy: A.men[i].vy, slides: A.slides(i) })) } : f;
    this.scenery.under(c, v, at, this.t);
    if (f.marks) this.way(c, f.marks, K);
    if (!this.hidden) {
      const seen = (m) => m.x > v.x - 6 && m.x < v.x + v.w + 6 && m.y > v.y - 3 && m.y < v.y + v.h + 12;
      this.reach(c, f);
      this.falls(c, f, K);
      // (all shadows are one stroke at a time: where two meet it gets no darker. The ball's own lies under it on the grass and runs away to the left and
      // down as it rises)
      for (const m of A.men) m.unseen = !seen(m);
      const wide = 1 + Math.min(0.5, B.z * 0.05), sx = B.x - 0.12 - B.z * 1.15, sy = B.y + 0.12 + B.z * 0.42;
      c.lineCap = c.lineJoin = 'round';
      for (const [w, a, top] of shadowsAt(K, this.fine)) {
        c.strokeStyle = `rgba(0,0,0,${a})`; c.lineWidth = SHADE_W * w; c.beginPath();
        for (const m of A.men) if (!m.unseen && !(f.gate && m.y < GATE.y)) shadeMan(c, m.j, top);
        for (const [dy, l] of [[-0.2, 0.5], [0, 0.72], [0.2, 0.5]]) { c.moveTo(sx - l * wide, sy + dy * wide); c.lineTo(sx + l * wide, sy + dy * wide); }
        c.stroke();
      }
      this.ring(c, f, K);
      // whoever stands further down is nearer to us - but in a crowd the man with the ball and my own man are not lost behind
      // someone who is only a step nearer. Nor is the ball: it lies over the feet of men a step in front of it, and who stands
      // in its way for longer is seen through.
      const list = this.order = this.order || [...A.men], has = f.ball.owner; for (const m of list) m.near = m.y + (m.i === has ? 1.6 : this.me >= 0 && m.i === f.ctl[this.me] ? 1.2 : 0); list.sort((a, b) => a.near - b.near);
      const held = B.mode[0] === 'h', gone = !(B.fast > 0) && Math.hypot(f.ball.vx, f.ball.vy) < 14;
      if (f.gate) this.gate(c, list, K);
      let done = false; const ball = () => { done = true; this.streak(c, B); drawBall(c, B.X, B.Y, Math.max(B.r, (BALL_PX * this.dpr) / K), B.m); };
      const focus = f.near && f.near.gesture ? A.men[f.near.i] : null;
      for (const m of list) {
        const his = m.i === has;
        if (!done && (his ? !A.before(m) : !held && B.y < m.y - 1.2)) ball();
        const hides = done && !his && Math.abs(B.X - m.x - m.shx) < 1.7 && B.Y > m.y - 6.8 && B.Y < m.y + 0.4;
        m.hid = hides && gone ? (m.hid || 0) + this.dt : 0; m.clear = Math.max(0, Math.min(1, (m.clear || 0) + (m.hid > 120 ? 1 : -1) * (this.dt / 160)));
        if (!m.unseen && m !== focus && !(f.gate && m.y < GATE.y)) this.man(c, m, K);
        if (his && held && !done) ball();
      }
      if (!done) ball();
      if (focus) {
        // Preserve the pitch lines and the other men behind him, with no second face in the blur.
        this.closeups.behind(f.near.shot, this.canvas.width, this.canvas.height, (g) => {
          g.drawImage(this.canvas, 0, 0, g.canvas.width, g.canvas.height);
        });
        // (his own drawn head is left out where his photo face comes: the owner's "겹쳐지는 문제 기존 얼굴(바꿔야 할 얼굴)과", 2026-12-25)
        focus.j.nohead = !this.reduced() && !!this.pictured && this.pictured(f.near.i, f.near.mood);
        this.man(c, focus, K); focus.j.nohead = false;
      }
    }
    this.scenery.over(c, v, at, this.t);
    // the last seconds of a close match: the edges of the picture grow dark, what is played stays as it is
    if (f.tense > 0) {
      const g = c.createRadialGradient(v.x + v.w / 2, v.y + v.h / 2, v.h * 0.42, v.x + v.w / 2, v.y + v.h / 2, v.w * 0.62); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,.5)');
      c.globalAlpha = f.tense * (this.reduced() ? 0.9 : 0.8 + 0.2 * Math.sin(this.t / 160)); c.fillStyle = g; c.fillRect(v.x - 1, v.y - 1, v.w + 2, v.h + 2); c.globalAlpha = 1;
    }
    if (this.flash !== null) {
      const a = 0.3 * Math.exp(-(this.t - this.flash) / 150);
      if (a > 0.01 && f.phase !== 'over') { c.globalAlpha = a; c.fillStyle = PAPER; c.fillRect(v.x - 1, v.y - 1, v.w + 2, v.h + 2); c.globalAlpha = 1; } else this.flash = null;
    }
    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.sign(f, c);
  }

  /** The tunnel the teams come out of before a match (f.gate, lineup.js), and those who are still in it. */
  gate(c, list, K) {
    if (GATE.y < this.see.y || GATE.y - GATE.h - 6 > this.see.y + this.see.h) return;
    tunnelBack(c); c.save(); inTunnel(c); let y = -Infinity; for (const m of [...list].sort((a, b) => a.y - b.y)) if (m.y < GATE.y) { if (y > -Infinity) tunnelShade(c, m.y - y); y = m.y; if (!m.unseen) this.man(c, m, K); }
    if (y > -Infinity) tunnelShade(c, GATE.y - y); c.restore();
    tunnelFront(c, this.kits.map((k) => k.shirt));
  }

  /** One man; who stands before the ball (m.clear, 0..1) is painted beside the picture first and has a soft hole there: the ball shows, he stays himself. */
  man(c, m, K) {
    const ink = this.ink[m.side][m.gk ? 1 : 0], no = this.nos[m.i];
    if (!(m.clear > 0.03)) { drawMan(c, m.j, ink, m.look, no, K, this.fine); return; }
    const size = Math.ceil(13 * K), x = Math.round((m.x - 6.5 - this.see.x) * K), y = Math.round((m.y - 10 - this.see.y) * K);
    if (!this.glass || this.glass.width < size) this.glass = this.sheet(size, size);
    const g = this.glass.getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, this.glass.width, this.glass.height); g.setTransform(K, 0, 0, K, -this.see.x * K - x, -this.see.y * K - y);
    drawMan(g, m.j, ink, m.look, no, K, this.fine);
    const B = this.actors.ball, r = B.r * 1.9, hole = g.createRadialGradient(B.X, B.Y, B.r * 0.9, B.X, B.Y, r);
    hole.addColorStop(0, 'rgba(0,0,0,.78)'); hole.addColorStop(1, 'rgba(0,0,0,0)');
    g.globalCompositeOperation = 'destination-out'; g.globalAlpha = m.clear; g.fillStyle = hole; g.fillRect(B.X - r, B.Y - r, 2 * r, 2 * r); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
    c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(this.glass, x, y); c.restore();
  }

  /** The passes of a replay on the grass: a line from boot to boot as far as the ball has come, and a number where each was played. */
  way(c, marks, K) {
    const line = Math.max(0.36, (2.6 * this.dpr) / K), r = Math.max(1.5, (10 * this.dpr) / K);
    c.lineCap = 'round';
    for (const [w, ink, a] of [[line * 2, INK, 0.4], [line, GOLD, 0.95]]) {
      c.strokeStyle = ink; c.lineWidth = w; c.globalAlpha = a; c.setLineDash([line * 3.2, line * 2.6]); c.beginPath();
      for (const m of marks) { const u = m.u, d = Math.hypot(m.x2 - m.x, m.y2 - m.y); if (d * u < r * 1.3) continue; const k = (r * 1.25) / d; c.moveTo(m.x + (m.x2 - m.x) * k, m.y + (m.y2 - m.y) * k); c.lineTo(m.x + (m.x2 - m.x) * u, m.y + (m.y2 - m.y) * u); }
      c.stroke();
    }
    c.setLineDash([]); c.globalAlpha = 1; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = `800 ${(r * 1.5).toFixed(2)}px "Gothic A1", "Pretendard", sans-serif`;
    for (const m of marks) { c.fillStyle = INK; c.beginPath(); c.arc(m.x, m.y, r, 0, TAU); c.fill(); c.fillStyle = GOLD; c.fillText(String(m.n), m.x, m.y + r * 0.1); }
  }

  /** How far my man reaches: in white a ball that nobody has - what touches the circle is his -, in yellow his tackle (the owner's "수비 태클 범위 노란색 원으로", 2026-12-21; white 2026-12-23). */
  reach(c, f) {
    if (this.me < 0 || f.story || f.phase !== 'play') return;
    const m = this.actors.men[f.ctl[this.me]], own = f.ball.owner, theirs = own >= 0 && Math.floor(own / N) !== this.me, r = theirs ? TACKLE_R : own < 0 ? HAND_R : 0, ink = theirs ? GOLD : PAPER;
    // (a ball that is nobody's for a moment only, between two feet, lights nothing up)
    this.lit = r ? Math.min(1, (this.lit || 0) + this.dt / 90) : 0; const a = this.lit;
    if (!(a > 0)) return;
    c.beginPath(); c.arc(m.x, m.y, r, 0, TAU); c.globalAlpha = (theirs ? 0.14 : 0.2) * a; c.fillStyle = ink; c.fill();
    c.globalAlpha = 0.95 * a; c.strokeStyle = ink; c.lineWidth = theirs ? 0.24 : 0.3;
    c.stroke(); c.globalAlpha = 1;
  }

  /**
   * Where a ball in the air comes down (the user's "공의 낙화 지점도 표시되게", 2026-12-23): a yellow
   * cross and a ring that closes on it as the ball falls, both lying on the grass as we see it from the side ("옆에서 보는 원").
   */
  falls(c, f, K) {
    const b = f.ball;
    this.land = f.story || f.phase !== 'play' || b.owner >= 0 ? null : fallOf(this.land, b, this.dt);
    const at = this.land;
    if (!at) { this.high = 0; return; }
    if (at.n < 2 || at.x < 0.5 || at.x > FIELD.w - 0.5 || at.y < 0.5 || at.y > FIELD.h - 0.5) return;
    this.high = Math.min(1, (this.high || 0) + this.dt / 90);
    const r = 0.95 + Math.min(1.6, at.t) * 1.5, thin = Math.max(0.26, (2.2 * this.dpr) / K), q = 0.75, flat = 0.5;
    c.lineCap = 'round'; c.globalAlpha = 0.95 * this.high;
    for (const [w, ink] of [[thin + Math.max(0.22, (1.8 * this.dpr) / K), INK], [thin, GOLD]]) {
      c.strokeStyle = ink; c.lineWidth = w; c.beginPath(); c.ellipse(at.x, at.y, r, r * flat, 0, 0, TAU);
      c.moveTo(at.x - q, at.y - q * flat); c.lineTo(at.x + q, at.y + q * flat); c.moveTo(at.x + q, at.y - q * flat); c.lineTo(at.x - q, at.y + q * flat); c.stroke();
    }
    c.globalAlpha = 1;
  }

  /** My man stands in a ring with a point where he looks; the next one between four corners. Known by their shape, not by a colour. */
  ring(c, f, K) {
    if (this.me < 0 || f.story || f.phase === 'over' || f.phase === 'goal') return;
    const A = this.actors, m = A.men[f.ctl[this.me]], n = f.next[this.me], thin = Math.max(0.3, (2.4 * this.dpr) / K), edge = thin + Math.max(0.24, (2 * this.dpr) / K);
    c.lineCap = 'butt';
    if (n >= 0 && n !== m.i && f.phase === 'play') {
      const o = A.men[n], rx = 2.05, ry = rx * KY * 1.08, t = thin * 0.72;
      for (const [w, ink, g] of [[t + edge - thin, INK, 0.06], [t, PAPER, 0]]) {
        c.strokeStyle = ink; c.lineWidth = w; c.beginPath();
        for (let q = 0; q < 4; q++) { const a = (q * TAU) / 4 + TAU / 8 - 0.34; c.moveTo(o.x + rx * Math.cos(a - g), o.y + ry * Math.sin(a - g)); c.ellipse(o.x, o.y, rx, ry, 0, a - g, a + 0.68 + g); }
        c.stroke();
      }
    }
    const free = f.phase === 'play' && f.ball.owner < 0, rx = free ? HAND_R : 2.35, ry = free ? HAND_R : rx * KY * 1.08, a = m.aim, gap = 0.42, tx = m.x + Math.cos(a) * rx, ty = m.y + Math.sin(a) * ry, l = Math.hypot(Math.cos(a), KY * Math.sin(a)), ux = Math.cos(a) / l, uy = (KY * Math.sin(a)) / l;
    for (const [w, ink, g, s] of [[edge, INK, 0.05, 0.28], [thin, PAPER, 0, 0]]) {
      if (!free) { c.strokeStyle = ink; c.lineWidth = w; c.beginPath(); c.ellipse(m.x, m.y, rx, ry, 0, a + gap - g, a + TAU - gap + g); c.stroke(); }   // (a loose ball: the circle he catches it with is his ring)
      const f0 = 0.95 + s * 1.6, b0 = 0.1 + s, h = 0.62 + s;
      c.fillStyle = ink; c.beginPath(); c.moveTo(tx + ux * f0, ty + uy * f0); c.lineTo(tx - ux * b0 - uy * h, ty - uy * b0 + ux * h); c.lineTo(tx - ux * b0 + uy * h, ty - uy * b0 - ux * h); c.closePath(); c.fill();
    }
  }

  /** Behind a hard ball: a tail that thins out. */
  streak(c, B) {
    const T = B.trail, n = T.length;
    if (!(B.fast > 0) || n < 3) return;
    const [x1, y1] = T[n - 1], [x0, y0] = T[0], d = Math.hypot(x1 - x0, y1 - y0) || 1, ux = (x1 - x0) / d, uy = (y1 - y0) / d, w = B.r * 0.72;
    c.fillStyle = PAPER; c.globalAlpha = 0.5 * B.fast; c.beginPath(); c.moveTo(x1 - uy * w, y1 + ux * w);
    for (let i = n - 2; i >= 0; i--) { const g = (w * i) / (n - 1); c.lineTo(T[i][0] - uy * g, T[i][1] + ux * g); }
    for (let i = 0; i < n; i++) { const g = (w * i) / (n - 1); c.lineTo(T[i][0] + uy * g, T[i][1] - ux * g); }
    c.closePath(); c.fill(); c.globalAlpha = 1;
  }

  /* ---------------------------------------------------------------- signs for the hand: in pixels of the box */

  /** Everything that is written over the picture; this.boxes = where it stands. It keeps off the ball and off the bodies. */
  sign(f, c) {
    const me = this.me, A = this.actors, B = A.ball, k = this.W ? this.W / this.see.w : 0;
    this.boxes = [];
    const said = this.marked = { mine: '', opp: '', next: '', offs: [], gauge: null };
    if (this.hidden || !this.teams) { this.spot.hidden = true; return; }
    if (c && f.names > 0) this.row(c, f, k);
    if (c && this.named && me < 0 && !f.story && f.phase === 'play' && f.ball.owner >= 0) this.holder(c, f, k);
    if (me < 0 || f.story || f.phase === 'over') { this.spot.hidden = true; if (c && !f.story) this.styles(c, f, k, [0, 0, 0, 0]); return; }
    const own = f.ball.owner, mine = f.ctl[me], ours = own >= 0 && Math.floor(own / N) === me, next = f.phase === 'play' && ours ? f.next[me] : -1, name = (i) => this.teams[Math.floor(i / N)].players[i % N].name;
    said.mine = name(mine); said.opp = own >= 0 && !ours ? name(own) : ''; said.next = next >= 0 && next !== mine ? name(next) : '';
    // where nothing may be written: the men, and the ball above all
    A.men.forEach((m, n) => { const b = this.bodies[n]; b[0] = this.px(m.x - 1.35); b[1] = this.py(m.y - 6.3); b[2] = 2.7 * k; b[3] = 6.9 * k; b[4] = m.i; });
    const r = Math.max(B.r * k, BALL_PX) + 3, ball = [this.px(B.X) - r, this.py(B.Y) - r, 2 * r, 2 * r], size = this.W >= ROOM ? Math.round(Math.min(21, Math.max(14, this.W / 92))) : 13;
    // the man with the ball: a small arrow over his head
    if (c && own >= 0 && f.phase !== 'goal') { const j = A.men[own].j; this.arrow(c, this.px(j.x[3]), this.py(j.y[3] - (A.men[own].look.head ? 1.95 : 1.55)) - (this.reduced() ? 0 : 1.5 * Math.sin(this.t / 170)), Math.max(5, 0.72 * k), ours ? PAPER : this.kits[1 - me].shirt); }
    if (f.phase !== 'goal') {
      this.gauge(c, f, mine, k, said, ball);
      if (c && !f.hand) this.strap(c, 'mine', mine, said.mine, GOLD, PLATE, size, k, ball);
      if (c && said.opp) this.strap(c, 'opp', own, said.opp, '#ffffff', PLATE_OPP, size, k, ball);
      if (c && said.next) this.strap(c, 'next', next, said.next, '#ffffff', PLATE, size, k, ball);
    } else this.spot.hidden = true;
    if (f.phase === 'play') this.away(c, f, said, size, ball);
    if (c) this.styles(c, f, k, ball);
  }

  /** A scene in which the names count: the arrow over the man with the ball and his name, gold for the home side. */
  holder(c, f, k) {
    const A = this.actors, B = A.ball, i = f.ball.owner, s = Math.floor(i / N), j = A.men[i].j, r = Math.max(B.r * k, BALL_PX) + 3;
    A.men.forEach((m, n) => { const b = this.bodies[n]; b[0] = this.px(m.x - 1.35); b[1] = this.py(m.y - 6.3); b[2] = 2.7 * k; b[3] = 6.9 * k; b[4] = m.i; });
    this.arrow(c, this.px(j.x[3]), this.py(j.y[3] - (A.men[i].look.head ? 1.95 : 1.55)), Math.max(6, 0.72 * k), this.kits[s].shirt);
    this.strap(c, s ? 'opp' : 'mine', i, this.teams[s].players[i % N].name, s ? '#ffffff' : GOLD, s ? PLATE_OPP : PLATE, this.W >= ROOM ? 17 : 14, k, [this.px(B.X) - r, this.py(B.Y) - r, 2 * r, 2 * r]);
  }

  /** The names of those who stand in the row before the match, each under his boots, while the picture goes along them (f.names = how full they show, lineup.js). Where it is narrow the name alone, without his place. */
  row(c, f, k) {
    const size = this.W >= ROOM ? Math.round(Math.min(21, Math.max(14, this.W / 92))) : 13, room = ROW.gap * k - 4; c.globalAlpha = f.names;
    this.actors.men.forEach((m, i) => {
      const x = this.px(m.x), y = this.py(m.y) + 0.85 * k; if (x < -room || x > this.W + room) return;
      const p = this.teams[m.side].players[i % N], ink = i === f.stars[m.side] ? GOLD : '#ffffff'; let s = this.word(`${p.pos} ${p.name}`, ink, PLATE, size); if (s.w > room) s = this.word(p.name, ink, PLATE, size);
      const w = Math.min(s.w, room); c.drawImage(s.pic, x - w / 2, Math.min(y, this.H - s.h - 3), w, s.h);
    });
    c.globalAlpha = 1;
  }

  arrow(c, x, y, s, ink) {
    for (const [g, fill] of [[2.2, INK], [0, ink]]) { c.fillStyle = fill; c.beginPath(); c.moveTo(x, y + s * 0.95 + g * 1.7); c.lineTo(x - s - g * 1.5, y - s * 0.55 - g); c.lineTo(x + s + g * 1.5, y - s * 0.55 - g); c.closePath(); c.fill(); }
  }

  /** A word on a strap, painted once and kept: { pic, w, h }, w and h in px of the box. */
  word(text, ink, paper, size) {
    const key = `${text}|${ink}|${paper}|${size}`;
    let s = this.words.get(key);
    if (s) return s;
    const font = `800 ${size}px "Gothic A1", "Pretendard", sans-serif`; this.ctx.font = font;
    const w = Math.ceil(this.ctx.measureText(text).width) + size, h = size + 7, pic = this.sheet(w * this.dpr, h * this.dpr), g = pic.getContext('2d');
    g.scale(this.dpr, this.dpr); g.fillStyle = paper; pill(g, 0, 0, w, h); g.fill();
    g.font = font; g.fillStyle = ink; g.textBaseline = 'middle'; g.textAlign = 'center'; g.fillText(text, w / 2, h / 2 + size * 0.06);
    if (this.words.size > 80) this.words.clear();
    this.words.set(key, s = { pic, w, h });
    return s;
  }

  /**
   * Where something of w x h px stands beside man i: under his feet (`high`: beside his head), or where there is room - never on
   * the ball, not on a body if any of the places is free. It goes with him and stays in its place as long as that does; to another
   * one it does not travel over the bodies: it goes out here and comes up there. [left, top, how full it shows]
   */
  beside(id, i, w, h, k, ball, high = false) {
    const m = this.actors.men[i], x = this.px(m.x), y = this.py(m.y), P = this.places, low = y + (id === 'mine' ? 2.7 * k + 2 * Math.max(6, Math.min(9, 0.78 * k)) + 8 : Math.max(1.9 * k, 9)), side = 2.3 * k + 4;
    const spots = high ? [[x + 1.7 * k + 2, y - 6.4 * k], [x - 1.7 * k - 2 - w, y - 6.4 * k], [x - w / 2, y - 8.6 * k - h], [x + side, y - 3.4 * k], [x - side - w, y - 3.4 * k], [x - w / 2, low]] : [[x - w / 2, low], [x + side * 0.8, low - 4], [x - side * 0.8 - w, low - 4], [x + side, y - 3.4 * k], [x - side - w, y - 3.4 * k], [x - w / 2, y - 8.6 * k - h], [x - w / 2, low + h + 3]];
    const o = P[id] && P[id].i === i ? P[id] : (P[id] = { i, n: -1, a: 0, t: 0 }); let best = 0, least = Infinity, here = 0;
    spots.forEach(([l, t], n) => { const cost = this.covers(l, t, w, h, ball) * 40 + n * 0.35; if (n === o.n) here = cost; if (cost < least) { least = cost; best = n; } });
    if (o.n < 0) o.n = o.to = best;
    // (a small gain is not worth the way, and nothing hops to and fro)
    if (o.to === o.n && best !== o.n && here - least > 3 && (this.t - o.t > 400 || here > 24)) { o.to = best; o.t = this.t; }
    const out = o.to !== o.n || here > 26, g = this.dt / 70; o.a = Math.max(0, Math.min(1, o.a + (out ? -g : g)));
    if (o.a <= 0 && o.to !== o.n) o.n = o.to;
    const l = Math.max(2, Math.min(this.W - w - 2, spots[o.n][0])), t = Math.max(2, Math.min(this.H - h - 2, spots[o.n][1])), bx = ball[0] + ball[2] / 2, by = ball[1] + ball[3] / 2, r = ball[2] / 4;
    // (a hard ball is there before anything could fade: what would lie on it is gone at once)
    if (bx > l - r && bx < l + w + r && by > t - r && by < t + h + r) o.a = 0;
    return [l, t, o.a];
  }

  /** The name of man i near him. */
  strap(c, id, i, text, ink, paper, size, k, ball) {
    const m = this.actors.men[i], g = this.see; if (m.x < g.x || m.x > g.x + g.w || m.y < g.y || m.y > g.y + g.h + 5) return;   // (outside the picture a tab at the edge says it)
    const s = this.word(text, ink, paper, size), [x, y, a] = this.beside(id, i, s.w, s.h, k, ball);
    if (a < 0.06) return;
    c.globalAlpha = a; c.drawImage(s.pic, x, y, s.w, s.h); c.globalAlpha = 1;
    this.boxes.push([x, y, s.w, s.h, id]);
  }

  /** How much of a box lies over the ball (counts most), over men, over what is written already, or outside: 0 = nothing. */
  covers(l, t, w, h, ball) {
    const over = (b, grow) => Math.max(0, Math.min(l + w, b[0] + b[2] + grow) - Math.max(l, b[0] - grow)) * Math.max(0, Math.min(t + h, b[1] + b[3] + grow) - Math.max(t, b[1] - grow));
    let sum = over(ball, 2) * 3;
    for (const b of this.bodies) sum += over(b, 0);
    for (const b of this.boxes) sum += over(b, 1) * 1.5;
    return (sum + (Math.max(0, -l) + Math.max(0, l + w - this.W) + Math.max(0, -t) + Math.max(0, t + h - this.H)) * 14) / (w * h);
  }

  /**
   * Under the feet of the man I steer, always, as before the new look (the user's "게이지는 선수 밑에 항상 표시되게 전처럼",
   * 2026-12-23): above, how hard the kick is that is being gathered - paper as long as it is a pass, gold from the shot on; the
   * mark says where that is -, below it how far the next dribble is (green = ready). It never leaves its place.
   */
  gauge(c, f, i, k, said, ball) {
    const m = this.actors.men[i], hand = f.hand || null, ready = f.drb[this.me], w = Math.max(44, Math.min(84, 6.2 * k)), h = Math.max(6, Math.min(9, 0.78 * k)), gap = 3, all = 2 * h + gap;
    const x = Math.max(2, Math.min(this.W - w - 2, this.px(m.x) - w / 2)), y = Math.max(2, Math.min(this.H - all - 2, this.py(m.y) + 2.7 * k)), at = this.spot.style;
    this.spot.hidden = false; said.gauge = { shot: hand ? hand.power : 0, isShot: !!hand && !!hand.shot, drb: ready };
    at.left = `${(this.W ? (x / this.W) * 100 : 50).toFixed(2)}%`; at.top = `${(this.H ? (y / this.H) * 100 : 50).toFixed(2)}%`; at.width = `${w.toFixed(0)}px`; at.height = `${all.toFixed(0)}px`;
    if (!c) return;
    this.boxes.push([x, y, w, all, 'gauge']);
    // (a ball under it is still seen)
    const over = ball[0] < x + w && ball[0] + ball[2] > x && ball[1] < y + all && ball[1] + ball[3] > y;
    c.globalAlpha = over ? 0.45 : 1;
    [[hand ? hand.power : 0, hand && hand.shot ? GOLD : PAPER], [ready, ready >= 1 ? GREEN : DRY]].forEach(([share, ink], n) => {
      const top = y + n * (h + gap);
      c.fillStyle = 'rgba(255,255,255,.62)'; pill(c, x - 1, top - 1, w + 2, h + 2); c.fill();
      c.fillStyle = INK; pill(c, x, top, w, h); c.fill();
      if (share > 0.02) { c.save(); pill(c, x, top, w, h); c.clip(); c.fillStyle = ink; c.fillRect(x, top, w * Math.min(1, share), h); c.restore(); }
      if (!n) { c.fillStyle = PAPER; c.fillRect(x + w * SHOT_FROM - 1, top, 2, h); }
    });
    c.globalAlpha = 1;
  }

  /**
   * My team-mates outside the picture: a tab at the edge that points to each, with his name (the owner's "화면 내에 없는
   * 우리팀 선수는 화살표로 표시 이름이랑 같이", 2026-12-21). Two never lie on each other, none on the ball.
   */
  away(c, f, said, size, ball) {
    const v = this.see, me = this.me, W = this.W, H = this.H, tabs = [];
    for (let q = 0; q < N; q++) {
      const m = this.actors.men[me * N + q], x = m.x, y = m.y - 2.6, who = this.teams[me].players[q].name;
      if (x > v.x && x < v.x + v.w && y > v.y - 1 && y < v.y + v.h + 1.5) continue;
      said.offs.push(who);
      if (!c) continue;
      const s = this.word(who, '#ffffff', 'rgba(0,0,0,0)', size - 1), w = s.w + 13, h = s.h, px = this.px(x), py = this.py(y), left = px < 0, right = px > W, up = py < 0;
      tabs.push({ q, s, w, h, left, right, up, x: left ? 0 : right ? W - w : Math.max(4, Math.min(W - w - 4, px - w / 2)), y: left || right ? Math.max(4, Math.min(H - h - 4, py - h / 2)) : up ? 0 : H - h });
    }
    // one after the other along their edge, each as near to his place as there is room; those above and below stand between the ones at the sides
    const side = (t) => t.left || t.right, line = (list, at, size, lo, hi) => {
      list.sort((p, q) => p[at] - q[at]);
      let from = lo, to = hi; for (const t of list) { t[at] = Math.max(t[at], from); from = t[at] + t[size] + 3; }
      for (const t of list.reverse()) { t[at] = Math.min(t[at], to - t[size]); to = t[at] - 3; }
    };
    for (const q of ['left', 'right']) line(tabs.filter((t) => t[q]), 'y', 'h', 4, H - 4);
    for (const up of [true, false]) {
      const near = tabs.filter((t) => side(t) && (up ? t.y < t.h + 3 : t.y > H - 2 * t.h - 3));
      line(tabs.filter((t) => !side(t) && t.up === up), 'x', 'w', Math.max(4, ...near.filter((t) => t.left).map((t) => t.w + 3)), Math.min(W - 4, ...near.filter((t) => t.right).map((t) => t.x - 3)));
    }
    tabs.forEach((t) => {
      if (t.x < ball[0] + ball[2] + 6 && ball[0] < t.x + t.w + 6 && t.y < ball[1] + ball[3] + 6 && ball[1] < t.y + t.h + 6) return;
      const dir = t.left ? Math.PI : t.right ? 0 : t.up ? -Math.PI / 2 : Math.PI / 2, ax = t.right ? t.x + t.w - 7 : t.x + 7, ay = t.y + t.h / 2;
      // (a man at the edge shows through the tab that lies on him)
      const on = this.bodies.some((b) => b[0] + b[2] / 2 > 0 && b[0] + b[2] / 2 < W && b[1] + b[3] > 0 && b[1] < H && b[0] < t.x + t.w && b[0] + b[2] > t.x && b[1] < t.y + t.h && b[1] + b[3] > t.y), thin = this.thin; thin[t.q] = Math.max(0, Math.min(1, (thin[t.q] || 0) + (on ? 1 : -1) * (this.dt / 160))); c.globalAlpha = 1 - 0.5 * thin[t.q];
      c.fillStyle = PLATE; pill(c, t.x, t.y, t.w, t.h); c.fill(); c.drawImage(t.s.pic, t.right ? t.x : t.x + 13, t.y, t.s.w, t.s.h);
      c.fillStyle = GOLD; c.beginPath(); for (const o of [0, 2.3, -2.3]) { const X = ax + Math.cos(dir + o) * 5, Y = ay + Math.sin(dir + o) * 5; if (o) c.lineTo(X, Y); else c.moveTo(X, Y); } c.closePath(); c.fill();
      c.globalAlpha = 1; this.boxes.push([t.x, t.y, t.w, t.h, 'tab']);
    });
  }

  /** The logos of the 플레이스타일 at work stand beside their players for LOGO_MS (mine and the other side's), as every sign off the ball. */
  styles(c, f, k, ball) {
    this.logos = this.logos.filter((l) => this.t - l.t0 < LOGO_MS && f.phase !== 'over' || void (this.places[`logo${l.i}`] = null));
    const size = this.W >= ROOM ? 26 : 21;
    for (const l of this.logos) {
      const t = this.t - l.t0, all = l.ids.length * (size + 2), grow = this.reduced() ? 1 : t < 210 ? 0.5 + 0.65 * Math.min(1, t / 170) : Math.max(1, 1.15 - (t - 210) / 700), left = Math.min(1, (LOGO_MS - t) / 260), s = size * grow;
      const [x, y0, a] = this.beside(`logo${l.i}`, l.i, all, size, k, ball, true), y = y0 - (1 - left) * 8; if (a < 0.06) continue;
      c.globalAlpha = Math.max(0, left) * a;
      l.ids.forEach((id, n) => { const p = this.logo(id); if (p) c.drawImage(p, x + n * (size + 2) + (size - s) / 2, y + (size - s) / 2, s, s); });
      c.globalAlpha = 1; this.boxes.push([x, y, all, size, 'logo']);
    }
  }
  /** A logo as a picture; null until the browser has read it. */
  logo(id) {
    let p = this.sprites.get(id);
    if (!p) { p = this.doc.createElement('img'); p.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(styleLogoSVG(id, { title: false }).replace('<svg ', '<svg width="78" height="78" '))}`; this.sprites.set(id, p); }
    return p.complete && p.naturalWidth ? p : null;
  }

  /* ---------------------------------------------------------------- for tests */

  /**
   * window.__ldtView: what is on the screen right now, read from the drawing's own numbers (metres on the pitch; MATCH_CONTRACT.md
   * "What the view says of itself"). For tests; the game itself never reads it.
   */
  publish() {
    const A = this.actors;
    this.said = this.win.__ldtView = {
      drawn: () => ({ players: A.men.map((m) => ({ x: m.x + m.shx, y: m.y + m.shy, deg: faceDeg(Math.atan2(Math.sin(m.aim) * KY, Math.cos(m.aim))) })), ball: { x: A.ball.X, y: A.ball.Y } }),
      view: () => { const r = this.box.getBoundingClientRect(), v = this.see; return { stage: [r.left, r.top, r.width, r.height], x: v.x, y: v.y, w: v.w, h: v.h, k: r.width / v.w }; },
      sizes: () => ({ ball: Math.max(A.ball.r, this.W ? (BALL_PX * this.see.w) / this.W : 0), body: 2.6 }),
      body: (i) => { const j = A.men[i].j, l = Math.min(...j.x), r = Math.max(...j.x), t = Math.min(...j.y), b = Math.max(...j.y); return [(l + r) / 2, (t + b) / 2, Math.hypot(r - l, b - t) / 2 + 0.5]; },
      pose: (i) => A.saying(i),
      feet: (i) => A.footprints(i),
      me: () => (this.f && this.me >= 0 && !this.f.story ? this.f.ctl[this.me] : -1),
      marks: () => ({ ...this.marked }),
      hideActors: (on) => { this.hidden = !!on; this.paint(); return true; },
      hud: () => { const r = this.box.getBoundingClientRect(); return this.boxes.map(([x, y, w, h]) => [r.left + x, r.top + y, w, h].map((n) => Math.round(n * 10) / 10)); },
      pitchLines,
    };
  }

  destroy() {
    if (this.watch) this.watch.disconnect();
    if (this.dots) this.dots.removeEventListener('change', this.onDots);
    if (this.doc.fonts && this.doc.fonts.removeEventListener) this.doc.fonts.removeEventListener('loadingdone', this.fresh);
    if (this.canvas.removeEventListener) this.canvas.removeEventListener('contextrestored', this.back);
    if (this.win.__ldtView === this.said) delete this.win.__ldtView;
    if (this.pov) this.pov.destroy();
    this.scenery.destroy(); this.closeups.destroy(); this.sprites.clear(); this.words.clear(); this.canvas.remove(); this.spot.remove(); this.ctx = null;
  }
}
