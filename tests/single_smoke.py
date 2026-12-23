"""Opens dist/lab-dreamteam.html straight from disk (file://) and plays it as a new player would: the first visit (intro,
name, tutorial), a full draft, a match in the 경기장, the start of a hand-played one, every screen and dialog of the lobby,
and a reload. Prints "errors: none" and ends with 0, or the errors and 1.

Usage: python -I tests/single_smoke.py dist/lab-dreamteam.html <out dir> [width height] [--motion]
(build the file first: node tools/build-single.mjs)

The browser is Chrome; the environment variable LDT_BROWSER names another Playwright channel (msedge).
Nothing gets out of the browser: the fonts are answered empty, and any other request is refused and counts as an error."""
import os
import pathlib
import re
import sys

from playwright.sync_api import sync_playwright

sys.stdout.reconfigure(encoding="utf-8", errors="replace")
HTML, OUT = pathlib.Path(sys.argv[1]).resolve(), pathlib.Path(sys.argv[2])
SIZE = [a for a in sys.argv[3:] if a.isdigit()]
W, H = (int(SIZE[0]), int(SIZE[1])) if len(SIZE) > 1 else (390, 844)
MOTION = "--motion" in sys.argv
CHANNEL = os.environ.get("LDT_BROWSER") or "chrome"
OUT.mkdir(parents=True, exist_ok=True)
url = HTML.as_uri()
errs, steps = [], []
# a dialog that has just come up, and the lobby under one that has just closed, let a quick click pass (app.js)
SETTLE = 650

SAVE = "JSON.parse(localStorage.getItem('lab-dreamteam-save-v1') || 'null')"
SCREENS = [("#tile-album", "album"), ("#tile-shop", "shop"), ("#tile-records", "records"), ("#tile-bestxi", "bestxi"),
           ("#tile-missions", "missions"), ("#tile-trade", "trade"), ("#tile-friends", "friends"), ("#lob-rank", "rank"),
           ("#lob-mail", "mail"), ("#lob-me", "profile"), ("#tile-special", "stadium"), ("#tile-tour", "stadium")]
LINKS = ["#tile-codes", "#tile-odds", "#tile-status"]
DIALOGS = ["#lob-set", "#tile-daily", *LINKS]


def net(route):
    u = route.request.url
    if u.startswith(("file:", "data:", "blob:")):
        return route.continue_()
    if u.startswith("https://fonts.googleapis.com/"):
        return route.fulfill(status=200, content_type="text/css", body="")
    errs.append("asks the network for " + u[:140])
    return route.abort()


def console(m):
    # The recorded sounds lie beside the game and are not in the one file: from a disk the browser refuses them, and
    # the game's own voices take their place (app.js SAMPLES).
    if m.type == "error" and "/sfx/" not in m.text + str(m.location.get("url")):
        errs.append("console: " + m.text[:200])


def shot(name):
    pg.screenshot(path=str(OUT / f"{name}-{W}.png"))


def step(name, fn, *args):
    """One part of the walk: what goes wrong in it is written down, and the walk goes on."""
    try:
        fn(*args)
        steps.append(name)
    except Exception as e:
        errs.append(f"{name}: {str(e).splitlines()[0][:200]}")
        shot(f"error-{re.sub('[^a-z0-9]+', '-', name.lower())}")


def on_view(view):
    pg.wait_for_function("v => document.body.dataset.view === v", arg=view, timeout=8000)


def home():
    if pg.locator("dialog[open]").count():
        pg.keyboard.press("Escape")
        pg.wait_for_timeout(SETTLE)
    if pg.evaluate("document.body.dataset.view") != "lobby":
        pg.click("#btn-home")
    on_view("lobby")


def look(name):
    """The screen that is up: drawn without an error, nothing broken in its text, no sideways scrolling."""
    pg.wait_for_timeout(700)
    if pg.locator("#view .view-error").count():
        errs.append(f"{name}: error panel")
    bad = re.search(r".{0,30}(undefined|NaN|\[object).{0,30}", pg.locator("#view").inner_text())
    if bad:
        errs.append(f"{name}: broken text {bad.group(0)!r}")
    over = pg.evaluate("document.documentElement.scrollWidth - innerWidth")
    if over > 1:
        errs.append(f"{name}: sideways scroll by {over} px")
    shot(name)


def first_visit():
    pg.locator("#in-start:visible, #in-skip:visible").first.click(timeout=15000)   # with less motion only the title shows
    pg.wait_for_selector("dialog[open] #so-name-in", timeout=8000)
    pg.wait_for_timeout(SETTLE)
    pg.fill("#so-name-in", "스모크")
    pg.click("dialog[open] .dlg-actions .btn-primary")
    pg.wait_for_selector("#coach-card", timeout=8000)
    shot("first-visit")
    pg.click("#coach-quit")
    pg.wait_for_selector("#coach-card", state="detached", timeout=8000)
    pg.wait_for_timeout(SETTLE)
    look("lobby")


