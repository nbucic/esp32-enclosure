"""Generira testovi/referenca.json: volumeni, mjere i broj dijelova iz Python geometrije (manifold3d).
JS test (testovi/geometrija.test.js) usporedjuje svoju geometriju s ovim vrijednostima.

Pokretanje (iz korijena repoa):  python3 alati/referenca.py
"""
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import geomtest as G  # noqa: E402

KEYS = {"ESP32-C6": "c6", "ESP32-S3": "s3"}


def main():
    P, lays = G.build()
    out = {"izvor": "alati/geomtest.py (manifold3d)", "kutije": {}, "probni": {}, "log": list(G.ERR)}
    for prof, g in lays:
        key = prof["key"]
        bs = {b.name: b for c, b in G.ALL if c == prof["name"]}
        refs = [b for c, b in G.ALL if c.startswith("Referenca " + prof["label"])]
        k = {
            "layout": {"L": g.L, "W": g.W, "H": g.H, "Zsplit": g.Z_split, "Zceil": g.Z_ceil, "Zb": g.Zb,
                       "latchXs": list(g.latch_xs), "ventField": list(g.vent_field())},
            "tijela": {},
            "presjek_dno_poklopac": (bs["Dno"].m ^ bs["Poklopac"].m).volume(),
            "kolizije_s_referencom": {},
        }
        for nm in ("Dno", "Poklopac"):
            m = bs[nm].m
            k["tijela"][nm] = {"volumen": m.volume(), "genus": m.genus(), "dijelova": len(m.decompose())}
            k["kolizije_s_referencom"][nm] = sum((m ^ r.m).volume() for r in refs)
        out["kutije"][key] = k
    for c, b in G.ALL:
        if c == "Probni latch":
            m = b.m
            out["probni"][b.name] = {"volumen": m.volume(), "genus": m.genus(), "dijelova": len(m.decompose())}
    dest = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "testovi", "referenca.json")
    with open(dest, "w", encoding="utf-8") as f:
        json.dump(out, f, indent=2)
    print("zapisano", os.path.normpath(dest))


if __name__ == "__main__":
    main()
