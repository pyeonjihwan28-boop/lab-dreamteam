"""Every screen and dialog of the game: one list, how a player gets there, and two things to do with it.

  python -I tests/screens.py --out DIR                                    photographs all of them at five sizes
  python -I tests/screens.py --out DIR --only shop,card --sizes 390x844 --text 3 --save late
  python -I tests/screens.py --root FOLDER --out DIR                      the same for another copy of the repository
  python -I tests/screens.py --compare BEFORE AFTER [--sheet DIR]         which pictures changed, and by how much
  python -I tests/screens.py --list

A fixed evening (2026-12-22 19:00 in Seoul), seeded chance and four saves (tests/saves: a new, a middle and a late
player, and one before a shootout), so that two runs of the same files give the same pictures. Nothing leaves this
machine except Google Fonts: the real shared store is never asked (every other request is aborted), so the online
screens are seen without a connection.

A screen that changed its ids is repaired here, in one place. Uses the installed Chrome (channel chrome).
"""
import argparse
import asyncio
import functools
import json
import os
import sys
import threading
import time
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse

HERE = os.path.dirname(os.path.abspath(__file__)).replace("\\", "/")
ROOT = os.path.dirname(HERE)
KEY = "lab-dreamteam-save-v1"
FONTS = ("fonts.googleapis.com", "fonts.gstatic.com")
PHOTO = ["1366x768", "1920x1080", "390x844", "844x390", "1024x768"]
ARGS = ["--autoplay-policy=no-user-gesture-required", "--mute-audio", "--disable-background-timer-throttling",
        "--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1 , EXCLUDE localhost , EXCLUDE fonts.googleapis.com , EXCLUDE fonts.gstatic.com"]

INIT = r"""(() => {
  if (window.__seed) return;
  const T0 = Date.UTC(2026, 11, 22, 10, 0, 0), Real = Date, perf = performance.now.bind(performance);
  const gen = (a) => () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const hash = (s) => { let h = 2166136261 >>> 0; for (const c of String(s)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619) >>> 0; } h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b); return (h ^ (h >>> 13)) >>> 0; };
  let rnd = gen(20261222), byt = gen(7);
  Math.random = () => rnd();
  window.__seed = (l) => { rnd = gen(hash(l)); byt = gen(hash(l + '#')); };
  try { Object.defineProperty(Crypto.prototype, 'getRandomValues', { value(a) { const u = new Uint8Array(a.buffer, a.byteOffset, a.byteLength); for (let i = 0; i < u.length; i++) u[i] = Math.floor(byt() * 256); return a; }, configurable: true, writable: true }); } catch (e) { /* as it is */ }
  const now = () => T0 + Math.floor(perf());
  function Fixed(...a) { return new.target ? Reflect.construct(Real, a.length ? a : [now()], new.target === Fixed ? Real : new.target) : new Real(now()).toString(); }
  Object.setPrototypeOf(Fixed, Real); Fixed.prototype = Real.prototype; Fixed.now = now; window.Date = Fixed;
})();"""


class Handler(SimpleHTTPRequestHandler):
    extensions_map = {**SimpleHTTPRequestHandler.extensions_map, ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css",
                      ".json": "application/json", ".webp": "image/webp", ".ogg": "audio/ogg", ".mp3": "audio/mpeg", ".m4a": "audio/mp4"}

    def log_message(self, *a):
        pass

    def translate_path(self, path):
        """A copy of the repository usually leaves out game/music (700 MB): the songs then come from this one."""
        f = super().translate_path(path)
        return f if os.path.exists(f) or "/game/music/" not in path else f"{ROOT}/game/music/{os.path.basename(f)}"

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def do_GET(self):
        if self.path.startswith("/__blank"):
            body = b"<!doctype html><meta charset=utf-8><title>-</title><link rel=icon href=data:,>"
            self.send_response(200)
            self.send_header("Content-Type", "text/html")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return
        try:
            super().do_GET()
        except (ConnectionResetError, ConnectionAbortedError, BrokenPipeError):
            pass


class Server(ThreadingHTTPServer):
    daemon_threads = True
    request_queue_size = 256

    def handle_error(self, request, client_address):
        pass


