"""Vercel Python function: runs the detection engine for the Next.js route /api/audit.

Not public: every call must carry the shared secret (ENGINE_SECRET) that only the Next.js server holds.
Quotas, storage and input rules live in app/api/audit; this file only computes."""
import hmac
import json
import os
import sys
from http.server import BaseHTTPRequestHandler
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))
import engine_api  # noqa: E402

MAX_BODY = 1_000_000


class handler(BaseHTTPRequestHandler):
    def _send(self, status, body):
        raw = json.dumps(body, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(raw)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(raw)

    def do_POST(self):
        secret = os.environ.get("ENGINE_SECRET", "")
        given = self.headers.get("x-engine-secret", "")
        if not secret or not hmac.compare_digest(secret.encode(), given.encode()):
            return self._send(401, {"error": "Not allowed.", "status": 401})
        try:
            n = int(self.headers.get("content-length", "0"))
        except ValueError:
            n = -1
        if n <= 0 or n > MAX_BODY:
            return self._send(413 if n > MAX_BODY else 400, {"error": "Invalid request size.", "status": 400})
        try:
            payload = json.loads(self.rfile.read(n))
        except ValueError:
            return self._send(400, {"error": "The request is not valid JSON.", "status": 400})
        status, body = engine_api.run(payload)
        self._send(status, body)

    def do_GET(self):
        self._send(405, {"error": "POST only.", "status": 405})
