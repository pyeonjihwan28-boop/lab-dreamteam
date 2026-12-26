// snd/match-sound.js - what a match sounds like: createMatchSound() hears its events and its mood. MATCH_CONTRACT.md "Sound"
// is the agreement. Here stands what is heard when; how a sound is made is sounds.js, how the ground answers crowd.js.
// It plays through the game's sound (desk.js). Where there is none (the tests in node) it asks sfx() for the same names.

import { FIELD, N } from '../live-sim.js';
import { DESK } from './desk.js';

/** Metres of the pitch in a real one: a near miss is told in tenths of them. */
const NEAR = 25;                 // tenths of a metre past the frame: what still makes a ground cry out
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/** What scene() is told of a frame: me = my side (-1: nobody's), left = seconds to play, venue = where it is played. */
export function sceneOf(f, { me, left, venue }) {
  const k = f.ball.owner, mine = me >= 0 ? f.players[f.ctl[me]] : null;
  return {
    phase: f.phase, danger: f.danger, possession: k < 0 ? -1 : Math.floor(k / N), score: f.score, time: f.clock, left, pace: mine ? Math.hypot(mine.vx, mine.vy) : 0, run: !!mine && !!mine.run, venue,
    man: mine ? f.ctl[me] : -1, has: !!mine && k === f.ctl[me], men: f.players, ball: [f.ball.x, f.ball.y], win: f.win,
  };
}

/**
 * o = { sfx(name) (the shell's effects), me (my side 0 | 1) }. What it can do:
 *   event(ev)       something happened, at the moment it is drawn (an event of a frame, told once)
 *   scene(s)        how the match stands (sceneOf), before every picture: { phase, danger -1..1 (+ the home side attacks),
 *                   possession 0 | 1 | -1, score [home, away], time (s played), left (s to play), pace, run (how fast my man
 *                   runs, m/s, and whether he sprints: his steps), venue, man (which one he is, -1), has (the
 *                   ball is his), men (the players of the frame), ball [x, y], win (the side that has won, -1) }. s.step,
 *                   when the picture counts them: the steps he has made, so that his feet are heard as they come down
 *   mark(m)         what a body does in a celebration (match-view.js heard)
 *   stop()          the match is over (what sounds sinks by itself) or left (it fades at once)
 */