def serve(folder):
    srv = Server(("127.0.0.1", 0), functools.partial(Handler, directory=folder))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, f"http://127.0.0.1:{srv.server_address[1]}"


def is_phone(size):
    """A finger and a scale of 2 for the sizes that only a phone has; a mouse for everything else."""
    w, h = map(int, size.split("x"))
    return min(w, h) < 500


class Stage:
    """One window of the game with one save; the hands of a player."""

    def __init__(self, browser, base, size, text=1, reduced=False, scale=None):
        self.browser, self.base, self.size, self.text, self.reduced = browser, base, size, text, reduced
        self.w, self.h = map(int, size.split("x"))
        self.touch = is_phone(size)
        self.scale = scale or (2 if self.touch else 1)
        self.errors, self.console, self.notes = [], [], []
        self.ctx = self.page = None

    async def _guard(self, route):
        u = route.request.url
        host = (urlparse(u).hostname or "").lower()
        ok = host in ("127.0.0.1", "localhost") or host in FONTS or u.startswith(("data:", "blob:"))
        try:
            await (route.continue_() if ok else route.abort())
        except Exception:
            pass

    async def open(self, save="mid", first=False, local=None, change=None):
        """The game with this save on its first screen. first: a newcomer, nothing dismissed. change: JS (s) => s on the save."""
        if self.ctx:
            await self.ctx.close()
        kw = dict(viewport=dict(width=self.w, height=self.h), locale="ko-KR", timezone_id="Asia/Seoul", device_scale_factor=self.scale,
                  reduced_motion="reduce" if self.reduced else "no-preference")
        if self.touch:
            kw.update(has_touch=True, is_mobile=True)
        self.ctx = await self.browser.new_context(**kw)
        await self.ctx.route("**/*", self._guard)
        await self.ctx.add_init_script(INIT)
        p = self.page = await self.ctx.new_page()
        p.set_default_timeout(15000)
        p.on("pageerror", lambda e: self.errors.append(str(e)[:300]))
        p.on("console", lambda m: self.console.append(f"[{m.type}] {m.text}"[:240]) if m.type == "error" else None)
        await p.goto(self.base + "/__blank")
        store = {} if first else {"lab-dreamteam:intro": "1"}
        if save:
            with open(f"{HERE}/saves/{save}.json", encoding="utf-8") as f:
                store[KEY] = f.read()
        if self.text != 1:
            store["lab-dreamteam-device"] = json.dumps({"text": self.text})
        store.update(local or {})
        await p.evaluate("""([o, first, key, change]) => { localStorage.clear(); sessionStorage.clear();
          for (const [k, v] of Object.entries(o)) localStorage.setItem(k, v);
          if (change) localStorage.setItem(key, JSON.stringify((0, eval)('(' + change + ')')(JSON.parse(localStorage.getItem(key)))));
          if (!first) sessionStorage.setItem('lab-dreamteam.greeted', '1'); }""", [store, first, KEY, change])
        await p.goto(self.base + "/game/index.html", wait_until="load", timeout=60000)
        await self.until("window.__ldtBooted === true", 30000)
        await p.evaluate("document.fonts.ready.then(() => true)")
        if self.text != 1:     # also in a build that does not read the setting yet
            await p.evaluate("(t) => { document.documentElement.dataset.text = String(t); }", self.text)
        await self.wait(500)
        return p

    async def close(self):
        if self.ctx:
            await self.ctx.close()
            self.ctx = None

    async def wait(self, ms):
        await self.page.wait_for_timeout(ms)

    async def js(self, code, arg=None):
        return await self.page.evaluate(code, arg)

    async def has(self, sel):
        return await self.js("(s) => !!document.querySelector(s)", sel)

    async def until(self, expr, ms=10000, what=""):
        t0 = time.time()
        while True:
            if await self.js("() => !!(" + expr + ")"):
                return
            if (time.time() - t0) * 1000 > ms:
                raise RuntimeError("never came: " + (what or expr)[:120])
            await self.wait(40)

    async def seen(self, sel, ms=10000):
        await self.until("document.querySelector(%s)" % json.dumps(sel), ms, sel)

    async def tap(self, sel, wait=0):
        """Brings the control into view and presses it as a player does; what is covered is noted and pressed all the same."""
        r = await self.js("""(s) => { const e = document.querySelector(s); if (!e) return null;
          const inside = () => { const r = e.getBoundingClientRect(); return r.width > 0 && r.top >= 0 && r.left >= 0 && r.bottom <= innerHeight && r.right <= innerWidth; };
          if (!inside()) e.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
          const r = e.getBoundingClientRect(), x = Math.min(innerWidth - 2, Math.max(1, r.left + r.width / 2)), y = Math.min(innerHeight - 2, Math.max(1, r.top + r.height / 2));
          const h = document.elementFromPoint(x, y); return { x, y, ok: !!(h && (h === e || e.contains(h) || h.contains(e))), by: h ? h.tagName + '.' + (h.id || h.getAttribute('class') || '') : '' }; }""", sel)
        if r is None:
            raise RuntimeError("no control: " + sel)
        if not r["ok"]:
            self.notes.append(f"{sel} is covered by {r['by'][:60]}")
            await self.js("(s) => document.querySelector(s).click()", sel)
        elif self.touch:
            await self.page.touchscreen.tap(r["x"], r["y"])
        else:
            await self.page.mouse.click(r["x"], r["y"])
            await self.page.mouse.move(1, self.h - 1)
        await self.wait(wait or 60)

    async def key(self, name, wait=60):
        await self.page.keyboard.press(name)
        await self.wait(wait)

    async def dialog(self, ms=500):
        await self.seen("dialog[open]")
        await self.wait(ms)

    async def view(self, tile, sel, ms=700):
        await self.tap(tile)
        await self.seen(sel)
        await self.wait(ms)

    async def show(self, sel, block="start"):
        await self.js("([s, b]) => { const e = document.querySelector(s); if (!e) throw new Error('no ' + s); e.scrollIntoView({ block: b, behavior: 'instant' }); }", [sel, block])
        await self.wait(150)

    async def down(self, part=0.9):
        """One screen further down in whatever scrolls (an open dialog first)."""
        await self.js("""(k) => { const c = [...document.querySelectorAll('dialog[open], dialog[open] *, #view > .view, #view > .view *')].filter((e) => e.scrollHeight - e.clientHeight > 40 && /auto|scroll/.test(getComputedStyle(e).overflowY));
          const e = c.sort((a, b) => b.clientHeight - a.clientHeight)[0]; if (e) e.scrollTop += e.clientHeight * k; }""", part)
        await self.wait(200)

    async def seed(self, label):
        await self.js("(l) => window.__seed(l)", label)

    async def shot(self, path):
        await self.page.screenshot(path=path, animations="disabled", caret="hide", timeout=30000)


