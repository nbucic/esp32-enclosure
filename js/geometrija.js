// Geometrija kutije, neovisna o biblioteci za 3D. Port iz fusion/ESP32Kutija/ESP32Kutija.py.
// Sve preko "backenda" (be): box, ring, cyl, prismZ, prismX, text, textGrille, sub.
// Mjere u mm. X duž pločice (X=0 vanjska stijenka na strani USB-a), Y poprijeko, Z gore (Z=0 dno kutije).

export const NEW = "new";
export const JOIN = "join";
export const CUT = "cut";

const rad = (d) => (d * Math.PI) / 180;

/** Redovi nožica su uz duže rubove PCB-a: sredina reda je pola širine headera od ruba. Vraća y oba reda. */
export function pinRows(B) {
  return [B.pin_header_width / 2, B.pcb_w - B.pin_header_width / 2];
}

/** Sredina i-te igle (i od 0) uzduž pločice, od ruba uz USB. */
export function pinCentre(B, i) {
  return B.pin_x0 + B.pin_header_width / 2 + i * B.pin_header_width;
}

/** Automatska širina utora (pin_ch_w = 0): uz plat_full = 1 utor drži plastiku headera, uz 0 samo nožice. */
export const CH_W_PUNA = 3.2, CH_W_NOZICE = 1.6;

/** Tolerancija (mm) za provjeru da red nožica stane na PCB (pinEnd ≤ pcb_l). */
export const PIN_TOL = 0.05;

/** Kraj reda nožica (x od ruba uz USB): početak + broj nožica × širina headera (= razmak nožica). */
export function pinEnd(B) {
  return B.pin_x0 + Math.round(B.pin_count) * B.pin_header_width;
}

/** Presjek strelice latcha. Vraća {pts, contact, top}. */
export function hookProfile(ovh, leadDeg, retDeg, tipH, clr) {
  const leadH = ovh / Math.tan(rad(leadDeg));
  const retH = retDeg >= 89.9 ? 0.0 : ovh / Math.tan(rad(Math.max(retDeg, 5.0)));
  const top = leadH + tipH + retH;
  const pts = [[-0.4, 0.0], [0.0, 0.0], [ovh, leadH], [ovh, leadH + tipH], [0.0, top], [-0.4, top]];
  const contact = ovh > 0
    ? leadH + tipH + (retH * Math.max(ovh - clr, 0.0)) / ovh
    : leadH + tipH;
  return { pts, contact, top };
}

function clip(poly, n, c, keepGe) {
  const out = [];
  const m = poly.length;
  for (let i = 0; i < m; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % m];
    const da = a[0] * n[0] + a[1] * n[1] - c;
    const db = b[0] * n[0] + b[1] * n[1] - c;
    const ina = keepGe ? da >= 0 : da <= 0;
    const inb = keepGe ? db >= 0 : db <= 0;
    if (ina) out.push(a);
    if (ina !== inb) {
      const t = da / (da - db);
      out.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]);
    }
  }
  return out;
}

function area(poly) {
  let s = 0.0;
  for (let i = 0; i < poly.length; i++) {
    const [x1, y1] = poly[i];
    const [x2, y2] = poly[(i + 1) % poly.length];
    s += x1 * y2 - x2 * y1;
  }
  return Math.abs(s) / 2.0;
}

function dedupe(poly, eps = 0.05) {
  const out = [];
  for (const p of poly) {
    const last = out[out.length - 1];
    if (!last || Math.hypot(p[0] - last[0], p[1] - last[1]) > eps) out.push(p);
  }
  if (out.length > 1) {
    const f = out[0];
    const l = out[out.length - 1];
    if (Math.hypot(f[0] - l[0], f[1] - l[1]) <= eps) out.pop();
  }
  return out;
}

