// bgm.js - 배경음 (the user's "이거 노래 배경음으로 나오게", 2026-12-20) and its 재생 목록 (the user's "이제 FC 27
// 처럼 여러 노래 넣으면 나오게 하게", 2026-12-21).
//
// The game plays the songs that lie beside it, quietly under the effects: `bgm.mp3` in game/, and every sound
// file in game/music/ (or loose in game/), under any name. With two or more songs they come one after another in
// a shuffled order, each named for a moment as it starts (`onTrack`), like a football game's soundtrack. The songs
// are not part of the game's code: the owner puts their own files in (Claude cannot hear a recording, so it does
// not put one on a public page, and a song somebody else made may not be the owner's to publish). Without a file
// there is no music and nothing else changes.
// - Which songs there are (`findTracks`): `playlist.json` beside the game (written by tools/make-playlist.mjs from
//   the files in the repo), and, on a github.io page, the repo's own file list read from GitHub (so a song the
//   owner uploads plays without anybody rewriting the list). The answer is kept in this browser; until it is
//   there, the one song `bgm.mp3` plays as before.
// - Browsers start sound only after the player has touched the page: the first press or key starts it.
// - 설정 > 배경음 turns it off and on (save.settings.music); a hidden tab pauses it.
// - A file that is not there (or cannot be played) is asked for once per page and then left out; "bgm.mp3.mp3"
//   is tried after "bgm.mp3" (BGM_FILES).
// No DOM of its own beyond the Audio element.

export const BGM_FILE = 'bgm.mp3';
/**
 * The names tried in turn for the first song. Windows hides a file's ending, so a song renamed to "bgm.mp3" there
 * is often really "bgm.mp3.mp3" once uploaded, and renaming it on GitHub's website empties it (the user's "노래
 * 안나오는 문제", 2026-12-20: the repo held a 2-byte bgm.mp3). The second name makes such an upload play as it is.
 */
export const BGM_FILES = Object.freeze([BGM_FILE, 'bgm.mp3.mp3']);
/** 0.3 at first, 0.6 at the user's "전체 소리 더 크게 들리게", 0.45 at "소리 좀 줄여", 0.35 at "좀만 더줄여 소리", 0.26 at "더 줄이기" (all 2026-12-20). */
export const BGM_VOLUME = 0.26;

/** The folder beside the game for more songs. */
export const MUSIC_DIR = 'music';
export const PLAYLIST_FILE = 'playlist.json';
export const AUDIO_RE = /\.(mp3|m4a|aac|ogg|oga|opus|wav|flac)$/i;
/**
 * No limit on the number of songs (the user's "노래 개수 제한 없게", 2026-12-21; it was 60 until then): every
 * sound file that is there plays. Only the memory of what already played (for 이전 곡) is bounded.
 */
export const TRACKS_MAX = Infinity;
const PAST_MAX = 500;
/** The file list is read from GitHub at most this often per browser. */
export const LIST_EVERY_MS = 30 * 60 * 1000;
const LIST_KEY = 'lab-dreamteam:bgm-list';

/** A song's path beside the game: "x.mp3" or "music/x.mp3", nothing that leaves the folder or names another site. */
export function cleanFile(file) {
  if (typeof file !== 'string') return '';
  const f = file.trim();
  if (!f || f.length > 255 || !AUDIO_RE.test(f)) return '';
  // any name a file can have is fine (each part is encoded for its address); no backslash, no control character
  if (/[\\\u0000-\u001f]/.test(f)) return '';
  const parts = f.split('/');
  if (parts.length > 2 || parts.some((p) => !p || p.startsWith('.'))) return '';
  if (parts.length === 2 && parts[0] !== MUSIC_DIR) return '';
  return f;
}

/** The address of a song file, each part of its name encoded. */
export const fileUrl = (file) => String(file).split('/').map(encodeURIComponent).join('/');

/**
 * { file, title, artist } of a file name: "가수 - 제목.mp3" gives both, any other name is the title (a track number
 * in front is left out); the plain bgm.mp3 is called 배경음. Underscores read as spaces.
 */