# ---------------------------------------------------------------- the list
STATES = {}


def state(name, save="mid", **kw):
    def put(f):
        STATES[name] = dict(id=name, save=save, go=f, kw=kw)
        return f
    return put


@state("intro", None, first=True)
async def _(p):
    await p.until("document.querySelector('#intro[data-scene=\"title\"]')", 30000)
    await p.wait(2500)


@state("name", None, first=True)
async def go_name(p):
    await p.seen("#intro", 15000)
    await p.key("Escape")
    await p.dialog(700)


@state("coach-1", None, first=True)
async def go_coach(p):
    await go_name(p)
    await p.page.fill("dialog[open] input", "새선수")
    await p.tap("dialog[open] .btn-primary")
    # (since 2026-12-27 it does not come by itself: 설정 > 튜토리얼 > 직접 해 보기)
    await p.until("!document.querySelector('dialog[open]')")
    await p.tap("#lob-set")
    await p.dialog()
    await p.tap("#set-tutorial")
    await p.seen("dialog.tut-dlg[open]")
    await p.wait(700)
    await p.tap("#tut-coach")
    await p.until("document.querySelector('#coach-card') && !document.querySelector('dialog[open]')")
    await p.wait(1500)


@state("coach-2", None, first=True)
async def go_coach2(p):
    await go_coach(p)
    await p.tap("#btn-start")
    await p.seen("dialog[open] .dr-fopt")
    await p.wait(900)


