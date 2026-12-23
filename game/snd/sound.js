// snd/sound.js - the sound of the game, one object for the shell (app.js): the mixer, the recordings, the crowd, the songs'
// fader and the four volumes, held together and following the player's settings.
//
//   const audio = createSound({ win, settings: () => save.settings });
//   audio.unlock()        at every press: before the first one nothing sounds
//   audio.play(name, o)   one sound by its name (sounds.js), or an answer of the crowd ('crowdGoal' ...)
//   audio.warm()          fetches the sounds of a match ahead of its first kick
//   audio.follow()        after a change of the settings: the switches and the four volumes
//   audio.hide(on)        the page went out of sight or came back
//   audio.mic(on)         my own microphone is open: what the loudspeaker plays would travel with my voice
//   audio.win             the window for bgm.js (music.js)
//
// While the page is out of sight only two things sound, as before: the songs, and the call that brings an invited player back.

import { createMixer } from './mixer.js';
import { NAMES, createSounds } from './sounds.js';
import { ANSWERS, createCrowd } from './crowd.js';
import { createDeck } from './music.js';
import { DESK } from './desk.js';
import { VOLUMES, cleanVolume, gainOf } from './volumes.js';
import { venueOf } from '../view/venues.js';

/** The songs stay as loud in a match as everywhere else (the user's "게임중 노래 소리 안 작아지게", 2026-12-23; 0.4 before, less still at a goal). */
export const MUSIC_IN_MATCH = 1;
/** The crowd while my microphone is open. */
const CROWD_AT_MIC = 0.2;
/** Heard in a page out of sight: the call of an invitation (live.js ring). */
const CALLS = ['call', 'reveal', 'open'];
const JINGLES = ['record', 'fanfare', 'stop'];
const LOG = 400;
/** Grounds with walls round them, or a great bowl: [seconds, how much, how bright (Hz)]. */
const ROOMS = { hall: [1.3, 0.2, 3000], court: [0.5, 0.06, 3500], final: [1.7, 0.07, 1700], bowl: [1.5, 0.06, 1700], derby: [1.5, 0.06, 1700], night: [1.4, 0.05, 1700], stand: [1.1, 0.04, 1800] };

export function createSound({ win, settings = () => ({}) }) {
  const mixer = createMixer(win), sounds = createSounds(win, mixer), crowd = createCrowd(win, mixer, sounds), deck = createDeck(win, { moved: (v) => mixer.beside(v) });
  const log = [], ms = () => win.performance.now();
  const mine = () => { const s = settings(); return s && typeof s === 'object' ? s : {}; };
  const volumeOf = (key) => cleanVolume(mine().vol && mine().vol[key]);
  let hidden = false, open = false, playing = false, venue = '', wait = 0, dipT = 0;

  const note = (name, s = 0) => { log.push({ name, at: ms() + s * 1000 }); if (log.length > LOG) log.splice(0, log.length - LOG); };
  function play(name, o = {}) {
    if (mine().sound === false || !mixer.live()) return false;
    if (hidden && !CALLS.includes(name)) return false;
    // the result's few notes wait until the referee has whistled
    if (JINGLES.includes(name) && ms() < wait) o = { ...o, after: (wait - ms()) / 1000 };
    if (o.after > 0) o = { ...o, at: mixer.time() + o.after };
    if (ANSWERS[name]) { note(name); crowd.say(ANSWERS[name], o); return true; }
    if (name === 'goal' || name === 'save' || name === 'miss') crowd.say(name === 'goal' ? 'goal' : name === 'save' ? 'save' : 'wide', { mine: true, near: 0.4, ...o });
    const ok = sounds.play(name, o);
    if (ok) note(name, o.after);
    return ok;
  }
  function follow() {
    mixer.switchTo(mine().sound !== false);
    for (const { key } of VOLUMES) {
      const k = gainOf(volumeOf(key));
      if (key === 'music') deck.volume(k); else mixer.set(key, k * (key === 'crowd' && open ? CROWD_AT_MIC : 1));
    }
  }
  const unlock = () => { mixer.unlock(); deck.unlock(); if (mixer.ctx) sounds.warm('ui'); };
  const warm = () => { sounds.warm('pitch'); return sounds.warm('crowd'); };

  /** The songs as loud as a match has them. */
  const step = () => { win.clearTimeout(dipT); dipT = 0; deck.back(playing ? MUSIC_IN_MATCH : 1, playing ? 1.2 : 3); };
  const match = {
    play,
    /** A picture of the match: what the ground is, how it looks (match-sound.js sceneOf). */
    scene(s) {
      if (s.venue !== venue) {
        venue = s.venue;
        const v = venueOf(venue);
        sounds.ground(venue); mixer.room(venue, ...(ROOMS[venue] || []));
        crowd.begin({ crowd: v.crowd });
      }
      if (!playing) { playing = true; crowd.begin({ crowd: venueOf(venue).crowd }); step(); }
      if (mixer.live() && mine().sound !== false) crowd.scene(s);
    },
    /** (A goal does not turn the songs down any more.) */
    dip() {},
    /** The match is over (whistled: the ground empties slowly; else it was left: everything fades at once). */
    over(whistled) {
      if (!playing) { crowd.cut(2.5); return; }
      playing = false; venue = '';
      if (whistled) { crowd.leave(); win.clearTimeout(dipT); dipT = win.setTimeout(step, 3500); return; }
      crowd.cut(); mixer.hush('match', 0.2); step();
    },
    /** The last whistle: no jingle before it has gone. */
    whistled(seconds) { wait = ms() + seconds * 1000; },
  };
  DESK.now = match;
  try {
    win.__ldtSound = {
      names: [...NAMES, ...Object.keys(ANSWERS)], log,
      play: (name, o) => play(name, o), warm: () => Promise.all([sounds.warm('ui'), warm()]),
      get now() { return { sounding: { match: mixer.count('match'), crowd: mixer.count('crowd'), ui: mixer.count('ui'), bed: mixer.count('bed') }, crowd: crowd.state(), music: deck.level() }; },
    };
  } catch (e) { /* nobody tests here */ }
  follow();
  return {
    unlock, play, warm, follow, win: deck.win,
    /** Whether a sound asked for now is heard. */
    live: () => mixer.live(),
    hide(on) { hidden = !!on; mixer.hide(hidden); if (!hidden) follow(); },
    mic(on) { open = !!on; follow(); },
    /** One slider's move: heard at once, saved by whoever owns the save. */
    volume(key, v) { const k = gainOf(v); if (key === 'music') deck.volume(k); else mixer.set(key, k * (key === 'crowd' && open ? CROWD_AT_MIC : 1)); },
    /** A short example of what a slider moves, when it is let go. */
    sample(key) { if (key === 'ui') play('click'); else if (key === 'match') play('pass', { power: 0.6 }); else if (key === 'crowd' && !playing) play('crowdSave', { lift: 4 }); },
    volumeOf,
    /** Whoever is still heard outside a match falls silent within so many seconds (the dark in a 레전드's entrance; its end). */
    hushCrowd(s) { if (!playing) crowd.cut(s); },
  };
}
