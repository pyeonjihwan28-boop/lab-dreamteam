// bgm.js - 배경음 (the user's "이거 노래 배경음으로 나오게", 2026-12-20).
//
// The game plays the file `bgm.mp3` that lies beside it, on a loop, quietly under the effects. The song itself is
// not part of the game's code: the owner puts their own file into game/ (Claude cannot hear a recording, so it
// does not put one on a public page, and a song somebody else made may not be the owner's to publish). Without
// the file there is no music and nothing else changes.
// - Browsers start sound only after the player has touched the page: the first press or key starts it.
// - 설정 > 배경음 turns it off and on (save.settings.music); a hidden tab pauses it.
// - A file that is not there (or cannot be played) is asked for once per page and then left alone.
// No DOM of its own beyond the Audio element.

export const BGM_FILE = 'bgm.mp3';
export const BGM_VOLUME = 0.3;

/**
 * o = { win, wanted: () => boolean, src?, volume? }.
 * Returns { state(): 'idle' | 'playing' | 'paused' | 'none', sync(), stop() }; sync() makes the sound follow
 * wanted() and the tab's visibility (call it after a setting changed).
 */
export function startBgm(o = {}) {
  const win = o.win || null;
  const wanted = typeof o.wanted === 'function' ? o.wanted : () => true;
  const src = typeof o.src === 'string' ? o.src : BGM_FILE;
  let audio = null;
  let state = 'idle';
  let touched = false;
  let stopped = false;
  const usable = () => { try { return !!win && typeof win.Audio === 'function' && /^https?:$/.test(win.location.protocol); } catch { return false; } };
  const hidden = () => { try { return win.document.visibilityState === 'hidden'; } catch { return false; } };

  function make() {
    if (audio || state === 'none') return audio;
    try {
      audio = new win.Audio();
      audio.loop = true;
      audio.preload = 'none';
      audio.volume = Math.min(1, Math.max(0, Number(o.volume) >= 0 ? Number(o.volume) : BGM_VOLUME));
      audio.addEventListener('error', () => { state = 'none'; });
      audio.addEventListener('playing', () => { if (state !== 'none') state = 'playing'; });
      audio.addEventListener('pause', () => { if (state === 'playing') state = 'paused'; });
      audio.src = src;
    } catch {
      audio = null;
      state = 'none';
    }
    return audio;
  }

  function sync() {
    if (stopped || !usable() || state === 'none') return;
    const on = touched && !!wanted() && !hidden();
    if (!on) {
      try { if (audio && !audio.paused) audio.pause(); } catch { /* ignore */ }
      if (state === 'playing') state = 'paused';
      return;
    }
    const a = make();
    if (!a || !a.paused) return;
    try {
      const p = a.play();
      if (p && typeof p.catch === 'function') {
        p.catch((e) => {
          // NotAllowedError: the browser wants another gesture (asked again at the next one); anything else: no file
          const name = e && e.name ? String(e.name) : '';
          if (name !== 'NotAllowedError' && name !== 'AbortError') state = 'none';
        });
      }
    } catch {
      state = 'none';
    }
  }

  const onGesture = () => { touched = true; sync(); };
  const onVisible = () => sync();
  try {
    if (usable()) {
      win.document.addEventListener('pointerdown', onGesture, true);
      win.document.addEventListener('keydown', onGesture, true);
      win.document.addEventListener('visibilitychange', onVisible);
    }
  } catch { /* no sound */ }

  return {
    state: () => state,
    sync,
    stop() {
      stopped = true;
      try { if (audio) audio.pause(); } catch { /* ignore */ }
      try {
        win.document.removeEventListener('pointerdown', onGesture, true);
        win.document.removeEventListener('keydown', onGesture, true);
        win.document.removeEventListener('visibilitychange', onVisible);
      } catch { /* ignore */ }
    },
  };
}