async def no_fav(p):
    """선호 연구실 is asked after the formation (2026-12-26): 고르지 않기, the last answer."""
    await p.until("document.querySelector('#dr-spin') || [...document.querySelectorAll('dialog[open] h2')].some((h) => h.textContent.includes('선호 연구실'))")
    if not await p.has("#dr-spin"):
        await p.wait(500)
        await p.tap("dialog[open] .dlg-actions .btn:last-child")
    await p.seen("#dr-spin")


@state("coach-3", None, first=True)
async def go_coach3(p):
    await go_coach2(p)
    await p.tap('dialog[open] .dr-fopt[data-formation="321"]')
    await no_fav(p)
    await p.wait(1500)


@state("lobby-new", "new")
async def _(p):
    await p.wait(1500)


@state("lobby")
async def _(p):
    await p.wait(1500)


# somebody new with the line "다음" (next-line.js): 보상, 미션, the packs, the line and 플레이 can all be pressed, on the lowest phones too
# (2026-12-27: 플레이 lay on the others at 390x664). --only lobby-next --sizes 320x640,360x640,390x664,412x732,390x844
@state("lobby-next", change="""(s) => { s.current = null; s.lastResult = null; s.stats.drafts = 2; s.league.stat.p = 1; s.tips = { at: 'practice', n: 1, seen: [] }; return s; }""")
async def _(p):
    await p.wait(1500)
    await p.seen("#lob-track.is-next")
    free = """(l) => l.filter((q) => { const e = document.querySelector(q), r = e.getBoundingClientRect();
      return [[.5, .5], [.1, .15], [.9, .85]].some(([a, b]) => { const h = document.elementFromPoint(r.left + r.width * a, r.top + r.height * b); return !h || !(h === e || e.contains(h)); }); })"""
    bad = await p.js(free, ["#tile-rewards", "#tile-missions", "#lob-track", "#btn-start"])
    # (the packs' row may begin behind 플레이 there, as it does without the line: a finger's push brings it up)
    await p.down(3)
    bad += await p.js(free, ["#lob-slots", "#lob-track", "#btn-start"])
    await p.down(-3)
    if bad:
        raise RuntimeError("cannot be pressed: " + ", ".join(bad))


@state("lobby-end")
async def _(p):
    await p.wait(1000)
    await p.down(3)


@state("lobby-late", "late")
async def _(p):
    await p.wait(1500)


@state("chat")
async def _(p):
    await p.tap("#lob-chat-bar", 900)


@state("lab")
async def _(p):
    await p.tap("#lab-fab", 600)
    await p.page.fill("#lab-in", "스핀이 뭐야")
    await p.key("Enter", 1500)


@state("settings")
async def _(p):
    await p.tap("#lob-set")
    await p.dialog()


@state("daily")
async def go_daily(p):
    await p.tap("#tile-daily")
    await p.dialog()


@state("toast")
async def _(p):
    await go_daily(p)
    await p.tap("#daily-claim", 500)


async def links(p):
    """The small links stand behind 더 보기 on a phone."""
    if await p.js("() => { const e = document.querySelector('#lob-more'); return !!e && e.getClientRects().length > 0; }"):
        await p.tap("#lob-more", 200)


@state("codes")
async def _(p):
    await links(p)
    await p.tap("#tile-codes")
    await p.dialog()


@state("odds")
async def _(p):
    await links(p)
    await p.tap("#tile-odds")
    await p.dialog()


@state("status")
async def _(p):
    await links(p)
    await p.tap("#tile-status")
    await p.dialog()


@state("tutorial")
async def _(p):
    await p.tap("#lob-set")
    await p.dialog()
    await p.tap("#set-tutorial")
    await p.seen("dialog.tut-dlg[open]")
    await p.wait(700)


@state("tutorial-6")
async def _(p):
    await STATES["tutorial"]["go"](p)
    for _k in range(5):
        await p.key("ArrowRight", 500)


@state("formation")
async def go_formation(p):
    await p.tap("#btn-start")
    await p.seen("dialog[open] .dr-fopt")
    await p.wait(600)


async def winpack(p):
    await p.seed("winpack")
    await p.tap("#lob-slot-0", 900)
    for _k in range(12):
        if not await p.has("#wo-stage"):
            break
        await p.key("Escape", 500)
    await p.dialog(1800)


