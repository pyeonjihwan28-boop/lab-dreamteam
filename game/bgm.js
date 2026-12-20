// bgm.js - 배경음 (the user's "이거 노래 배경음으로 나오게", 2026-12-20).
//
// The game plays the file `bgm.mp3` that lies beside it, on a loop, quietly under the effects. The song itself is
// not part of the game's code: the owner puts their own file into game/ (Claude cannot hear a recording, so it
// does not put one on a public page, and a song somebody else made may not be the owner's to publish). Without
// the file there is no music and nothing else changes.
// - Browsers start sound only after the player has touched the page: the first press or key starts it.
// - 설정 > 배경음 turns it off and on (save.settings.music); a hidden tab pauses it.
// - A file that is not there (or cannot be played) is asked for once per page and then left alone; "bgm.mp3.mp3"
//   is tried after "bgm.mp3" (BGM_FILES).
// No DOM of its own beyond the Audio element.

export const BGM_FILE = 'bgm.mp3';
/**
 * The names tried in turn. Windows hides a file's ending, so a song renamed to "bgm.mp3" there is often really
 * "bgm.mp3.mp3" once uploaded, and renaming it on GitHub's website empties it (the user's "노래 안나오는 문제",
 * 2026-12-20: the repo held a 2-byte bgm.mp3). The second name makes such an upload play as it is.
 */
export const BGM_FILES = Object.freeze([BGM_FILE, 'bgm.mp3.mp3']);
/** 0.3 at first, 0.6 at the user's "전체 소리 더 크게 들리게", 0.45 at "소리 좀 줄여", 0.35 at "좀만 더줄여 소리", 0.26 at "더 줄이기" (all 2026-12-20). */
export const BGM_VOLUME = 0.26;

/**
 * o = { win, wanted: () => boolean, src?, volume? }.
 * Returns { state(): 'idle' | 'playing' | 'paused' | 'none', sync(), stop() }; sync() makes the sound follow
 * wanted() and the tab's visibility (call it after a setting changed).
 */
export function startBgm(o = {}) {
  const win = o.win || null;
  const wanted = typeof o.wanted === 'function' ? o.wanted : () => true;
  const sources = typeof o.src === 'string' ? [o.src] : BGM_FILES.slice();
  let idx = 0;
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
      audio.addEventListener('error', () => { failed(idx); });
      audio.addEventListener('playing', () => { if (state !== 'none') state = 'playing'; });
      audio.addEventListener('pause', () => { if (state === 'playing') state = 'paused'; });
      audio.src = sources[idx];
    } catch {
      audio = null;
      state = 'none';
    }
    return audio;
  }

  // The file asked for as number `at` cannot be played: the next name is tried, and after the last one the music
  // is left alone for this page. (An error event and a refused play() may both report the same file: once.)
  function failed(at) {
    if (at !== idx || state === 'none') return;
    idx += 1;
    if (idx >= sources.length || !audio) { state = 'none'; return; }
    try { audio.src = sources[idx]; } catch { state = 'none'; return; }
    sync();
  }

  function sync() {
    if (stopped || !usable() || state === 'none') return;
    // tried at once when the page opens (the user's "노래 새로고침해도 바로 나오게해", 2026-12-20); a browser that
    // refuses sound before a press (NotAllowedError) is asked again at the first press or key
    const on = !!wanted() && !hidden();
    if (!on) {
      try { if (audio && !audio.paused) audio.pause(); } catch { /* ignore */ }
      if (state === 'playing') state = 'paused';
      return;
    }
    const a = make();
    if (!a || !a.paused) return;
    const at = idx;
    try {
      const p = a.play();
      if (p && typeof p.catch === 'function') {
        p.catch((e) => {
          // NotAllowedError: the browser wants another gesture (asked again at the next one); anything else: no file
          const name = e && e.name ? String(e.name) : '';
          if (name !== 'NotAllowedError' && name !== 'AbortError') failed(at);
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
  sync();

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