/** Konveksni poligon zaobljenog pravokutnika (suprotno od kazaljke). */
export function roundedRect(x0, x1, y0, y1, r, seg = 8) {
  r = Math.min(r, (x1 - x0) / 2, (y1 - y0) / 2);
  if (r <= 1e-6) return [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
  const pts = [];
  for (const [cx, cy, a0] of [[x1 - r, y0 + r, -90], [x1 - r, y1 - r, 0], [x0 + r, y1 - r, 90], [x0 + r, y0 + r, 180]]) {
    for (let i = 0; i <= seg; i++) {
      const a = rad(a0 + (90 * i) / seg);
      pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
    }
  }
  return pts;
}

/** Kosi prorezi (pruge pod kutom) odrezani na (zaobljeno) pravokutno polje. */
export function ventPolygons(fx0, fx1, fy0, fy1, w, pitch, angleDeg, r = 0) {
  const a = rad(angleDeg);
  const n = [-Math.sin(a), Math.cos(a)];
  const rect = roundedRect(fx0, fx1, fy0, fy1, r);
  const proj = rect.map((p) => p[0] * n[0] + p[1] * n[1]);
  const pmin = Math.min(...proj);
  const pmax = Math.max(...proj);
  const span = pmax - pmin;
  if (span < w || pitch <= w) return [];
  const count = Math.floor((span - w) / pitch) + 1;
  const start = pmin + (span - ((count - 1) * pitch + w)) / 2.0;
  const polys = [];
  for (let k = 0; k < count; k++) {
    const c0 = start + k * pitch;
    let p = clip(rect, n, c0, true);
    if (p.length < 3) continue;
    p = clip(p, n, c0 + w, false);
    p = dedupe(p);
    if (p.length < 3) continue;
    if (area(p) < 4.0 * w) continue; // odbaci sitne komadiće u kutovima
    polys.push(p);
  }
  return polys;
}

/** Izračun svih mjera kutije iz parametara. P = zajednički, B = parametri pločice, Y0 = pomak po Y. */
export class Layout {
  constructor(P, B, Y0) {
    this.P = P; this.B = B; this.Y0 = Y0;
    const p = P, b = B;
    this.sideGap = p.latch_t + 2 * p.clr;
    this.cavW = b.pcb_w + 2 * this.sideGap;
    this.antOut = (p.ant_out ?? 0) >= 0.5; // antena vani: kutija završava na rubu PCB-a
    this.cavL = b.usb_ovh + b.pcb_l + (this.antOut ? 0 : b.mod_ovh) + p.pcb_clr;
    this.L = this.cavL + 2 * p.wall;
    this.W = this.cavW + 2 * p.wall;
    this.pcbX0 = p.wall + b.usb_ovh;
    this.pcbY0 = Y0 + p.wall + this.sideGap;
    this.Zplat = p.floor_t + p.pin_len + p.pin_clr;
    this.Zpcb = this.Zplat + p.hdr_h;
    this.punaPlatforma = (p.plat_full ?? 1) >= 0.5; // pločica leži cijelom donjom stranom na platformi
    this.Zsup = this.punaPlatforma ? this.Zpcb : this.Zplat; // vrh platforme
    // širina utora (header + nožice ili samo nožice); pin_ch_w 0 = automatski prema plat_full
    this.chWAuto = !(p.pin_ch_w > 0);
    this.chW = this.chWAuto ? (this.punaPlatforma ? CH_W_PUNA : CH_W_NOZICE) : p.pin_ch_w;
    this.Zpcbt = this.Zpcb + b.pcb_t;
    this.Zusb = this.Zpcbt + b.usb_h / 2.0;
    this.Zsplit = this.Zusb;
    this.Zceil = this.Zpcbt + b.comp_h + p.top_gap;
    this.H = this.Zceil + p.top_t;
    this.modX1 = this.pcbX0 + b.pcb_l + b.mod_ovh;
    this.modX0 = this.modX1 - b.mod_l;
    this.lipH = p.lip_h;
    const room = this.Zceil - this.Zsplit - p.clr - 0.4;
    this.lipWarn = null;
    if (this.lipH > room) {
      this.lipWarn = `lip_h smanjen s ${this.lipH.toFixed(2)} na ${Math.max(room, 0.4).toFixed(2)} mm (premalo mjesta)`;
      this.lipH = Math.max(room, 0.4);
    }
    this.Zb = this.Zsplit - p.latch_drop;
    this.latchWarn = null;
    const minZb = p.floor_t + 0.8;
    if (this.Zb - 0.3 < minZb) {
      this.latchWarn = "latch_drop smanjen (strelica bi išla kroz dno)";
      this.Zb = minZb + 0.3;
    }
    if (this.antOut) {
      const e = Math.max(p.latch_end ?? 17, p.wall + p.latch_w / 2 + 1.0);
      this.latchXs = [e, this.L - e];
    } else {
      this.latchXs = [this.L * p.latch_pos, this.L * (1.0 - p.latch_pos)];
    }
  }

  bx(x) { return this.pcbX0 + x; }
  by(y) { return this.pcbY0 + y; }

  /** u = udaljenost od vanjske plohe stijenke prema unutra. side 0 = bliži zid, 1 = dalji. */
  sideY(side, u) {
    return side === 0 ? this.Y0 + u : this.Y0 + this.W - u;
  }

  /** Za svaku tipku: centar, U-prorez, područje stanjivanja i obuhvat. */
  buttons() {
    const b = this.B, p = this.P;
    const out = [];
    for (const nm of ["boot", "rst"]) {
      const cx = this.bx(b[nm + "_x"]);
      const cy = this.by(b[nm + "_y"]);
      const a = rad(b[nm + "_dir"] ?? 0.0);
      const d = [Math.cos(a), Math.sin(a)];
      const n = [-d[1], d[0]];
      const s0 = -(p.plunger_d / 2.0 + 1.0);
      const s1 = s0 + p.tongue_l;
      const t0 = -p.tongue_w / 2.0, t1 = p.tongue_w / 2.0;
      const sl = p.btn_slot;
      const W = (sv, tv) => [cx + sv * d[0] + tv * n[0], cy + sv * d[1] + tv * n[1]];
      const u = [W(s0 - sl, t0 - sl), W(s1, t0 - sl), W(s1, t0), W(s0, t0),
                 W(s0, t1), W(s1, t1), W(s1, t1 + sl), W(s0 - sl, t1 + sl)];
      const thin = [W(s0 - sl, t0 - sl), W(s1, t0 - sl), W(s1, t1 + sl), W(s0 - sl, t1 + sl)];
      const xs = thin.map((q) => q[0]);
      const ys = thin.map((q) => q[1]);
      const rect = (a, b) => [Math.min(a[0], b[0]), Math.max(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[1], b[1])];
      const sOsX = Math.abs(d[0]) > 0.5; // je li os jezička (s) paralelna s X (dir je višekratnik od 90°)
      out.push({ name: nm, cx, cy, u, thin, sOsX,
                 tongue: rect(W(s0, t0), W(s1, t1)), // nominalni jezičak (bez proreza)
                 slots: [rect(W(s0 - sl, t0 - sl), W(s1, t0)), rect(W(s0 - sl, t1), W(s1, t1 + sl)), rect(W(s0 - sl, t0), W(s0, t1))],
                 bbox: [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)] });
    }
    return out;
  }

  /** Tipke koje se stvarno grade (isključene = nema ih u poklopcu; referentni model ih svejedno prikazuje). */
  activeButtons() {
    const on = { boot: (this.B.btn_boot_on ?? 1) >= 0.5, rst: (this.B.btn_rst_on ?? 1) >= 0.5 }; // po pločici (profil)
    return this.buttons().filter((t) => on[t.name]);
  }
  get ledOn() { return (this.P.led_on ?? 1) >= 0.5; }

  ventField() {
    const p = this.P;
    const xs = this.activeButtons().map((t) => t.bbox[1]);
    if (this.ledOn) xs.push(this.bx(this.B.led_x) + p.led_d / 2.0);
    const rim = p.vent_rim ?? 2.0;
    const leg = p.wall + p.clr + p.latch_t; // unutarnja ploha nožice latcha, mjereno od vanjske plohe
    const fx0 = (xs.length ? Math.max(...xs) + (p.vent_hole_gap ?? 1.2) : p.wall) + rim; // bez gumba i LED-ice polje počinje uz prednju stijenku
    const fx1 = this.L - p.wall - rim;
    const fy0 = this.Y0 + leg + rim;
    const fy1 = this.Y0 + this.W - leg - rim;
    return [fx0, fx1, fy0, fy1];
  }
}