@state("winpack")
async def _(p):
    await winpack(p)


# ---- draft
@state("draft-fav")
async def _(p):
    await go_formation(p)
    await p.tap('dialog[open] .dr-fopt[data-formation="321"]')
    await p.wait(900)


@state("draft")
async def go_draft(p):
    await go_formation(p)
    await p.tap('dialog[open] .dr-fopt[data-formation="321"]')
    await no_fav(p)
    await p.wait(1000)


async def spin(p, n):
    await p.seed(f"spin-{n}")
    await p.tap("#dr-spin", 300)
    t0 = time.time()
    while time.time() - t0 < 25:
        if await p.has("#wo-stage"):
            await p.key("Escape", 250)
        elif await p.js("() => !!document.querySelector('#dr-reroll') && document.querySelectorAll('#dr-cards .dr-cs.is-up').length >= 4"):
            break
        await p.wait(80)
    await p.wait(900)


PLACED = "(() => { const s = JSON.parse(localStorage.getItem('" + KEY + "')); return s.current ? s.current.slots.filter(Boolean).length : 7; })()"


async def pick(p):
    n = await p.js("() => " + PLACED)
    for i in range(4):
        sel = f'#dr-cards .dr-cs[data-i="{i}"][data-card]:not(.is-dis)'
        if await p.has(sel):
            await p.tap(sel + " .dr-card")
            try:
                await p.until(f"{PLACED} > {n}", 2500)
            except RuntimeError:      # a card that fits several places asks which one
                await p.tap("#dr-pitch .slot.is-hl")
                await p.until(f"{PLACED} > {n}", 3000)
            await p.wait(700)
            return
    raise RuntimeError("no card fits")


@state("draft-offer")
async def go_offer(p):
    await go_draft(p)
    await spin(p, 1)


@state("draft-mid")
async def go_mid(p):
    await go_draft(p)
    for n in range(1, 4):
        await spin(p, n)
        await pick(p)
    await spin(p, 4)


@state("draft-quit")
async def _(p):
    await go_mid(p)
    await p.tap("#dr-abandon")
    await p.dialog()


@state("draft-result")
async def go_result(p):
    await go_draft(p)
    for n in range(1, 8):
        await spin(p, n)
        await pick(p)
    await p.seen("#dr-penalty, .dr-hero")
    await p.wait(4500)


@state("draft-penalty")
async def go_penalty(p):
    await go_result(p)
    await p.tap("#dr-penalty")
    await p.seen("dialog[open] [data-aim]")
    await p.wait(700)


@state("draft-penalty-done")
async def _(p):
    await go_penalty(p)
    await p.seed("kick")
    await p.tap('dialog[open] [data-aim="2"]', 2600)


# ---- cards
@state("album-new", "new")
async def _(p):
    await p.view("#tile-album", '[data-view="album"]')


@state("album")
async def go_album(p):
    await p.view("#tile-album", "#mt-alb-grid")


@state("album-end")
async def _(p):
    await go_album(p)
    await p.down()


@state("album-list")
async def _(p):
    await go_album(p)
    await p.tap("#alb-sort", 400)


BEST_CARD = """async (k) => { const L = await import('/game/logic.js'), D = await import('/game/data.js'); const s = L.migrate(JSON.parse(localStorage.getItem(k))); const db = D.buildDB();
  const l = L.ownedIds(s).filter((id) => L.enhanceInfo(s, id).can).sort((a, b) => db.byId[b].ovr - db.byId[a].ovr || (a < b ? -1 : 1)); return l[0] || null; }"""


@state("card")
async def go_card(p):
    await go_album(p)
    cid = await p.js(BEST_CARD, KEY)
    await p.tap(f'#mt-alb-grid button[data-id="{cid}"]')
    await p.dialog(700)


@state("card-enh")
async def go_enh(p):
    await go_card(p)
    await p.show("dialog[open] .mt-enh")


RISKY_CARD = """async (k) => { const L = await import('/game/logic.js'); const s = L.migrate(JSON.parse(localStorage.getItem(k)));
  const l = L.ownedIds(s).filter((id) => { const i = L.enhanceInfo(s, id); return i.next && i.rate < 1 && L.enhMaterialList(s, id, []).length > 1; }).sort(); return l[0] || null; }"""


