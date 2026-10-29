#!/usr/bin/env python3
"""The harness's static server, with one extra route.

`python3 -m http.server` with a `/__wait?ms=N` endpoint that sleeps N milliseconds before
answering, and threaded so that sleeping on one request does not stall the others (the app is
fetching its worker chunk on another connection at the same time — a single-threaded server would
deadlock exactly the thing the wait exists to allow).

Why a deliberate delay exists at all: `--virtual-time-budget` fast-forwards the page's clock the
moment the main thread goes idle, which is *why* the harness can screenshot a 3 s timeout in a few
real milliseconds. The cost is that anything computing off the main thread — a Web Worker running
a simulation — gets no real time to finish in. Chromium's virtual time is documented to pause while
network fetches are pending, so one slow request is a way to buy real milliseconds back. Whether
that is actually true is what .scratch/andor-simulator-build/probes/virtualtime-probe.html
measures; nothing depends on it until it does.
"""

import sys
import time
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse


class Handler(SimpleHTTPRequestHandler):
    def do_GET(self):  # noqa: N802 — the base class names it
        parsed = urlparse(self.path)
        if parsed.path == "/__wait":
            requested = parse_qs(parsed.query).get("ms", ["0"])[0]
            # Capped: a typo in a query string must not hang the whole render run.
            time.sleep(min(int(requested), 30000) / 1000)
            self.send_response(204)
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            return
        super().do_GET()

    def log_message(self, *args):
        # The access log is load-bearing (render.sh counts requests in it to prove a screenshot is
        # of the app and not of an error page), so keep the base class's format exactly.
        super().log_message(*args)


if __name__ == "__main__":
    port = int(sys.argv[1])
    directory = sys.argv[2]
    ThreadingHTTPServer(
        ("127.0.0.1", port),
        lambda *a: Handler(*a, directory=directory),
    ).serve_forever()
