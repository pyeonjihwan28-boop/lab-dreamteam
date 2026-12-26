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
//   owner uploads plays without anybody rewriting the list). The answer is kept in this browser, so the
//   next page starts at once. Where there is no list, the one song `bgm.mp3` is tried.
// - Browsers start sound only after the player has touched the page: the first press, tap or key starts it.
// - 설정 > 배경음 turns it off and on (save.settings.music). It plays on in a hidden tab. With the game open in two
//   tabs only one of them plays: the tab in front, or the one that was used last (`heard`).
// - A file that is not there (or cannot be played) is left out for the page; "bgm.mp3.mp3" is tried after
//   "bgm.mp3" (BGM_FILES). When it is the network that is gone, nothing is left out: the song is asked for again
//   (`stall`).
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
/** The file list is asked of GitHub at most this often per browser, whether it answers or not. */
export const LIST_EVERY_MS = 30 * 60 * 1000;
const LIST_KEY = 'lab-dreamteam:bgm-list';
/** While the network is gone the song is asked for again this often (and as soon as the browser says it is back). */
const RETRY_MS = 15000;
const ASK_MS = 8000;
/** The game's other tabs in this browser hear about the music here. */
const TABS_LINE = 'lab-dreamteam-bgm';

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
    // at: GitHub's last answer (0: none yet); tried: when it was last asked
    return { at: Number(j.at) || 0, tried: Number(j.tried) || 0, tracks: cleanTracks(j.tracks) };
  } catch { return null; }
}

/** The list this browser kept from the last look (may be empty). */
export function keptTracks(storage) {
  const k = storage ? readKept(storage) : null;
  return k ? k.tracks : [];
}

/**
 * Which songs there are: playlist.json and, on a github.io page, the repo's file list (asked at most every
 * LIST_EVERY_MS per browser, or at once with force; in between and when GitHub does not answer, its last answer).
 * o = { fetch, location, storage, now, force, onListed }. onListed(list) gets playlist.json's songs (or none) before
 * GitHub is asked, which can take long. Resolves to a clean list (empty: nothing known, the one bgm.mp3 is tried).
 */
export async function findTracks(o = {}) {
  const fetchFn = typeof o.fetch === 'function' ? o.fetch : null;
  const storage = o.storage || null;
  const now = typeof o.now === 'function' ? o.now() : Date.now();
  const kept = storage ? readKept(storage) : null;
  if (!fetchFn) return kept ? kept.tracks : [];
  let listed = null;   // null: no answer (the network), which is not the same as no list ([])
  try {
    const r = await fetchFn(PLAYLIST_FILE, { cache: 'no-cache' });
    if (r && r.ok) listed = cleanTracks(await r.json());
    else if (r && r.status === 404) listed = [];
  } catch { /* no answer */ }
  if (typeof o.onListed === 'function') o.onListed(listed || []);
  let found = null;
  let at = kept ? kept.at : 0;
  let tried = kept ? kept.tried : 0;
  const repo = repoOf(o.location || {});
  if (repo) {
    const since = now - Math.max(at, tried);
    if (o.force || !(since >= 0 && since < LIST_EVERY_MS)) {
      // an ask that is refused counts too: a lab shares one address, and asking again on every page load would keep
      // GitHub's limit used up
      tried = now;
      try {
        const r = await fetchFn(`https://api.github.com/repos/${repo.owner}/${repo.repo}/git/trees/HEAD?recursive=1`, { headers: { Accept: 'application/vnd.github+json' } });
        if (r && r.ok) { const j = await r.json(); found = tracksFromTree(j && j.tree, repo.dir); at = now; }
      } catch { /* GitHub did not answer */ }
    }
    // only a list GitHub gave: without one the kept list is an older playlist.json, and the one of now is better
    if (!found && at > 0) found = kept.tracks;
  }
  // GitHub's list is what is there now, so it wins (a name given in playlist.json is kept for its file); where
  // GitHub is not asked, never answered or shows no song in this folder, playlist.json is the list
  const byFile = new Map((listed || []).map((t) => [t.file, t]));
  const out = found && found.length ? found.map((t) => byFile.get(t.file) || t) : (listed || (kept ? kept.tracks : []));
  try { if (storage) storage.setItem(LIST_KEY, JSON.stringify({ at, tried, tracks: out })); } catch { /* not kept */ }
  return out;
}

/** Whether the server has a file: true, false (it says no), or null (no answer: the network, or a server in trouble). */
async function hasFile(fetchFn, url) {
  let timer = 0;
  try {
    const r = await Promise.race([fetchFn(url, { method: 'HEAD', cache: 'no-store' }), new Promise((done) => { timer = setTimeout(done, ASK_MS, null); })]);
    if (!r) return null;
    return r.ok ? true : (r.status >= 400 && r.status < 500 && r.status !== 408 && r.status !== 429 ? false : null);
  } catch { return null; } finally { clearTimeout(timer); }
}