export function createMatchSound({ sfx, me = 0 }) {
  const mine = (i) => i >= 0 && Math.floor(i / N) === me;
  const play = (name, o) => { const d = DESK.now; if (d) d.play(name, o); else sfx(name); };
  const panOf = (x) => clamp((x / FIELD.w - 0.5) * 0.9, -0.5, 0.5);
  const clock = () => (typeof performance !== 'undefined' ? performance.now() : 0);
  let ended = false, asked = false, drawn = 0, stride = 0.6, foot = 0, counted = null, look = [], acts = [], told = 0, clockWas = 0;

  /** Far from the ball and from my man things are softer: nobody looks there (dB). */
  const away = (q) => (look.length ? -clamp((Math.min(...look.map(([x, y]) => Math.hypot(q.x - x, q.y - y))) - 10) * 0.35, 0, 14) : 0);
  /** What is heard again in a replay: the ball and the bodies, a little softer. Nobody whistles, and the ground has had its say. */
  const REPLAYED = { goal: '', own: '', shot: 'shot', finesse: 'finesse', power: 'power', chip: 'chip', volley: 'volley', header: 'header', pass: 'pass', through: 'through', lob: 'lob', long: 'long', net: 'net', post: 'post', bar: 'bar', touch: 'touch', bounce: 'bounce', catch: 'catch', parry: 'parry' };

  function event(ev) {
    const k = ev.name, p = ev.power, o = { power: p, pan: panOf(ev.x) };
    if (ev.n <= told) { if (REPLAYED[k]) play(REPLAYED[k], { ...o, lift: -4 }); return; }
    if (ev.n) told = ev.n;
    // the page was out of sight: what happened meanwhile is not told in one breath
    if (drawn && clock() - drawn > 1200 && k !== 'end' && k !== 'whistle') return;
    switch (k) {
      case 'pass': case 'through': case 'lob': case 'long': case 'punt': play(k, o); return;
      case 'throw': play('scuff', o); return;
      case 'shot': case 'finesse': case 'power': case 'chip': case 'volley': case 'header':
        play(k, o);
        if (!ev.extra) play('crowdShot', { power: p, mine: mine(ev.actor) });
        return;
      // the ball has come to one of mine: that is when the next press counts, so it is heard a little better
      case 'touch': play(ev.extra === 2 ? 'deflect' : 'touch', { ...o, lift: ev.extra !== 2 && mine(ev.actor) ? 2.5 : 0 }); return;
      case 'bounce': case 'board': play(k, o); return;
      case 'post': case 'bar': play(k, o); play('crowdFrame', { mine: mine(ev.actor) }); return;
      case 'catch': case 'parry': play(k, o); if (ev.extra) play('crowdSave', { power: p, mine: mine(ev.actor) }); return;
      case 'steal': play(ev.extra ? 'tackle' : 'deflect', o); if (ev.extra && mine(ev.actor)) play('crowdFine', { power: 1 }); return;
      case 'slide': play('slide', o); if (ev.extra) { play('tackle', o); if (mine(ev.actor)) play('crowdFine', { power: 1 }); } return;
      case 'clash': play('clash', { ...o, lift: away(ev) }); return;
      case 'dribble': play('turn', o); play('touch', { ...o, power: 0.25 }); if (mine(ev.actor)) play('crowdFine', { power: 1 }); return;
      case 'miss': {
        const near = 1 - ev.extra / NEAR;
        if (near > 0) { play('whiz', o); play('crowdNear', { near, mine: mine(ev.actor) }); } else play('crowdWide', { mine: mine(ev.actor) });
        return;
      }
      case 'lineup': play('crowdLineup'); return;
      case 'whistle': play(ev.extra ? 'whistleStart' : 'whistleAgain'); if (ev.extra) play('crowdBegin', { power: 1 }); return;
      case 'net': play('net', o); return;
      case 'goal': case 'own': {
        const ours = ev.extra === (me < 0 ? 0 : me);
        play(ours ? 'crowdGoal' : 'crowdAgainst');
        later('whistleGoal', 0.35);
        if (DESK.now) DESK.now.dip(ours ? 0.45 : 0.7, ours ? 4 : 3);
        return;
      }
      case 'late': play('crowdLate'); return;
      case 'extra': play('whistleAgain'); play('crowdExtra'); return;
      case 'pens': play('whistleAgain'); play('crowdPens'); return;
      case 'pkin': case 'pkno': {
        const inside = k === 'pkin';
        play(inside ? 'net' : 'parry', { ...o, power: 0.6 });
        play('crowdKick', { mine: me < 0 ? inside : inside === mine(ev.actor) });
        return;
      }
      case 'end': ended = asked = true; play('whistleEnd'); if (DESK.now) DESK.now.whistled(2.2); return;
      default: // a word of a newer engine, or one that makes no sound of its own (style, danger)
    }
  }
  function later(name, s) { const d = DESK.now; if (d) d.play(name, { after: s }); else sfx(name); }

  /**
   * What bodies do without an event of their own: a foot thrust at the ball that comes too late, a slide, a man who goes down, a
   * keeper who leaps and lands; my own man a little louder than the rest. begin = heard as the act begins, down = [so many
   * seconds into it he hits the grass, how hard].
   */
  const BODY = { tackle: { begin: 'lunge' }, slide: { begin: 'slide' }, dive: { begin: 'scuff', down: [0.45, 0.6] }, fall: { down: [0.22, 0.8] } };
  function bodies(s) {
    if (!s.men || !DESK.now) return;
    for (let i = 0; i < s.men.length; i++) {
      const m = s.men[i], a = m.act, was = acts[i], what = a && BODY[a.kind];
      if (!what) { acts[i] = null; continue; }
      const fresh = !was || was.kind !== a.kind || a.t < was.t - 0.02, it = fresh ? { kind: a.kind, t: a.t, down: false } : was, o = { pan: panOf(m.x), lift: away(m) - (i === s.man ? 0 : 4) };
      acts[i] = it; it.t = a.t;
      if (fresh && what.begin && a.t < 0.2) play(what.begin, { ...o, power: 0.5 });
      if (what.down && !it.down && a.t >= what.down[0]) { it.down = true; if (a.t < what.down[0] + 0.2) play('fall', { ...o, power: what.down[1] }); }
    }
  }

  /** My man's steps: two to a stride, which is as long as the drawn one (view/actors.js stride). */
  function steps(s, dt) {
    if (s.phase !== 'play' || s.pace < 1.2) { stride = 0.6; counted = null; return; }
    let due = false;
    if (typeof s.step === 'number') { due = counted !== null && s.step !== counted; counted = s.step; }
    else { stride += (dt * 2 * s.pace) / (1.25 + 0.37 * s.pace); if (stride >= 1) { stride %= 1; due = true; } }
    if (!due || !DESK.now) return;
    foot = 1 - foot;
    const pan = clamp(panOf(s.man >= 0 ? s.men[s.man].x : FIELD.w / 2) + (foot ? 0.05 : -0.05), -0.5, 0.5);
    play('step', { power: clamp(s.pace / 14 + (s.run ? 0.25 : 0), 0, 1), pan });
    // with the ball at his feet he pushes it on with every second step
    if (s.has && foot) play('tap', { power: clamp(s.pace / 14, 0, 1), pan });
  }

  /** What a body does in a celebration (view/cele.js MARKS): m = { do, p, i, x }. */
  const MARK = { land: ['fall', 'scuff'], slide: ['slide'], turf: ['scuff'], hit: ['clash'], clap: ['catch'] };
  const mark = (m) => { if (!ended) for (const k of MARK[m.do] || []) play(k, { power: clamp(m.p * 0.7, 0, 1), pan: panOf(m.x), lift: m.do === 'hit' ? -4 : 0 }); };

  return {
    event, mark,
    scene(s) {
      const t = clock(), dt = drawn ? Math.min(0.1, (t - drawn) / 1000) : 0;
      const late = drawn && t - drawn > 1200;
      drawn = t; look = s.man >= 0 ? [s.ball, [s.men[s.man].x, s.men[s.man].y]] : s.ball ? [s.ball] : [];
      if (s.time < clockWas - 20) told = 0;   // another match with the same ears
      clockWas = s.time;
      if (DESK.now && !ended) DESK.now.scene(s);
      if (!late) { steps(s, dt); bodies(s); }
      // who has won stands in the picture, not in the event
      if (asked) { asked = false; const side = me < 0 ? 0 : me; play('crowdEnd', { won: s.win < 0 ? 0 : s.win === side ? 1 : -1 }); }
    },
    stop() {
      if (asked) { asked = false; play('crowdEnd', { won: 0 }); }
      if (DESK.now) DESK.now.over(ended);
      ended = false;
    },
  };
}
