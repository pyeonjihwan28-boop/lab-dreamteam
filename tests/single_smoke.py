"""Opens dist/lab-dreamteam.html straight from disk (file://), plays a full draft and visits every
screen. Usage: python -I tests/single_smoke.py dist/lab-dreamteam.html <out dir> [width height] [--motion]
(build the file first: node tools/build-single.mjs)"""
import pathlib
import sys

from playwright.sync_api import sync_playwright

sys.stdout.reconfigure(encoding="utf-8", errors="replace")
HTML, OUT = pathlib.Path(sys.argv[1]).resolve(), pathlib.Path(sys.argv[2])
W = int(sys.argv[3]) if len(sys.argv) > 4 else 390
H = int(sys.argv[4]) if len(sys.argv) > 4 else 844
MOTION = "--motion" in sys.argv
OUT.mkdir(parents=True, exist_ok=True)
url = HTML.as_uri()
errs, steps = [], []


def shot(pg, name):
    pg.screenshot(path=str(OUT / f"{name}-{W}.png"))


def overflow(pg, where):
    sw = pg.evaluate("document.documentElement.scrollWidth")
    if sw > W + 1:
        errs.append(f"{where}: sideways scroll {sw} > {W}")


with sync_playwright() as p:
    b = p.chromium.launch(channel="msedge", headless=True)
    ctx = b.new_context(viewport={"width": W, "height": H}, reduced_motion=None if MOTION else "reduce")
    pg = ctx.new_page()
    pg.on("console", lambda m: m.type == "error" and errs.append("console: " + m.text))
    pg.on("pageerror", lambda e: errs.append("pageerror: " + str(e)))
    pg.goto(url, wait_until="load")
    pg.evaluate("try{localStorage.clear()}catch(e){}")
    pg.goto(url, wait_until="load")
    pg.wait_for_selector("#btn-start", timeout=15000)
    steps.append("lobby")
    overflow(pg, "lobby")
    shot(pg, "lobby")

    # full draft
    pg.click("#btn-start")
    pg.wait_for_timeout(500)
    fids = pg.eval_on_selector_all("[id^='dr-f-']", "els => els.map(e => e.id).filter(i => i !== 'dr-f-cancel')")
    pg.click("#" + fids[0])
    pg.wait_for_timeout(700)
    picks = 0
    for rnd in range(7):
        # with motion the last pick's card may still be flying to its slot: wait for the spin button (fixed waits
        # alone flaked on a busy machine: "no pickable card (roll None)")
        try:
            pg.wait_for_selector("#dr-spin:not([disabled])", timeout=6000)
        except Exception:
            pass
        if pg.locator("#dr-spin").count() and pg.locator("#dr-spin").is_enabled():
            pg.click("#dr-spin")
        pg.wait_for_timeout(2500 if MOTION else 600)
        if pg.locator("#dr-reveal-skip, [data-act='skip']").count():
            try:
                pg.locator("#dr-reveal-skip, [data-act='skip']").first.click(timeout=800)
            except Exception:
                pass
        roll = pg.evaluate("(() => { const s = JSON.parse(localStorage.getItem('lab-dreamteam-save-v1') || 'null'); return s && s.current && s.current.roll; })()")
        cards = pg.eval_on_selector_all("#dr-cards [data-id]:not([disabled])", "els => els.map(e => e.dataset.id)")
        ok = [c for c in cards if roll and c in roll.get("cards", [])]
        if not ok:
            errs.append(f"round {rnd + 1}: no pickable card (roll {roll})")
            break
        if rnd == 3:
            shot(pg, "draft-cards")
        pg.click(f"#dr-cards [data-id='{ok[0]}']:not([disabled])")
        pg.wait_for_timeout(450)
        hl = pg.locator(".slot.is-hl")
        if hl.count():
            hl.first.click()
            pg.wait_for_timeout(450)
        picks += 1
    pg.wait_for_timeout(2500 if MOTION else 900)
    if picks == 7 and pg.locator("#dr-again, #dr-penalty").count():
        steps.append("draft 7 picks + result")
    else:
        errs.append(f"draft did not finish (picks {picks})")
    overflow(pg, "result")
    shot(pg, "result")

    # every other screen through the lobby tiles
    for tile, view in [("#tile-album", "album"), ("#tile-shop", "shop"), ("#tile-records", "records"),
                       ("#tile-bestxi", "bestxi"), ("#tile-missions", "missions"), ("#tile-trade", "trade"), ("#tile-cup", "cup")]:
        if not pg.locator("#btn-start").count():
            pg.click("#btn-home")
            pg.wait_for_timeout(600)
        if not pg.locator("#btn-start").count():
            dlg = pg.locator("dialog[open] [data-act='close'], dialog[open] .btn")
            if dlg.count():
                dlg.first.click()
                pg.wait_for_timeout(400)
            pg.click("#btn-home")
            pg.wait_for_timeout(600)
        pg.wait_for_selector("#btn-start", timeout=15000)
        if not pg.locator(tile).count():
            errs.append(f"missing {tile}")
            continue
        if view == "trade":
            # opened from disk there is no window.claude: the 거래소 says so (SPEC 1 / 3.20) and nothing can be traded
            chip = pg.locator("#tile-trade .trd-chip").inner_text().strip() if pg.locator("#tile-trade .trd-chip").count() else None
            if chip != "claude.ai 전용":
                errs.append(f"trade tile chip {chip!r}, want 'claude.ai 전용'")
        pg.click(tile)
        if view == "trade":
            pg.wait_for_timeout(300)
            state = pg.locator(".trd-state").inner_text() if pg.locator(".trd-state").count() else ""
            if "claude.ai에서 열어야 거래할 수 있어요" not in state or "나머지 게임은 그대로 할 수 있어요" not in state:
                errs.append(f"trade screen without the platform: {state[:120]!r}")
            if pg.locator("#view [data-act='new'], #view [data-act='accept']").count():
                errs.append("trade controls shown without the platform")
        pg.wait_for_timeout(900)
        txt = pg.locator("#view").inner_text()
        if "오류" in txt and "다시" in txt:
            errs.append(f"{view}: error panel")
        steps.append(view)
        overflow(pg, view)
        shot(pg, view)
        if view == "cup":
            start = pg.locator("#cup-start, [data-act='start']")
            if start.count():
                start.first.click()
                pg.wait_for_timeout(800)
                sk = pg.locator("#cup-skip, [data-act='skip']")
                if sk.count():
                    try:
                        sk.first.click(timeout=1500)
                    except Exception:
                        pass
                pg.wait_for_timeout(1200)
                steps.append("cup run")
                shot(pg, "cup-run")

    # reload keeps the save
    pg.goto(url, wait_until="load")
    pg.wait_for_timeout(1500)
    drafts = pg.evaluate("(() => { const s = JSON.parse(localStorage.getItem('lab-dreamteam-save-v1') || 'null'); return s && s.stats && s.stats.drafts; })()")
    if drafts != 1:
        errs.append(f"save after reload: stats.drafts = {drafts}")
    else:
        steps.append("reload keeps save")
    b.close()

print("url:", url)
print("steps:", ", ".join(steps))
print("errors:", errs if errs else "none")
