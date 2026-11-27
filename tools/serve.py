"""Local dev server for Wand ID: like `python3 -m http.server`, but tells the
browser not to cache, so a normal reload always picks up code changes.

It only answers this computer (127.0.0.1), so nobody else on the same
network can browse the folder. To try it on a phone, use the GitHub Pages
copy instead: the camera needs HTTPS there anyway."""
import http.server
import sys


class NoCache(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()


if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8765
    print(f"Serving on http://localhost:{port} (this computer only)")
    http.server.ThreadingHTTPServer(("127.0.0.1", port), NoCache).serve_forever()