/** be = backend komponente. Vraća Layout. log(poruka) bilježi upozorenja i greške. */
export function buildCase(be, prof, P, B, Y0, log) {
  const g = new Layout(P, B, Y0);
  const p = P;
  const w = p.wall;
  const { L, W } = g;
  if (g.lipWarn) log(`${prof.name}: ${g.lipWarn}`);
  if (g.latchWarn) log(`${prof.name}: ${g.latchWarn}`);

  const bodies = {};
  const step = (name, fn) => {
    try {
      fn();
    } catch (e) {
      log(`GRESKA ${prof.name} / ${name}: ${e.message}`);
    }
  };

  // ---------------- Dno ----------------
  step("dno osnova", () => { bodies.dno = be.box(0, L, Y0, Y0 + W, 0, g.Zsplit, NEW, null, "Dno"); });
  if (!bodies.dno) return g;
  const dno = bodies.dno;

  step("dno rub (lip)", () => be.ring(
    [w / 2 + p.clr, L - w / 2 - p.clr, Y0 + w / 2 + p.clr, Y0 + W - w / 2 - p.clr],
    [w, L - w, Y0 + w, Y0 + W - w],
    g.Zsplit - 0.3, g.Zsplit + g.lipH, JOIN, [dno]));
  step("dno unutrasnjost", () => be.box(w, L - w, Y0 + w, Y0 + W - w, p.floor_t,
    g.Zsplit + g.lipH + 0.5, CUT, [dno]));
  step("dno platforma", () => be.box(w, L - w, g.pcbY0, g.pcbY0 + B.pcb_w,
    p.floor_t - 0.2, g.Zsup, JOIN, [dno]));
  step("utori za nozice", () => {
    if (g.punaPlatforma && g.chW < B.pin_header_width + 0.3) log(`${prof.name}: utor pin_ch_w ${g.chW.toFixed(2)} mm je preuzak za plastiku headera (${B.pin_header_width} mm) uz zračnost (plat_full = 1)`);
    const kraj = pinEnd(B);
    if (kraj > B.pcb_l + PIN_TOL) {
      const n2 = (x) => Number(x.toFixed(2));
      log(`${prof.name}: Red nožica izlazi preko ruba PCB-a: pin_x0 + pin_count × pin_header_width = ${n2(kraj)} > pcb_l ${n2(B.pcb_l)}`);
    }
    for (const yy of pinRows(B)) {
      const yc = g.by(yy);
      be.box(g.pcbX0 + Math.max(B.pin_x0 - 0.3, 0), g.pcbX0 + Math.min(pinEnd(B) + 0.3, B.pcb_l), yc - g.chW / 2, yc + g.chW / 2,
        p.floor_t, g.Zsup + 0.1, CUT, [dno]);
    }
  });

  // ---------------- Poklopac ----------------
  step("poklopac osnova", () => { bodies.pok = be.box(0, L, Y0, Y0 + W, g.Zsplit, g.H, NEW, null, "Poklopac"); });
  if (!bodies.pok) return g;
  const pok = bodies.pok;
  step("poklopac unutrasnjost", () => be.box(w, L - w, Y0 + w, Y0 + W - w,
    g.Zsplit - 0.1, g.Zceil, CUT, [pok]));
  step("poklopac utor za rub", () => be.box(w / 2, L - w / 2, Y0 + w / 2, Y0 + W - w / 2,
    g.Zsplit - 0.1, g.Zsplit + g.lipH + p.clr, CUT, [pok]));

  // ---------------- USB otvori (oba dijela) ----------------
  step("USB otvori", () => {
    for (const key of ["usb1_y", "usb2_y"]) {
      const yc = g.by(B[key]);
      const hw = B.usb_w / 2 + p.usb_clr;
      const hh = B.usb_h / 2 + p.usb_clr;
      for (const body of [dno, pok]) {
        be.box(-0.5, w + 0.5, yc - hw, yc + hw, g.Zusb - hh, g.Zusb + hh, CUT, [body]);
        be.box(-0.5, Math.min(p.usb_recess, w + 0.5), yc - p.plug_w / 2, yc + p.plug_w / 2,
          g.Zusb - p.plug_h / 2, g.Zusb + p.plug_h / 2, CUT, [body]);
      }
    }
  });

  // ---------------- Prorez za antenu (antena vani) ----------------
  step("prorez za antenu", () => {
    if (!g.antOut) return;
    // antenski dio modula je golo PCB debljine ant_t (bez štita): prorez je tanki, uglavnom samo u dnu
    const my = g.by(B.pcb_w / 2), hw = B.mod_w / 2 + p.ant_slot_clr;
    const z0 = g.Zpcbt - p.ant_slot_clr, z1 = g.Zpcbt + B.ant_t + p.ant_slot_clr;
    const prekoLinije = z1 > g.Zsplit - 0.3;
    if (!prekoLinije && 2 * hw > (p.bridge_max ?? 20)) log(`${prof.name}: NE MOZE SE PRINTATI: prorez za antenu premošćuje ${(2 * hw).toFixed(1)} mm, printer podnosi najviše ${p.bridge_max ?? 20} mm`); // prorez doseže razdjelnu liniju: otvori i rub (lip), a poklopac ako treba
    be.box(g.L - w - 0.5, g.L + 0.5, my - hw, my + hw, z0, prekoLinije ? g.Zsplit + g.lipH + 0.5 : z1, CUT, [dno]);
    if (z1 > g.Zsplit) be.box(g.L - w - 0.5, g.L + 0.5, my - hw, my + hw, g.Zsplit - 0.1, z1, CUT, [pok]);
  });

  // ---------------- Latchevi ----------------
  const hook = hookProfile(p.latch_ovh, p.latch_lead, p.latch_angle, p.latch_tip, p.clr);
  const lw = p.latch_w;
  step("latchevi", () => {
    for (const xi of g.latchXs) {
      for (const side of [0, 1]) {
        const ya = g.sideY(side, w + p.clr);
        const yb = g.sideY(side, w + p.clr + p.latch_t);
        // nožica
        be.box(xi - lw / 2, xi + lw / 2, Math.min(ya, yb), Math.max(ya, yb),
          g.Zb, g.Zceil + 0.3, JOIN, [pok]);
        // strelica
        const sec = hook.pts.map(([u, v]) => [g.sideY(side, w + p.clr - u), g.Zb + v]);
        be.prismX(sec, xi - lw / 2, xi + lw / 2, JOIN, [pok]);
        // prozorčić u dnu
        const yo = g.sideY(side, -0.5);
        const yi = g.sideY(side, w + 0.1);
        be.box(xi - lw / 2 - p.clr, xi + lw / 2 + p.clr, Math.min(yo, yi), Math.max(yo, yi),
          g.Zb - 0.3, g.Zb + hook.contact + 0.1, CUT, [dno]);
      }
    }
  });

  // ---------------- Slova u jezičcima ----------------
  step("slova na gumbima", () => {
    if ((p.btn_letter_on ?? 1) < 0.5) return;
    const d = p.btn_letter_d ?? 0.4, minF = 2 * (p.nozzle ?? 0.4);
    if (p.tongue_t - d < minF - 1e-6) log(`${prof.name}: NE MOZE SE PRINTATI: iza slova u jezičku ostaje ${(p.tongue_t - d).toFixed(2)} mm (treba barem ${minF.toFixed(1)} mm), smanji btn_letter_d`);
    const bl = g.activeButtons();
    // prorez susjedne tipke može ući u jezičak: stvarni jezičak je nominalni bez tih proreza
    const odreži = (E, S) => {
      const [x0, x1, y0, y1] = E, [a0, a1, b0, b1] = S, e = 1e-6;
      if (a1 <= x0 + e || a0 >= x1 - e || b1 <= y0 + e || b0 >= y1 - e) return E;
      const punY = b0 <= y0 + e && b1 >= y1 - e, punX = a0 <= x0 + e && a1 >= x1 - e;
      if (punY && !punX) { if (a0 <= x0 + e) return [a1, x1, y0, y1]; if (a1 >= x1 - e) return [x0, a0, y0, y1]; }
      if (punX && !punY) { if (b0 <= y0 + e) return [x0, x1, b1, y1]; if (b1 >= y1 - e) return [x0, x1, y0, b0]; }
      return E;
    };
    for (const t of bl) {
      let E = t.tongue;
      for (const o of bl) if (o !== t) for (const S of o.slots) E = odreži(E, S);
      const mx = t.sOsX ? 0.8 : 0.7, my = t.sOsX ? 0.7 : 0.8; // razmak do ruba: 0,8 uzduž jezička, 0,7 poprijeko
      const [x0, x1, y0, y1] = [E[0] + mx, E[1] - mx, E[2] + my, E[3] - my];
      if (x1 - x0 < 1 || y1 - y0 < 1) { log(`${prof.name}: jezičak ${t.name} je pretijesan za slovo (susjedni prorez ga sužava)`); continue; }
      const ang = x1 - x0 > y1 - y0 ? 90 : 0; // gornji rub slova ide uz dulju os jezička
      const H = be.text(t.name === "boot" ? "B" : "R", x0, x1, y0, y1, g.H, 99, d, [pok], ang, false, (p.tst_mode ?? 0) >= 0.5 ? "Slova_test" : null);
      if (0.2 * H < minF - 0.01) log(`${prof.name}: slovo u jezičku ${t.name} visine ${H.toFixed(1)} mm ima potez oko ${(0.2 * H).toFixed(2)} mm, premalo za mlaznicu (povećaj tongue_w)`);
    }
  });

  // ---------------- Natpisi uz USB (dno) ----------------
  step("natpisi USB", () => {
    if ((p.usb_label_on ?? 0) < 0.5) return;
    const ys = [B.usb1_y, B.usb2_y].map((y) => g.by(y));
    const gap = 2.0; // najmanji razmak između dva natpisa
    const hh = Math.max((Math.abs(ys[0] - ys[1]) - gap) / 2, 0); // polovica duljine natpisa uzduž stijenke
    const d = p.usb_label_d ?? 0.4, minF = 2 * (p.nozzle ?? 0.4);
    const lh = p.usb_label_h ?? 4;
    const zhi = g.Zusb - p.plug_h / 2 - 1.0, zlo = Math.max(zhi - lh, 1.0); // odmah ispod udubljenja za čep
    if (d > w - 0.8) log(`${prof.name}: natpis na stijenci je predubok (usb_label_d ${d} mm, stijenka ${w} mm)`);
    if (zhi - zlo < 1.5) { log(`${prof.name}: ispod USB otvora nema mjesta za natpis`); return; }
    [["usb1_text", ys[0]], ["usb2_text", ys[1]]].forEach(([k, yc]) => {
      const txt = String(B[k] ?? "").replace(/'/g, "").trim();
      const half = Math.min(hh, yc - Y0 - 1.0, Y0 + W - yc - 1.0); // i najmanje 1 mm od vanjskog ruba
      if (!txt || half <= 0) return;
      // kratak tekst: centriran na sredinu konektora; predug tekst: poravnat prema van, 1 mm od središta kutije
      let ya = yc - half, yb = yc + half;
      const duljina = be.textRatio(txt) * lh; // prirodna duljina pri željenoj visini
      if (duljina > 2 * half) {
        const strana = yc >= Y0 + W / 2 ? 1 : -1;
        const unutra = Y0 + W / 2 + strana * 1.0, van = strana > 0 ? Y0 + W - 1.0 : Y0 + 1.0;
        const slobodno = Math.abs(van - unutra), dulj = Math.min(duljina, slobodno);
        if (slobodno < 1) return;
        [ya, yb] = strana > 0 ? [unutra, unutra + dulj] : [unutra - dulj, unutra];
      }
      const H = be.textX(txt, ya, yb, zlo, zhi, 0, lh, d, [dno]); // vanjska ploha kraće stijenke (x = 0)
      if (0.2 * H < minF - 0.01) log(`${prof.name}: natpis ${k} visine ${H.toFixed(1)} mm ima potez oko ${(0.2 * H).toFixed(2)} mm, premalo za mlaznicu (kraći tekst)`);
    });
  });

  // ---------------- Gumbi ----------------
  step("gumbi", () => {
    const thinTop = g.Zceil + p.top_t - p.tongue_t;
    const bl = g.activeButtons();
    for (const t of bl) {
      const [bx0, bx1, by0, by1] = t.bbox;
      if (by0 < Y0 + w + 0.4 || by1 > Y0 + W - w - 0.4 || bx0 < w + 0.4 || bx1 > L - w - 0.4) {
        log(`${prof.name}: jezičak gumba ${t.name} izlazi preko stijenke, promijeni ${t.name}_dir ili tongue_l`);
      }
      be.prismZ([t.thin], g.Zceil - 0.1, thinTop, CUT, [pok]);
      be.prismZ([t.u], g.Zceil - 0.1, g.H + 0.1, CUT, [pok]);
      const z0 = g.Zpcbt + B.btn_h + p.btn_gap;
      const z1 = thinTop + 0.3;
      if (z1 > z0 + 0.2) be.cyl(t.cx, t.cy, p.plunger_d, z0, z1, JOIN, [pok]);
    }
    for (let i = 0; i < bl.length; i++) {
      for (let j = i + 1; j < bl.length; j++) {
        const a = bl[i].bbox, c = bl[j].bbox;
        if (a[0] < c[1] && c[0] < a[1] && a[2] < c[3] && c[2] < a[3]) {
          // prorezi jednog jezička režu drugi: poklopac se raspada ili jezičak puca
          log(`${prof.name}: NE MOZE SE PRINTATI: jezičci gumba ${bl[i].name.toUpperCase()} i ${bl[j].name.toUpperCase()} se preklapaju, promijeni *_dir, razmakni tipke ili isključi jednu (btn_boot_on / btn_rst_on)`);
        }
      }
    }
  });

  // ---------------- LED ----------------
  step("LED", () => g.ledOn && be.cyl(g.bx(B.led_x), g.by(B.led_y), p.led_d, g.Zceil - 0.1, g.H + 0.1, CUT, [pok]));

  // ---------------- Ventilacija u obliku teksta ----------------
  step("ventilacija", () => {
    const rim = p.vent_rim ?? 2.0;
    const minF = 2 * (p.nozzle ?? 0.4); // najmanja debljina: dvije linije mlaznice
    if (rim < minF) log(`${prof.name}: NE MOZE SE PRINTATI: vent_rim ${rim.toFixed(2)} mm je manji od ${minF.toFixed(1)} mm (rub tanji od dvije linije mlaznice)`);
    let [fx0, fx1, fy0, fy1] = g.ventField();
    if (fx1 - fx0 < 5 || fy1 - fy0 < 5) {
      log(`${prof.name}: premalo mjesta za ventilaciju, preskačem`);
      return;
    }
    const fw = p.vent_frame_w ?? 0, fd = p.vent_frame_d ?? 0.5;
    let fr = p.vent_frame_r ?? 2;
    if (fw > 0 && fw < minF) log(`${prof.name}: NE MOZE SE PRINTATI: vent_frame_w ${fw.toFixed(2)} mm je manji od ${minF.toFixed(1)} mm`);
    if (fw > 0 && rim - fw < minF) log(`${prof.name}: NE MOZE SE PRINTATI: uz slova ostaje samo ${(rim - fw).toFixed(2)} mm punog (vent_rim - vent_frame_w), treba najmanje ${minF.toFixed(1)} mm`);
    if (fw > 0 && fd > 0) {
      // utor leži izvan polja za slova, unutar razmaka vent_rim: izreži vanjski oblik, pa vrati unutarnji
      const zt = g.H - fd, e = rim;
      be.prismZ([roundedRect(fx0 - e, fx1 + e, fy0 - e, fy1 + e, fr)], zt, g.H + 0.1, CUT, [pok]);
      be.prismZ([roundedRect(fx0 - e + fw, fx1 + e - fw, fy0 - e + fw, fy1 + e - fw, Math.max(fr - fw, 0.3))], zt - 0.2, g.H, JOIN, [pok]);
      fr = 0.3;
    }
    const polys = ventPolygons(fx0, fx1, fy0, fy1, p.vent_w, p.vent_pitch, p.vent_angle, fr);
    // prazan tekst = oznaka pločice (npr. C6, S3); samo crtice ("---") = cijelo polje samo kosi prorezi, bez slova
    let txt = String(B.text ?? "").replace(/'/g, "").trim();
    if (!txt) txt = String(prof.label ?? "").trim();
    if (!txt || /^-+$/.test(txt)) {
      if (polys.length) be.prismZ(polys, g.Zceil - 0.1, g.H + 0.1, CUT, [pok]);
      return;
    }
    const poruke = be.textGrille(txt, fx0, fx1, fy0, fy1, p.vent_text_size ?? 0, polys, g.Zceil - 0.1, g.H + 0.1, pok, p.vent_text_angle ?? 0);
    for (const m of poruke ?? []) log(`${prof.name}: ${m}`);
  });

  // ---------------- Referenca (ne printati) ----------------
  step("referenca", () => {
    const r = be.sub(`Referenca ${prof.label} (ne printati)`);
    const b = B;
    r.box(g.pcbX0, g.pcbX0 + b.pcb_l, g.pcbY0, g.pcbY0 + b.pcb_w, g.Zpcb, g.Zpcbt, NEW, null, "PCB", true);
    const my = g.by(b.pcb_w / 2);
    const pcbKraj = g.pcbX0 + b.pcb_l; // štit modula ide do ruba PCB-a, dalje je samo tanki antenski dio
    r.box(g.modX0, Math.min(g.modX1, pcbKraj), my - b.mod_w / 2, my + b.mod_w / 2, g.Zpcbt, g.Zpcbt + b.mod_h, NEW, null, "Modul", true);
    if (g.modX1 > pcbKraj) r.box(pcbKraj, g.modX1, my - b.mod_w / 2, my + b.mod_w / 2, g.Zpcbt, g.Zpcbt + b.ant_t, NEW, null, "Antena", true);
    for (const key of ["usb1_y", "usb2_y"]) {
      const yc = g.by(b[key]);
      r.box(g.pcbX0 - b.usb_ovh, g.pcbX0 - b.usb_ovh + 7.3, yc - b.usb_w / 2, yc + b.usb_w / 2,
        g.Zpcbt, g.Zpcbt + b.usb_h, NEW, null, "USB", true);
    }
    for (const yy of pinRows(b)) {
      const yc = g.by(yy);
      r.box(g.pcbX0 + b.pin_x0, g.pcbX0 + Math.min(pinEnd(b), b.pcb_l), yc - b.pin_header_width / 2, yc + b.pin_header_width / 2, g.Zplat, g.Zpcb, NEW, null, "Header", true);
      // igle pojedinačno (0,64 × 0,64 mm), da se vidi i provjeri smještaj u utor
      for (let i = 0; i < Math.round(b.pin_count); i++) {
        const xc = pinCentre(b, i);
        if (xc > b.pcb_l) break;
        r.box(g.pcbX0 + xc - 0.32, g.pcbX0 + xc + 0.32, yc - 0.32, yc + 0.32, g.Zplat - p.pin_len, g.Zplat, NEW, null, "Nozice", true);
      }
    }
    for (const t of g.buttons()) {
      r.box(t.cx - 1.5, t.cx + 1.5, t.cy - 1.5, t.cy + 1.5, g.Zpcbt, g.Zpcbt + b.btn_h, NEW, null,
        "Tipka " + t.name.toUpperCase(), true);
    }
    r.box(g.bx(b.led_x) - 0.8, g.bx(b.led_x) + 0.8, g.by(b.led_y) - 0.8, g.by(b.led_y) + 0.8,
      g.Zpcbt, g.Zpcbt + 0.6, NEW, null, "LED", true);
  });
  return g;
}

/** Probni komad: zid s 3 prozorčića + gornja letvica s 3 latcha. */
export function buildCoupon(be, P, refLayout, Y0, log, angles) {
  const p = P;
  const w = p.wall;
  const lw = p.latch_w;
  const cell = lw + 8.0;
  const Lc = cell * angles.length;
  const armLen = refLayout.Zceil - refLayout.Zb;
  const Hc = armLen + 3.0;
  const Zb = Hc - armLen;
  const skirtT = 1.6;
  const yb0 = Y0 - p.clr - skirtT;
  const yb1 = Y0 + w + p.clr + p.latch_t + 2.0;

  const step = (name, fn) => {
    try { fn(); } catch (e) { log(`GRESKA probni latch / ${name}: ${e.message}`); }
  };

  const bodies = {};
  step("zid", () => { bodies.a = be.box(0, Lc, Y0, Y0 + w, 0, Hc, NEW, null, "Probni_zid"); });
  step("letvica", () => { bodies.b = be.box(0, Lc, yb0, yb1, Hc, Hc + p.top_t, NEW, null, "Probni_vrh"); });
  if (!bodies.a || !bodies.b) return;
  const A = bodies.a, Bd = bodies.b;
  step("skirt", () => be.box(0, Lc, yb0, Y0 - p.clr, Hc - 4.0, Hc + 0.1, JOIN, [Bd]));
  step("oznaka", () => be.box(-0.1, 2.0, Y0 - 0.1, Y0 + w + 0.1, Hc - 2.0, Hc + 0.1, CUT, [A]));

  step("latchevi", () => {
    angles.forEach((ang, i) => {
      const xi = cell * (i + 0.5);
      const hk = hookProfile(p.latch_ovh, p.latch_lead, ang, p.latch_tip, p.clr);
      const ya = Y0 + w + p.clr;
      be.box(xi - lw / 2, xi + lw / 2, ya, ya + p.latch_t, Zb, Hc + 0.3, JOIN, [Bd]);
      const sec = hk.pts.map(([u, v]) => [ya - u, Zb + v]);
      be.prismX(sec, xi - lw / 2, xi + lw / 2, JOIN, [Bd]);
      be.box(xi - lw / 2 - p.clr, xi + lw / 2 + p.clr, Y0 - 0.5, Y0 + w + 0.1,
        Zb - 0.3, Zb + hk.contact + 0.1, CUT, [A]);
    });
  });

  step("brojevi", () => {
    angles.forEach((ang, i) => {
      const x0 = cell * i + 1.0;
      be.text(String(Math.round(ang)), x0, x0 + cell - 2.0, yb0 + 0.5, yb1 - 0.5, Hc + p.top_t, 4.0, 0.6, [Bd]);
    });
  });
}

/** Cijeli dizajn kao u Fusion skripti: sve kutije jedna iza druge po Y + probni komad. */
export function buildAll(be, profiles, P, boards, log, opts = {}) {
  const gap = opts.gap ?? 15.0;
  const angles = opts.angles ?? [45.0, 60.0, 75.0];
  let Y0 = 0.0;
  const layouts = [];
  for (const prof of profiles) {
    const B = boards[prof.key];
    let g;
    if ((B.build ?? 1) >= 0.5) {
      g = buildCase(be.sub(prof.name), prof, P, B, Y0, log);
    } else {
      g = new Layout(P, B, Y0);
    }
    layouts.push(g);
    Y0 += g.W + gap;
  }
  if ((P.probni_build ?? 1) >= 0.5 && layouts.length) {
    buildCoupon(be.sub("Probni latch"), P, layouts[0], Y0, log, angles);
  }
  return layouts;
}
