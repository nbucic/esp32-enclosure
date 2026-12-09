import os
"""Gradi istu geometriju kao Fusion skripta, ali s manifold3d (CSG), za provjeru."""
import sys, math
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "fusion", "ESP32Kutija"))
import ESP32Kutija as K
import manifold3d as m3
import numpy as np

ERR = []

class Body:
    def __init__(self, m, name, ghost=False):
        self.m, self.name, self.ghost = m, name, ghost

ALL = []
GRILLE = []

def _box(x0, x1, y0, y1, z0, z1):
    x0, x1 = sorted((x0, x1)); y0, y1 = sorted((y0, y1)); z0, z1 = sorted((z0, z1))
    return m3.Manifold.cube([x1 - x0, y1 - y0, z1 - z0]).translate([x0, y0, z0])

class TB:
    def __init__(self, name):
        self.name = name
    def _apply(self, tool, op, bodies, name=None, ghost=False):
        if op == K.NEW:
            b = Body(tool, name, ghost); ALL.append((self.name, b)); return b
        for b in bodies:
            inter = (b.m ^ tool).volume()
            if inter <= 1e-9:
                raise RuntimeError("alat ne sijece tijelo %s (%s)" % (b.name, op))
            b.m = b.m + tool if op == K.JOIN else b.m - tool
    def sub(self, name):
        return TB(name)
    def box(self, x0, x1, y0, y1, z0, z1, op, bodies=None, name=None, ghost=False):
        return self._apply(_box(x0, x1, y0, y1, z0, z1), op, bodies, name, ghost)
    def ring(self, outer, inner, z0, z1, op, bodies):
        t = _box(outer[0], outer[1], outer[2], outer[3], z0, z1) - _box(inner[0], inner[1], inner[2], inner[3], z0 - 1, z1 + 1)
        return self._apply(t, op, bodies)
    def cyl(self, cx, cy, d, z0, z1, op, bodies=None):
        t = m3.Manifold.cylinder(z1 - z0, d / 2, d / 2, 48).translate([cx, cy, z0])
        return self._apply(t, op, bodies)
    def prism_z(self, polys, z0, z1, op, bodies=None):
        cs = m3.CrossSection([list(map(list, p)) for p in polys], m3.FillRule.EvenOdd)
        t = m3.Manifold.extrude(cs, z1 - z0).translate([0, 0, z0])
        return self._apply(t, op, bodies)
    def prism_x(self, sec, x0, x1, op, bodies=None):
        cs = m3.CrossSection([list(map(list, sec))], m3.FillRule.EvenOdd)
        t = m3.Manifold.extrude(cs, x1 - x0)
        t = t.transform([[0, 0, 1, x0], [1, 0, 0, 0], [0, 1, 0, 0]])
        return self._apply(t, op, bodies)
    def text_grille(self, txt, x0, x1, y0, y1, size, stripes, z0, z1, target, angle=0.0):
        from matplotlib.textpath import TextPath
        from matplotlib.font_manager import FontProperties
        tp = TextPath((0, 0), txt, size=10, prop=FontProperties(family="DejaVu Sans", weight="bold"))
        polys = [np.array(q) for q in tp.to_polygons() if len(q) >= 3]
        allp = np.vstack(polys)
        mn, mx = allp.min(0), allp.max(0)
        a = math.radians(angle)
        R = np.array([[math.cos(a), -math.sin(a)], [math.sin(a), math.cos(a)]])
        unit = 1.0 / (mx[1] - mn[1])
        rot = [((q - (mn + mx) / 2) * unit) @ R.T for q in polys]   # visina okvira slova = 1
        bw = max(abs(q[:, 0]).max() for q in rot)
        bh = max(abs(q[:, 1]).max() for q in rot)
        hmax = min((x1 - x0) / 2 / bw, (y1 - y0) / 2 / bh)
        H = hmax if size <= 0 else size
        msgs = []
        if size > 0 and size > hmax + 1e-6:
            msgs.append("tekst resetke visine %.1f mm je veci od polja (stane %.1f mm): visak je odrezan"
                        % (size, hmax))
        cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
        polys = [(q * H + [cx, cy]).tolist() for q in rot]
        letters = m3.Manifold.extrude(m3.CrossSection(polys, m3.FillRule.EvenOdd), z1 - z0).translate([0, 0, z0])
        st = m3.Manifold.extrude(m3.CrossSection([list(map(list, p)) for p in stripes], m3.FillRule.EvenOdd), z1 - z0).translate([0, 0, z0])
        tool = letters ^ st
        GRILLE.append((txt, polys, x0, x1, y0, y1, H, hmax))
        self._apply(tool, K.CUT, [target])
        return msgs
    def text(self, txt, x0, x1, y0, y1, z_top, h, depth, bodies):
        # aproksimacija: plitki pravokutnik velicine teksta
        cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
        wdt = 0.7 * h * len(txt)
        t = _box(cx - wdt / 2, cx + wdt / 2, cy - h / 2, cy + h / 2, z_top - depth, z_top + 0.1)
        return self._apply(t, K.CUT, bodies)

def build():
    P = {n: v for (n, v, u, c) in K.COMMON}
    log = lambda s: ERR.append(s)
    Y0 = 0
    lays = []
    for prof in K.PROFILES:
        B = {n: v for (n, v, u, c) in prof["params"]}
        B["text"] = prof["text"]
        g = K.build_case(TB(prof["name"]), prof, P, B, Y0, log)
        lays.append((prof, g))
        Y0 += g.W + K.GAP_BETWEEN
    K.build_coupon(TB("Probni latch"), P, lays[0][1], Y0, log)
    return P, lays

if __name__ == "__main__":
    P, lays = build()
    for prof, g in lays:
        print(prof["name"], "L=%.2f W=%.2f H=%.2f split=%.2f ceil=%.2f Zb=%.2f latch_x=%s" % (g.L, g.W, g.H, g.Z_split, g.Z_ceil, g.Zb, [round(x,1) for x in g.latch_xs]))
        print("   vent field", [round(v,1) for v in g.vent_field()])
    for comp, b in ALL:
        print(comp, b.name, "vol=%.1f" % b.m.volume(), "genus", b.m.genus(), "ghost" if b.ghost else "")
    print("LOG:"); [print("  ", e) for e in ERR]
    # kolizije: dno vs poklopac u sklopu, i tijela vs referenca
    by = {}
    for comp, b in ALL:
        by.setdefault(comp.split(" ")[-1] if "Referenca" in comp else comp, []).append(b)
    for prof, g in lays:
        bs = {b.name: b for c, b in ALL if c == prof["name"]}
        refs = [b for c, b in ALL if c.startswith("Referenca " + prof["label"])]
        v = (bs["Dno"].m ^ bs["Poklopac"].m).volume()
        print(prof["name"], "presjek Dno/Poklopac = %.4f mm3" % v)
        for r in refs:
            for nm in ("Dno", "Poklopac"):
                vv = (bs[nm].m ^ r.m).volume()
                if vv > 1e-6:
                    print("   KOLIZIJA", nm, "s", r.name, "%.3f mm3" % vv)