export function trackOf(file, given = null) {
  const f = cleanFile(file);
  if (!f) return null;
  let base = f.slice(f.lastIndexOf('/') + 1);
  while (AUDIO_RE.test(base)) base = base.replace(AUDIO_RE, '');
  base = base.replace(/_+/g, ' ').replace(/\s+/g, ' ').trim();
  // a track number in front ("012 - ", "3. ") is not part of the name; such a name is shown whole, because a
  // numbered list is as often "제목 - 가수" as "가수 - 제목"
  const numbered = /^\d{1,3}\s*[-.)]\s+\S/.test(base) || /^\d{2,3}\s+\S/.test(base);
  if (numbered) base = base.replace(/^\d{1,3}\s*[-.)]?\s+/, '').trim();
  let title = base;
  let artist = '';
  const cut = base.indexOf(' - ');
  if (!numbered && cut > 0 && cut < base.length - 3) { artist = base.slice(0, cut).trim(); title = base.slice(cut + 3).trim(); }
  if (/^bgm\d*$/i.test(title)) title = title.length > 3 ? `배경음 ${title.slice(3)}` : '배경음';
  const text = (v, fb) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, 80) : fb);
  return { file: f, title: text(given && given.title, title || '노래').slice(0, 80), artist: text(given && given.artist, artist).slice(0, 80) };
}

/** The clean list of what a playlist.json or a kept list holds: an array (or { tracks }) of names or { file, title, artist }. */
export function cleanTracks(raw) {
  const arr = Array.isArray(raw) ? raw : (raw && Array.isArray(raw.tracks) ? raw.tracks : []);
  const out = [];
  const seen = new Set();
  for (const it of arr) {
    const t = typeof it === 'string' ? trackOf(it) : (it && typeof it === 'object' ? trackOf(it.file, it) : null);
    if (!t || seen.has(t.file)) continue;
    // "bgm.mp3.mp3" beside "bgm.mp3" is the same upload under its double ending: once
    seen.add(t.file);
    out.push(t);
    if (out.length >= TRACKS_MAX) break;
  }
  return out;
}

/** On a github.io page: { owner, repo, dir } of the folder the game is served from ("game/"), else null. */
export function repoOf(loc) {
  try {
    const m = /^([a-z0-9](?:[a-z0-9-]{0,37}[a-z0-9])?)\.github\.io$/i.exec(String(loc.hostname || ''));
    if (!m || loc.protocol !== 'https:') return null;
    const parts = decodeURIComponent(String(loc.pathname || '/')).split('/').filter(Boolean);
    if (!parts.length || !/^[A-Za-z0-9._-]{1,100}$/.test(parts[0])) return null;
    const rest = parts.slice(1);
    if (rest.length && /\.[a-z0-9]+$/i.test(rest[rest.length - 1])) rest.pop();
    if (rest.some((p) => !/^[A-Za-z0-9._-]+$/.test(p))) return null;
    return { owner: m[1], repo: parts[0], dir: rest.length ? `${rest.join('/')}/` : '' };
  } catch { return null; }
}

/** The songs of the game's folder in a repo's file list (GitHub's git/trees answer): loose files and music/. */
export function tracksFromTree(tree, dir = '') {
  const names = [];
  for (const it of (Array.isArray(tree) ? tree : [])) {
    if (!it || it.type !== 'blob' || typeof it.path !== 'string' || !it.path.startsWith(dir)) continue;
    if (Number(it.size) < 1024) continue; // an emptied upload (2 bytes) is no song
    const f = cleanFile(it.path.slice(dir.length));
    if (f) names.push(f);
  }
  // "bgm.mp3.mp3" is left out where a real "bgm.mp3" is there too
  const set = new Set(names);
  return cleanTracks(names.filter((f) => !(AUDIO_RE.test(f.replace(AUDIO_RE, '')) && set.has(f.replace(AUDIO_RE, '')))).sort((a, b) => a.localeCompare(b)));
}

