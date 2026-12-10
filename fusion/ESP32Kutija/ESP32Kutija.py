# -*- coding: utf-8 -*-
"""
ESP32Kutija - parametarska kutijica za ESP32 razvojne plocice (Autodesk Fusion)

Sto radi:
  * U aktivnom dizajnu napravi (ili procita postojece) User Parameters.
  * Za svaki profil plocice (C6, S3, ...) izgradi komponentu s dva tijela
    za print: "Dno" i "Poklopac", plus referentne modele plocice
    (komponenta "Referenca", NE printati).
  * Izgradi i komponentu "Probni latch" (tri latcha: 45, 60 i 75 stupnjeva).

Kako mijenjati mjere:
  Modify -> Change Parameters -> promijeni vrijednost -> ponovno pokreni
  skriptu. Skripta procita tvoje vrijednosti, obrise svoje stare komponente
  i izgradi nove (ostatak dizajna ne dira).

Nova plocica: dodaj novi profil u PROFILES (kopiraj postojeci, promijeni
"key", "name", "label", "text" i mjere) i pokreni skriptu.
Tekst resetke mijenjas u Change Parameters: parametri c6_text, s3_text, ...

Koordinate (sve u mm):
  X - duz plocice, X=0 je vanjska stijenka na strani USB-a
  Y - poprijeko
  Z - gore, Z=0 je dno kutije
Koordinate na plocici (x, y u profilima) mjere se od ruba PCB-a na kojem su
USB konektori (x) i od jednog duzeg ruba PCB-a (y), gledano odozgo.
"""

import math
import os
import traceback

try:
    import adsk.core
    import adsk.fusion
except ImportError:  # izvan Fusiona (testiranje geometrije)
    adsk = None

GEN_GROUP = "esp32kutija"
GEN_ATTR = "generirano"

# ---------------------------------------------------------------------------
# Zajednicki parametri (vrijede za sve plocice)
# (ime, zadana vrijednost, jedinica, opis)
# Polazne vrijednosti su podesene za Creality Ender 3, mlaznicu 0.4 mm,
# slojeve 0.2 mm i PLA.
# ---------------------------------------------------------------------------
COMMON = [
    ("wall", 2.0, "mm", "Debljina bocnih stijenki (5 linija mlaznice 0.4)"),
    ("top_t", 2.0, "mm", "Debljina poklopca (gornje plohe)"),
    ("floor_t", 1.6, "mm", "Debljina dna"),
    ("clr", 0.25, "mm", "Zracnost izmedju dijelova (Ender 3: 0.2-0.3)"),
    ("pcb_clr", 0.4, "mm", "Zracnost oko PCB-a na kraju s antenom"),
    ("top_gap", 1.0, "mm", "Razmak izmedju najvise komponente i poklopca"),
    ("lip_h", 2.0, "mm", "Koliko rub dna ulazi u poklopac (zastita kod pada)"),
    ("usb_clr", 0.4, "mm", "Zracnost oko USB-C konektora u otvoru"),
    ("plug_w", 12.5, "mm", "Sirina udubljenja za cep USB kabela"),
    ("plug_h", 7.0, "mm", "Visina udubljenja za cep USB kabela"),
    ("usb_recess", 2.0, "mm", "Dubina udubljenja oko USB-a (slika 1)"),
    ("latch_w", 6.0, "mm", "Sirina latcha"),
    ("latch_t", 1.6, "mm", "Debljina savitljive nozice latcha"),
    ("latch_ovh", 0.7, "mm", "Koliko strelica latcha strsi"),
    ("latch_tip", 0.6, "mm", "Visina ravnog dijela vrha strelice"),
    ("latch_angle", 60.0, "deg", "Kut straznje strane strelice: 90=zakljucano, 45=lako se skida"),
    ("latch_lead", 30.0, "deg", "Kut prednje (kose) strane strelice od okomice"),
    ("latch_drop", 7.0, "mm", "Koliko strelica ide ispod razdjelne linije (duzina nozice)"),
    ("latch_pos", 0.3, "", "Polozaj latcheva po duzini (0.3 = na 30% i 70% duzine)"),
    ("tongue_l", 10.0, "mm", "Duzina savitljivog jezicka gumba"),
    ("tongue_w", 5.0, "mm", "Sirina jezicka gumba"),
    ("tongue_t", 1.2, "mm", "Debljina jezicka gumba"),
    ("btn_slot", 0.8, "mm", "Sirina proreza oko jezicka"),
    ("plunger_d", 2.5, "mm", "Promjer stapica koji pritisne tipku"),
    ("btn_gap", 0.3, "mm", "Razmak stapica od tipke"),
    ("led_d", 2.0, "mm", "Promjer rupe iznad LED-ice"),
    ("vent_w", 1.6, "mm", "Sirina ventilacijskog proreza"),
    ("vent_pitch", 3.6, "mm", "Razmak ventilacijskih proreza"),
    ("vent_angle", 45.0, "deg", "Kut ventilacijskih proreza"),
    ("probni_build", 1.0, "", "Izgradi probni latch: 1 = da, 0 = ne"),
    ("vent_text_size", 0.0, "mm", "Visina slova resetke: 0 = automatski (najveca koja stane), inace tocna visina; sto ne stane u polje, odreze se"),
    ("vent_frame_w", 0.8, "mm", "Sirina utora koji obrubljuje polje resetke (0 = bez utora; najmanje 0.8)"),
    ("vent_frame_d", 0.5, "mm", "Dubina utora oko polja resetke"),
    ("vent_frame_r", 2.0, "mm", "Radijus zaobljenja kutova polja resetke i utora"),
    ("vent_rim", 2.0, "mm", "Razmak od unutarnje plohe stijenki i nozica latcha do slova; utor je unutar tog razmaka (najmanje 0.8 punog uz slova)"),
    ("vent_hole_gap", 1.2, "mm", "Razmak od otvora tipki i LED-ice do vanjskog ruba utora (zatim ide utor i vent_rim)"),
    ("vent_text_angle", 0.0, "deg", "Kut teksta resetke prema duzoj strani: 0 = uz duzu stranu, suprotno od kazaljke gledano odozgo"),
    ("pin_ch_w", 1.6, "mm", "Sirina utora za nozice"),
    ("pin_clr", 0.8, "mm", "Razmak vrhova nozica od dna utora"),
    ("hdr_h", 2.5, "mm", "Visina plasticnog dijela headera (ispod PCB-a)"),
    ("pin_len", 6.0, "mm", "Duzina nozica ispod plasticnog dijela"),
]

