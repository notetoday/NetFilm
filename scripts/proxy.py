#!/usr/bin/env python3
"""Static server for the NetFilm frontend (jtgflix-frontend) with /api/* reverse proxy to backend 8787.

Same-origin deployment: browser loads frontend and /api/* from one origin,
so apiBase stays "" in config.js. Backend only serves JSON on 127.0.0.1:8787.
"""
import http.client
import pathlib
import sys
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlsplit

FRONTEND_DIR = str(pathlib.Path(__file__).resolve().parent.parent / "frontend")
BACKEND_HOST = "127.0.0.1"
BACKEND_PORT = 8787


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=FRONTEND_DIR, **kwargs)

    def log_message(self, fmt, *args):  # keep service logs readable
        sys.stderr.write("%s - %s\n" % (self.address_string(), fmt % args))

    def _proxy_api(self):
        parts = urlsplit(self.path)
        path = parts.path + (("?" + parts.query) if parts.query else "")
        headers = {"Accept": self.headers.get("Accept", "application/json")}
        if self.headers.get("Content-Type"):
            headers["Content-Type"] = self.headers.get("Content-Type")
        try:
            conn = http.client.HTTPConnection(BACKEND_HOST, BACKEND_PORT, timeout=60)
            conn.request(self.command, path, headers=headers)
            resp = conn.getresponse()
            body = resp.read()
            status = resp.status
            resp_headers = resp.getheaders()
            conn.close()
        except Exception as exc:  # backend down etc.
            body = ('{"error":{"code":"tmdb_upstream_error","message":"Backend unavailable: %s"}}' % exc).encode()
            status = 502
            resp_headers = [("Content-Type", "application/json; charset=utf-8")]
        self.send_response(status)
        sent_acao = False
        for key, val in resp_headers:
            lk = key.lower()
            if lk in ("transfer-encoding", "connection", "content-length"):
                continue
            if lk == "access-control-allow-origin":
                sent_acao = True
            self.send_header(key, val)
        if not sent_acao:
            self.send_header("Access-Control-Allow-Origin", "*")
            self.send_header("Access-Control-Allow-Methods", "GET, OPTIONS")
            self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    def do_GET(self):
        if urlsplit(self.path).path.startswith("/api/"):
            self._proxy_api()
        else:
            super().do_GET()

    def do_HEAD(self):
        if urlsplit(self.path).path.startswith("/api/"):
            self._proxy_api()
        else:
            super().do_HEAD()

    def do_OPTIONS(self):
        if urlsplit(self.path).path.startswith("/api/"):
            self._proxy_api()
        else:
            self.send_response(204)
            self.send_header("Access-Control-Allow-Origin", "*")
            self.send_header("Access-Control-Allow-Methods", "GET, OPTIONS, HEAD")
            self.send_header("Access-Control-Allow-Headers", "Content-Type")
            self.send_header("Content-Length", "0")
            self.end_headers()


if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 5199
    server = ThreadingHTTPServer(("0.0.0.0", port), Handler)
    print(f"netfilm same-origin server on 0.0.0.0:{port} dir={FRONTEND_DIR} backend={BACKEND_HOST}:{BACKEND_PORT}", flush=True)
    server.serve_forever()