function readKept(storage) {
  try {
    const j = JSON.parse(storage.getItem(LIST_KEY) || 'null');
    if (!j || typeof j !== 'object') return null;
    return { at: Number(j.at) || 0, tracks: cleanTracks(j.tracks) };
  } catch { return null; }
}

/** The list this browser kept from the last look (may be empty). */
export function keptTracks(storage) {
  const k = storage ? readKept(storage) : null;
  return k ? k.tracks : [];
}

/**
 * Which songs there are: playlist.json and, on a github.io page, the repo's file list (at most every
 * LIST_EVERY_MS per browser, or at once with force; in between and when GitHub does not answer, the kept list).
 * o = { fetch, location, storage, now, force }. Resolves to a clean list (empty: nothing known, the one bgm.mp3 is tried as before).
 */
export async function findTracks(o = {}) {
  const fetchFn = typeof o.fetch === 'function' ? o.fetch : null;
  const storage = o.storage || null;
  const now = typeof o.now === 'function' ? o.now() : Date.now();
  const kept = storage ? readKept(storage) : null;
  if (!fetchFn) return kept ? kept.tracks : [];
  let listed = [];
  try {
    const r = await fetchFn(PLAYLIST_FILE, { cache: 'no-cache' });
    if (r && r.ok) listed = cleanTracks(await r.json());
  } catch { /* no list beside the game */ }
  let found = null;
  const repo = repoOf(o.location || {});
  if (repo) {
    if (!o.force && kept && kept.at > 0 && now - kept.at >= 0 && now - kept.at < LIST_EVERY_MS) found = kept.tracks;
    else {
      try {
        const r = await fetchFn(`https://api.github.com/repos/${repo.owner}/${repo.repo}/git/trees/HEAD?recursive=1`, { headers: { Accept: 'application/vnd.github+json' } });
        if (r && r.ok) { const j = await r.json(); found = tracksFromTree(j && j.tree, repo.dir); }
      } catch { /* GitHub did not answer */ }
      if (!found && kept) found = kept.tracks;
    }
  }
  // GitHub's list is what is there now, so it wins (a name given in playlist.json is kept for its file); where
  // GitHub is not asked, did not answer or shows no song in this folder, playlist.json is the list
  const byFile = new Map(listed.map((t) => [t.file, t]));
  const out = found && found.length ? found.map((t) => byFile.get(t.file) || t) : (listed.length ? listed : (found || []));
  const fresh = !!found && !(kept && found === kept.tracks);
  try { if (storage) storage.setItem(LIST_KEY, JSON.stringify({ at: fresh ? now : (kept ? kept.at : 0), tracks: out })); } catch { /* not kept */ }
  return out;
}

const shuffled = (arr, rnd) => {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
};

/**
 * o = { win, wanted: () => boolean, src?, volume?, tracks?, discover?, onTrack?, random? }.
 * - src: one address, played on a loop (tests). tracks: a known list. Without either, the kept list is used at
 *   once, the one bgm.mp3 where nothing is kept, and (discover !== false, where the page can fetch) findTracks
 *   brings the list of now.
 * Returns { state(): 'idle' | 'playing' | 'paused' | 'none', sync(), stop(), now(), list(), next(), prev(),
 * refresh(), ready }; sync() makes the sound follow wanted() and the tab's visibility (call it after a setting changed).
 * now() = { file, title, artist, index, count } of the song that plays (index counts from 1 in the list's order).
 */