# ---------------------------------------------------------------------------
# Profili plocica. "PROCJENA" = procijenjeno iz slike/dokumentacije,
# provjeri nakon probnog printa.
# ---------------------------------------------------------------------------
PROFILES = [
    {
        "key": "c6",
        "name": "ESP32-C6",
        "label": "C6",
        "text": "C6",
        "params": [
            ("build", 1.0, "", "Izgradi ovu kutiju: 1 = da, 0 = ne"),
            ("pcb_l", 46.55, "mm", "Duzina PCB-a (slika oglasa)"),
            ("pcb_w", 28.2, "mm", "Sirina PCB-a (slika oglasa)"),
            ("pcb_t", 1.6, "mm", "Debljina PCB-a"),
            ("mod_ovh", 6.6, "mm", "Koliko modul (antena) strsi preko PCB-a"),
            ("mod_l", 25.5, "mm", "Duzina WROOM-1 modula"),
            ("ant_t", 0.7, "mm", "Debljina antenskog dijela modula preko ruba PCB-a (golo PCB)"),
            ("mod_w", 18.0, "mm", "Sirina WROOM-1 modula"),
            ("comp_h", 3.8, "mm", "Visina najvise komponente iznad PCB-a"),
            ("usb_w", 9.0, "mm", "Sirina USB-C konektora"),
            ("usb_h", 3.3, "mm", "Visina USB-C konektora"),
            ("usb_ovh", 0.0, "mm", "koliko USB strsi preko ruba PCB-a"),
            ("usb1_y", 6.0, "mm", "sredina 1. USB-a (y)"),
            ("usb2_y", 22.0, "mm", "sredina 2. USB-a (y)"),
            ("boot_x", 13.5, "mm", "tipka BOOT (x)"),
            ("boot_y", 5.5, "mm", "tipka BOOT (y)"),
            ("rst_x", 13.5, "mm", "tipka RST (x)"),
            ("rst_y", 22.5, "mm", "tipka RST (y)"),
            ("btn_boot_on", 1.0, "", "Printani gumb BOOT: 1 = da, 0 = bez gumba (nema otvora u poklopcu)"),
            ("btn_rst_on", 1.0, "", "Printani gumb RST: 1 = da, 0 = bez gumba (nema otvora u poklopcu)"),
            ("boot_dir", 180.0, "deg", "Smjer jezicka gumba BOOT: 0=prema anteni, 90=+y, 180=prema USB-u, 270=-y"),
            ("rst_dir", 180.0, "deg", "Smjer jezicka gumba RST: 0=prema anteni, 90=+y, 180=prema USB-u, 270=-y"),
            ("btn_h", 1.0, "mm", "Visina tipke iznad PCB-a"),
            ("led_x", 24.0, "mm", "RGB LED (x)"),
            ("led_y", 14.0, "mm", "RGB LED (y)"),
            ("pin_x0", 8.45, "mm", "Pocetak reda nozica (strana USB-a): od krace stranice uz USB do ruba prve nozice"),
            ("pin_count", 15.0, "", "Broj nozica u jednom redu"),
            ("pin_header_width", 2.54, "mm", "Sirina plasticnog dijela headera oko nozice (standardno 2.54)"),
        ],
    },
    {
        "key": "s3",
        "name": "ESP32-S3",
        "label": "S3",
        "text": "S3",
        "params": [
            ("build", 1.0, "", "Izgradi ovu kutiju: 1 = da, 0 = ne"),
            ("pcb_l", 57.2, "mm", "Duzina PCB-a (DevKitC-1 klon s 2x USB-C, izmjereno)"),
            ("pcb_w", 28.2, "mm", "sirina PCB-a"),
            ("pcb_t", 1.6, "mm", "Debljina PCB-a"),
            ("mod_ovh", 6.5, "mm", "Koliko modul (antena) strsi preko PCB-a"),
            ("mod_l", 25.5, "mm", "Duzina WROOM-1 modula"),
            ("ant_t", 0.8, "mm", "Debljina antenskog dijela modula preko ruba PCB-a (golo PCB)"),
            ("mod_w", 18.0, "mm", "Sirina WROOM-1 modula"),
            ("comp_h", 3.5, "mm", "Visina najvise komponente iznad PCB-a"),
            ("usb_w", 9.0, "mm", "Sirina USB-C konektora"),
            ("usb_h", 3.3, "mm", "Visina USB-C konektora"),
            ("usb_ovh", 0.0, "mm", "koliko USB strsi preko ruba PCB-a"),
            ("usb1_y", 7.5, "mm", "sredina 1. USB-a (y)"),
            ("usb2_y", 19.5, "mm", "sredina 2. USB-a (y)"),
            ("boot_x", 28.5, "mm", "tipka BOOT (x)"),
            ("boot_y", 8.5, "mm", "tipka BOOT (y)"),
            ("rst_x", 33.5, "mm", "tipka RST (x)"),
            ("rst_y", 8.5, "mm", "tipka RST (y)"),
            ("btn_boot_on", 0.0, "", "Printani gumb BOOT: 1 = da, 0 = bez gumba (nema otvora u poklopcu)"),
            ("btn_rst_on", 1.0, "", "Printani gumb RST: 1 = da, 0 = bez gumba (nema otvora u poklopcu)"),
            ("boot_dir", 0.0, "deg", "Smjer jezicka gumba BOOT: 0=prema anteni, 90=+y, 180=prema USB-u, 270=-y"),
            ("rst_dir", 180.0, "deg", "Smjer jezicka gumba RST: 0=prema anteni, 90=+y, 180=prema USB-u, 270=-y"),
            ("btn_h", 2.0, "mm", "Visina tipke iznad PCB-a"),
            ("led_x", 18.5, "mm", "RGB LED (x)"),
            ("led_y", 19.0, "mm", "RGB LED (y)"),
            ("pin_x0", 1.0, "mm", "Pocetak reda nozica (strana USB-a): od krace stranice uz USB do ruba prve nozice"),
            ("pin_count", 22.0, "", "Broj nozica u jednom redu"),
            ("pin_header_width", 2.54, "mm", "Sirina plasticnog dijela headera oko nozice (standardno 2.54)"),
        ],
    },
]

GAP_BETWEEN = 15.0  # razmak izmedju kutijica u dizajnu (mm)
COUPON_ANGLES = (45.0, 60.0, 75.0)


# ===========================================================================
# Geometrija (neovisna o Fusionu)
# ===========================================================================

def pin_rows(B):
    """Redovi nozica su uz duze rubove PCB-a: sredina reda je pola sirine headera od ruba."""
    return (B["pin_header_width"] / 2.0, B["pcb_w"] - B["pin_header_width"] / 2.0)


def pin_end(B):
    """Kraj reda nozica: pocetak + broj nozica x sirina headera (= razmak nozica)."""
    return B["pin_x0"] + round(B["pin_count"]) * B["pin_header_width"]


def hook_profile(ovh, lead_deg, ret_deg, tip_h, clr):
    """Presjek strelice latcha.
    u = udaljenost od vanjske plohe nozice prema stijenci, v = visina od dna strelice.
    Vraca (tocke, v_kontakta_sa_stijenkom, ukupna_visina)."""
    lead_h = ovh / math.tan(math.radians(lead_deg))
    if ret_deg >= 89.9:
        ret_h = 0.0
    else:
        ret_h = ovh / math.tan(math.radians(max(ret_deg, 5.0)))
    top = lead_h + tip_h + ret_h
    pts = [(-0.4, 0.0), (0.0, 0.0), (ovh, lead_h), (ovh, lead_h + tip_h),
           (0.0, top), (-0.4, top)]
    if ovh > 0:
        contact = lead_h + tip_h + ret_h * max(ovh - clr, 0.0) / ovh
    else:
        contact = lead_h + tip_h
    return pts, contact, top


def _clip(poly, n, c, keep_ge):
    out = []
    m = len(poly)
    for i in range(m):
        a = poly[i]
        b = poly[(i + 1) % m]
        da = a[0] * n[0] + a[1] * n[1] - c
        db = b[0] * n[0] + b[1] * n[1] - c
        ina = da >= 0 if keep_ge else da <= 0
        inb = db >= 0 if keep_ge else db <= 0
        if ina:
            out.append(a)
        if ina != inb:
            t = da / (da - db)
            out.append((a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])))
    return out


