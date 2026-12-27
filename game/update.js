// update.js - 자동 새로 고침 (the user's "자동 새로 고침 만들기", 2026-12-20).
//
// GitHub Pages lets a browser keep the game's files for about ten minutes, and a plain reload reuses them: after
// an update the page showed the old game ("깃허브에 언제 적용되", "안 보여요"). An open game now asks the server which
// version is there (version.json, never from the browser's memory) and, when it is not its own (version.js),
// fetches every file fresh and reloads itself:
//   - when the game starts (before the player has done anything),
//   - every intervalMs and whenever the tab is shown again, but only while canReload() says the player is not
//     in the middle of something (app.js: the lobby, no dialog, no open talk); otherwise it waits and asks again.
// Fetching the files takes seconds, and the player may have opened a pack or a dialog meanwhile: canReload() is asked
// once more right before the reload, at the start too. The files fetched for that version are not fetched again.
// One attempt per version and tab (sessionStorage): a reload that still runs the old files is not repeated;
// onNotice then says how to reload by hand.
// Only on a web page without the claude.ai platform (there the page is served fresh): GitHub Pages, any other
// host. The one-file build has no version.json beside it and stays as it is. tools/stamp-version.mjs writes the
// two stamp files. index.html has a small rescue for a game that cannot start at all.

import { VERSION } from './version.js';

export const UPDATE_KEY = 'lab-dreamteam.update';
// a file of the game, or one in a folder of it ("view/figure.js"); never a way out of it
const NAME_RE = /^(?:[A-Za-z0-9][A-Za-z0-9_-]{0,39}\/)?[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/;
const VERSION_RE = /^[a-f0-9]{6,64}$/;

/** Whether this page should look for a newer version: http(s), and not served by the claude.ai platform. */
export function shouldCheck(win) {
  try {
    if (!win || !win.location || !/^https?:$/.test(win.location.protocol)) return false;
    const c = win.claude;
    return !(c && typeof c.use === 'function' && c.firebase !== true);
  } catch {
    return false;
  }
}

/** What the server has now: { v, files, at (the server's clock in ms, from the head of its answer; 0 = not said) } or null (not reachable, not a stamp). */
export async function latestVersion(fetchFn, now = Date.now()) {
  try {
    const r = await fetchFn(`version.json?t=${now}`, { cache: 'no-store' });
    if (!r || !r.ok) return null;
    const j = await r.json();
    if (!j || typeof j.v !== 'string' || !VERSION_RE.test(j.v)) return null;
    const files = Array.isArray(j.files) ? j.files.filter((f) => typeof f === 'string' && NAME_RE.test(f)).slice(0, 200) : [];
    let at = 0;
    try { at = (Date.parse(r.headers.get('date')) || 0) + (Number(r.headers.get('age')) || 0) * 1000; } catch { at = 0; }   // (an answer that a relay kept is `age` seconds old)
    return { v: j.v, files, at: at > 1e12 ? at : 0 };
  } catch {
    return null;
  }
}

/** Fetches the page and every file past the browser's memory; resolves how many answered. */
export async function refreshFiles(fetchFn, files) {
  const urls = ['./', ...files];
  const got = await Promise.all(urls.map(async (u) => {
    try { const r = await fetchFn(u, { cache: 'reload' }); return !!(r && r.ok); } catch { return false; }
  }));
  return got.filter(Boolean).length;
}

/**
 * Starts the checks. o = { win, version?, canReload?: () => boolean, onNotice?: (text, kind) => void,
 * onTime?: (ms) => void (the server's clock, with every answer: tickets.js), intervalMs?, retryMs?, fetchFn?, reload?: () => void }.
 * Returns { check({ boot }): Promise<'off' | 'none' | 'same' | 'tried' | 'wait' | 'reload'>, stop() }.
 */
export function startUpdates(o = {}) {
  const win = o.win || null;
  const version = typeof o.version === 'string' ? o.version : VERSION;
  const fetchFn = typeof o.fetchFn === 'function' ? o.fetchFn : (win && typeof win.fetch === 'function' ? win.fetch.bind(win) : null);
  const canReload = typeof o.canReload === 'function' ? o.canReload : () => true;
  const say = (text, kind) => { try { if (typeof o.onNotice === 'function') o.onNotice(text, kind); } catch { /* ignore */ } };
  const reload = typeof o.reload === 'function' ? o.reload : () => { try { win.location.reload(); } catch { /* ignore */ } };
  const intervalMs = Math.max(30000, Number(o.intervalMs) || 300000);
  const retryMs = Math.max(5000, Number(o.retryMs) || 30000);
  let busy = false;
  let stopped = false;
  let timer = null;
  let told = false;
  let refreshed = ''; // the version whose files this page has fetched
  const session = () => { try { return win.sessionStorage; } catch { return null; } };
  const triedFor = () => { try { const s = session(); return s ? s.getItem(UPDATE_KEY) : null; } catch { return null; } };
  const markTried = (v) => { try { const s = session(); if (!s) return false; s.setItem(UPDATE_KEY, v); return s.getItem(UPDATE_KEY) === v; } catch { return false; } };
  const again = (ms) => {
    if (stopped) return;
    try { clearTimeout(timer); timer = setTimeout(() => { check(); }, ms); } catch { timer = null; }
  };

  async function check({ boot = false } = {}) {
    if (stopped || busy) return 'off';
    if (!fetchFn || !shouldCheck(win)) return 'off';
    busy = true;
    try {
      const info = await latestVersion(fetchFn);
      if (stopped) return 'off';
      if (!info) { again(intervalMs); return 'none'; }
      if (info.at) { try { if (typeof o.onTime === 'function') o.onTime(info.at); } catch { /* the check goes on */ } }
      if (info.v === version) { again(intervalMs); return 'same'; }
      if (triedFor() === info.v) {
        // this tab already reloaded for that version and still runs other files: say so once, do not loop
        if (!told) { told = true; say('새 버전이 있어요. Ctrl+Shift+R로 새로 고쳐 주세요.', 'info'); }
        again(intervalMs);
        return 'tried';
      }
      if (!boot && !canReload()) { again(retryMs); return 'wait'; }
      if (!session()) { again(intervalMs); return 'none'; } // no session storage: never reload on our own
      if (refreshed !== info.v) { await refreshFiles(fetchFn, info.files); refreshed = info.v; }
      if (stopped) return 'off';
      if (!canReload()) { again(retryMs); return 'wait'; }
      if (!markTried(info.v)) { again(intervalMs); return 'none'; }
      say('새 버전으로 바꾸는 중이에요', 'info');
      reload();
      return 'reload';
    } catch {
      again(intervalMs);
      return 'none';
    } finally {
      busy = false;
    }
  }

  const onVisible = () => { try { if (win.document.visibilityState !== 'hidden') check(); } catch { /* ignore */ } };
  try { if (win && win.document) win.document.addEventListener('visibilitychange', onVisible); } catch { /* ignore */ }

  return {
    check,
    stop() {
      stopped = true;
      try { clearTimeout(timer); } catch { /* ignore */ }
      try { if (win && win.document) win.document.removeEventListener('visibilitychange', onVisible); } catch { /* ignore */ }
    },
  };
}