@state("card-mat")
async def _(p):
    await go_album(p)
    cid = await p.js(RISKY_CARD, KEY)
    await p.tap(f'#mt-alb-grid button[data-id="{cid}"]')
    await p.dialog(700)
    await p.tap("dialog[open] #enh-mat [data-act]", 600)


@state("card-enh-done")
async def _(p):
    await go_enh(p)
    await p.seed("enh-1")
    await p.tap("dialog[open] #enh-go", 2600)


@state("bestxi-new", "new")
async def _(p):
    await p.view("#tile-bestxi", '[data-view="bestxi"]')


@state("bestxi")
async def go_bestxi(p):
    await p.view("#tile-bestxi", ".mt-bx")


@state("bestxi-end")
async def _(p):
    await go_bestxi(p)
    await p.down()


@state("bestxi-swap")
async def _(p):
    await go_bestxi(p)
    await p.tap('.mt-bx [data-slot="0"]')
    await p.dialog()


# ---- shop and goals
@state("shop")
async def go_shop(p):
    await p.view("#tile-shop", '[data-buy="pack1"]')


@state("shop-packs")
async def _(p):
    await go_shop(p)
    await p.show('[data-buy="pack1"]', "center")


@state("pack-odds")
async def _(p):
    await go_shop(p)
    await p.tap('[data-odds-pack]')
    await p.dialog()


@state("pack-reveal")
async def _(p):
    await go_shop(p)
    await p.seed("pack")
    await p.tap('[data-buy="pack5"]', 900)
    for _k in range(12):
        if not await p.has("#wo-stage"):
            break
        await p.key("Escape", 500)
    await p.dialog(2500)


@state("day")
async def go_day(p):
    await p.view("#lob-day", '[data-view="day"]')


@state("day-pick")
async def _(p):
    await go_day(p)
    await p.tap("#td-start")


@state("missions")
async def go_missions(p):
    await p.view("#tile-missions", '[data-view="missions"]')


@state("achievements")
async def _(p):
    await go_missions(p)
    await p.show("#mt-ach-h")


@state("records-new", "new")
async def _(p):
    await p.view("#tile-records", '[data-view="records"]')


@state("records")
async def go_records(p):
    await p.view("#tile-records", '[data-view="records"]')


@state("records-2")
async def _(p):
    await go_records(p)
    await p.down()


@state("records-3")
async def _(p):
    await go_records(p)
    await p.down(1.8)


@state("record-team")
async def _(p):
    await go_records(p)
    await p.tap(".mt-hist [data-hist], .mt-hist button")
    await p.dialog()


# ---- people
@state("profile")
async def go_profile(p):
    await p.view("#lob-me", '[data-view="profile"]', 1500)


@state("profile-end")
async def _(p):
    await go_profile(p)
    await p.down()


@state("titles")
async def _(p):
    await go_profile(p)
    await p.tap('[data-act="title"]')
    await p.dialog()


@state("rename")
async def _(p):
    await go_profile(p)
    await p.tap('[data-act="rename"]')
    await p.dialog()


@state("friends")
async def _(p):
    await p.view("#tile-friends", '[data-view="friends"]', 2000)


@state("friends-late", "late")
async def _(p):
    await p.view("#tile-friends", '[data-view="friends"]', 2000)


@state("mail")
async def _(p):
    await p.view("#lob-mail", '[data-view="mail"]', 2000)


@state("rank")
async def _(p):
    await p.view("#lob-rank", '[data-view="rank"]', 3500)


@state("trade")
async def _(p):
    await p.view("#tile-trade", '[data-view="trade"]', 5000)


# ---- stadium
@state("stadium-new", "new")
async def _(p):
    await p.view("#tile-stadium", '[data-view="stadium"]')


@state("stadium")
async def go_stadium(p):
    await p.view("#tile-stadium", ".st-card")


@state("stadium-end")
async def _(p):
    await go_stadium(p)
    await p.down()


async def tab(p, name):
    await go_stadium(p)
    await p.tap(f'[data-act="tab"][data-tab="{name}"]', 1000)