def draft():
    pg.click("#btn-start")
    pg.wait_for_selector("dialog[open] #dr-f-321", timeout=8000)
    pg.wait_for_timeout(SETTLE)
    pg.click("#dr-f-321")
    # a card of the roll can be pressed (after the reveal: a 스타 or 레전드 comes out first, alone)
    cards = f"() => {{ const s = {SAVE}; const r = s && s.current && s.current.roll; return !!r && [...document.querySelectorAll('#dr-cards [data-id]:not([disabled])')].some((b) => r.cards.includes(b.dataset.id)); }}"
    placed = f"(n) => {{ const c = ({SAVE}).current; return !c || c.slots.filter(Boolean).length > n; }}"
    for rnd in range(7):
        pg.click("#dr-spin:not([disabled])", timeout=15000)
        pg.wait_for_function(cards, timeout=25000)
        pg.wait_for_timeout(400)
        if rnd == 3:
            shot("draft-cards")
        pg.locator("#dr-cards [data-id]:not([disabled])").first.click()
        for _ in range(20):
            pg.wait_for_timeout(150)
            if pg.evaluate(placed, rnd):
                break
            lit = pg.locator("#dr-pitch .slot.is-hl")   # it fits more than one place: the player chooses
            if lit.count():
                lit.first.click()
        pg.wait_for_function(placed, arg=rnd, timeout=8000)
    pg.wait_for_selector("#dr-again", timeout=15000)
    pg.wait_for_timeout(2500 if MOTION else 300)
    look("result")


def match():
    home()
    pg.click("#tile-stadium")
    on_view("stadium")
    look("stadium")
    pg.locator('.st-go[data-act="play"]:not([disabled])').first.click()
    pg.wait_for_selector("dialog[open] .dlg-actions .btn-primary", timeout=8000)
    pg.wait_for_timeout(SETTLE)
    pg.click("dialog[open] .dlg-actions .btn-primary")
    pg.wait_for_selector(".st-match", timeout=10000)
    if pg.locator("#st-skip:visible").count():   # with less motion the result is there at once
        pg.click("#st-skip")
    for _ in range(60):   # level at full time: the player kicks until one side has won
        if pg.locator("#st-list").count():
            break
        aim = pg.locator("#st-pk-1:not([disabled])")
        if aim.count():
            aim.click()
        pg.wait_for_timeout(400)
    pg.wait_for_selector("#st-list", timeout=10000)
    look("match")


def hand_played():
    home()
    pg.click("#tile-online")
    on_view("stadium")
    look("online")
    pg.click("#st-practice")
    on_view("live")
    pg.click("#lv-how-ok", timeout=8000)
    pg.wait_for_function("() => { const c = document.querySelector('#lv-clock'); return !!c && c.textContent.trim() !== \"1'\"; }", timeout=20000)
    look("live")
    pg.click("#view [data-act='quit']")
    on_view("stadium")


def screen(tile, view):
    home()
    if view == "trade":
        # opened from disk there is no shared store: the 거래소 says so (SPEC 1, 3.20) and nothing can be traded
        chip = pg.locator("#tile-trade .trd-chip").inner_text().strip()
        if chip != "claude.ai 전용":
            errs.append(f"trade tile chip {chip!r}, want 'claude.ai 전용'")
    pg.click(tile)
    on_view(view)
    look(tile.split("-", 1)[1])
    if view == "trade":
        state = pg.locator("#view .trd-state").inner_text()
        if "claude.ai" not in state or "오류" in state:
            errs.append(f"trade screen without the platform: {state[:120]!r}")
        if pg.locator("#view [data-act='new'], #view [data-act='accept']").count():
            errs.append("trade controls shown without the platform")


def dialog(tile):
    home()
    if tile in LINKS and pg.locator("#lob-more").is_visible():
        pg.locator("#lob-more").click()  # a phone keeps the small links behind 더 보기
    pg.click(tile)
    pg.wait_for_selector("dialog[open]", timeout=8000)
    pg.wait_for_timeout(SETTLE)
    shot("dialog-" + tile.split("-", 1)[1])
    pg.keyboard.press("Escape")
    pg.wait_for_selector("dialog[open]", state="detached", timeout=8000)
    pg.wait_for_timeout(SETTLE)


def reload():
    keep = f"(() => {{ const s = {SAVE}; return JSON.stringify([s.coins, s.stats.drafts, s.history.length, s.social.name]); }})()"
    before = pg.evaluate(keep)
    pg.goto(url, wait_until="load")
    pg.wait_for_selector("#btn-start", timeout=15000)
    pg.wait_for_timeout(1500)
    after = pg.evaluate(keep)
    if after != before or '"스모크"' not in after:
        errs.append(f"save after a reload: {after}, was {before}")
    if pg.locator("dialog[open], #coach-card").count():
        errs.append("a returning player is greeted like a new one")


# the file itself: a copy on a disk must not hold the owner's Firebase project (tools/build-single.mjs)
if re.search(r'^(?!\s*//).*\b(?:apiKey|projectId)\s*:\s*["\']', HTML.read_text(encoding="utf-8"), re.M):
    errs.append("the file holds the Firebase project (built --with-firebase?)")

with sync_playwright() as p:
    b = p.chromium.launch(channel=CHANNEL, headless=True)
    ctx = b.new_context(viewport={"width": W, "height": H}, locale="ko-KR", reduced_motion=None if MOTION else "reduce")
    ctx.route("**/*", net)
    pg = ctx.new_page()
    pg.on("console", console)
    pg.on("pageerror", lambda e: errs.append("pageerror: " + str(e)[:300]))
    pg.goto(url, wait_until="load")
    pg.wait_for_selector("#btn-start", state="attached", timeout=15000)
    step("first visit", first_visit)
    step("draft", draft)
    step("match", match)
    step("hand-played match", hand_played)
    for tile, view in SCREENS:
        step(tile.split("-", 1)[1], screen, tile, view)
    for tile in DIALOGS:
        step("dialog " + tile.split("-", 1)[1], dialog, tile)
    step("reload keeps the save", reload)
    b.close()

print("url:", url, f"({CHANNEL}, {W}x{H}{', motion' if MOTION else ''})")
print("steps:", ", ".join(steps))
print("errors:", errs if errs else "none")
sys.exit(1 if errs else 0)
