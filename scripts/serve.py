"""Lokalni dev server (python3 scripts/serve.py [port]). Samo za razvoj, sluša samo na 127.0.0.1.

- poslužuje datoteke repoa bez keširanja,
- POST /api/raspored sprema raspored parametara u raspored.json (koristi ga dev/raspored.html).
  Zapis je dopušten samo s localhosta, samo JSON oblika {"raspored": [...], "nije_prikazano": [...]} do 200 KB,
  samo u tu jednu datoteku; prethodna verzija ide u raspored.json.bak.
- POST /api/profil sprema parametre i tekstove POSTOJEĆEG profila u profili/<key>.json (gumb "Spremi" na
  stranici). Ime, oznaka, status i izvor ostaju iz datoteke; mijenjaju se samo vrijednosti u "params"
  (brojevi) i text/usb1_text/usb2_text. Opcionalno "status": "provjereno" (gumb "Spremi kao provjereno");
  drugi status se ne prima. Novi profili se ne stvaraju ovdje.
- GET /api/raspored preusmjerava (301) na editor dev/raspored.html.
- GET /api/dev vraća 200: stranica po tome zna da radi lokalno i prikaže gumb "Spremi".
"""
import json
import os
import re
import sys
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
TARGET = os.path.join(ROOT, "raspored.json")
MAX_BYTES = 200_000
PROFILI = os.path.join(ROOT, "profili")
KEY_RE = re.compile(r"^[a-z0-9][a-z0-9-]{1,30}$")
PARAM_RE = re.compile(r"^[a-z0-9_]{1,40}$")
TEXT_RE = re.compile(r"^[A-Za-z0-9 ._+-]{0,12}$")
TEKSTOVI = ("text", "usb1_text", "usb2_text")


def _broj(v):
    return isinstance(v, (int, float)) and not isinstance(v, bool) and v == v and abs(v) != float("inf")


def zapisi_json(putanja, podaci):
    tmp = putanja + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(podaci, f, ensure_ascii=False, indent=2)
        f.write("\n")
    os.replace(tmp, putanja)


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

    def do_GET(self):
        if urlparse(self.path).path == "/api/dev":
            return self._odgovor(200, "dev")
        if urlparse(self.path).path == "/api/raspored":
            self.send_response(301)
            self.send_header("Location", "/dev/raspored.html")
            self.send_header("Content-Length", "0")
            self.end_headers()
            return
        return super().do_GET()

    def do_POST(self):
        put = urlparse(self.path).path
        if put not in ("/api/raspored", "/api/profil"):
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
        if put == "/api/profil":
            return self._spremi_profil(podaci)
        if (not isinstance(podaci, dict) or not isinstance(podaci.get("raspored"), list)
                or not isinstance(podaci.get("nije_prikazano"), list)):
            return self._odgovor(400, "očekujem {raspored: [...], nije_prikazano: [...]}")
        izlaz = {"raspored": podaci["raspored"], "nije_prikazano": podaci["nije_prikazano"]}
        if os.path.exists(TARGET):
            os.replace(TARGET, TARGET + ".bak")
        zapisi_json(TARGET, izlaz)
        self._odgovor(200, "spremljeno")

    def _spremi_profil(self, podaci):
        """Prepiše vrijednosti postojećeg profila. Ključ mora biti u profili/index.json; params moraju imati
        točno iste ključeve kao datoteka (samo brojevi), da se ne može podmetnuti ni izgubiti parametar."""
        if not isinstance(podaci, dict) or not isinstance(podaci.get("key"), str) or not KEY_RE.match(podaci["key"]):
            return self._odgovor(400, "neispravan key")
        ime = podaci["key"] + ".json"
        try:
            with open(os.path.join(PROFILI, "index.json"), encoding="utf-8") as f:
                indeks = json.load(f)
        except (OSError, ValueError):
            return self._odgovor(500, "ne mogu pročitati profili/index.json")
        if ime not in indeks:
            return self._odgovor(404, "profil nije u profili/index.json (novi profili idu preko prijedloga)")
        putanja = os.path.join(PROFILI, ime)
        try:
            with open(putanja, encoding="utf-8") as f:
                profil = json.load(f)
        except (OSError, ValueError):
            return self._odgovor(500, "ne mogu pročitati " + ime)
        params = podaci.get("params")
        if not isinstance(params, dict) or not all(isinstance(k, str) and PARAM_RE.match(k) and _broj(v) for k, v in params.items()):
            return self._odgovor(400, "params mora biti objekt s brojevima")
        if set(params) != set(profil.get("params", {})):
            razlika = sorted(set(params) ^ set(profil.get("params", {})))
            return self._odgovor(400, "params se ne poklapaju s datotekom: " + ", ".join(razlika)[:200])
        for k in TEKSTOVI:
            v = podaci.get(k, "")
            if not isinstance(v, str) or not TEXT_RE.match(v):
                return self._odgovor(400, k + ": najviše 12 znakova (slova, brojevi, razmak i . _ + -)")
        status = podaci.get("status")
        if status is not None and status != "provjereno":
            return self._odgovor(400, "status: dopušteno samo provjereno")
        promjene = [k for k in params if profil["params"][k] != params[k]]
        promjene += [k for k in TEKSTOVI if profil.get(k, "") != podaci.get(k, "")]
        for k in params:
            profil["params"][k] = params[k]  # redoslijed ključeva ostaje kao u datoteci
        for k in TEKSTOVI:
            profil[k] = podaci.get(k, "")
        if status and profil.get("status") != status:
            profil["status"] = status
            promjene.append("status")
        if promjene:
            zapisi_json(putanja, profil)
        self._odgovor(200, json.dumps({"datoteka": "profili/" + ime, "promjene": promjene}, ensure_ascii=False))

    def log_message(self, fmt, *args):
        pass


if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8000
    print("http://localhost:%d (bez keša; zapis rasporeda: /api/raspored, profila: /api/profil)" % port)
    ThreadingHTTPServer(("127.0.0.1", port), Handler).serve_forever()