export function startBgm(o = {}) {
  const win = o.win || null;
  const wanted = typeof o.wanted === 'function' ? o.wanted : () => true;
  const rnd = typeof o.random === 'function' ? o.random : Math.random;
  const onTrack = typeof o.onTrack === 'function' ? o.onTrack : null;
  const LEGACY = { file: BGM_FILE, title: '배경음', artist: '', names: BGM_FILES.slice() };
  // every song: { file, title, artist, names: the addresses tried in turn }
  const withNames = (t) => ({ ...t, names: t.file === BGM_FILE ? BGM_FILES.map((n) => n) : [fileUrl(t.file)] });
  let storage = null;
  try { storage = win && win.localStorage ? win.localStorage : null; } catch { storage = null; }
  let tracks = typeof o.src === 'string'
    ? [{ file: o.src, title: '배경음', artist: '', names: [o.src] }]
    : (Array.isArray(o.tracks) ? cleanTracks(o.tracks).map(withNames) : keptTracks(storage).map(withNames));
  // guess: nothing is known yet and the one old name is only tried
  let guess = !tracks.length;
  if (guess) tracks = [LEGACY];
  let order = shuffled(tracks, rnd);   // the songs still to come, the one that plays first
  let past = [];                       // the songs that played, newest last
  let cur = order.shift() || null;
  let nameAt = 0;                      // which of cur.names is asked for
  let audio = null;
  let state = 'idle';
  let stopped = false;
  let told = null;                     // the file last given to onTrack
  const usable = () => { try { return !!win && typeof win.Audio === 'function' && /^https?:$/.test(win.location.protocol); } catch { return false; } };
  const now = () => (cur && state !== 'none' ? { file: cur.file, title: cur.title, artist: cur.artist, index: tracks.findIndex((t) => t.file === cur.file) + 1, count: tracks.length } : null);
  const tell = () => {
    if (!onTrack || !cur || told === cur.file) return;
    told = cur.file;
    try { onTrack(now()); } catch { /* the listener's own trouble */ }
  };

  function setSrc() {
    if (!audio || !cur) return;
    audio.loop = tracks.length <= 1;
    audio.src = cur.names[nameAt];
  }

  function make() {
    if (audio || state === 'none') return audio;
    try {
      audio = new win.Audio();
      audio.preload = 'none';
      audio.volume = Math.min(1, Math.max(0, Number(o.volume) >= 0 ? Number(o.volume) : BGM_VOLUME));
      audio.addEventListener('error', () => { failed(cur, nameAt); });
      audio.addEventListener('playing', () => { if (state !== 'none') { state = 'playing'; guess = false; tell(); } });
      audio.addEventListener('pause', () => { if (state === 'playing') state = 'paused'; });
      audio.addEventListener('ended', () => { step(1); });
      setSrc();
    } catch {
      audio = null;
      state = 'none';
    }
    return audio;
  }

  // The next song in the shuffled order (dir 1) or the one before (dir -1). A list that ran out is shuffled again.
  function take(dir) {
    if (!cur) return;
    if (dir < 0) {
      if (!past.length) return;
      order.unshift(cur);
      cur = past.pop();
    } else {
      if (!order.length) {
        // a new round of every song, the one that just played not first
        order = shuffled(tracks, rnd);
        if (order.length > 1 && order[0] === cur) { const k = 1 + Math.floor(rnd() * (order.length - 1)); [order[0], order[k]] = [order[k], order[0]]; }
      }
      past.push(cur);
      if (past.length > PAST_MAX) past.shift();
      cur = order.shift();
    }
    nameAt = 0;
  }

  function step(dir) {
    if (stopped || state === 'none' || !cur) return;
    if (tracks.length <= 1 && dir) { try { if (audio) { audio.currentTime = 0; } } catch { /* ignore */ } sync(); return; }
    take(dir);
    try { if (audio) { audio.pause(); setSrc(); } } catch { /* ignore */ }
    if (state === 'playing') state = 'paused';
    sync();
  }

  // The address asked for (song `t`, name number `at`) cannot be played: its next name is tried; a song with no
  // name left is taken out of the list, and after the last song the music is left alone for this page. (An error
  // event and a refused play() may both report the same address: once.)
  function failed(t, at) {
    if (t !== cur || at !== nameAt || state === 'none') return;
    nameAt += 1;
    if (nameAt >= cur.names.length) {
      tracks = tracks.filter((x) => x !== cur);
      order = order.filter((x) => x !== cur);
      past = past.filter((x) => x !== cur);
      if (!tracks.length || !audio) { cur = null; state = 'none'; return; }
      if (!order.length) order = shuffled(tracks, rnd);
      cur = order.shift();
      nameAt = 0;
    }
    try { setSrc(); } catch { state = 'none'; return; }
    sync();
  }

  function sync() {
    if (stopped || !usable() || state === 'none') return;
    // tried at once when the page opens (the user's "노래 새로고침해도 바로 나오게해", 2026-12-20); a browser that
    // refuses sound before a press (NotAllowedError) is asked again at the first press or key
    // it plays on while the tab is hidden or another window is in front (the user's "탭을 다른 창으로 바꿔도 음악
    // 계속 나오게", 2026-12-21); coming back asks again, for a browser that stopped it by itself
    const on = !!wanted();
    if (!on) {
      try { if (audio && !audio.paused) audio.pause(); } catch { /* ignore */ }
      if (state === 'playing') state = 'paused';
      return;
    }
    const a = make();
    if (!a || !a.paused) return;
    const t = cur;
    const at = nameAt;
    try {
      const p = a.play();
      if (p && typeof p.catch === 'function') {
        p.catch((e) => {
          // NotAllowedError: the browser wants another gesture (asked again at the next one); anything else: no file
          const name = e && e.name ? String(e.name) : '';
          if (name !== 'NotAllowedError' && name !== 'AbortError') failed(t, at);
        });
      }
    } catch {
      state = 'none';
    }
  }

  // The list of now has come: the song that plays goes on, the others are the new list's.
  function setTracks(list) {
    const next = cleanTracks(list).map(withNames);
    if (!next.length || stopped) return;
    guess = false;
    const playing = cur && state !== 'none' ? next.find((t) => t.file === cur.file) : null;
    const same = next.length === tracks.length && next.every((t) => tracks.some((x) => x.file === t.file && x.title === t.title && x.artist === t.artist));
    if (same) return;
    const sounding = !!(audio && !audio.paused && cur);
    tracks = next;
    past = [];
    if (playing) {
      // keep the very object that plays, with its new name
      cur.title = playing.title; cur.artist = playing.artist;
      tracks = tracks.map((t) => (t.file === cur.file ? cur : t));
      order = shuffled(tracks.filter((t) => t !== cur), rnd);
      try { if (audio) audio.loop = tracks.length <= 1; } catch { /* ignore */ }
      return;
    }
    if (sounding) {
      // a song that is not in the new list is playing (the old single file): it ends, then the list goes on
      tracks = [cur, ...tracks];
      order = shuffled(tracks.filter((t) => t !== cur), rnd);
      try { audio.loop = false; } catch { /* ignore */ }
      return;
    }
    if (state === 'none') state = 'idle';
    order = shuffled(tracks, rnd);
    cur = order.shift();
    nameAt = 0;
    try { if (audio) setSrc(); } catch { /* ignore */ }
    sync();
  }

  const onGesture = () => { sync(); };
  const onVisible = () => sync();
  try {
    if (usable()) {
      win.document.addEventListener('pointerdown', onGesture, true);
      win.document.addEventListener('keydown', onGesture, true);
      win.document.addEventListener('visibilitychange', onVisible);
    }
  } catch { /* no sound */ }
  sync();

  // Looks which songs there are now (force: GitHub is asked even if it was asked a moment ago). Resolves to the
  // number of songs known afterwards.
  function look(force) {
    const known = () => (guess || state === 'none' ? 0 : tracks.length);
    if (typeof o.src === 'string' || Array.isArray(o.tracks) || o.discover === false || !usable() || stopped) return Promise.resolve(known());
    let fetchFn = null;
    try { fetchFn = typeof win.fetch === 'function' ? win.fetch.bind(win) : null; } catch { fetchFn = null; }
    if (!fetchFn) return Promise.resolve(known());
    return findTracks({ fetch: fetchFn, location: win.location, storage, force: !!force })
      .then((list) => { setTracks(list); return known(); })
      .catch(() => known());
  }
  const ready = look(false);

  return {
    state: () => state,
    sync,
    now,
    list: () => tracks.map((t) => ({ file: t.file, title: t.title, artist: t.artist })),
    next: () => step(1),
    prev: () => step(-1),
    setTracks,
    refresh: () => look(true),
    ready,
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
