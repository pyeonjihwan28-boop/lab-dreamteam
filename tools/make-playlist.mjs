// tools/make-playlist.mjs - writes game/playlist.json: the songs that lie in game/ and game/music/ (game/bgm.js
// plays them one after another; the user's "FC 27 처럼 여러 노래 넣으면 나오게", 2026-12-21).
//
//   node tools/make-playlist.mjs          writes game/playlist.json
//   node tools/make-playlist.mjs --check  exits 1 when the file is not the list of the songs as they are
//
// A song's title and artist come from its file name ("가수 - 제목.mp3"; a track number in front is left out): the
// name is what the owner gave it and sees. Only a file whose name says nothing ("bgm.mp3", "track 3.mp3") takes
// them from its own ID3 tag, where it has one - a tag is hidden and often carries an uploader's name, not the
// artist's. A title or artist somebody wrote into playlist.json by hand for a file is kept.
// The songs themselves are the owner's uploads; this tool only lists them.
import { readdirSync, readFileSync, writeFileSync, statSync, openSync, readSync, closeSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { AUDIO_RE, MUSIC_DIR, PLAYLIST_FILE, cleanFile, cleanTracks, trackOf } from '../game/bgm.js';

const syncsafe = (b, at) => ((b[at] & 0x7f) << 21) | ((b[at + 1] & 0x7f) << 14) | ((b[at + 2] & 0x7f) << 7) | (b[at + 3] & 0x7f);

function tagText(buf) {
  if (!buf.length) return '';
  const enc = buf[0];
  const body = buf.subarray(1);
  let text = '';
  try {
    if (enc === 1) text = new TextDecoder('utf-16').decode(body);
    else if (enc === 2) text = new TextDecoder('utf-16be').decode(body);
    else if (enc === 3) text = new TextDecoder('utf-8').decode(body);
    else if (body.some((c) => c > 0x7f)) {
      // "Latin-1" with high bytes in a Korean song's tag is nearly always EUC-KR
      try { text = new TextDecoder('euc-kr', { fatal: true }).decode(body); } catch { text = new TextDecoder('latin1').decode(body); }
    } else text = new TextDecoder('latin1').decode(body);
  } catch { text = ''; }
  return text.replace(/\u0000.*$/s, '').replace(/[\u0000-\u001f\ufeff\ufffd]/g, ' ').replace(/\s+/g, ' ').trim();
}

/** { title, artist } of a file's ID3v2 tag ('' where it has none). Reads at most the first 256 KB. */
export function id3Of(path) {
  const out = { title: '', artist: '' };
  let fd = null;
  try {
    fd = openSync(path, 'r');
    const head = Buffer.alloc(10);
    if (readSync(fd, head, 0, 10, 0) < 10 || head.toString('latin1', 0, 3) !== 'ID3') return out;
    const ver = head[3];
    const size = Math.min(syncsafe(head, 6), 256 * 1024);
    const tag = Buffer.alloc(size);
    const got = readSync(fd, tag, 0, size, 10);
    const idLen = ver === 2 ? 3 : 4;
    const headLen = ver === 2 ? 6 : 10;
    let at = 0;
    while (at + headLen <= got) {
      const id = tag.toString('latin1', at, at + idLen);
      if (!/^[A-Z0-9]+$/.test(id)) break;
      const len = ver === 2 ? (tag[at + 3] << 16) | (tag[at + 4] << 8) | tag[at + 5] : (ver === 4 ? syncsafe(tag, at + 4) : tag.readUInt32BE(at + 4));
      if (len <= 0 || at + headLen + len > got) break;
      const body = tag.subarray(at + headLen, at + headLen + len);
      if (id === 'TIT2' || id === 'TT2') out.title = tagText(body);
      if (id === 'TPE1' || id === 'TP1') out.artist = tagText(body);
      at += headLen + len;
    }
  } catch { /* no tag */ } finally { if (fd !== null) try { closeSync(fd); } catch { /* ignore */ } }
  return out;
}

/** The playlist of a game directory: { tracks: [{ file, title, artist }] }. */
export function playlistOf(dir, old = null) {
  const names = [];
  const scan = (sub) => {
    let list = [];
    try { list = readdirSync(join(dir, sub)); } catch { return; }
    for (const n of list) {
      const rel = sub ? `${sub}/${n}` : n;
      try {
        const st = statSync(join(dir, rel));
        if (!st.isFile() || st.size < 1024 || !AUDIO_RE.test(n) || !cleanFile(rel)) continue;
        names.push(rel);
      } catch { /* skip */ }
    }
  };
  scan('');
  scan(MUSIC_DIR);
  const set = new Set(names);
  // "bgm.mp3.mp3" beside a real "bgm.mp3" is the same upload under its double ending
  const files = names.filter((f) => !(AUDIO_RE.test(f.replace(AUDIO_RE, '')) && set.has(f.replace(AUDIO_RE, '')))).sort((a, b) => a.localeCompare(b));
  const before = new Map(cleanTracks(old).map((t) => [t.file, t]));
  const tracks = files.map((f) => {
    const byName = trackOf(f);
    // a name that says nothing: "bgm", "track 3", "audio", "배경음 2", a bare number
    const blank = /^(bgm|track|audio|song|music|노래|배경음)?\s*\d*$/i.test(byName.title) && !byName.artist;
    const tag = blank ? id3Of(join(dir, f)) : { title: '', artist: '' };
    const was = before.get(f);
    const t = trackOf(f, { title: tag.title || byName.title, artist: tag.artist || byName.artist });
    // a name that differs from both the tag's and the file's was written by hand: kept
    if (was && was.title && was.title !== byName.title && was.title !== tag.title) t.title = was.title;
    if (was && was.artist && was.artist !== byName.artist && was.artist !== tag.artist) t.artist = was.artist;
    return t;
  });
  return { tracks };
}

export const playlistText = (pl) => `${JSON.stringify(pl, null, 1)}\n`;

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'game');
  const path = join(dir, PLAYLIST_FILE);
  let oldText = '';
  try { oldText = readFileSync(path, 'utf8'); } catch { oldText = ''; }
  let old = null;
  try { old = JSON.parse(oldText); } catch { old = null; }
  const text = playlistText(playlistOf(dir, old));
  if (process.argv.includes('--check')) {
    const ok = text === oldText;
    console.log(ok ? 'playlist.json: current' : 'playlist.json: STALE (run node tools/make-playlist.mjs)');
    if (!ok) process.exitCode = 1;
  } else {
    writeFileSync(path, text);
    console.log(`playlist.json: ${JSON.parse(text).tracks.length} song(s)`);
  }
}