@state("special")
async def _(p):
    await tab(p, "special")


@state("cup")
async def _(p):
    await tab(p, "cup")


@state("online")
async def go_online(p):
    await tab(p, "online")


@state("online-end")
async def _(p):
    await go_online(p)
    await p.down()


CLOSEST = """async (k) => { const L = await import('/game/logic.js'), G = await import('/game/league.js'); const s = L.migrate(JSON.parse(localStorage.getItem(k)));
  const t = G.entryTeams(s).find((x) => x.at === G.BESTXI_AT); const l = G.stadiumList(s, true).filter((d) => d.open && d.canPay).map((d) => ({ id: d.id, win: G.winOdds(d, t.power).win }));
  const g = l.filter((d) => d.win >= 50); return (g.length ? g[g.length - 1] : l.sort((a, b) => b.win - a.win)[0] || {}).id || ''; }"""


@state("confirm")
async def go_confirm(p):
    await go_stadium(p)
    sid = await p.js(CLOSEST, KEY)
    await p.tap(f'[data-act="play"][data-id="{sid}"]')
    await p.dialog()


async def match(p, want, seeds=6, limit=70):
    """A stadium match whose moment `want` (a JS expression over h = .hl, r = the shown result) comes; the first seed that has it."""
    for k in range(seeds):
        if k:
            await p.open("mid")
        await go_confirm(p)
        await p.seed(f"stadium-{k}")
        await p.tap("dialog[open] .dlg-actions .btn:nth-last-child(2)")   # 자동 경기
        t0 = time.time()
        while time.time() - t0 < limit:
            v = await p.js("(w) => { const h = document.querySelector('.hl'), r0 = document.querySelector('#st-result'), r = r0 && !r0.hidden ? r0 : null; return { hit: !!(0, eval)('(h, r) => (' + w + ')')(h, r), done: !!r }; }", want)
            if v["hit"]:
                return
            if v["done"]:
                break
            await p.wait(50)
    raise RuntimeError("the moment never came")


@state("hand-play")
async def _(p):
    await go_confirm(p)
    await p.seed("stadium-0")
    await p.tap("dialog[open] .btn-primary")   # 직접 하기
    await p.tap("#lv-how-ok")
    await p.wait(6000)


@state("result")
async def _(p):
    await match(p, "r")
    await p.wait(1500)


@state("cup-round")
async def _(p):
    await tab(p, "cup")
    await p.tap('[data-act="cup-start"]:not([disabled]), [data-act="cup"]:not([disabled])')
    await p.wait(900)


@state("shootout", "pk")
async def _(p):
    await p.view("#tile-tour", "#st-pk-box", 1800)
    await p.show("#st-pk-box", "center")


# ---- the match by hand
@state("live-how")
async def go_live(p):
    await go_online(p)
    await p.seed("live")
    await p.js("() => document.querySelector('#st-practice').click()")
    await p.seen("#lv-stage")
    await p.wait(1500)


@state("live-play")
async def go_live_play(p):
    await go_live(p)
    await p.js("() => { const b = document.querySelector('#lv-how-ok'); if (b) b.click(); }")
    await p.wait(4500)


@state("live-pause")
async def _(p):
    await go_live_play(p)
    await p.key("p", 700)


# ---- when something is wrong
@state("unreadable", None, local={KEY: "{broken"})
async def _(p):
    await p.dialog(700)


