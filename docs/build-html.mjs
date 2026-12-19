#!/usr/bin/env node
/**
 * docs/build-html.mjs: builds one self-contained page, docs/site/index.html, from every Markdown
 * file under docs/. The Markdown stays the source of truth; this script only reads it.
 *
 *   node docs/build-html.mjs
 *
 * Zero dependencies. It renders the Markdown subset these documents use: YAML front matter, ATX
 * headings, paragraphs, **bold**, `code`, [links](...), nested lists, GitHub tables, > quotes,
 * ``` fences and --- rules. Status tags such as **[확정]** become pills. Links between documents
 * become in-page #anchors; links to project files outside docs/ become plain code text.
 *
 * Layout of this file: catalogue → reading → front matter → blocks → inline → ids and links →
 * rendering blocks → document sections → first screen (hero, loop figure, section links) →
 * styles and script → page template → main.
 */
import { readFileSync, writeFileSync, mkdirSync, readdirSync } from 'node:fs';
import { join, posix } from 'node:path';
import { fileURLToPath } from 'node:url';

const DOCS_DIR = fileURLToPath(new URL('.', import.meta.url));
const OUT_FILE = join(DOCS_DIR, 'site', 'index.html');
const warnings = [];
const warn = (msg) => warnings.push(msg);

/* ---------------------------------------------------------------------------------------------
 * Catalogue: which document goes where, with which ASCII id and section-link label.
 * Files that are not listed still render, after the listed ones of their folder.
 * ------------------------------------------------------------------------------------------- */
const KNOWN_DOCS = [
  { path: '00-overview/game-overview.md', key: 'overview', nav: '개요' },
  { path: '00-overview/design-pillars.md', key: 'pillars', nav: '필러' },
  { path: '01-gameplay/core-loop.md', key: 'core-loop', nav: '코어 루프' },
  { path: '01-gameplay/meta-loop.md', key: 'meta-loop', nav: '메타 루프' },
  { path: '02-systems/card-trading.md', key: 'card-trading', nav: '카드 거래' },
];
const DECISIONS = { dir: '99-decisions', id: 'decisions', nav: '결정 기록', title: 'Decision Log — 결정 기록' };
const README = { path: 'README.md', key: 'readme', nav: '문서 안내' };

// ASCII ids for Korean headings. GitHub-style Korean anchors in the Markdown map onto these.
const HEADING_IDS = {
  '현재 문서': 'current-docs',
  '표기와 원칙': 'notation',
  '원본 위치 (지금의 웹 프로토타입)': 'sources',
  '큰 미정 사항 (링크만)': 'open-issues',
  '시스템 문서 후보 (02-systems/)': 'system-docs',
  '단계별 경험': 'steps',
  '현재 규칙': 'rules',
  '플레이어의 저울질': 'tradeoffs',
  '검증할 가설': 'validate',
  '진행 축': 'progression',
  '코인 흐름 (정성적)': 'coin-flow',
  '콘텐츠 갱신': 'content-updates',
};

const TAGS = { 확정: 't-fix', 현재: 't-now', 가설: 't-hyp', 미정: 't-open' };
const TAG_RE = /^\[(확정|현재|가설|미정)(?::[^\]\n]*)?\]/;

/* ---------------------------------------------------------------------------------------------
 * Reading
 * ------------------------------------------------------------------------------------------- */
function listMarkdown(dir, base = '') {
  const found = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.') || entry.name === 'site' || entry.name === 'node_modules') continue;
    const rel = base ? `${base}/${entry.name}` : entry.name;
    if (entry.isDirectory()) found.push(...listMarkdown(join(dir, entry.name), rel));
    else if (entry.name.endsWith('.md')) found.push(rel);
  }
  return found;
}

/* ---------------------------------------------------------------------------------------------
 * Front matter (the small YAML subset: key: value, key: [], key: [a, b], and "  - item" lists)
 * ------------------------------------------------------------------------------------------- */
