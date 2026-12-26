"""Serve the project root on a free localhost port and screenshot one page with the system Edge (Playwright).

Usage (from anywhere):
  python -I tests/shoot.py game/index.html tests/shots/lobby.png --w 1366 --h 860 --theme light
  python -I tests/shoot.py tests/art-preview.html tests/shots/art.png --w 1400 --h 900 --full
  python -I tests/shoot.py game/index.html out.png --eval "document.querySelector('#btn-settings').click()" --wait 600

Prints every console message and page error; exits 1 if the page threw.
Also prints scrollWidth vs innerWidth so sideways overflow is easy to spot.
"""
import argparse
import functools
import os
import sys
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


class Handler(SimpleHTTPRequestHandler):
    extensions_map = {
        **SimpleHTTPRequestHandler.extensions_map,
        ".js": "text/javascript",
        ".mjs": "text/javascript",
        ".css": "text/css",
        ".svg": "image/svg+xml",
        ".json": "application/json",
    }

    def log_message(self, *args):
        pass

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("page", help="path relative to the project root, e.g. game/index.html")
    ap.add_argument("out", help="png path to write")
    ap.add_argument("--w", type=int, default=1280)
    ap.add_argument("--h", type=int, default=800)
    ap.add_argument("--theme", choices=["light", "dark", "none"], default="none")
    ap.add_argument("--wait", type=int, default=900, help="ms to wait before the screenshot")
    ap.add_argument("--full", action="store_true", help="full-page screenshot")
    ap.add_argument("--eval", default=None, help="JS to run after load (before waiting)")
    ap.add_argument("--clear", action="store_true", help="clear localStorage before load")
    a = ap.parse_args()

    handler = functools.partial(Handler, directory=ROOT)
    srv = ThreadingHTTPServer(("127.0.0.1", 0), handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    url = f"http://127.0.0.1:{srv.server_address[1]}/{a.page.lstrip('/')}"
    errors = []
    with sync_playwright() as p:
        browser = p.chromium.launch(channel="msedge", headless=True)
        ctx = browser.new_context(
            viewport={"width": a.w, "height": a.h},
            color_scheme="dark" if a.theme == "dark" else "light",
        )
        page = ctx.new_page()
        page.on("console", lambda m: print(f"[console.{m.type}] {m.text}"))
        page.on("pageerror", lambda e: (errors.append(str(e)), print(f"[pageerror] {e}")))
        if a.clear:
            page.goto(url, wait_until="domcontentloaded")
            page.evaluate("try{localStorage.clear()}catch(e){}")
        page.goto(url, wait_until="networkidle")
        if a.theme != "none":
            page.evaluate(f"document.documentElement.dataset.theme = '{a.theme}'")
        if a.eval:
            page.evaluate(a.eval)
        page.wait_for_timeout(a.wait)
        os.makedirs(os.path.dirname(os.path.abspath(a.out)) or ".", exist_ok=True)
        page.screenshot(path=a.out, full_page=a.full)
        sw = page.evaluate("document.documentElement.scrollWidth")
        iw = page.evaluate("innerWidth")
        flag = "  OVERFLOW!" if sw > iw else ""
        print(f"saved {a.out}  scrollWidth={sw} innerWidth={iw}{flag}")
        browser.close()
    srv.shutdown()
    sys.exit(1 if errors else 0)


if __name__ == "__main__":
    main()