# ---------------------------------------------------------------- photographs
async def photograph(a):
    from playwright.async_api import async_playwright
    root = os.path.abspath(a.root).replace("\\", "/")
    names = [n for n in STATES if not a.only or n in a.only.split(",") or any(n.startswith(q[:-1]) for q in a.only.split(",") if q.endswith("*"))]
    sizes = a.sizes.split(",") if a.sizes else PHOTO
    os.makedirs(a.out, exist_ok=True)
    srv, base = serve(root)
    jobs = asyncio.Queue()
    for s in sizes:
        for n in names:
            jobs.put_nowait((s, n))
    log, t0 = [], time.time()
    async with async_playwright() as pw:
        browser = await pw.chromium.launch(channel="chrome", headless=True, args=ARGS)

        async def worker():
            while not jobs.empty():
                size, name = jobs.get_nowait()
                st = STATES[name]
                rec = dict(state=name, size=size, ok=False)
                for k in range(2):      # a second try: many programs share this machine
                    p = Stage(browser, base, size, a.text, a.reduced)
                    try:
                        await p.open(a.save or st["save"], **st["kw"])
                        await st["go"](p)
                        await p.shot(f"{a.out}/{name}__{size}.png")
                        rec.update(ok=True)
                    except Exception as e:
                        rec["why"] = str(e).split("\n")[0][:200]
                    rec.update(errors=p.errors[:5], notes=p.notes[:5])
                    await p.close()
                    if rec["ok"]:
                        break
                log.append(rec)
                if not rec["ok"] or rec["errors"]:
                    print("  !", size, name, rec.get("why", ""), rec["errors"][:2], flush=True)
        await asyncio.gather(*[worker() for _ in range(a.jobs)])
        await browser.close()
    srv.shutdown()
    with open(f"{a.out}/log.json", "w", encoding="utf-8") as f:
        json.dump(sorted(log, key=lambda r: (r["size"], r["state"])), f, ensure_ascii=False, indent=1)
    bad = [r for r in log if not r["ok"]]
    print(f"{len(log) - len(bad)} of {len(log)} pictures in {time.time() - t0:.0f} s, {len(bad)} not reached -> {a.out}")
    return 1 if bad else 0


# ---------------------------------------------------------------- comparison
def compare(a):
    from PIL import Image, ImageChops
    A, B = a.compare
    names = sorted(f for f in os.listdir(B) if f.endswith(".png") and "~" not in f)
    rows, lost = [], []
    for f in names:
        if not os.path.exists(f"{A}/{f}"):
            lost.append(f)
            continue
        x, y = Image.open(f"{A}/{f}").convert("RGB"), Image.open(f"{B}/{f}").convert("RGB")
        if x.size != y.size:
            rows.append((100.0, f, None))
            continue
        d = ImageChops.difference(x, y).convert("L").point(lambda v: 255 if v > a.tolerance else 0)
        n = d.histogram()[255]
        rows.append((100 * n / (x.width * x.height), f, d.getbbox()))
    rows.sort(reverse=True)
    changed = [r for r in rows if r[0] > 0]
    print(f"{len(rows)} pictures compared, {len(changed)} differ" + (f", {len(lost)} new" if lost else ""))
    for pc, f, box in changed[:a.show]:
        print(f"  {pc:7.3f} %  {f:36s} {box or 'other size'}")
    if a.sheet and changed:
        os.makedirs(a.sheet, exist_ok=True)
        for pc, f, _box in changed[:a.show]:
            x, y = Image.open(f"{A}/{f}").convert("RGB"), Image.open(f"{B}/{f}").convert("RGB")
            im = Image.new("RGB", (x.width + y.width + 12, max(x.height, y.height)), (255, 0, 160))
            im.paste(x, (0, 0))
            im.paste(y, (x.width + 12, 0))
            im.save(f"{a.sheet}/{f[:-4]}~{pc:.2f}.png")
    return 1 if changed else 0


def main():
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    ap = argparse.ArgumentParser()
    ap.add_argument("--out")
    ap.add_argument("--root", default=ROOT)
    ap.add_argument("--only", default="", help="names, a star at the end takes all that begin so")
    ap.add_argument("--sizes", default="")
    ap.add_argument("--text", type=int, default=1)
    ap.add_argument("--save", default="")
    ap.add_argument("--jobs", type=int, default=3)
    ap.add_argument("--reduced", action="store_true")
    ap.add_argument("--compare", nargs=2, metavar=("BEFORE", "AFTER"))
    ap.add_argument("--sheet", default="")
    ap.add_argument("--show", type=int, default=40)
    ap.add_argument("--tolerance", type=int, default=6)
    ap.add_argument("--list", action="store_true")
    a = ap.parse_args()
    if a.list:
        print(" ".join(STATES))
        return 0
    if a.compare:
        return compare(a)
    if not a.out:
        ap.error("--out DIR")
    return asyncio.run(photograph(a))


if __name__ == "__main__":
    sys.exit(main())