function parseFrontMatter(source) {
  const m = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(source);
  if (!m) return { meta: null, body: source };
  const meta = {};
  let key = null;
  for (const line of m[1].split(/\r?\n/)) {
    const pair = /^([A-Za-z_][\w-]*):\s*(.*)$/.exec(line);
    if (pair) {
      key = pair[1];
      const value = pair[2].trim();
      if (value === '' || value === '[]') meta[key] = [];
      else if (value.startsWith('[') && value.endsWith(']')) meta[key] = value.slice(1, -1).split(',').map((s) => s.trim()).filter(Boolean);
      else meta[key] = value.replace(/^(["'])(.*)\1$/, '$2');
      continue;
    }
    const item = /^\s+-\s+(.*)$/.exec(line);
    if (item && key) {
      if (!Array.isArray(meta[key])) meta[key] = [];
      meta[key].push(item[1].trim().replace(/^(["'])(.*)\1$/, '$2'));
    }
  }
  return { meta, body: source.slice(m[0].length) };
}

/* ---------------------------------------------------------------------------------------------
 * Blocks: headings, paragraphs, lists, tables, quotes, code fences, rules
 * ------------------------------------------------------------------------------------------- */
const RE = {
  fence: /^ {0,3}(`{3,}|~{3,})\s*([\w-]*)\s*$/,
  heading: /^ {0,3}(#{1,6})\s+(.*?)\s*#*\s*$/,
  rule: /^ {0,3}([-*_])(?:\s*\1){2,}\s*$/,
  item: /^( *)([-*+]|\d{1,9}[.)])( +|$)(.*)$/,
  quote: /^ {0,3}> ?(.*)$/,
  row: /^\s*\|.*\|\s*$/,
  divider: /^\s*\|?\s*:?-{3,}:?\s*(?:\|\s*:?-{3,}:?\s*)*\|?\s*$/,
};
const isBlank = (line) => /^\s*$/.test(line);
const indentOf = (line) => /^ */.exec(line)[0].length;

function startsBlock(lines, i) {
  const line = lines[i];
  return RE.fence.test(line) || RE.heading.test(line) || RE.rule.test(line) || RE.quote.test(line) ||
    RE.item.test(line) || (RE.row.test(line) && i + 1 < lines.length && RE.divider.test(lines[i + 1]));
}

function parseBlocks(lines) {
  const blocks = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    let m;
    if (isBlank(line)) { i++; continue; }
    if ((m = RE.fence.exec(line))) {
      const close = new RegExp(`^ {0,3}${m[1][0] === '`' ? '`' : '~'}{${m[1].length},}\\s*$`);
      const body = [];
      for (i++; i < lines.length && !close.test(lines[i]); i++) body.push(lines[i]);
      i++;
      blocks.push({ type: 'code', lang: m[2], text: body.join('\n') });
      continue;
    }
    if ((m = RE.heading.exec(line))) { blocks.push({ type: 'heading', level: m[1].length, text: m[2] }); i++; continue; }
    if (RE.rule.test(line)) { blocks.push({ type: 'rule' }); i++; continue; }
    if (RE.row.test(line) && i + 1 < lines.length && RE.divider.test(lines[i + 1])) { i = parseTable(lines, i, blocks); continue; }
    if (RE.quote.test(line)) {
      const inner = [];
      while (i < lines.length && RE.quote.test(lines[i])) inner.push(RE.quote.exec(lines[i++])[1]);
      blocks.push({ type: 'quote', blocks: parseBlocks(inner) });
      continue;
    }
    if (RE.item.test(line)) { i = parseList(lines, i, blocks); continue; }
    const para = [line.trim()];
    for (i++; i < lines.length && !isBlank(lines[i]) && !startsBlock(lines, i); i++) para.push(lines[i].trim());
    blocks.push({ type: 'para', text: para.join('\n') });
  }
  return blocks;
}

function parseList(lines, start, blocks) {
  const first = RE.item.exec(lines[start]);
  const indent = first[1].length;
  const ordered = /\d/.test(first[2]);
  const list = { type: 'list', ordered, start: ordered ? parseInt(first[2], 10) : 1, items: [], loose: false };
  const sameKind = (m) => m && m[1].length === indent && /\d/.test(m[2]) === ordered;
  let i = start;
  while (i < lines.length) {
    const m = RE.item.exec(lines[i]);
    if (!sameKind(m)) break;
    const contentIndent = indent + m[2].length + Math.max(1, m[3].length);
    const own = [m[4]];
    for (i++; i < lines.length; i++) {
      const line = lines[i];
      if (isBlank(line)) {
        let j = i;
        while (j < lines.length && isBlank(lines[j])) j++;
        if (j < lines.length && indentOf(lines[j]) >= contentIndent) { list.loose = true; own.push(''); continue; }
        break;
      }
      if (indentOf(line) >= contentIndent) { own.push(line.slice(contentIndent)); continue; }
      if (startsBlock(lines, i)) break;
      own.push(line.trim()); // lazy continuation of the item's paragraph
    }
    list.items.push(parseBlocks(own));
    if (i < lines.length && isBlank(lines[i])) {
      let j = i;
      while (j < lines.length && isBlank(lines[j])) j++;
      if (j < lines.length && sameKind(RE.item.exec(lines[j]))) { list.loose = true; i = j; continue; }
      break;
    }
  }
  blocks.push(list);
  return i;
}

function splitRow(line) {
  let s = line.trim();
  if (s.startsWith('|')) s = s.slice(1);
  if (s.endsWith('|') && !s.endsWith('\\|')) s = s.slice(0, -1);
  const cells = [];
  let cell = '';
  let inCode = false;
  for (let k = 0; k < s.length; k++) {
    const c = s[k];
    if (c === '\\' && s[k + 1] === '|') { cell += '|'; k++; continue; }
    if (c === '`') inCode = !inCode;
    if (c === '|' && !inCode) { cells.push(cell.trim()); cell = ''; continue; }
    cell += c;
  }
  cells.push(cell.trim());
  return cells;
}

function parseTable(lines, start, blocks) {
  const head = splitRow(lines[start]);
  const align = splitRow(lines[start + 1]).map((c) => (/^:-+:$/.test(c) ? 'center' : /-:$/.test(c) ? 'right' : ''));
  const rows = [];
  let i = start + 2;
  for (; i < lines.length && RE.row.test(lines[i]); i++) {
    const cells = splitRow(lines[i]);
    while (cells.length < head.length) cells.push('');
    rows.push(cells.slice(0, head.length));
  }
  blocks.push({ type: 'table', head, align, rows });
  return i;
}

/* ---------------------------------------------------------------------------------------------
 * Inline: `code`, [links](...), **bold**, status tags, text
 * ------------------------------------------------------------------------------------------- */
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

function tagPill(raw) {
  const word = raw.slice(1, 3);
  return `<span class="tag ${TAGS[word]}"><span class="vh">[</span>${esc(raw.slice(1, -1))}<span class="vh">]</span></span>`;
}

function matchLink(src, at) {
  let depth = 0;
  let j = at;
  for (; j < src.length; j++) {
    if (src[j] === '\\') { j++; continue; }
    if (src[j] === '[') depth++;
    else if (src[j] === ']' && --depth === 0) break;
  }
  if (j >= src.length || src[j + 1] !== '(') return null;
  const close = src.indexOf(')', j + 2);
  if (close < 0) return null;
  return { text: src.slice(at + 1, j), href: src.slice(j + 2, close).trim(), end: close + 1 };
}

function renderStrong(inner, ctx) {
  const tag = TAG_RE.exec(inner);
  if (tag && tag[0].length === inner.length) return tagPill(inner);
  // English labels ("Description", "Link, Don't Copy:") take the poster's condensed label face.
  const english = /^[A-Za-z][A-Za-z ,.'’:&/-]*$/.test(plain(inner));
  return `<strong${english ? ' class="en"' : ''}>${inline(inner, ctx)}</strong>`;
}

// A pill keeps the punctuation or particle right after it ("[가설]이다.") on the same line.
function gluePill(pill, src, at) {
  const tail = /^[^\s`*[\\]+/.exec(src.slice(at));
  return tail ? [`<span class="nw">${pill}${esc(tail[0])}</span>`, at + tail[0].length] : [pill, at];
}

function inline(src, ctx) {
  let out = '';
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (c === '\\' && /[!-/:-@[-`{-~]/.test(src[i + 1] || '')) { out += esc(src[i + 1]); i += 2; continue; }
    if (c === '`') {
      const run = /^`+/.exec(src.slice(i))[0];
      const end = src.indexOf(run, i + run.length);
      if (end > -1) {
        out += `<code>${esc(src.slice(i + run.length, end).replace(/^ (.+) $/, '$1'))}</code>`;
        i = end + run.length;
        continue;
      }
      out += esc(run);
      i += run.length;
      continue;
    }
    if (c === '[') {
      const tag = TAG_RE.exec(src.slice(i));
      if (tag && src[i + tag[0].length] !== '(') {
        const [html, next] = gluePill(tagPill(tag[0]), src, i + tag[0].length);
        out += html;
        i = next;
        continue;
      }
      const link = matchLink(src, i);
      if (link) { out += renderLink(link.text, link.href, ctx); i = link.end; continue; }
    }
    if (src.startsWith('**', i)) {
      const end = src.indexOf('**', i + 2);
      if (end > i + 2) {
        const inner = src.slice(i + 2, end);
        const isTag = TAG_RE.exec(inner)?.[0].length === inner.length;
        const [html, next] = isTag ? gluePill(tagPill(inner), src, end + 2) : [renderStrong(inner, ctx), end + 2];
        out += html;
        i = next;
        continue;
      }
    }
    out += esc(c);
    i++;
  }
  return out;
}

// Plain text of inline Markdown (for ids, labels and attribute values).
const plain = (md) => md.replace(/`([^`]*)`/g, '$1').replace(/\*\*/g, '').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').trim();

/* ---------------------------------------------------------------------------------------------
 * Ids and links
 * ------------------------------------------------------------------------------------------- */
// The anchor GitHub generates for a heading, so links like core-loop.md#검증할-가설 can be matched.
const githubSlug = (text) => text.trim().toLowerCase().replace(/[^\p{L}\p{M}\p{N}\p{Pc} -]/gu, '').replace(/ /g, '-');

function asciiSlug(text, n) {
  if (HEADING_IDS[text]) return HEADING_IDS[text];
  const ascii = text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  if (!ascii) warn(`no ASCII id for heading "${text}" — add it to HEADING_IDS (using s${n})`);
  return ascii || `s${n}`;
}

function* headingsOf(blocks) {
  for (const b of blocks) {
    if (b.type === 'heading') yield b;
    if (b.type === 'quote') yield* headingsOf(b.blocks);
    if (b.type === 'list') for (const item of b.items) yield* headingsOf(item);
  }
}

function assignIds(doc) {
  const used = new Set();
  const githubCount = new Map();
  doc.anchors = new Map(); // GitHub slug → page id
  let n = 0;
  for (const h of headingsOf(doc.blocks)) {
    n++;
    const text = plain(h.text);
    let gh = githubSlug(text);
    const seen = githubCount.get(gh) || 0;
    githubCount.set(gh, seen + 1);
    if (seen) gh = `${gh}-${seen}`;
    if (h === doc.h1) { h.id = doc.id; doc.anchors.set(gh, doc.id); continue; }
    let id = `${doc.key}-${asciiSlug(text, n)}`;
    while (used.has(id)) id += '-2';
    used.add(id);
    h.id = id;
    doc.anchors.set(gh, id);
  }
}

const safeDecode = (s) => { try { return decodeURIComponent(s); } catch { return s; } };

function resolveLink(href, fromFile) {
  if (/^[a-z][a-z0-9+.-]*:/i.test(href)) return { kind: 'web' };
  const hashAt = href.indexOf('#');
  const pathPart = hashAt < 0 ? href : href.slice(0, hashAt);
  const hash = hashAt < 0 ? '' : safeDecode(href.slice(hashAt + 1));
  const target = pathPart ? posix.normalize(posix.join(posix.dirname(fromFile), safeDecode(pathPart))) : fromFile;
  if (target === '..' || target.startsWith('../')) {
    return { kind: 'outside', file: target.replace(/^(\.\.\/)+/, '') || target, hash };
  }
  const folder = target.replace(/\/$/, '');
  if (pathPart.endsWith('/') || site.folders.has(folder)) {
    if (folder === DECISIONS.dir) return { kind: 'internal', id: DECISIONS.id };
    const firstDoc = site.docs.find((d) => d.path.startsWith(`${folder}/`));
    if (firstDoc) return { kind: 'internal', id: firstDoc.id };
    warn(`${fromFile}: link to empty folder ${href}`);
    return { kind: 'missing' };
  }
  const doc = site.byPath.get(target);
  if (!doc) { warn(`${fromFile}: link to a file that is not under docs/: ${href}`); return { kind: 'missing' }; }
  if (!hash) return { kind: 'internal', id: doc.id };
  const id = doc.anchors.get(hash.toLowerCase());
  if (!id) { warn(`${fromFile}: anchor #${hash} not found in ${target}; linking to the document`); return { kind: 'internal', id: doc.id }; }
  return { kind: 'internal', id };
}

function renderLink(text, href, ctx) {
  const target = resolveLink(href, ctx.file);
  const label = inline(text, ctx);
  // One-word labels such as DEC-0010 or H3 stay on one line.
  if (target.kind === 'internal') return `<a href="#${target.id}"${/\s/.test(plain(text)) ? '' : ' class="nw"'}>${label}</a>`;
  if (target.kind === 'web') return `<a href="${esc(href)}">${label}</a>`;
  if (target.kind === 'outside') {
    ctx.outside.add(target.file);
    const where = target.file + (target.hash ? `#${target.hash}` : '');
    return `<code class="ext" title="${esc(where)}: 이 페이지 밖의 프로젝트 파일">${esc(plain(text))}</code>`;
  }
  return label;
}

/* ---------------------------------------------------------------------------------------------
 * Rendering blocks
 * ------------------------------------------------------------------------------------------- */
function renderBlocks(blocks, ctx, opt = {}) {
  return blocks.map((b) => renderBlock(b, ctx, opt)).join('\n');
}

function renderBlock(b, ctx, opt) {
  switch (b.type) {
    case 'heading': return renderHeading(b, ctx, opt.shift || 1);
    case 'para': return opt.tight ? inline(b.text, ctx) : `<p>${inline(b.text, ctx)}</p>`;
    case 'list': return renderList(b, ctx);
    case 'table': return renderTable(b, ctx);
    case 'quote': return `<blockquote>${renderBlocks(b.blocks, ctx)}</blockquote>`;
    case 'code': return renderCode(b);
    case 'rule': return '<hr>';
    default: return '';
  }
}

function renderHeading(b, ctx, shift) {
  const level = Math.min(6, b.level + shift);
  const id = b.id ? ` id="${b.id}"` : '';
  return `<h${level}${id}>${headingContent(b.text, ctx)}</h${level}>`;
}

// "P1. 우리 대회, 우리 사람들" → a number chip plus the title.
function headingContent(text, ctx) {
  const m = /^(P\d+\.)\s+(.*)$/.exec(text);
  if (m) return `<span class="pn">${esc(m[1])}</span> <span>${inline(m[2], ctx)}</span>`;
  return inline(text, ctx);
}

function renderList(list, ctx) {
  const tag = list.ordered ? 'ol' : 'ul';
  const start = list.ordered && list.start !== 1 ? ` start="${list.start}"` : '';
  // A list whose items all open with a status tag is the notation legend.
  const legend = list.items.length > 1 && list.items.every((item) => item[0]?.type === 'para' && /^\*\*\[(확정|현재|가설|미정)\]\*\*\s/.test(item[0].text));
  const items = list.items.map((item) => {
    const html = item.map((b, k) => renderBlock(b, ctx, { tight: !list.loose && k === 0 && b.type === 'para' })).join('\n');
    return `<li>${html}</li>`;
  });
  return `<${tag}${start}${legend ? ' class="legend"' : ''}>\n${items.join('\n')}\n</${tag}>`;
}

function renderTable(t, ctx) {
  const labels = t.head.map((h) => esc(plain(h)));
  const align = (k) => (t.align[k] ? ` style="text-align:${t.align[k]}"` : '');
  const head = t.head.map((h, k) => `<th scope="col"${align(k)}>${inline(h, ctx)}</th>`).join('');
  const rows = t.rows.map((r) => `<tr>${r.map((c, k) => `<td data-l="${labels[k]}"${align(k)}>${inline(c, ctx)}</td>`).join('')}</tr>`);
  return `<div class="tbl"><table class="stack">\n<thead><tr>${head}</tr></thead>\n<tbody>\n${rows.join('\n')}\n</tbody>\n</table></div>`;
}

function renderCode(b) {
  return `<pre class="code" tabindex="0"><code${b.lang ? ` data-lang="${esc(b.lang)}"` : ''}>${esc(b.text)}</code></pre>`;
}

/* ---------------------------------------------------------------------------------------------
 * Document sections
 * ------------------------------------------------------------------------------------------- */
const site = { all: [], docs: [], decs: [], readme: null, byPath: new Map(), folders: new Set() };

function loadDoc(path) {
  const raw = readFileSync(join(DOCS_DIR, path), 'utf8').replace(/\r\n?/g, '\n');
  const { meta, body } = parseFrontMatter(raw);
  const blocks = parseBlocks(body.split('\n'));
  const h1 = blocks.find((b) => b.type === 'heading' && b.level === 1) || null;
  const known = KNOWN_DOCS.find((d) => d.path === path);
  const dec = /^99-decisions\/(DEC-\d+)/i.exec(path);
  let key;
  let kind = 'doc';
  if (path === README.path) { key = README.key; kind = 'readme'; }
  else if (dec) { key = dec[1].toLowerCase(); kind = 'dec'; }
  else key = known ? known.key : posix.basename(path, '.md').toLowerCase().replace(/[^a-z0-9]+/g, '-');
  const doc = {
    path, key, kind, meta, blocks, h1,
    id: kind === 'dec' ? key : `doc-${key}`,
    nav: known ? known.nav : kind === 'readme' ? README.nav : null,
    title: meta?.title || (h1 ? plain(h1.text) : posix.basename(path, '.md')),
  };
  if (!doc.nav && kind === 'doc') doc.nav = doc.title;
  return doc;
}

function sortKey(doc) {
  const folder = /^(\d+)-/.exec(doc.path);
  const known = KNOWN_DOCS.findIndex((d) => d.path === doc.path);
  return [folder ? Number(folder[1]) : 50, known < 0 ? 1000 : known, doc.path];
}
const byKey = (a, b) => {
  const [x, y] = [sortKey(a), sortKey(b)];
  return x[0] - y[0] || x[1] - y[1] || x[2].localeCompare(y[2]);
};

// Splits a document into its intro (before the first ## heading) and its ## parts.
function splitParts(doc) {
  const intro = [];
  const parts = [];
  let current = null;
  for (const b of doc.blocks) {
    if (b === doc.h1) continue;
    if (b.type === 'heading' && b.level === 2) { current = { heading: b, blocks: [] }; parts.push(current); continue; }
    (current ? current.blocks : intro).push(b);
  }
  const dropTrailingRules = (list) => { while (list.length && list[list.length - 1].type === 'rule') list.pop(); };
  dropTrailingRules(intro);
  parts.forEach((p) => dropTrailingRules(p.blocks));
  return { intro, parts };
}

function renderParts(intro, parts, ctx, shift) {
  const out = [];
  if (intro.length) out.push(`<div class="part intro"><div class="body">\n${renderBlocks(intro, ctx, { shift })}\n</div></div>`);
  for (const p of parts) {
    const level = Math.min(6, 2 + shift);
    out.push(`<section class="part" aria-labelledby="${p.heading.id}">\n<h${level} id="${p.heading.id}">${headingContent(p.heading.text, ctx)}</h${level}>\n<div class="body">\n${renderBlocks(p.blocks, ctx, { shift })}\n</div>\n</section>`);
  }
  return out.join('\n');
}

function outsideNote(ctx) {
  if (!ctx.outside.size) return '';
  const files = [...ctx.outside].sort().map((f) => `<code class="ext">${esc(f)}</code>`).join(', ');
  return `<p class="ext-note"><span>점선 테두리 코드 글씨는 이 페이지 밖의 프로젝트 파일이라 링크하지 않았다: ${files}</span></p>`;
}

function docMeta(doc) {
  const meta = doc.meta || {};
  const items = [];
  if (meta.status) items.push(`<span><b>상태</b> <code>${esc(meta.status)}</code></span>`);
  if (meta.updated) items.push(`<span><b>업데이트</b> ${esc(meta.updated)}</span>`);
  const deps = Array.isArray(meta.dependencies) ? meta.dependencies : [];
  if (deps.length) {
    const links = deps.map((dep) => {
      const target = site.all.find((d) => posix.basename(d.path, '.md') === dep || posix.basename(d.path, '.md').startsWith(`${dep}-`));
      if (!target) { warn(`${doc.path}: dependency "${dep}" not found`); return esc(dep); }
      return `<a href="#${target.id}">${esc(target.kind === 'dec' ? dep : target.title)}</a>`;
    });
    items.push(`<span><b>의존 문서</b> ${links.join(', ')}</span>`);
  }
  items.push(`<span><b>파일</b> <code>docs/${esc(doc.path)}</code></span>`);
  return `<p class="meta">${items.join('\n')}</p>`;
}

function renderDocSection(doc) {
  const ctx = { file: doc.path, outside: new Set() };
  const { intro, parts } = splitParts(doc);
  const h1Text = doc.h1 ? doc.h1.text : '';
  // Section title: the document's own # heading when it carries the front-matter title,
  // otherwise the front-matter title with the # heading under it.
  const titleInH1 = !doc.meta?.title || plain(h1Text).includes(doc.meta.title);
  const h2 = titleInH1 && h1Text ? inline(h1Text, ctx) : esc(doc.title);
  const sub = !titleInH1 && h1Text ? `<p class="sub">${inline(h1Text, ctx)}</p>` : '';
  const body = renderParts(intro, parts, ctx, 1);
  return `<section class="doc doc-${doc.key}" id="${doc.id}" aria-labelledby="${doc.id}-title">
<header class="band"><div class="wrap">
<h2 id="${doc.id}-title">${h2}</h2>
${sub}${docMeta(doc)}
</div></header>
<div class="wrap docbody">
${body}
${outsideNote(ctx)}
</div>
</section>`;
}

// "Date: 2026-12-17" / "Status: Accepted" paragraphs of a decision record. With remove, the
// paragraph is taken out of the given block list (it moves to the summary row).
function decisionField(blocks, name, remove = false) {
  const re = new RegExp(`^${name}:\\s*`);
  const at = blocks.findIndex((b) => b.type === 'para' && re.test(b.text));
  if (at < 0) return '';
  const text = blocks[at].text.replace(re, '');
  if (remove) blocks.splice(at, 1);
  return text;
}

function renderDecision(doc) {
  const ctx = { file: doc.path, outside: new Set() };
  const { intro, parts } = splitParts(doc);
  const date = decisionField(intro, 'Date', true);
  const status = decisionField(intro, 'Status', true);
  const m = /^(DEC-\d+)\s+(.*)$/.exec(doc.h1 ? doc.h1.text : doc.title);
  const num = m ? m[1] : doc.key.toUpperCase();
  const title = m ? m[2] : doc.title;
  // A quote that opens with a bold label ("일부 대체 (2026-12-18):") is shown in the summary row too.
  const quote = intro.find((b) => b.type === 'quote');
  const note = quote && /^\*\*([^*]+?):?\*\*/.exec(quote.blocks[0]?.text || '');
  const statusClass = /^accepted/i.test(status) ? 'st-acc' : /^proposed/i.test(status) ? 'st-prop' : 'st-other';
  const summary = [
    `<h3 class="dh"><span class="dn">${esc(num)}</span> <span class="dt">${inline(title, ctx)}</span></h3>`,
    '<span class="dm">',
    // The field names stay in the text (hidden from view) so the record reads "Status: Accepted".
    status ? `<span class="tag ${statusClass}"><span class="vh">Status:&nbsp;</span>${esc(status)}</span>` : '',
    note ? `<span class="tag st-note">${esc(note[1].replace(/:$/, ''))}</span>` : '',
    date ? `<span class="dd"><span class="vh">Date:&nbsp;</span>${esc(date)}</span>` : '',
    '</span>',
  ].join('');
  const body = renderParts(intro, parts, ctx, 2);
  return `<details class="dec" id="${doc.id}">
<summary>${summary}</summary>
<div class="decbody">
${body}
${outsideNote(ctx)}
</div>
</details>`;
}

function renderDecisions(decs) {
  const statuses = decs.map((d) => decisionField(d.blocks, 'Status'));
  const count = (re) => statuses.filter((s) => re.test(s)).length;
  const tally = [`${decs.length}건`, `Accepted ${count(/^accepted/i)}`, `Proposed ${count(/^proposed/i)}`].join(' · ');
  return `<section class="doc doc-decisions" id="${DECISIONS.id}" aria-labelledby="${DECISIONS.id}-title">
<header class="band"><div class="wrap">
<h2 id="${DECISIONS.id}-title">${esc(DECISIONS.title)}</h2>
<p class="meta"><span><b>기록</b> ${esc(tally)}</span>
<span><b>폴더</b> <code>docs/${esc(DECISIONS.dir)}/</code></span></p>
</div></header>
<div class="wrap docbody">
<p class="hint">줄을 누르면 결정 기록 전체가 펼쳐진다.</p>
<div class="decs">
${decs.map(renderDecision).join('\n')}
</div>
</div>
</section>`;
}

/* ---------------------------------------------------------------------------------------------
 * First screen: the game in one line, where the project is, what to decide now, the loop figure
 * ------------------------------------------------------------------------------------------- */
const partOf = (doc, test) => (doc ? splitParts(doc).parts.find((p) => test(plain(p.heading.text))) : null);

function renderHero() {
  const overview = site.byPath.get('00-overview/game-overview.md');
  const ctxOverview = { file: overview?.path || '', outside: new Set() };
  const fantasy = partOf(overview, (t) => t === 'Core Fantasy');
  const phase = partOf(overview, (t) => t === 'Current Development Phase');
  const open = partOf(site.readme, (t) => t.startsWith('큰 미정 사항'));
  if (!fantasy || !phase) warn('game-overview.md: Core Fantasy or Current Development Phase not found for the first screen');
  if (!open) warn('README.md: section "큰 미정 사항" not found for the first screen');

  const fantasyHtml = fantasy ? renderBlocks(fantasy.blocks.slice(0, 1), ctxOverview) : '';
  const phaseHtml = phase ? renderBlocks(phase.blocks, ctxOverview) : '';
  const todo = (open?.blocks.find((b) => b.type === 'list')?.items || []).map((item) => {
    const text = item[0]?.text || '';
    const ctx = { file: site.readme.path, outside: new Set() };
    const at = text.lastIndexOf(' → ');
    const link = at > -1 ? matchLink(text, text.indexOf('[', at)) : null;
    const target = link ? resolveLink(link.href, site.readme.path) : null;
    if (!link || target.kind !== 'internal') return `<li><span class="q">${inline(text, ctx)}</span></li>`;
    return `<li><a href="#${target.id}"><span class="q">${inline(text.slice(0, at), ctx)}</span><span class="to">${inline(link.text, ctx)}</span></a></li>`;
  });

  return `<header class="hero" id="top">
<div class="wrap hero-grid">
<div class="hero-main">
<p class="mark" aria-hidden="true">///</p>
<h1>연구실 드림팀 기획 문서</h1>
<div class="hero-block fantasy">
<p class="lab">Core Fantasy</p>
${fantasyHtml}
</div>
<div class="hero-block phase">
<p class="lab">Current Development Phase</p>
${phaseHtml}
</div>
</div>
${loopFigure()}
<nav class="todo" aria-labelledby="todo-title">
<h2 id="todo-title">지금 정할 것</h2>
<ul>
${todo.join('\n')}
</ul>
</nav>
</div>
</header>`;
}

// The core loop nested in the meta loop, drawn as the mechanism. Every label is a word or phrase
// from core-loop.md / meta-loop.md; the build warns if one of them no longer appears there.
function loopFigure() {
  const loopsText = ['01-gameplay/core-loop.md', '01-gameplay/meta-loop.md']
    .map((p) => site.byPath.get(p)).filter(Boolean).map((d) => d.blocks.map(blockText).join('\n')).join('\n');
  const used = [];
  const label = (s) => { used.push(s); return esc(s); };
  const G = '#64f957';
  const hangul = (ch) => /[ᄀ-ᇿ㄰-㆏가-힯]/.test(ch);
  const width = (s, size) => [...s].reduce((w, ch) => w + size * (hangul(ch) ? 1 : ch === ' ' ? 0.3 : ch === '·' ? 0.35 : /[A-Z]/.test(ch) ? 0.62 : 0.56), 0);
  const pill = (x, y, s, color = 'currentColor') => {
    const w = Math.round(width(s, 12) + 20);
    return `<rect x="${x - w / 2}" y="${y - 13}" width="${w}" height="26" rx="13" fill="none" stroke="${color}" stroke-width="1.5"/>` +
      `<text x="${x}" y="${y + 4.3}" text-anchor="middle" font-weight="700">${label(s)}</text>`;
  };
  const arrow = (d, color = 'currentColor') => `<path d="${d}" fill="none" stroke="${color}" stroke-width="1.5" marker-end="url(#${color === G ? 'lp-ag' : 'lp-ac'})"/>`;
  const note = (x, y, s, anchor = 'middle') => `<text x="${x}" y="${y}" text-anchor="${anchor}" font-size="11.5">${label(s)}</text>`;
  const en = (s) => `<tspan font-family="'Barlow Condensed', sans-serif" font-style="italic" font-weight="800" font-size="15">${label(s)}</tspan>`;

  const draw = [
    // one draft: the core loop
    `<rect x="34" y="48" width="312" height="236" rx="14" fill="currentColor" fill-opacity=".06" stroke="currentColor" stroke-width="1.5"/>`,
    `<text x="332" y="74" text-anchor="end">${en('Core Loop')}<tspan font-weight="700"> — ${label('드래프트 한 판')}</tspan></text>`,
    pill(160, 102, '포메이션 선택'),
    arrow('M160 115V143'),
    `<rect x="122" y="134" width="206" height="96" rx="16" fill="none" stroke="${G}" stroke-width="1.5" stroke-dasharray="5 4"/>`,
    pill(160, 158, '스핀', G), pill(280, 158, '카드 4장', G), pill(280, 206, '판단', G), pill(160, 206, '배치', G),
    arrow('M182 158H245', G), arrow('M280 171V191', G), arrow('M258 206H184', G), arrow('M160 193V173', G),
    `<text x="214" y="192" text-anchor="middle" fill="${G}" font-family="'Barlow Condensed', sans-serif" font-style="italic" font-weight="900" font-size="26">${label('× 7')}</text>`,
    arrow('M220 230V243'),
    pill(220, 258, '팀 평가'), arrow('M250 258H276'), pill(300, 258, '보상'),
    // what one draft hands to the meta loop
    arrow('M160 219V323'), note(152, 309, '고른 카드', 'end'),
    arrow('M300 271V323'), note(308, 309, '코인', 'start'),
    // the meta loop
    pill(58, 338, '거래소'), pill(160, 338, '도감'), pill(300, 338, '상점'),
    arrow('M278 338H184'), note(231, 330, '카드 팩'), note(231, 356, '오늘의 스카우트'),
    arrow('M136 334H88'), arrow('M88 342H136'), note(112, 326, '사본·코인'), note(58, 366, '온라인일 때'),
    arrow('M300 393V353'), note(300, 408, '미션 · 출석'), note(300, 423, '업적 · 쿠폰'),
    arrow('M160 351V385'), pill(160, 400, '베스트 XI 교체'),
    arrow('M160 413V441'), pill(160, 456, '평점 목표 · 9경기'),
    arrow('M103 456H30Q14 456 14 440V252'),
    arrow('M14 256V42Q14 26 30 26H144Q160 26 160 42V87'),
    `<text x="82" y="19" text-anchor="middle" font-weight="700">${label('다시 드래프트')}</text>`,
    `<text x="346" y="453" text-anchor="end">${en('Meta Loop')}</text>`,
    `<text x="346" y="470" text-anchor="end">${label('여러 판에 걸친 성장')}</text>`,
  ].join('\n');

  for (const s of used) {
    for (const piece of s.split(/\s+·\s+|—/).map((x) => x.trim()).filter(Boolean)) {
      if (!loopsText.includes(piece)) warn(`loop figure label "${piece}" is not in core-loop.md or meta-loop.md`);
    }
  }

  const claim = '코어 루프가 메타 루프 안에서 도는 구조. 드래프트 한 판은 포메이션 선택 뒤 스핀, 카드 4장, 판단, 배치를 7번 돌고 팀 평가와 보상으로 끝난다. 고른 카드는 도감에, 코인은 상점에 들어가고, 상점의 카드 팩과 오늘의 스카우트도 도감으로 간다. 도감은 거래소와 사본·코인을 주고받고, 베스트 XI 교체와 평점 목표·9경기를 거쳐 다시 드래프트로 이어진다.';
  return `<figure class="loops">
<svg viewBox="0 0 360 478" role="img" aria-label="${esc(claim)}" xmlns="http://www.w3.org/2000/svg">
<defs>
<marker id="lp-ac" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 1L9.5 5L0 9z" fill="currentColor"/></marker>
<marker id="lp-ag" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 1L9.5 5L0 9z" fill="${G}"/></marker>
</defs>
<g font-family="'Gothic A1', sans-serif" font-size="12" fill="currentColor">
${draw}
</g>
</svg>
<figcaption>드래프트 한 판(코어 루프)은 스핀 → 카드 4장 → 판단 → 배치를 7번 돈다. 고른 카드는 도감에, 코인은 상점에 쌓이고, 도감에서 베스트 XI와 9경기로 이어진 뒤 다시 드래프트로 돌아온다(메타 루프).</figcaption>
</figure>`;
}

function blockText(b) {
  if (b.type === 'para' || b.type === 'heading') return plain(b.text);
  if (b.type === 'code') return b.text;
  if (b.type === 'list') return b.items.map((item) => item.map(blockText).join('\n')).join('\n');
  if (b.type === 'quote') return b.blocks.map(blockText).join('\n');
  if (b.type === 'table') return [b.head, ...b.rows].map((r) => r.map(plain).join(' ')).join('\n');
  return '';
}

function renderNav(sections) {
  const links = sections.map((s) => `<a href="#${s.id}">${esc(s.nav)}</a>`);
  return `<nav class="toc" aria-label="문서 목차"><div class="scroll">${links.join('<span class="sep" aria-hidden="true">/</span>')}</div></nav>`;
}

/* ---------------------------------------------------------------------------------------------
 * Styles and script
 * ------------------------------------------------------------------------------------------- */
const FONTS = 'https://fonts.googleapis.com/css2?family=Barlow+Condensed:ital,wght@1,700;1,800;1,900&family=Black+Han+Sans&family=Gothic+A1:wght@400;700;800&display=swap';

const CSS = `
:root{color-scheme:light dark;--green:#64f957;--black:#0e100f;--paper:#fbf8ee;--panel:#15181a;--gold:#ffd23f;--coral:#ff5a3d;
--bg:light-dark(#fbf8ee,#0e100f);--ink:light-dark(#0e100f,#fbf8ee);--card:light-dark(#f2edde,#15181a);--line:light-dark(#d6cfb8,#2c312e);
--muted:light-dark(#4d544f,#a9b1ab);--pre:light-dark(#0e100f,#15181a);--link:light-dark(#0e100f,#64f957);--lu:light-dark(transparent,#64f957);
--hl:light-dark(#64f957,transparent);--focus:light-dark(#0e100f,#64f957);--gut:clamp(16px,4vw,40px);
--f-title:"Black Han Sans","Gothic A1",sans-serif;--f-label:"Barlow Condensed","Black Han Sans","Gothic A1",sans-serif;
--f-body:"Gothic A1",system-ui,"Malgun Gothic","Apple SD Gothic Neo",sans-serif;--f-code:ui-monospace,"Cascadia Mono",Consolas,"D2Coding","Malgun Gothic",monospace}
:root[data-theme=light]{color-scheme:light}
:root[data-theme=dark]{color-scheme:dark}
*{box-sizing:border-box;min-width:0}
html{scroll-padding-top:16px;-webkit-text-size-adjust:100%;text-size-adjust:100%}
body{margin:0;background:var(--bg);color:var(--ink);font:400 16px/1.75 var(--f-body);overflow-x:clip;word-break:keep-all;overflow-wrap:break-word;font-synthesis:style}
h1,h2,h3,h4,h5,h6{margin:0;font-weight:400;line-height:1.05}
p{margin:0 0 .75em}
ul,ol{margin:0 0 .75em;padding-inline-start:1.35em}
li{margin:.3em 0}
li>ul,li>ol{margin:.3em 0 .45em}
li::marker{font-weight:800}
strong{font-weight:800}
strong.en{font:800 italic 1.14em/1 "Barlow Condensed","Gothic A1",sans-serif}
.nw{white-space:nowrap}
hr{border:0;border-top:1px solid var(--line);margin:1.5em 0}
a{color:var(--link);text-decoration-line:underline;text-decoration-thickness:2px;text-underline-offset:3px;text-decoration-color:var(--lu);
background:linear-gradient(transparent 58%,var(--hl) 0);-webkit-box-decoration-break:clone;box-decoration-break:clone;border-radius:2px}
a:hover{background:var(--green);color:var(--black);text-decoration-color:var(--black)}
:focus-visible{outline:3px solid var(--focus);outline-offset:2px}
code{font:500 max(13px,.88em)/1.4 var(--f-code);background:var(--card);border:1px solid var(--line);border-radius:5px;padding:.05em .35em;overflow-wrap:anywhere;word-break:normal}
code.ext{border-style:dashed;border-color:var(--muted);cursor:help}
pre{margin:0 0 1em;padding:16px 18px;background:var(--pre);color:var(--paper);border-radius:10px;overflow-x:auto;font:14px/1.65 var(--f-code);tab-size:2}
pre code{font:inherit;background:none;border:0;padding:0;overflow-wrap:normal;white-space:pre;color:inherit}
blockquote{margin:0 0 1em;padding:12px 16px;background:var(--card);border:1.5px dashed var(--line);border-radius:10px}
blockquote>:last-child{margin-bottom:0}
.vh{display:inline-block;width:0;height:1em;overflow:hidden;white-space:nowrap;vertical-align:top;clip-path:inset(50%)}
.wrap{width:min(1240px,100% - 2*var(--gut));margin-inline:auto}

.tag{display:inline-block;font:800 13px/1.35 var(--f-body);padding:1px 8px;border:1.5px solid;border-radius:999px;white-space:nowrap;vertical-align:.1em;margin-inline:1px;word-break:normal;letter-spacing:0}
.t-fix{background:var(--green);border-color:var(--green);color:var(--black)}
.t-now{background:transparent;border-color:currentColor;color:var(--ink)}
.t-hyp{background:var(--gold);border-color:var(--ink);border-style:dashed;color:var(--black)}
.t-open{background:var(--coral);border-color:var(--ink);border-style:dotted;color:var(--black)}
.st-acc{background:var(--green);border-color:var(--green);color:var(--black)}
.st-prop{background:var(--gold);border-color:var(--ink);border-style:dashed;color:var(--black)}
.st-other,.st-note{background:transparent;border-color:currentColor;color:var(--ink)}
.st-note{border-style:dashed}

.hero{background:var(--green);color:var(--black);--ink:var(--black);--link:var(--black);--lu:var(--black);--hl:transparent;--focus:var(--black);
padding-block:clamp(22px,4vw,48px) clamp(28px,4vw,52px)}
.hero .t-fix{background:var(--black);border-color:var(--black);color:var(--green)}
.hero .t-now{border-color:var(--black)}
.hero-grid{display:grid;gap:26px 44px;grid-template-areas:"main" "fig" "todo"}
.hero-main{grid-area:main}.loops{grid-area:fig}.todo{grid-area:todo}
.mark{margin:0 0 6px;font:900 italic clamp(34px,5vw,46px)/.9 "Barlow Condensed",sans-serif}
h1{font:400 clamp(36px,5.6vw,52px)/1.05 var(--f-title);font-style:italic;text-wrap:balance}
.lab{margin:20px 0 4px;font:800 italic 19px/1.2 "Barlow Condensed",sans-serif}
.fantasy p:not(.lab){font:800 clamp(18px,2.1vw,22px)/1.5 var(--f-body);margin:0;max-width:30em}
.phase p:not(.lab){font-weight:800;margin:0 0 .2em}
.phase ul{margin:0;padding-inline-start:1.2em;max-width:36em;line-height:1.55}
.phase li{margin:.15em 0}
.loops{margin:0 calc(-1*var(--gut));align-self:start;background:var(--black);color:var(--paper);padding:16px 8px 18px}
.loops svg{display:block;width:100%;max-width:460px;height:auto;margin-inline:auto;overflow:visible}
.loops figcaption{margin:12px auto 0;max-width:460px;padding-inline:calc(var(--gut) - 8px);font-size:14px;line-height:1.6;color:#dfe2dc}
.todo h2{font:400 32px/1.05 var(--f-title);font-style:italic;margin:0 0 10px}
.todo ul{list-style:none;margin:0;padding:0;border-top:2px solid var(--black)}
.todo li{margin:0;border-bottom:1.5px solid rgb(14 16 15/.35)}
.todo a,.todo li>.q{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:4px 12px;min-height:50px;padding:9px 4px;
color:var(--black);text-decoration:none;background:none;font-weight:700;line-height:1.45}
.todo a:hover{background:var(--black);color:var(--green)}
.todo .q{flex:1 1 15em}
.todo .to{flex:none;font:800 italic 16px/1 "Barlow Condensed","Gothic A1",sans-serif;background:var(--black);color:var(--green);padding:5px 9px;border-radius:999px}
.todo a:hover .to{background:var(--green);color:var(--black)}

.toc{background:var(--black);color:var(--paper);border-bottom:3px solid var(--green);--focus:var(--green)}
.toc .scroll{display:flex;overflow-x:auto;scrollbar-width:thin;padding-inline:max(var(--gut),(100% - 1240px)/2)}
.toc a{flex:none;display:flex;align-items:center;min-height:50px;padding:0 12px;color:var(--paper);background:none;text-decoration:none;font:800 15px/1 var(--f-body);white-space:nowrap}
.toc a:hover{background:var(--green);color:var(--black)}
.toc .sep{flex:none;display:flex;align-items:center;color:var(--green);font:900 italic 20px/1 "Barlow Condensed",sans-serif}

.band{position:relative;overflow:hidden;background:var(--green);color:var(--black);--ink:var(--black);--link:var(--black);--lu:var(--black);--hl:transparent;--focus:var(--black);
padding-block:clamp(22px,3.2vw,38px) clamp(18px,2.6vw,30px)}
.band::after{content:"///";position:absolute;inset-block-start:50%;inset-inline-end:var(--gut);transform:translateY(-50%);font:900 italic clamp(80px,13vw,170px)/1 "Barlow Condensed",sans-serif;color:rgb(14 16 15/.1);pointer-events:none}
.band .wrap{position:relative;z-index:1}
.band h2{font:900 clamp(32px,4.6vw,48px)/1.05 var(--f-label);font-style:italic;max-width:24em;text-wrap:balance}
.band .sub{margin:8px 0 0;font:400 clamp(19px,2.4vw,24px)/1.25 var(--f-title);font-style:italic}
.band code{background:rgb(14 16 15/.08);border-color:rgb(14 16 15/.3);color:var(--black)}
.meta{display:flex;flex-wrap:wrap;gap:4px 20px;margin:14px 0 0;font-size:15px;line-height:1.5}
.meta b{font-weight:800;margin-inline-end:4px}

.docbody{padding-block:clamp(14px,2.4vw,28px) clamp(40px,5vw,72px)}
.part{display:grid;gap:8px 44px;padding-block:22px;border-top:1px solid var(--line)}
.part:first-child{border-top:0}
.part h3,.part h4{font:800 23px/1.15 var(--f-label);font-style:italic}
.part h4{font-size:21px}
.body>*{max-width:44em}
.body>.tbl,.body>pre{max-width:none}
.body>:last-child{margin-bottom:0}
.hint{color:var(--muted);font-size:15px;margin:10px 0 18px}
.ext-note{margin:4px 0 0;padding-top:14px;border-top:1px solid var(--line);color:var(--muted);font-size:14px}
.ext-note span{display:block;max-width:52em}

.tbl{overflow-x:auto;margin:0 0 1em}
table{border-collapse:collapse;width:100%;font-size:.94em;line-height:1.6}
th{text-align:start;vertical-align:bottom;font-weight:800;padding:10px 12px;border-bottom:2px solid var(--ink);background:var(--card)}
td{padding:10px 12px;border-bottom:1px solid var(--line);vertical-align:top}

.legend{list-style:none;padding:0;display:grid;gap:6px}
.legend li{display:grid;grid-template-columns:5.2em minmax(0,1fr);gap:10px;align-items:baseline;margin:0}
.legend .tag{justify-self:start}

.doc-pillars .part:not(.intro){background:var(--card);border:0;border-radius:14px;padding:22px clamp(16px,3vw,30px);margin-block:14px}
.pn{display:inline-block;margin-inline-end:4px;padding:2px 9px 1px;background:var(--green);color:var(--black);border-radius:6px;font:900 italic 1.15em/1 "Barlow Condensed",sans-serif}

.decs{display:grid;gap:12px}
details.dec{background:var(--card);border:1.5px solid var(--line);border-radius:12px}
details.dec[open]{border-color:var(--ink)}
details.dec>summary{list-style:none;cursor:pointer;display:flex;flex-wrap:wrap;align-items:center;gap:6px 18px;min-height:58px;padding:12px 48px 12px 18px;position:relative}
details.dec>summary::-webkit-details-marker{display:none}
details.dec>summary::after{content:"";position:absolute;inset-inline-end:20px;top:50%;width:10px;height:10px;border:solid var(--ink);border-width:0 2.5px 2.5px 0;transform:translateY(-70%) rotate(45deg)}
details.dec[open]>summary::after{transform:translateY(-20%) rotate(-135deg)}
details.dec>summary:hover .dt{text-decoration:underline;text-decoration-thickness:2px;text-underline-offset:4px;text-decoration-color:var(--green)}
.dh{flex:1 1 24em;display:flex;flex-wrap:wrap;align-items:baseline;gap:2px 14px;font:800 18px/1.4 var(--f-body)}
.dn{font:900 italic 23px/1.1 "Barlow Condensed",sans-serif;white-space:nowrap}
.dt{flex:1 1 16em}
.dm{display:flex;flex-wrap:wrap;align-items:center;gap:6px 12px}
.dd{font:800 italic 18px/1 "Barlow Condensed",sans-serif;white-space:nowrap}
.decbody{padding:0 18px 20px;border-top:1.5px solid var(--line)}
.decbody blockquote{background:var(--bg);margin-top:18px}
.decbody .part{padding-block:18px}

.foot{background:var(--black);color:var(--paper);padding-block:26px 34px;font-size:15px;--link:var(--paper);--lu:var(--green);--hl:transparent;--focus:var(--green)}
.foot p{margin:0}

@media (min-width:700px){
.hero-grid{grid-template-columns:minmax(0,1fr) clamp(380px,45%,480px);grid-template-areas:"main fig" "todo todo";column-gap:28px}
.loops{margin:0;border-radius:14px;padding:18px 10px}
.loops figcaption{padding-inline:8px}
}
@media (min-width:900px){
html{scroll-padding-top:72px}
body{font-size:17px}
.toc{position:sticky;top:0;z-index:20}
.part{grid-template-columns:13.5rem minmax(0,1fr)}
.part>.body{grid-column:2}
.decbody .part{grid-template-columns:11rem minmax(0,1fr)}
.ext-note{padding-inline-start:calc(13.5rem + 44px)}
.decbody .ext-note{padding-inline-start:calc(11rem + 44px)}
}
@media (min-width:1100px){
.hero-grid{grid-template-columns:minmax(0,1.12fr) minmax(0,1fr);grid-template-areas:"main fig" "todo fig";align-items:start;column-gap:44px}
.todo a,.todo li>.q{min-height:46px;padding-block:6px}
}
@media (max-width:600px){
table.stack{font-size:15px}
.stack thead{display:none}
.stack tr{display:grid;padding-block:10px;border-bottom:1px solid var(--line)}
.stack td{display:flow-root;border:0;padding:3px 0;padding-inline-start:7.4em}
.stack td::before{content:attr(data-l);float:inline-start;width:7em;margin-inline-start:-7.4em;font-weight:800;color:var(--muted);white-space:normal}
.stack td:empty{display:none}
.band::after{opacity:.6}
}
@media (prefers-reduced-motion:no-preference){html.smooth{scroll-behavior:smooth}}
`;

// Opens a decision record when a link or the address targets it (or something inside it).
const SCRIPT = `{
const reveal = (id) => {
  const el = id && document.getElementById(id);
  let d = el && el.closest('details');
  let opened = false;
  while (d) { if (!d.open) { d.open = true; opened = true; } d = d.parentElement && d.parentElement.closest('details'); }
  return opened ? el : null;
};
const hashId = () => {
  let id = location.hash.slice(1);
  try { id = decodeURIComponent(id); } catch (e) {}
  return id;
};
document.addEventListener('click', (e) => {
  const a = e.target.closest && e.target.closest('a[href^="#"]');
  if (a) reveal(a.getAttribute('href').slice(1));
});
addEventListener('hashchange', () => {
  const el = reveal(hashId());
  if (el) el.scrollIntoView();
});
// On load only open the record; the browser's own jump to the #anchor then lands on it.
reveal(hashId());
// Smooth scrolling starts after the web fonts settle, so that first jump is not thrown off by reflow.
const smooth = () => (document.fonts ? document.fonts.ready : Promise.resolve()).then(() => document.documentElement.classList.add('smooth'));
if (document.readyState === 'complete') smooth(); else addEventListener('load', smooth);
}`;

/* ---------------------------------------------------------------------------------------------
 * Page template
 * ------------------------------------------------------------------------------------------- */
const searchText = (decisions) => `축구 스쿼드 드래프트 카드 게임 「연구실 드림팀」의 게임 기획 문서(GDD)다. 비전, 디자인 필러, 코어 루프와 메타 루프, 카드 거래 시스템, 결정 기록 ${decisions}건을 읽고, 첫 화면의 미정 사항 목록과 루프 도식에서 각 절로 건너갈 수 있다. 대회 포스터처럼 초록 띠에 굵은 검은 글씨를 쓰고, 확정·현재·가설·미정 상태 태그가 붙어 있다. 기획서, 디자인 문서, game design document라고도 한다.`;

function page({ hero, nav, sections, footer }) {
  return `<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="utf-8">
<title>연구실 드림팀 기획 문서</title>
<meta name="claude:search" content="${esc(searchText(site.decs.length))}">
<meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="icon" href="data:,">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="${FONTS}">
<style>${CSS}</style>
</head>
<body>
${hero}
${nav}
<main>
${sections}
</main>
${footer}
<script>${SCRIPT}</script>
</body>
</html>
`;
}

/* ---------------------------------------------------------------------------------------------
 * Main
 * ------------------------------------------------------------------------------------------- */
function build() {
  const paths = listMarkdown(DOCS_DIR);
  const all = paths.map(loadDoc);
  site.all = all;
  for (const doc of all) {
    site.byPath.set(doc.path, doc);
    for (let dir = posix.dirname(doc.path); dir !== '.'; dir = posix.dirname(dir)) site.folders.add(dir);
  }
  site.docs = all.filter((d) => d.kind === 'doc').sort(byKey);
  site.decs = all.filter((d) => d.kind === 'dec').sort((a, b) => a.key.localeCompare(b.key));
  site.readme = all.find((d) => d.kind === 'readme') || null;
  all.forEach(assignIds);

  const sections = [
    ...site.docs.map((d) => ({ id: d.id, nav: d.nav, html: renderDocSection(d) })),
    ...(site.decs.length ? [{ id: DECISIONS.id, nav: DECISIONS.nav, html: renderDecisions(site.decs) }] : []),
    ...(site.readme ? [{ id: site.readme.id, nav: site.readme.nav, html: renderDocSection(site.readme) }] : []),
  ];
  const latest = all.map((d) => d.meta?.updated || (d.blocks.find((b) => b.type === 'para' && /^Date:/.test(b.text))?.text.replace(/^Date:\s*/, '') ?? ''))
    .filter(Boolean).sort().pop() || '';
  const footer = `<footer class="foot"><div class="wrap"><p>docs/ 폴더의 Markdown 문서 ${all.length}개를 그대로 옮긴 페이지다. 가장 최근 업데이트 ${esc(latest)}. <a href="#top">맨 위로</a></p></div></footer>`;

  const html = page({ hero: renderHero(), nav: renderNav(sections), sections: sections.map((s) => s.html).join('\n'), footer });

  // Every in-page link must land on an element.
  const ids = new Set([...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]));
  for (const [, id] of html.matchAll(/href="#([^"]*)"/g)) if (!ids.has(id)) warn(`dangling link #${id}`);
  const dupes = [...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]).filter((id, k, arr) => arr.indexOf(id) !== k);
  if (dupes.length) warn(`duplicate ids: ${[...new Set(dupes)].join(', ')}`);

  mkdirSync(join(DOCS_DIR, 'site'), { recursive: true });
  writeFileSync(OUT_FILE, html);
  console.log(`wrote ${posix.join('docs', 'site', 'index.html')} (${(Buffer.byteLength(html) / 1024).toFixed(1)} KB) from ${all.length} Markdown files`);
  for (const w of warnings) console.warn(`warning: ${w}`);
}

build();