def _area(poly):
    s = 0.0
    for i in range(len(poly)):
        x1, y1 = poly[i]
        x2, y2 = poly[(i + 1) % len(poly)]
        s += x1 * y2 - x2 * y1
    return abs(s) / 2.0


def _dedupe(poly, eps=0.05):
    out = []
    for p in poly:
        if not out or math.hypot(p[0] - out[-1][0], p[1] - out[-1][1]) > eps:
            out.append(p)
    if len(out) > 1 and math.hypot(out[0][0] - out[-1][0], out[0][1] - out[-1][1]) <= eps:
        out.pop()
    return out


def rounded_rect(x0, x1, y0, y1, r, seg=8):
    """Konveksni poligon zaobljenog pravokutnika (suprotno od kazaljke)."""
    r = min(r, (x1 - x0) / 2.0, (y1 - y0) / 2.0)
    if r <= 1e-6:
        return [(x0, y0), (x1, y0), (x1, y1), (x0, y1)]
    pts = []
    for cx, cy, a0 in ((x1 - r, y0 + r, -90.0), (x1 - r, y1 - r, 0.0), (x0 + r, y1 - r, 90.0), (x0 + r, y0 + r, 180.0)):
        for i in range(seg + 1):
            a = math.radians(a0 + 90.0 * i / seg)
            pts.append((cx + r * math.cos(a), cy + r * math.sin(a)))
    return pts


