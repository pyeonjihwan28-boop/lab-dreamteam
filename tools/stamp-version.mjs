// tools/stamp-version.mjs - stamps the version of game/ so an open game can notice a newer one (game/update.js;
// the user's "자동 새로 고침 만들기", 2026-12-20: GitHub Pages lets browsers keep files for about ten minutes, so a
// page showed the old game after an update).
//
//   node tools/stamp-version.mjs          writes game/version.js and game/version.json
//   node tools/stamp-version.mjs --check  exits 1 when they are not the stamp of the files as they are
//
// The version is a hash of every file in game/ (names and contents) except the two stamp files, and of the code in its
// folders (view/, snd/: listed as "view/figure.js"). Run it after the last change to game/ and before the commit;
// tests/update.test.js fails on a stale stamp.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const STAMPS = ['version.js', 'version.json'];
const NAME_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/;
// sound and video the owner adds (bgm.mp3) are not part of the stamp: a song is not fetched again with every update
const MEDIA_RE = /\.(mp3|m4a|aac|ogg|oga|opus|wav|flac|mp4|webm|mov)$/i;
// the list of those songs (tools/make-playlist.mjs) is not part of it either: the game reads it fresh at every start
const LISTS = ['playlist.json'];
// of a folder in game/ only the code counts: the songs and the recorded sounds lie in folders too
const CODE_RE = /\.(js|css)$/i;

/** { v, files } of a game directory: files = every plain file (the stamp files left out of the hash, version.js listed). */
export function computeVersion(dir) {
  const all = readdirSync(dir).filter((n) => NAME_RE.test(n));
  const isFile = (n) => statSync(join(dir, n)).isFile();
  const inFolders = all.filter((n) => !isFile(n)).flatMap((d) => readdirSync(join(dir, d)).filter((n) => NAME_RE.test(n) && CODE_RE.test(n)).map((n) => `${d}/${n}`)).filter(isFile);
  const names = [...all.filter((n) => isFile(n) && !MEDIA_RE.test(n) && !LISTS.includes(n)), ...inFolders].sort();
  const h = createHash('sha256');
  for (const n of names) {
    if (STAMPS.includes(n)) continue;
    h.update(`${n}\n`);
    h.update(readFileSync(join(dir, n)));
    h.update('\n');
  }
  const files = names.filter((n) => n !== 'version.json');
  if (!files.includes('version.js')) files.push('version.js');
  return { v: h.digest('hex').slice(0, 12), files: files.sort() };
}

export function stampText({ v, files }) {
  return {
    js: `// version.js - written by tools/stamp-version.mjs; do not edit by hand. The version of the files in game/\n// (update.js compares it with version.json on the server).\nexport const VERSION = '${v}';\n`,
    json: `${JSON.stringify({ v, files }, null, 1)}\n`,
  };
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'game');
  const info = computeVersion(dir);
  const { js, json } = stampText(info);
  const read = (n) => { try { return readFileSync(join(dir, n), 'utf8'); } catch { return ''; } };
  if (process.argv.includes('--check')) {
    const ok = read('version.js') === js && read('version.json') === json;
    console.log(ok ? `version ${info.v}: the stamp is current` : `version ${info.v}: the stamp is STALE (run node tools/stamp-version.mjs)`);
    if (!ok) process.exitCode = 1;
  } else {
    writeFileSync(join(dir, 'version.js'), js);
    writeFileSync(join(dir, 'version.json'), json);
    console.log(`stamped game/ as ${info.v} (${info.files.length} files)`);
  }
}