const shuffled = (arr, rnd) => {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
};

/**
 * o = { win, wanted: () => boolean, src?, volume?, tracks?, discover?, onTrack?, random?, retryMs? }.
 * - src: one address, played on a loop (tests). tracks: a known list. Without either, the kept list is used at
 *   once, and (discover !== false, where the page can fetch) findTracks brings the list of now; the one bgm.mp3 is
 *   tried where no list is known after that.
 * - onTrack(now()) as a song starts, onTrack(null) when the music falls silent (switched off, no song left, no
 *   network, another tab plays).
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
  let looking = false;                 // playlist.json is on its way: a guess waits for it
  let asking = '';                     // the address the server is being asked about (failed)
  let again = null;                    // { t, when }: the song that was asked for a second time
  let retryT = 0;                      // not 0: no answer from the network, the song is asked for again (stall)
  let downAt = 0;                      // when that was
  let brokeAt = 0;                     // and how many seconds into the song: it goes on from there
  let tabs = null;                     // the line to the game's other tabs
  let mine = 0;                        // when this tab took the music (0: it has not, or another tab has it now)
  let yielded = false;                 // another tab plays, until this one is shown or used
  const front = () => { try { return win.document.visibilityState !== 'hidden'; } catch { return true; } };
  const fetcher = () => { try { return typeof win.fetch === 'function' ? win.fetch.bind(win) : null; } catch { return null; } };
  const usable = () => { try { return !!win && typeof win.Audio === 'function' && /^https?:$/.test(win.location.protocol); } catch { return false; } };
  // null for a mere guess as well: a page without songs (the one-file version) names none
  const now = () => (cur && state !== 'none' && !guess ? { file: cur.file, title: cur.title, artist: cur.artist, index: tracks.findIndex((t) => t.file === cur.file) + 1, count: tracks.length } : null);
  const tell = () => {
    if (!onTrack || !cur || told === cur.file) return;
    told = cur.file;
    try { onTrack(now()); } catch { /* the listener's own trouble */ }
  };
  const hush = () => { told = null; try { if (onTrack) onTrack(null); } catch { /* the listener's own trouble */ } };
  const none = () => { state = 'none'; hush(); };

  function setSrc(from = 0) {
    if (!audio || !cur) return;
    audio.loop = tracks.length <= 1;
    audio.src = cur.names[nameAt];
    if (from > 0) try { audio.currentTime = from; } catch { /* from the top */ }
  }

  function make() {
    if (audio || state === 'none') return audio;
    try {
      audio = new win.Audio();
      audio.preload = 'none';
      audio.volume = Math.min(1, Math.max(0, Number(o.volume) >= 0 ? Number(o.volume) : BGM_VOLUME));
      audio.addEventListener('error', () => { failed(cur, nameAt); });
      audio.addEventListener('playing', () => {
        if (state === 'none' || audio.paused) return; // paused again since: another tab took the music meanwhile
        state = 'playing'; guess = false;
        // said when this tab takes the music, not with every song: a change of song must not win it back from a tab
        // that has just been used (the fraction: two tabs that start in the same millisecond still differ)
        if (!mine) { mine = Date.now() + Math.random(); say(); }
        tell();
      });
      audio.addEventListener('pause', () => { if (state === 'playing') state = 'paused'; });
      audio.addEventListener('ended', () => { step(1); });
      setSrc();
    } catch {
      audio = null;
      none();
    }
    return audio;
  }

  // Two tabs of the game are one player: the music is in one of them.
  const say = () => { try { if (tabs) tabs.postMessage({ k: 'play', at: mine, front: front() }); } catch { /* the line is closed */ } };
  // Another tab's music has started. The tab in front comes before a hidden one (a hidden tab may start by itself
  // after an update), then the tab that took it last; the other one falls silent until it is shown or used.
  function heard(m) {
    if (stopped || !m || m.k !== 'play' || !(Number(m.at) > 0)) return;
    const ahead = front() === !!m.front ? mine > Number(m.at) : front();
    if (ahead) { if (mine) say(); return; }
    mine = 0;
    yielded = true;
    try { if (audio) audio.pause(); } catch { /* ignore */ }
    if (state === 'playing') state = 'paused';
    hush();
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
    if (tracks.length <= 1 && dir) {
      if (retryT) { retry(); return; }
      try { if (audio) { audio.currentTime = 0; } } catch { /* ignore */ }
      sync();
      return;
    }
    calm();
    take(dir);
    try { if (audio) { audio.pause(); setSrc(); } } catch { /* ignore */ }
    if (state === 'playing') state = 'paused';
    sync();
  }

  // The address asked for (song `t`, name number `at`) did not play. The player's error does not say whether the
  // file is not there or the network is not, so the server is asked: only a file it does not have (or that fails
  // again at once) is left out. (An error event and a refused play() may both report the same address: once.)
  function failed(t, at) {
    if (t !== cur || at !== nameAt || state === 'none' || retryT) return;
    const url = t.names[at];
    const fetchFn = guess ? null : fetcher(); // the guessed bgm.mp3 is usually not there: asked for once
    if (!fetchFn) { drop(); return; }
    if (asking === url) return;
    asking = url;
    const pos = Number(audio && audio.currentTime) || 0;
    hasFile(fetchFn, url).then((has) => {
      if (asking !== url) return;
      asking = '';
      if (stopped || t !== cur || at !== nameAt || state === 'none') return; // another song was chosen meanwhile
      brokeAt = pos;
      if (has === null) { stall(); return; }
      // it is there: the line was gone for a moment only
      if (has && !(again && again.t === t && Date.now() - again.when < RETRY_MS)) { again = { t, when: Date.now() }; retry(); return; }
      drop();
    });
  }

  // The song's next name is tried; a song with no name left is taken out of the list, and after the last song the
  // music is left alone for this page.
  function drop() {
    nameAt += 1;
    if (nameAt >= cur.names.length) {
      tracks = tracks.filter((x) => x !== cur);
      order = order.filter((x) => x !== cur);
      past = past.filter((x) => x !== cur);
      if (!tracks.length || !audio) { cur = null; none(); return; }
      if (!order.length) order = shuffled(tracks, rnd);
      cur = order.shift();
      nameAt = 0;
    }
    try { setSrc(); } catch { none(); return; }
    sync();
  }

  // No answer from the network: the list stays as it is, and the song is asked for again when the browser says the
  // network is back, at a press, or after a while.
  const calm = () => { clearTimeout(retryT); retryT = 0; };
  function stall() {
    if (state === 'playing') state = 'paused';
    hush();
    downAt = Date.now();
    calm();
    retryT = setTimeout(retry, Number(o.retryMs) > 0 ? Number(o.retryMs) : RETRY_MS);
  }
  function retry() {
    calm();
    if (stopped || state === 'none' || !cur) return;
    try { setSrc(brokeAt); } catch { none(); return; }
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
      if (told) hush();
      return;
    }
    // a guess waits for the list; without a network retry() asks again; another tab has the music
    if ((guess && looking) || retryT || yielded) return;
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
      none();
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
    const sounding = !!(audio && !audio.paused && cur && !retryT && !asking);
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
    calm();
    order = shuffled(tracks, rnd);
    cur = order.shift();
    nameAt = 0;
    try { if (audio) setSrc(); } catch { /* ignore */ }
    sync();
  }

  // This tab is used or shown: the music is here now.
  const onGesture = () => {
    yielded = false;
    if (!retryT) sync();
    else if (Date.now() - downAt > 3000) retry(); // not at every press while the network is gone
  };
  const onVisible = () => { if (front()) onGesture(); else sync(); };
  const onOnline = () => { if (retryT) retry(); else if (guess) look(false); };
  // a finger counts as a press for the browser only when it is lifted (pointerup; touchend on an iPhone)
  const GESTURES = ['pointerdown', 'pointerup', 'touchend', 'keydown'];
  try {
    if (usable()) {
      for (const t of GESTURES) win.document.addEventListener(t, onGesture, { capture: true, passive: true });
      win.document.addEventListener('visibilitychange', onVisible);
      if (typeof win.addEventListener === 'function') win.addEventListener('online', onOnline);
      if (typeof win.BroadcastChannel === 'function') { tabs = new win.BroadcastChannel(TABS_LINE); tabs.onmessage = (e) => heard(e && e.data); }
    }
  } catch { /* no sound, or no line to the other tabs */ }

  // Looks which songs there are now (force: GitHub is asked even if it was asked a moment ago). Resolves to the
  // number of songs known afterwards.
  function look(force) {
    const known = () => (guess || state === 'none' ? 0 : tracks.length);
    if (typeof o.src === 'string' || Array.isArray(o.tracks) || o.discover === false || !usable() || stopped) return Promise.resolve(known());
    const fetchFn = fetcher();
    if (!fetchFn) return Promise.resolve(known());
    looking = true;
    // a first visit starts with playlist.json's songs (or the lone bgm.mp3), without waiting for GitHub
    const onListed = (list) => { looking = false; if (guess) { setTracks(list); sync(); } };
    return findTracks({ fetch: fetchFn, location: win.location, storage, force: !!force, onListed })
      .then((list) => { setTracks(list); return known(); })
      .catch(() => known());
  }
  const ready = look(false);
  sync();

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
      calm();
      try { if (tabs) tabs.close(); } catch { /* ignore */ }
      try {
        for (const t of GESTURES) win.document.removeEventListener(t, onGesture, true);
        win.document.removeEventListener('visibilitychange', onVisible);
        if (typeof win.removeEventListener === 'function') win.removeEventListener('online', onOnline);
      } catch { /* ignore */ }
    },
  };
}
