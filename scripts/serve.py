"""Lokalni dev server (python3 scripts/serve.py [port]). Samo za razvoj, sluša samo na 127.0.0.1.

- poslužuje datoteke repoa bez keširanja,
- POST /api/raspored sprema raspored parametara u raspored.json (koristi ga dev/raspored.html).
  Zapis je dopušten samo s localhosta, samo JSON oblika {"raspored": [...], "nije_prikazano": [...]} do 200 KB,
  samo u tu jednu datoteku; prethodna verzija ide u raspored.json.bak.
"""
import json
import os
import sys
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
TARGET = os.path.join(ROOT, "raspored.json")
MAX_BYTES = 200_000


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=ROOT, **kw)

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def _odgovor(self, kod, tekst=""):
        body = tekst.encode("utf-8")
        self.send_response(kod)
        self.send_header("Content-Type", "text/plain; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _dozvoljen_origin(self):
        port = self.server.server_address[1]
        ok = {"http://localhost:%d" % port, "http://127.0.0.1:%d" % port}
        origin = self.headers.get("Origin")
        return origin in ok  # preglednik uvijek šalje Origin kod POST-a; bez njega ne primamo

    def do_POST(self):
        if urlparse(self.path).path != "/api/raspored":
            return self._odgovor(404, "nepoznat put")
        if not self._dozvoljen_origin():
            return self._odgovor(403, "zabranjeno: samo s localhosta")
        if (self.headers.get("Content-Type") or "").split(";")[0].strip() != "application/json":
            return self._odgovor(415, "očekujem application/json")
        try:
            n = int(self.headers.get("Content-Length") or "0")
        except ValueError:
            return self._odgovor(400, "neispravna duljina")
        if n <= 0 or n > MAX_BYTES:
            return self._odgovor(413, "prevelik ili prazan zahtjev")
        try:
            podaci = json.loads(self.rfile.read(n).decode("utf-8"))
        except (ValueError, UnicodeDecodeError):
            return self._odgovor(400, "JSON nije valjan")
        if (not isinstance(podaci, dict) or not isinstance(podaci.get("raspored"), list)
                or not isinstance(podaci.get("nije_prikazano"), list)):
            return self._odgovor(400, "očekujem {raspored: [...], nije_prikazano: [...]}")
        izlaz = {"raspored": podaci["raspored"], "nije_prikazano": podaci["nije_prikazano"]}
        tmp = TARGET + ".tmp"
        with open(tmp, "w", encoding="utf-8") as f:
            json.dump(izlaz, f, ensure_ascii=False, indent=2)
            f.write("\n")
        if os.path.exists(TARGET):
            os.replace(TARGET, TARGET + ".bak")
        os.replace(tmp, TARGET)
        self._odgovor(200, "spremljeno")

    def log_message(self, fmt, *args):
        pass


if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8000
    print("http://localhost:%d (bez keša; zapis rasporeda: /api/raspored)" % port)
    ThreadingHTTPServer(("127.0.0.1", port), Handler).serve_forever()
