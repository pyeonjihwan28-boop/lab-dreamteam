// tools/build-single.mjs — builds dist/lab-dreamteam.html: the whole game (game/) in ONE HTML file
// that runs when opened directly from disk (file://) or from any static host. No dependencies.
//
//   node tools/build-single.mjs                  without the Firebase project: no server, for a file on a disk
//   node tools/build-single.mjs --with-firebase  with it, for a web host (this file then reaches the players' data)
//
// How: every local stylesheet is inlined into one <style>; every ES module becomes a factory
// function in one classic <script> (imports -> lazy requires, exports -> a returned object,
// import('./x.js') -> a promise of the same module); hero.webp becomes a data: URI. The Google
// Fonts stylesheet stays a link (works online; offline the system fonts are used). Outside
// claude.ai there is no cloud: the game saves to this browser's localStorage only, and the project
// pasted into game/firebase-config.js is left out unless --with-firebase asks for it.
// game/ stays the source of truth: rebuild after every change.

import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const GAME = join(ROOT, 'game');
const OUT = join(ROOT, 'dist', 'lab-dreamteam.html');
const WITH_FIREBASE = process.argv.includes('--with-firebase');

const read = (name) => readFileSync(join(GAME, name), 'utf8').replace(/^﻿/, '');
const fail = (msg) => { throw new Error(`build-single: ${msg}`); };

// --- assets -------------------------------------------------------------------------------
const ASSETS = {
  'hero.webp': () => `data:image/webp;base64,${readFileSync(join(GAME, 'hero.webp')).toString('base64')}`,
};

function inlineAssets(text) {
  let out = text;
  for (const [name, uri] of Object.entries(ASSETS)) {
    if (out.includes(name)) out = out.split(name).join(uri());
  }
  return out;
}

// --- modules ------------------------------------------------------------------------------
const SPEC = String.raw`'(\.\/[\w.-]+\.js)'`;
// A trailing "// comment" after the import is allowed (the comment is dropped).
const RE_IMPORT_NAMED = new RegExp(String.raw`^import\s*\{([^}]*)\}\s*from\s*${SPEC}\s*;?\s*(?:\/\/.*)?$`);
const RE_IMPORT_NS = new RegExp(String.raw`^import\s*\*\s*as\s+([A-Za-z_$][\w$]*)\s+from\s*${SPEC}\s*;?\s*(?:\/\/.*)?$`);
const RE_DYNAMIC = new RegExp(String.raw`\bimport\(\s*${SPEC}\s*\)`, 'g');
const RE_EXPORT = /^export\s+(async\s+function\*?|function\*?|const|let|class)\s+([A-Za-z_$][\w$]*)/;