def vent_polygons(fx0, fx1, fy0, fy1, w, pitch, angle_deg, r=0.0):
    """Kosi prorezi (pruge pod kutom) odrezani na (zaobljeno) pravokutno polje."""
    a = math.radians(angle_deg)
    n = (-math.sin(a), math.cos(a))
    rect = rounded_rect(fx0, fx1, fy0, fy1, r)
    proj = [p[0] * n[0] + p[1] * n[1] for p in rect]
    pmin, pmax = min(proj), max(proj)
    span = pmax - pmin
    if span < w or pitch <= w:
        return []
    count = int((span - w) // pitch) + 1
    start = pmin + (span - ((count - 1) * pitch + w)) / 2.0
    polys = []
    for k in range(count):
        c0 = start + k * pitch
        p = _clip(rect, n, c0, True)
        if len(p) < 3:
            continue
        p = _clip(p, n, c0 + w, False)
        p = _dedupe(p)
        if len(p) < 3:
            continue
        if _area(p) < 4.0 * w:  # odbaci sitne komadice u kutovima
            continue
        polys.append(p)
    return polys


class Layout(object):
    """Izracun svih mjera kutije iz parametara."""

    def __init__(self, P, B, Y0):
        self.P, self.B, self.Y0 = P, B, Y0
        p, b = P, B
        self.side_gap = p["latch_t"] + 2 * p["clr"]
        self.cav_W = b["pcb_w"] + 2 * self.side_gap
        self.cav_L = b["usb_ovh"] + b["pcb_l"] + b["mod_ovh"] + p["pcb_clr"]
        self.L = self.cav_L + 2 * p["wall"]
        self.W = self.cav_W + 2 * p["wall"]
        self.pcb_x0 = p["wall"] + b["usb_ovh"]
        self.pcb_y0 = Y0 + p["wall"] + self.side_gap
        self.Z_plat = p["floor_t"] + p["pin_len"] + p["pin_clr"]
        self.Z_pcb = self.Z_plat + p["hdr_h"]
        self.Z_pcbt = self.Z_pcb + b["pcb_t"]
        self.Z_usb = self.Z_pcbt + b["usb_h"] / 2.0
        self.Z_split = self.Z_usb
        self.Z_ceil = self.Z_pcbt + b["comp_h"] + p["top_gap"]
        self.H = self.Z_ceil + p["top_t"]
        self.mod_x1 = self.pcb_x0 + b["pcb_l"] + b["mod_ovh"]
        self.mod_x0 = self.mod_x1 - b["mod_l"]
        self.lip_h = p["lip_h"]
        room = self.Z_ceil - self.Z_split - p["clr"] - 0.4
        self.lip_warn = None
        if self.lip_h > room:
            self.lip_warn = "lip_h smanjen s %.2f na %.2f mm (premalo mjesta)" % (self.lip_h, max(room, 0.4))
            self.lip_h = max(room, 0.4)
        self.Zb = self.Z_split - p["latch_drop"]
        self.latch_warn = None
        min_zb = p["floor_t"] + 0.8
        if self.Zb - 0.3 < min_zb:
            self.latch_warn = "latch_drop smanjen (strelica bi isla kroz dno)"
            self.Zb = min_zb + 0.3
        self.latch_xs = [self.L * p["latch_pos"], self.L * (1.0 - p["latch_pos"])]

    def bx(self, x):
        return self.pcb_x0 + x

    def by(self, y):
        return self.pcb_y0 + y

    def side_y(self, side, u):
        """u = udaljenost od vanjske plohe stijenke prema unutra. side 0 = blizi zid, 1 = dalji."""
        if side == 0:
            return self.Y0 + u
        return self.Y0 + self.W - u

    def buttons(self):
        """Za svaku tipku: dict s centrom, U-prorezom, podrucjem stanjivanja i obuhvatom.
        Jezicak ide od stapica u smjeru <tipka>_dir (0 = prema anteni, 90 = +y, 180 = prema USB-u, 270 = -y)."""
        b, p = self.B, self.P
        out = []
        for nm in ("boot", "rst"):
            cx = self.bx(b[nm + "_x"])
            cy = self.by(b[nm + "_y"])
            a = math.radians(b.get(nm + "_dir", 0.0))
            d = (math.cos(a), math.sin(a))
            n = (-d[1], d[0])
            s0 = -(p["plunger_d"] / 2.0 + 1.0)
            s1 = s0 + p["tongue_l"]
            t0, t1 = -p["tongue_w"] / 2.0, p["tongue_w"] / 2.0
            sl = p["btn_slot"]

            def W(sv, tv):
                return (cx + sv * d[0] + tv * n[0], cy + sv * d[1] + tv * n[1])
            u_shape = [W(s0 - sl, t0 - sl), W(s1, t0 - sl), W(s1, t0), W(s0, t0),
                       W(s0, t1), W(s1, t1), W(s1, t1 + sl), W(s0 - sl, t1 + sl)]
            thin = [W(s0 - sl, t0 - sl), W(s1, t0 - sl), W(s1, t1 + sl), W(s0 - sl, t1 + sl)]
            xs = [q[0] for q in thin]
            ys = [q[1] for q in thin]
            out.append({"name": nm, "cx": cx, "cy": cy, "u": u_shape, "thin": thin,
                        "bbox": (min(xs), max(xs), min(ys), max(ys))})
        return out

    def active_buttons(self):
        """Tipke koje se stvarno grade (po plocici: btn_boot_on / btn_rst_on; referentni model prikazuje sve)."""
        on = {"boot": self.B.get("btn_boot_on", 1.0) >= 0.5, "rst": self.B.get("btn_rst_on", 1.0) >= 0.5}
        return [t for t in self.buttons() if on[t["name"]]]

    def vent_field(self):
        p = self.P
        xs = [t["bbox"][1] for t in self.active_buttons()]
        xs.append(self.bx(self.B["led_x"]) + p["led_d"] / 2.0)
        rim = p.get("vent_rim", 2.0)
        leg = p["wall"] + p["clr"] + p["latch_t"]  # unutarnja ploha nozice latcha mjerena od vanjske plohe
        fx0 = max(xs) + p.get("vent_hole_gap", 1.2) + rim
        fx1 = self.L - p["wall"] - rim
        fy0 = self.Y0 + leg + rim
        fy1 = self.Y0 + self.W - leg - rim
        return fx0, fx1, fy0, fy1


NEW, JOIN, CUT = "new", "join", "cut"


def build_case(be, prof, P, B, Y0, log):
    """be = backend komponente (Fusion ili test). Vraca Layout."""
    g = Layout(P, B, Y0)
    p = P
    w = p["wall"]
    L, W = g.L, g.W
    if g.lip_warn:
        log("%s: %s" % (prof["name"], g.lip_warn))
    if g.latch_warn:
        log("%s: %s" % (prof["name"], g.latch_warn))

    bodies = {}

    def step(name, fn):
        try:
            fn()
        except Exception as e:  # nastavi dalje, zabiljezi gresku
            log("GRESKA %s / %s: %s" % (prof["name"], name, e))
            if adsk is not None:
                log(traceback.format_exc())
        for key, nm in (("dno", "Dno"), ("pok", "Poklopac")):
            b = bodies.get(key)
            if b is not None and not getattr(b, "isValid", True):
                log("DIJAGNOZA %s: tijelo %s postalo nevazece nakon koraka '%s'" % (prof["name"], nm, name))

    # ---------------- Dno ----------------
    def dno_osnova():
        bodies["dno"] = be.box(0, L, Y0, Y0 + W, 0, g.Z_split, NEW, None, "Dno")
    step("dno osnova", dno_osnova)
    if "dno" not in bodies:
        return g
    dno = bodies["dno"]

    step("dno rub (lip)", lambda: be.ring(
        (w / 2 + p["clr"], L - w / 2 - p["clr"], Y0 + w / 2 + p["clr"], Y0 + W - w / 2 - p["clr"]),
        (w, L - w, Y0 + w, Y0 + W - w),
        g.Z_split - 0.3, g.Z_split + g.lip_h, JOIN, [dno]))
    step("dno unutrasnjost", lambda: be.box(w, L - w, Y0 + w, Y0 + W - w, p["floor_t"],
                                            g.Z_split + g.lip_h + 0.5, CUT, [dno]))
    step("dno platforma", lambda: be.box(w, L - w, g.pcb_y0, g.pcb_y0 + B["pcb_w"],
                                         p["floor_t"] - 0.2, g.Z_plat, JOIN, [dno]))

    def utori():
        for yy in pin_rows(B):
            yc = g.by(yy)
            be.box(g.pcb_x0 + max(B["pin_x0"] - 0.3, 0), g.pcb_x0 + min(pin_end(B) + 0.3, B["pcb_l"]),
                   yc - p["pin_ch_w"] / 2, yc + p["pin_ch_w"] / 2,
                   p["floor_t"], g.Z_plat + 0.1, CUT, [dno])
    step("utori za nozice", utori)

    # ---------------- Poklopac ----------------
    def pok_osnova():
        bodies["pok"] = be.box(0, L, Y0, Y0 + W, g.Z_split, g.H, NEW, None, "Poklopac")
    step("poklopac osnova", pok_osnova)
    if "pok" not in bodies:
        return g
    pok = bodies["pok"]
    step("poklopac unutrasnjost", lambda: be.box(w, L - w, Y0 + w, Y0 + W - w,
                                                 g.Z_split - 0.1, g.Z_ceil, CUT, [pok]))
    step("poklopac utor za rub", lambda: be.box(w / 2, L - w / 2, Y0 + w / 2, Y0 + W - w / 2,
                                                g.Z_split - 0.1, g.Z_split + g.lip_h + p["clr"], CUT, [pok]))

    # ---------------- USB otvori (oba dijela) ----------------
    def usb():
        for key in ("usb1_y", "usb2_y"):
            yc = g.by(B[key])
            hw = B["usb_w"] / 2 + p["usb_clr"]
            hh = B["usb_h"] / 2 + p["usb_clr"]
            for body in (dno, pok):
                be.box(-0.5, w + 0.5, yc - hw, yc + hw, g.Z_usb - hh, g.Z_usb + hh, CUT, [body])
                be.box(-0.5, min(p["usb_recess"], w + 0.5), yc - p["plug_w"] / 2, yc + p["plug_w"] / 2,
                       g.Z_usb - p["plug_h"] / 2, g.Z_usb + p["plug_h"] / 2, CUT, [body])
    step("USB otvori", usb)

    # ---------------- Latchevi ----------------
    pts, contact, _top = hook_profile(p["latch_ovh"], p["latch_lead"], p["latch_angle"],
                                      p["latch_tip"], p["clr"])
    lw = p["latch_w"]

    def latchevi():
        for xi in g.latch_xs:
            for side in (0, 1):
                ya = g.side_y(side, w + p["clr"])
                yb = g.side_y(side, w + p["clr"] + p["latch_t"])
                # nozica
                be.box(xi - lw / 2, xi + lw / 2, min(ya, yb), max(ya, yb),
                       g.Zb, g.Z_ceil + 0.3, JOIN, [pok])
                # strelica
                sec = [(g.side_y(side, w + p["clr"] - u), g.Zb + v) for (u, v) in pts]
                be.prism_x(sec, xi - lw / 2, xi + lw / 2, JOIN, [pok])
                # prozorcic u dnu
                yo = g.side_y(side, -0.5)
                yi = g.side_y(side, w + 0.1)
                be.box(xi - lw / 2 - p["clr"], xi + lw / 2 + p["clr"], min(yo, yi), max(yo, yi),
                       g.Zb - 0.3, g.Zb + contact + 0.1, CUT, [dno])
    step("latchevi", latchevi)

    # ---------------- Gumbi ----------------
    def gumbi():
        s = p["btn_slot"]
        thin_top = g.Z_ceil + p["top_t"] - p["tongue_t"]
        for t in g.active_buttons():
            bx0, bx1, by0, by1 = t["bbox"]
            if by0 < Y0 + w + 0.4 or by1 > Y0 + W - w - 0.4 or bx0 < w + 0.4 or bx1 > L - w - 0.4:
                log("%s: jezicak gumba %s izlazi preko stijenke, promijeni %s_dir ili tongue_l"
                    % (prof["name"], t["name"], t["name"]))
            be.prism_z([t["thin"]], g.Z_ceil - 0.1, thin_top, CUT, [pok])
            be.prism_z([t["u"]], g.Z_ceil - 0.1, g.H + 0.1, CUT, [pok])
            z0 = g.Z_pcbt + B["btn_h"] + p["btn_gap"]
            z1 = thin_top + 0.3
            if z1 > z0 + 0.2:
                be.cyl(t["cx"], t["cy"], p["plunger_d"], z0, z1, JOIN, [pok])
        bl = g.active_buttons()
        for i in range(len(bl)):
            for j in range(i + 1, len(bl)):
                a, c = bl[i]["bbox"], bl[j]["bbox"]
                if a[0] < c[1] and c[0] < a[1] and a[2] < c[3] and c[2] < a[3]:
                    log("%s: NE MOZE SE PRINTATI: jezicci gumba %s i %s se preklapaju, promijeni *_dir, razmakni tipke ili iskljuci jednu (btn_boot_on / btn_rst_on)"
                        % (prof["name"], bl[i]["name"].upper(), bl[j]["name"].upper()))
    step("gumbi", gumbi)

    # ---------------- LED ----------------
    step("LED", lambda: be.cyl(g.bx(B["led_x"]), g.by(B["led_y"]), p["led_d"],
                               g.Z_ceil - 0.1, g.H + 0.1, CUT, [pok]))

    # ---------------- Ventilacija u obliku teksta ----------------
    def ventilacija():
        if p.get("vent_rim", 2.0) < 0.8:
            log("%s: NE MOZE SE PRINTATI: vent_rim %.2f mm je manji od 0.8 mm (rub tanji od dvije linije mlaznice)"
                % (prof["name"], p.get("vent_rim", 2.0)))
        fx0, fx1, fy0, fy1 = g.vent_field()
        if fx1 - fx0 < 5 or fy1 - fy0 < 5:
            log("%s: premalo mjesta za ventilaciju, preskacem" % prof["name"])
            return
        fw, fd, fr = p.get("vent_frame_w", 0.0), p.get("vent_frame_d", 0.5), p.get("vent_frame_r", 2.0)
        if 0 < fw < 0.8:
            log("%s: NE MOZE SE PRINTATI: vent_frame_w %.2f mm je manji od 0.8 mm" % (prof["name"], fw))
        rim = p.get("vent_rim", 2.0)
        if fw > 0 and rim - fw < 0.8:
            log("%s: NE MOZE SE PRINTATI: uz slova ostaje samo %.2f mm punog (vent_rim - vent_frame_w), treba najmanje 0.8 mm"
                % (prof["name"], rim - fw))
        if fw > 0 and fd > 0:
            # utor lezi izvan polja za slova, unutar razmaka vent_rim: izrezi vanjski oblik, pa vrati unutarnji
            zt, e = g.H - fd, rim
            be.prism_z([rounded_rect(fx0 - e, fx1 + e, fy0 - e, fy1 + e, fr)], zt, g.H + 0.1, CUT, [pok])
            be.prism_z([rounded_rect(fx0 - e + fw, fx1 + e - fw, fy0 - e + fw, fy1 + e - fw, max(fr - fw, 0.3))],
                       zt - 0.2, g.H, JOIN, [pok])
            fr = 0.3
        polys = vent_polygons(fx0, fx1, fy0, fy1, p["vent_w"], p["vent_pitch"], p["vent_angle"], fr)
        txt = (B.get("text") or "").replace("'", "").strip()
        if not txt:
            # bez teksta: obicna kosa resetka preko cijelog polja
            if polys:
                be.prism_z(polys, g.Z_ceil - 0.1, g.H + 0.1, CUT, [pok])
            return
        poruke = be.text_grille(txt, fx0, fx1, fy0, fy1, p.get("vent_text_size", 0.0), polys,
                                g.Z_ceil - 0.1, g.H + 0.1, pok, p.get("vent_text_angle", 0.0))
        for m in poruke or []:
            log("%s: %s" % (prof["name"], m))
    step("ventilacija", ventilacija)

    # ---------------- Referenca (ne printati) ----------------
    def referenca():
        r = be.sub("Referenca %s (ne printati)" % prof["label"])
        b = B
        r.box(g.pcb_x0, g.pcb_x0 + b["pcb_l"], g.pcb_y0, g.pcb_y0 + b["pcb_w"], g.Z_pcb, g.Z_pcbt, NEW, None, "PCB", ghost=True)
        my = g.by(b["pcb_w"] / 2)
        r.box(g.mod_x0, g.mod_x1, my - b["mod_w"] / 2, my + b["mod_w"] / 2, g.Z_pcbt, g.Z_pcbt + 3.1, NEW, None, "Modul", ghost=True)
        for key in ("usb1_y", "usb2_y"):
            yc = g.by(b[key])
            r.box(g.pcb_x0 - b["usb_ovh"], g.pcb_x0 - b["usb_ovh"] + 7.3, yc - b["usb_w"] / 2, yc + b["usb_w"] / 2,
                  g.Z_pcbt, g.Z_pcbt + b["usb_h"], NEW, None, "USB", ghost=True)
        for yy in pin_rows(b):
            yc = g.by(yy)
            r.box(g.pcb_x0 + b["pin_x0"], g.pcb_x0 + min(pin_end(b), b["pcb_l"]), yc - b["pin_header_width"] / 2, yc + b["pin_header_width"] / 2, g.Z_plat, g.Z_pcb, NEW, None, "Header", ghost=True)
            r.box(g.pcb_x0 + b["pin_x0"], g.pcb_x0 + min(pin_end(b), b["pcb_l"]), yc - 0.32, yc + 0.32, g.Z_plat - p["pin_len"], g.Z_plat, NEW, None, "Nozice", ghost=True)
        for t in g.buttons():
            cx, cy = t["cx"], t["cy"]
            r.box(cx - 1.5, cx + 1.5, cy - 1.5, cy + 1.5, g.Z_pcbt, g.Z_pcbt + b["btn_h"], NEW, None, "Tipka " + t["name"].upper(), ghost=True)
        r.box(g.bx(b["led_x"]) - 0.8, g.bx(b["led_x"]) + 0.8, g.by(b["led_y"]) - 0.8, g.by(b["led_y"]) + 0.8,
              g.Z_pcbt, g.Z_pcbt + 0.6, NEW, None, "LED", ghost=True)
    step("referenca", referenca)
    return g


def build_coupon(be, P, ref_layout, Y0, log):
    """Probni komad: zid s 3 prozorcica + gornja letvica s 3 latcha (45/60/75)."""
    p = P
    w = p["wall"]
    lw = p["latch_w"]
    cell = lw + 8.0
    Lc = cell * len(COUPON_ANGLES)
    arm_len = ref_layout.Z_ceil - ref_layout.Zb
    Hc = arm_len + 3.0
    Zb = Hc - arm_len
    skirt_t = 1.6
    yb0 = Y0 - p["clr"] - skirt_t
    yb1 = Y0 + w + p["clr"] + p["latch_t"] + 2.0

    def step(name, fn):
        try:
            fn()
        except Exception as e:
            log("GRESKA probni latch / %s: %s" % (name, e))
            if adsk is not None:
                log(traceback.format_exc())

    bodies = {}
    step("zid", lambda: bodies.__setitem__("a", be.box(0, Lc, Y0, Y0 + w, 0, Hc, NEW, None, "Probni_zid")))
    step("letvica", lambda: bodies.__setitem__("b", be.box(0, Lc, yb0, yb1, Hc, Hc + p["top_t"], NEW, None, "Probni_vrh")))
    if "a" not in bodies or "b" not in bodies:
        return
    A, Bd = bodies["a"], bodies["b"]
    step("skirt", lambda: be.box(0, Lc, yb0, Y0 - p["clr"], Hc - 4.0, Hc + 0.1, JOIN, [Bd]))
    step("oznaka", lambda: be.box(-0.1, 2.0, Y0 - 0.1, Y0 + w + 0.1, Hc - 2.0, Hc + 0.1, CUT, [A]))

    def latchevi():
        for i, ang in enumerate(COUPON_ANGLES):
            xi = cell * (i + 0.5)
            pts, contact, _t = hook_profile(p["latch_ovh"], p["latch_lead"], ang, p["latch_tip"], p["clr"])
            ya = Y0 + w + p["clr"]
            be.box(xi - lw / 2, xi + lw / 2, ya, ya + p["latch_t"], Zb, Hc + 0.3, JOIN, [Bd])
            sec = [(ya - u, Zb + v) for (u, v) in pts]
            be.prism_x(sec, xi - lw / 2, xi + lw / 2, JOIN, [Bd])
            be.box(xi - lw / 2 - p["clr"], xi + lw / 2 + p["clr"], Y0 - 0.5, Y0 + w + 0.1,
                   Zb - 0.3, Zb + contact + 0.1, CUT, [A])
    step("latchevi", latchevi)

    def brojevi():
        for i, ang in enumerate(COUPON_ANGLES):
            x0 = cell * i + 1.0
            be.text("%d" % ang, x0, x0 + cell - 2.0, yb0 + 0.5, yb1 - 0.5, Hc + p["top_t"], 4.0, 0.6, [Bd])
    step("brojevi", brojevi)


# ===========================================================================
# Fusion backend
# ===========================================================================

class FusionBackend(object):
    def __init__(self, comp):
        self.comp = comp
        self.planes = {}
        self.ext = comp.features.extrudeFeatures

    # --- pomocne ---
    def _base(self, kind):
        return {"xy": self.comp.xYConstructionPlane,
                "yz": self.comp.yZConstructionPlane}[kind]

    def _plane(self, kind, off_mm):
        key = (kind, round(off_mm, 4))
        if key in self.planes:
            return self.planes[key]
        base = self._base(kind)
        if abs(off_mm) < 1e-6:
            pl = base
        else:
            n = base.geometry.normal
            axis = n.z if kind == "xy" else n.x
            inp = self.comp.constructionPlanes.createInput()
            inp.setByOffset(base, adsk.core.ValueInput.createByReal(off_mm / 10.0 / axis))
            pl = self.comp.constructionPlanes.add(inp)
            try:
                pl.isLightBulbOn = False
            except Exception:
                pass
        self.planes[key] = pl
        return pl

    def _sketch(self, kind, off_mm):
        return self.comp.sketches.add(self._plane(kind, off_mm))

    @staticmethod
    def _pt(sk, x, y, z):
        return sk.modelToSketchSpace(adsk.core.Point3D.create(x / 10.0, y / 10.0, z / 10.0))

    @staticmethod
    def _dir(sk, axis):
        n = sk.xDirection.crossProduct(sk.yDirection)
        d = n.x * axis[0] + n.y * axis[1] + n.z * axis[2]
        if d > 0:
            return adsk.fusion.ExtentDirections.PositiveExtentDirection
        return adsk.fusion.ExtentDirections.NegativeExtentDirection

    @staticmethod
    def _op(op):
        F = adsk.fusion.FeatureOperations
        return {NEW: F.NewBodyFeatureOperation, JOIN: F.JoinFeatureOperation,
                CUT: F.CutFeatureOperation}[op]

    def _resolve(self, bodies):
        """Vrati vazeca tijela: ako je referenca postala nevazeca, nadji tijelo po imenu."""
        out = []
        for b in bodies:
            ok = False
            try:
                ok = b.isValid
            except Exception:
                ok = False
            if ok:
                out.append(b)
                continue
            nm = getattr(self, "_names", {}).get(id(b))
            found = False
            if nm:
                for i in range(self.comp.bRepBodies.count):
                    bb = self.comp.bRepBodies.item(i)
                    if bb.name == nm or bb.name.startswith(nm + " "):
                        out.append(bb)
                        found = True
            if not found:
                raise RuntimeError("tijelo %s vise ne postoji" % (nm or "?"))
        return out

    def _extrude(self, profs, dist_mm, op, bodies, direction, name=None, ghost=False):
        inp = self.ext.createInput(profs, self._op(op))
        extent = adsk.fusion.DistanceExtentDefinition.create(
            adsk.core.ValueInput.createByReal(dist_mm / 10.0))
        inp.setOneSideExtent(extent, direction)
        if bodies and op != NEW:
            inp.participantBodies = self._resolve(list(bodies))
        feat = self.ext.add(inp)
        if op == NEW:
            body = feat.bodies.item(0)
            if name:
                body.name = name
                if not hasattr(self, "_names"):
                    self._names = {}
                self._names[id(body)] = name
            if ghost:
                try:
                    body.opacity = 0.4
                except Exception:
                    pass
            return body
        return feat

    @staticmethod
    def _hide(sk):
        try:
            sk.isVisible = False
        except Exception:
            pass

    def _polyline(self, sk, pts3):
        lines = sk.sketchCurves.sketchLines
        sp = [self._pt(sk, *q) for q in pts3]
        first = None
        prev = None
        nlen = len(sp)
        for i in range(nlen):
            a = prev.endSketchPoint if prev is not None else sp[0]
            b = first.startSketchPoint if i == nlen - 1 else sp[i + 1]
            ln = lines.addByTwoPoints(a, b)
            if first is None:
                first = ln
            prev = ln

    # --- javno sucelje ---
    def sub(self, name):
        occ = self.comp.occurrences.addNewComponent(adsk.core.Matrix3D.create())
        occ.component.name = name
        return FusionBackend(occ.component)

    def box(self, x0, x1, y0, y1, z0, z1, op, bodies=None, name=None, ghost=False):
        x0, x1 = sorted((x0, x1))
        y0, y1 = sorted((y0, y1))
        z0, z1 = sorted((z0, z1))
        sk = self._sketch("xy", z0)
        sk.sketchCurves.sketchLines.addTwoPointRectangle(self._pt(sk, x0, y0, z0), self._pt(sk, x1, y1, z0))
        res = self._extrude(sk.profiles.item(0), z1 - z0, op, bodies, self._dir(sk, (0, 0, 1)), name, ghost)
        self._hide(sk)
        return res

    def ring(self, outer, inner, z0, z1, op, bodies):
        sk = self._sketch("xy", z0)
        lines = sk.sketchCurves.sketchLines
        for (x0, x1, y0, y1) in (outer, inner):
            lines.addTwoPointRectangle(self._pt(sk, x0, y0, z0), self._pt(sk, x1, y1, z0))
        prof = None
        for i in range(sk.profiles.count):
            pr = sk.profiles.item(i)
            if pr.profileLoops.count == 2:
                prof = pr
        if prof is None:
            raise RuntimeError("nije pronadjen profil prstena")
        res = self._extrude(prof, z1 - z0, op, bodies, self._dir(sk, (0, 0, 1)))
        self._hide(sk)
        return res

    def cyl(self, cx, cy, d, z0, z1, op, bodies=None):
        z0, z1 = sorted((z0, z1))
        sk = self._sketch("xy", z0)
        sk.sketchCurves.sketchCircles.addByCenterRadius(self._pt(sk, cx, cy, z0), d / 20.0)
        res = self._extrude(sk.profiles.item(0), z1 - z0, op, bodies, self._dir(sk, (0, 0, 1)))
        self._hide(sk)
        return res

    def prism_z(self, polys, z0, z1, op, bodies=None):
        sk = self._sketch("xy", z0)
        for poly in polys:
            self._polyline(sk, [(x, y, z0) for (x, y) in poly])
        coll = adsk.core.ObjectCollection.create()
        for i in range(sk.profiles.count):
            coll.add(sk.profiles.item(i))
        res = self._extrude(coll, z1 - z0, op, bodies, self._dir(sk, (0, 0, 1)))
        self._hide(sk)
        return res

    def prism_x(self, sec_yz, x0, x1, op, bodies=None):
        sk = self._sketch("yz", x0)
        self._polyline(sk, [(x0, y, z) for (y, z) in sec_yz])
        res = self._extrude(sk.profiles.item(0), x1 - x0, op, bodies, self._dir(sk, (1, 0, 0)))
        self._hide(sk)
        return res

    def _sketch_text(self, sk, txt, x0, x1, y0, y1, z, height):
        texts = sk.sketchTexts
        h_cm = height / 10.0
        ti = None
        try:
            ti = texts.createInput3("'%s'" % txt.replace("'", ""),
                                    adsk.core.ValueInput.createByReal(h_cm))
        except Exception:
            ti = None
        if ti is None:
            ti = texts.createInput2(txt, h_cm)
        ti.setAsMultiLine(self._pt(sk, x0, y0, z), self._pt(sk, x1, y1, z),
                          adsk.core.HorizontalAlignments.CenterHorizontalAlignment,
                          adsk.core.VerticalAlignments.MiddleVerticalAlignment, 0)
        try:
            ti.fontName = "Arial"
            ti.textStyle = adsk.fusion.TextStyles.TextStyleBold
        except Exception:
            pass
        return texts.add(ti)

    def text(self, txt, x0, x1, y0, y1, z_top, height, depth, bodies):
        sk = self._sketch("xy", z_top)
        st = self._sketch_text(sk, txt, x0, x1, y0, y1, z_top, height)
        up = self._dir(sk, (0, 0, 1))
        down = (adsk.fusion.ExtentDirections.NegativeExtentDirection
                if up == adsk.fusion.ExtentDirections.PositiveExtentDirection
                else adsk.fusion.ExtentDirections.PositiveExtentDirection)
        res = self._extrude(st, depth, CUT, bodies, down)
        self._hide(sk)
        return res

    def _make_letters(self, txt, x0, x1, y0, y1, z0, z1, height):
        """Slova kao privremena tijela (naziv tmp_resetka)."""
        F = adsk.fusion.FeatureOperations
        sk = self._sketch("xy", z0)
        st = self._sketch_text(sk, txt, x0, x1, y0, y1, z0, height)
        inp = self.ext.createInput(st, F.NewBodyFeatureOperation)
        inp.setOneSideExtent(adsk.fusion.DistanceExtentDefinition.create(
            adsk.core.ValueInput.createByReal((z1 - z0) / 10.0)), self._dir(sk, (0, 0, 1)))
        tfeat = self.ext.add(inp)
        letters = [tfeat.bodies.item(i) for i in range(tfeat.bodies.count)]
        for b in letters:
            b.name = "tmp_resetka"
        self._hide(sk)
        return letters

    def _letters_by_name(self):
        out = []
        for i in range(self.comp.bRepBodies.count):
            bb = self.comp.bRepBodies.item(i)
            if bb.name == "tmp_resetka":
                out.append(bb)
        return out

    @staticmethod
    def _bbox_mm(bodies):
        x0 = y0 = 1e9
        x1 = y1 = -1e9
        for b in bodies:
            bb = b.boundingBox
            x0 = min(x0, bb.minPoint.x * 10.0)
            y0 = min(y0, bb.minPoint.y * 10.0)
            x1 = max(x1, bb.maxPoint.x * 10.0)
            y1 = max(y1, bb.maxPoint.y * 10.0)
        return x0, x1, y0, y1

    def _move_bodies(self, bodies, transform):
        coll = adsk.core.ObjectCollection.create()
        for b in bodies:
            coll.add(b)
        mf = self.comp.features.moveFeatures
        mi = mf.createInput2(coll)
        mi.defineAsFreeMove(transform)
        mf.add(mi)

    def text_grille(self, txt, x0, x1, y0, y1, size, stripe_polys, z0, z1, target, angle=0.0):
        """Rupe = (slova) presjek (kosi prorezi); izreze ih iz tijela target.
        size = visina slova (okvir slova, mm): 0 = najveca koja stane u polje, inace tocno toliko.
        angle = kut teksta prema duzoj strani (stupnjevi, suprotno od kazaljke odozgo).
        Vraca popis poruka (tekst veci od polja se samo odrezuje)."""
        F = adsk.fusion.FeatureOperations
        msgs = []
        before = set()
        for i in range(self.comp.bRepBodies.count):
            before.add(self.comp.bRepBodies.item(i).entityToken)
        cx, cy = (x0 + x1) / 2.0, (y0 + y1) / 2.0
        a = math.radians(angle)
        ca, sa = abs(math.cos(a)), abs(math.sin(a))
        # 1) mjerna slova (visina fonta 10 mm) -> najveca visina slova koja stane u polje
        h0 = 10.0
        letters = self._make_letters(txt, x0, x1, y0, y1, z0, z1, h0)
        bx0, bx1, by0, by1 = self._bbox_mm(letters)
        w, h = bx1 - bx0, by1 - by0
        u = (w * ca + h * sa) / 2.0   # pola sirine zarotiranog okvira
        v = (w * sa + h * ca) / 2.0   # pola visine zarotiranog okvira
        if u <= 0 or v <= 0 or h <= 0:
            raise RuntimeError("tekst nema oblika (provjeri font i tekst)")
        hmax = h * min((x1 - x0) / 2.0 / u, (y1 - y0) / 2.0 / v)  # najveca visina slova (okvir slova)
        hg = hmax if size <= 0 else size
        if size > 0 and size > hmax + 1e-6:
            msgs.append("tekst resetke visine %.1f mm je veci od polja (stane %.1f mm): visak je odrezan"
                        % (size, hmax))
        # 2) slova prave visine (visina fonta = h0 * trazena visina okvira / izmjerena visina okvira)
        for b in letters:
            b.deleteMe()
        letters = self._make_letters(txt, x0, x1, y0, y1, z0, z1, h0 * hg / h)
        # 3) centriraj u polje i zarotiraj oko sredista polja
        bx0, bx1, by0, by1 = self._bbox_mm(letters)
        dx, dy = cx - (bx0 + bx1) / 2.0, cy - (by0 + by1) / 2.0
        if abs(dx) > 0.01 or abs(dy) > 0.01:
            m = adsk.core.Matrix3D.create()
            m.translation = adsk.core.Vector3D.create(dx / 10.0, dy / 10.0, 0)
            self._move_bodies(letters, m)
            letters = self._letters_by_name()
        if abs(angle) > 1e-6:
            m = adsk.core.Matrix3D.create()
            m.setToRotation(a, adsk.core.Vector3D.create(0, 0, 1),
                            adsk.core.Point3D.create(cx / 10.0, cy / 10.0, z0 / 10.0))
            self._move_bodies(letters, m)
            letters = self._letters_by_name()
        # 2) zadrzi samo dio slova unutar kosih proreza
        sk2 = self._sketch("xy", z0)
        for poly in stripe_polys:
            self._polyline(sk2, [(x, y, z0) for (x, y) in poly])
        coll = adsk.core.ObjectCollection.create()
        for i in range(sk2.profiles.count):
            coll.add(sk2.profiles.item(i))
        inp2 = self.ext.createInput(coll, F.IntersectFeatureOperation)
        inp2.setOneSideExtent(adsk.fusion.DistanceExtentDefinition.create(
            adsk.core.ValueInput.createByReal((z1 - z0) / 10.0)), self._dir(sk2, (0, 0, 1)))
        inp2.participantBodies = letters
        self.ext.add(inp2)
        self._hide(sk2)
        # 3) izrezi iz poklopca
        tools = adsk.core.ObjectCollection.create()
        for i in range(self.comp.bRepBodies.count):
            b = self.comp.bRepBodies.item(i)
            if b.entityToken not in before:
                tools.add(b)
        if tools.count == 0:
            raise RuntimeError("tekst i prorezi se ne preklapaju")
        target = self._resolve([target])[0]
        ci = self.comp.features.combineFeatures.createInput(target, tools)
        ci.operation = F.CutFeatureOperation
        ci.isKeepToolBodies = False
        self.comp.features.combineFeatures.add(ci)
        return msgs


# ===========================================================================
# Parametri u Fusionu
# ===========================================================================

def _value_input(v, unit):
    if unit:
        return adsk.core.ValueInput.createByString("%s %s" % (repr(float(v)), unit))
    return adsk.core.ValueInput.createByReal(float(v))


def _read_value(par, unit):
    v = par.value
    if unit == "mm":
        return v * 10.0
    if unit == "deg":
        return math.degrees(v)
    return v


def _text_param(ups, name, default, comment, log):
    """Tekstualni User Parameter (Fusion od studenog 2025). Vraca tekst."""
    par = ups.itemByName(name)
    if par is None:
        expr = "'%s'" % default.replace("'", "")
        for unit in ("Text", "text", ""):
            try:
                par = ups.add(name, adsk.core.ValueInput.createByString(expr), unit, comment)
                if par is not None:
                    break
            except Exception:
                par = None
        if par is None:
            log("Tekstualni parametar %s nije moguce napraviti (starija verzija Fusiona?), "
                "koristim tekst iz skripte: %s" % (name, default))
            return default
    try:
        v = par.textValue
        if v:
            return v
    except Exception:
        pass
    e = (par.expression or "").strip()
    if len(e) >= 2 and e[0] == e[-1] and e[0] in "'\"":
        return e[1:-1]
    return e or default


def ensure_params(design, log):
    ups = design.userParameters
    created = 0

    def get(name, val, unit, comment):
        nonlocal created
        par = ups.itemByName(name)
        if par is None:
            par = ups.add(name, _value_input(val, unit), unit, comment)
            created += 1
        return _read_value(par, unit)

    P = {}
    for (name, val, unit, comment) in COMMON:
        P[name] = get(name, val, unit, comment)
    boards = {}
    for prof in PROFILES:
        B = {}
        for (name, val, unit, comment) in prof["params"]:
            B[name] = get("%s_%s" % (prof["key"], name), val, unit, "[%s] %s" % (prof["name"], comment))
        B["text"] = _text_param(ups, "%s_text" % prof["key"], prof.get("text", prof["label"]),
                                "[%s] Tekst ventilacijske resetke (npr. C6)" % prof["name"], log)
        boards[prof["key"]] = B
    if created:
        log("Napravljeno novih parametara: %d" % created)
    return P, boards


def delete_old(root, keys, log):
    """Obrise generirane komponente ciji je kljuc u keys (i stare iz prve verzije)."""
    n = 0
    for i in range(root.occurrences.count - 1, -1, -1):
        occ = root.occurrences.item(i)
        try:
            attr = occ.component.attributes.itemByName(GEN_GROUP, GEN_ATTR)
        except Exception:
            attr = None
        if attr is not None and (attr.value in keys or attr.value == "1"):
            occ.deleteMe()
            n += 1
    if n:
        log("Obrisano starih komponenti: %d" % n)


def new_component(root, name, key):
    occ = root.occurrences.addNewComponent(adsk.core.Matrix3D.create())
    comp = occ.component
    comp.name = name
    comp.attributes.add(GEN_GROUP, GEN_ATTR, key)
    return comp


def run(context):
    ui = None
    lines = []

    def log(msg):
        lines.append(msg)

    try:
        app = adsk.core.Application.get()
        ui = app.userInterface
        design = adsk.fusion.Design.cast(app.activeProduct)
        if design is None:
            app.documents.add(adsk.core.DocumentTypes.FusionDesignDocumentType)
            design = adsk.fusion.Design.cast(app.activeProduct)
        if design.designType != adsk.fusion.DesignTypes.ParametricDesignType:
            design.designType = adsk.fusion.DesignTypes.ParametricDesignType

        root = design.rootComponent
        P, boards = ensure_params(design, log)
        keys = [pr["key"] for pr in PROFILES if boards[pr["key"]].get("build", 1) >= 0.5]
        if P.get("probni_build", 1) >= 0.5:
            keys.append("probni")
        if not keys:
            ui.messageBox("Svi *_build parametri su 0, nemam sto izgraditi.", "ESP32 kutijica")
            return
        delete_old(root, keys, log)

        Y0 = 0.0
        layouts = []
        summary = []
        for prof in PROFILES:
            B = boards[prof["key"]]
            if prof["key"] in keys:
                comp = new_component(root, prof["name"], prof["key"])
                g = build_case(FusionBackend(comp), prof, P, B, Y0, log)
                summary.append("%s: %.1f x %.1f x %.1f mm" % (prof["name"], g.L, g.W, g.H))
            else:
                g = Layout(P, B, Y0)  # samo za polozaj ostalih komponenti
                summary.append("%s: preskoceno (%s_build = 0)" % (prof["name"], prof["key"]))
            layouts.append(g)
            Y0 += g.W + GAP_BETWEEN

        if "probni" in keys:
            comp = new_component(root, "Probni latch", "probni")
            build_coupon(FusionBackend(comp), P, layouts[0], Y0, log)

        try:
            app.activeViewport.fit()
        except Exception:
            pass

        errors = [l for l in lines if l.startswith("GRESKA")]
        try:
            log_path = os.path.join(os.path.dirname(os.path.realpath(__file__)), "ESP32Kutija_log.txt")
            with open(log_path, "w", encoding="utf-8") as f:
                f.write("\n".join(summary + [""] + lines))
        except Exception:
            log_path = None

        msg = "Gotovo.\n\n" + "\n".join(summary)
        if errors:
            msg += "\n\nGreske: %d (prve dvije ispod)\n%s" % (len(errors), "\n".join(errors[:2]))
        blok = [l for l in lines if "NE MOZE SE PRINTATI" in l]
        if blok:
            msg += "\n\nPAZNJA, kutija se ne moze printati:\n" + "\n".join(blok[:3])
        notes = [l for l in lines if not l.startswith("GRESKA") and "NE MOZE SE PRINTATI" not in l and not l.startswith("Traceback") and not l.startswith("  ")]
        if notes:
            msg += "\n\nNapomene:\n" + "\n".join(notes[:6])
        if log_path:
            msg += "\n\nCijeli zapis: " + log_path
        ui.messageBox(msg, "ESP32 kutijica")
    except Exception:
        if ui:
            ui.messageBox("Skripta nije uspjela:\n" + traceback.format_exc())