/** One module's source -> { id, deps, code } where code is a factory body. */
function transform(id, src) {
  const deps = new Set();
  const names = [];
  const lines = src.split(/\r?\n/).map((line, i) => {
    const where = `${id}:${i + 1}`;
    if (/^import[\s{*]/.test(line)) {
      let m = RE_IMPORT_NAMED.exec(line);
      if (m) {
        deps.add(m[2]);
        const parts = m[1].split(',').map((s) => s.trim()).filter(Boolean).map((s) => {
          const a = /^([A-Za-z_$][\w$]*)(?:\s+as\s+([A-Za-z_$][\w$]*))?$/.exec(s);
          if (!a) fail(`unsupported import binding "${s}" at ${where}`);
          return a[2] ? `${a[1]}: ${a[2]}` : a[1];
        });
        return `const { ${parts.join(', ')} } = __req(${JSON.stringify(m[2])});`;
      }
      m = RE_IMPORT_NS.exec(line);
      if (m) {
        deps.add(m[2]);
        return `const ${m[1]} = __req(${JSON.stringify(m[2])});`;
      }
      fail(`unsupported import at ${where}: ${line.trim()}`);
    }
    if (/^export\b/.test(line)) {
      const m = RE_EXPORT.exec(line);
      if (!m) fail(`unsupported export at ${where}: ${line.trim()}`);
      if (m[1] === 'let') fail(`"export let" would lose its live binding at ${where}`);
      names.push(m[2]);
      return line.replace(/^export\s+/, '');
    }
    if (/\bimport\.meta\b/.test(line)) fail(`import.meta is not supported (${where})`);
    return line;
  });
  let code = lines.join('\n').replace(RE_DYNAMIC, (_, dep) => { deps.add(dep); return `__import(${JSON.stringify(dep)})`; });
  code = inlineAssets(code);
  return { id, deps: [...deps], names, code };
}

/** Whether firebase-config.js holds a project (its comments show an empty example). */
const holdsProject = (src) => src.split(/\r?\n/).some((line) => !/^\s*\/\//.test(line) && /\b(?:apiKey|projectId)\b/.test(line));
/** firebase-config.js with nothing between its two marked lines, as before the owner pasted the project in. */
function withoutFirebase(src) {
  const out = src.replace(/(↓↓↓[^\n]*\n)[\s\S]*?(\/\/ ↑↑↑)/, '$1\n$2');
  // never the live project by accident
  if (holdsProject(out)) fail('the project in firebase-config.js is not between the two marked lines: it cannot be left out');
  return out;
}

let firebase = false; // whether this build holds the owner's project

function collect(entry) {
  const mods = new Map();
  const visit = (id) => {
    if (mods.has(id)) return;
    const file = id.replace(/^\.\//, '');
    if (!existsSync(join(GAME, file))) fail(`missing module ${id}`);
    let src = read(file);
    if (file === 'firebase-config.js') {
      if (!WITH_FIREBASE) src = withoutFirebase(src);
      firebase = holdsProject(src);
    }
    const m = transform(id, src);
    mods.set(id, m);
    m.deps.forEach(visit);
  };
  visit(entry);
  return [...mods.values()];
}

const RUNTIME = `var __defs = Object.create(null), __cache = Object.create(null), __busy = Object.create(null);
function __def(id, f) { __defs[id] = f; }
function __req(id) {
  if (id in __cache) return __cache[id];
  if (__busy[id]) throw new Error('circular import: ' + id);
  var f = __defs[id];
  if (!f) throw new Error('module not found: ' + id);
  __busy[id] = true;
  try { __cache[id] = Object.freeze(f()); } finally { __busy[id] = false; }
  return __cache[id];
}
// Like import(): the module runs later (after the current script), and a failure rejects.
function __import(id) { return Promise.resolve().then(function () { return __req(id); }); }`;

function bundle(entry) {
  const mods = collect(entry);
  const parts = mods.map((m) => `// ---- ${m.id} ----\n__def(${JSON.stringify(m.id)}, function () {\n'use strict';\n${m.code}\nreturn { ${m.names.join(', ')} };\n});`);
  const js = `(function () {\n'use strict';\n${RUNTIME}\n\n${parts.join('\n\n')}\n\n__req(${JSON.stringify(entry)});\n})();\n`;
  // Keep the HTML parser out of the script: "</script" and "<!--" may appear inside strings.
  return { js: js.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--'), mods };
}

// --- page ---------------------------------------------------------------------------------
function build() {
  let html = read('index.html');

  const sheets = [];
  html = html.replace(/<link\s+rel="stylesheet"\s+href="([^"]+)"\s*\/?>\s*\n?/g, (tag, href) => {
    if (/^https?:/i.test(href)) return tag; // Google Fonts stays a link
    sheets.push(href);
    return sheets.length === 1 ? '@@STYLES@@\n' : '';
  });
  if (!sheets.length) fail('no local stylesheets found in index.html');
  const css = sheets.map((h) => `/* ---- ${h} ---- */\n${inlineAssets(read(h))}`).join('\n\n');
  html = html.replace('@@STYLES@@', () => `<style>\n${css.replace(/<\/style/gi, '<\\/style')}\n</style>`);

  const m = /<script\s+type="module"\s+src="([^"]+)"\s*><\/script>/.exec(html);
  if (!m) fail('no module entry script in index.html');
  const { js, mods } = bundle(`./${m[1].replace(/^\.\//, '')}`);
  html = html.replace(m[0], () => `<script>\n${js}</script>`);

  // Phones: HTML viewer apps (Android WebView) often run no JavaScript. Say so instead of a blank page.
  const NOSCRIPT = `<noscript><div style="max-width:560px;margin:40px auto;padding:20px 22px;border-radius:14px;background:#1ed760;color:#121212;font:700 17px/1.6 system-ui,sans-serif">`
    + `<p style="margin:0 0 8px;font-size:22px">연구실 드림팀</p>`
    + `<p style="margin:0 0 10px">이 앱은 게임을 실행할 수 없어요 (자바스크립트가 꺼져 있어요).</p>`
    + `<p style="margin:0">안드로이드: 파일 앱에서 이 파일을 길게 누르고 <b>다른 앱으로 열기 → Chrome</b>을 골라 주세요.<br>`
    + `아이폰: 파일 앱 미리보기에서는 실행되지 않아요. claude.ai 링크로 열어 주세요.</p></div></noscript>`;
  html = html.replace(/<body([^>]*)>/, (t) => `${t}\n${NOSCRIPT}`);

  html = inlineAssets(html);
  const stamp = new Date();
  const date = `${stamp.getFullYear()}-${String(stamp.getMonth() + 1).padStart(2, '0')}-${String(stamp.getDate()).padStart(2, '0')}`;
  html = html.replace(/<html([^>]*)>/, (t) => `${t}\n<!-- 연구실 드림팀 · 한 파일 버전 (${date} 빌드, game/ 에서 tools/build-single.mjs 로 생성). 이 파일만 열면 실행돼요. 저장은 이 브라우저에만 남아요.${firebase ? ' Firebase 포함.' : ''} -->`);

  mkdirSync(dirname(OUT), { recursive: true });
  writeFileSync(OUT, html);
  return { out: OUT, bytes: Buffer.byteLength(html), modules: mods.map((x) => x.id), sheets, js };
}

const res = build();
if (process.argv.includes('--js')) writeFileSync(process.argv[process.argv.indexOf('--js') + 1], res.js);
console.log(`wrote ${res.out} (${(res.bytes / 1024).toFixed(0)} KB) · modules: ${res.modules.join(' ')} · styles: ${res.sheets.join(' ')}`);
console.log(firebase
  ? 'firebase: IN - this file connects to the live project and its players'
  : `firebase: not in this file, it talks to no server (${WITH_FIREBASE ? 'game/firebase-config.js holds no project' : '--with-firebase puts the project in'})`);
