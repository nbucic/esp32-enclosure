// Backend za geometrija.js na manifold-3d (WASM). Ista biblioteka kao manifold3d u Pythonu.
import { NEW, JOIN } from "./geometrija.js";

/** Inicijalizira WASM. loader = default export iz "manifold-3d" (u pregledniku iz URL-a). */
export async function initManifold(loader) {
  const wasm = await loader();
  wasm.setup();
  return wasm;
}

/** Spljošti krivulje opentype.js putanje u poligone (y prema gore). Vraća [[ [x,y], ... ], ...]. */
export function pathToPolygons(path, steps = 10) {
  const polys = [];
  let cur = null;
  let last = [0, 0];
  const pt = (x, y) => [x, -y]; // opentype ima y prema dolje
  for (const c of path.commands) {
    if (c.type === "M") {
      if (cur && cur.length >= 3) polys.push(cur);
      cur = [pt(c.x, c.y)];
      last = [c.x, c.y];
    } else if (c.type === "L") {
      cur.push(pt(c.x, c.y));
      last = [c.x, c.y];
    } else if (c.type === "Q") {
      for (let i = 1; i <= steps; i++) {
        const t = i / steps, u = 1 - t;
        cur.push(pt(u * u * last[0] + 2 * u * t * c.x1 + t * t * c.x,
                    u * u * last[1] + 2 * u * t * c.y1 + t * t * c.y));
      }
      last = [c.x, c.y];
    } else if (c.type === "C") {
      for (let i = 1; i <= steps; i++) {
        const t = i / steps, u = 1 - t;
        cur.push(pt(u * u * u * last[0] + 3 * u * u * t * c.x1 + 3 * u * t * t * c.x2 + t * t * t * c.x,
                    u * u * u * last[1] + 3 * u * u * t * c.y1 + 3 * u * t * t * c.y2 + t * t * t * c.y));
      }
      last = [c.x, c.y];
    } else if (c.type === "Z") {
      if (cur && cur.length >= 3) polys.push(cur);
      cur = null;
    }
  }
  if (cur && cur.length >= 3) polys.push(cur);
  return polys;
}

/** Tekst -> poligoni iz opentype.js fonta. Vraća funkciju (txt) => poligoni. */
export function fontTextPolys(font) {
  return (txt) => pathToPolygons(font.getPath(txt, 0, 0, 100));
}

export class ManifoldBackend {
  /**
   * wasm: rezultat initManifold. textPolys: (txt) => poligoni (y prema gore) ili null.
   * out: zajednički popis tijela [{comp, name, m, ghost}].
   */
  constructor(wasm, textPolys, out = [], comp = "", opts = {}) {
    this.opts = { ...opts };
    this.w = wasm;
    this.textPolys = textPolys;
    this.out = out;
    this.comp = comp;
  }

  sub(name) {
    return new ManifoldBackend(this.w, this.textPolys, this.out, name, this.opts);
  }

  _apply(tool, op, bodies, name, ghost) {
    if (op === NEW) {
      const b = { comp: this.comp, name, m: tool, ghost: !!ghost };
      this.out.push(b);
      return b;
    }
    try {
      for (const b of bodies) {
        const inter = b.m.intersect(tool);
        const vol = inter.volume();
        inter.delete();
        if (vol <= 1e-9) throw new Error(`alat ne siječe tijelo ${b.name} (${op})`);
        const next = op === JOIN ? b.m.add(tool) : b.m.subtract(tool);
        b.m.delete();
        b.m = next;
      }
    } finally {
      tool.delete();
    }
    return null;
  }

  _box(x0, x1, y0, y1, z0, z1) {
    [x0, x1] = [Math.min(x0, x1), Math.max(x0, x1)];
    [y0, y1] = [Math.min(y0, y1), Math.max(y0, y1)];
    [z0, z1] = [Math.min(z0, z1), Math.max(z0, z1)];
    return this.w.Manifold.cube([x1 - x0, y1 - y0, z1 - z0]).translate([x0, y0, z0]);
  }

  box(x0, x1, y0, y1, z0, z1, op, bodies = null, name = null, ghost = false) {
    return this._apply(this._box(x0, x1, y0, y1, z0, z1), op, bodies, name, ghost);
  }

  ring(outer, inner, z0, z1, op, bodies) {
    const a = this._box(outer[0], outer[1], outer[2], outer[3], z0, z1);
    const b = this._box(inner[0], inner[1], inner[2], inner[3], z0 - 1, z1 + 1);
    const t = a.subtract(b);
    a.delete(); b.delete();
    return this._apply(t, op, bodies);
  }

  cyl(cx, cy, d, z0, z1, op, bodies = null) {
    const t = this.w.Manifold.cylinder(z1 - z0, d / 2, d / 2, 48).translate([cx, cy, z0]);
    return this._apply(t, op, bodies);
  }

  _prism(polys, h) {
    const cs = new this.w.CrossSection(polys, "EvenOdd");
    const m = this.w.Manifold.extrude(cs, h);
    cs.delete();
    return m;
  }

  prismZ(polys, z0, z1, op, bodies = null) {
    const t = this._prism(polys, z1 - z0).translate([0, 0, z0]);
    return this._apply(t, op, bodies);
  }

  /** Presjek u (y, z) ravnini, izvučen po X od x0 do x1. */
  prismX(secYZ, x0, x1, op, bodies = null) {
    const e = this._prism([secYZ], x1 - x0);
    // (x', y', z') -> (z' + x0, x', y'), matrica po stupcima
    const t = e.transform([0, 1, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, x0, 0, 0, 1]);
    e.delete();
    return this._apply(t, op, bodies);
  }

  /**
   * Poligoni teksta, centrirani u polje i zarotirani za angle stupnjeva (suprotno od kazaljke, odozgo).
   * Visina slova = visina okvira slova (npr. "C6") u mm. size <= 0: najveća visina koja stane u polje.
   * Vraća {polys, H, Hmax, fits}; Hmax je najveća visina koja stane. shrink: tiho smanji ako ne stane (brojevi probnog komada).
   */
  _fitText(txt, x0, x1, y0, y1, size, angle = 0, shrink = false) {
    const polys = this.textPolys ? this.textPolys(txt) : null;
    if (!polys || !polys.length) throw new Error("tekst nije moguće pretvoriti u oblik (font)");
    let mnx = Infinity, mny = Infinity, mxx = -Infinity, mxy = -Infinity;
    for (const q of polys) for (const [x, y] of q) {
      mnx = Math.min(mnx, x); mxx = Math.max(mxx, x);
      mny = Math.min(mny, y); mxy = Math.max(mxy, y);
    }
    const unit = 1 / (mxy - mny); // visina okvira slova = 1
    const mx = (mnx + mxx) / 2, my = (mny + mxy) / 2;
    const a = ((angle || 0) * Math.PI) / 180;
    const co = Math.cos(a), si = Math.sin(a);
    const rot = polys.map((q) => q.map(([x, y]) => {
      const u = (x - mx) * unit, v = (y - my) * unit;
      return [u * co - v * si, u * si + v * co];
    }));
    let bw = 0, bh = 0; // polovice obuhvata zarotiranog oblika oko središta polja
    for (const q of rot) for (const [u, v] of q) { bw = Math.max(bw, Math.abs(u)); bh = Math.max(bh, Math.abs(v)); }
    const Hmax = Math.min((x1 - x0) / 2 / bw, (y1 - y0) / 2 / bh);
    let H = size > 0 ? size : Hmax;
    const fits = !(size > 0) || size <= Hmax + 1e-6;
    if (shrink) H = Math.min(H, Hmax);
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    return { polys: rot.map((q) => q.map(([u, v]) => [u * H + cx, v * H + cy])), H, Hmax, fits };
  }

  /**
   * Rupe = (slova) ∩ (kosi prorezi); izrezano iz tijela target. size: visina slova, 0 = najveća koja stane.
   * Vraća popis poruka (tekst veći od polja se samo odrezuje poljem prorezâ).
   */
  textGrille(txt, x0, x1, y0, y1, size, stripes, z0, z1, target, angle = 0) {
    const f = this._fitText(txt, x0, x1, y0, y1, size, angle);
    this.out.vent = { H: f.H, Hmax: f.Hmax, auto: !(size > 0), fits: f.fits };
    const letters = this._prism(f.polys, z1 - z0).translate([0, 0, z0]);
    const st = this._prism(stripes, z1 - z0).translate([0, 0, z0]);
    const tool = letters.intersect(st);
    letters.delete(); st.delete();
    this._apply(tool, "cut", [target]);
    return f.fits ? [] : [`tekst rešetke visine ${size.toFixed(1)} mm veći je od polja (stane ${f.Hmax.toFixed(1)} mm): višak je odrezan`];
  }

  /** Plitki ugravirani tekst, gornja ploha na z_top. */
  /** Omjer širina/visina okvira teksta (za poravnanje i procjenu duljine). */
  textRatio(txt) {
    const polys = this.textPolys ? this.textPolys(txt) : null;
    if (!polys || !polys.length) throw new Error("tekst nije moguće pretvoriti u oblik (font)");
    let mnx = Infinity, mny = Infinity, mxx = -Infinity, mxy = -Infinity;
    for (const q of polys) for (const [x, y] of q) { mnx = Math.min(mnx, x); mxx = Math.max(mxx, x); mny = Math.min(mny, y); mxy = Math.max(mxy, y); }
    return (mxx - mnx) / (mxy - mny);
  }

  /**
   * Ugravirani tekst na vanjskoj plohi kraće stijenke (x = xFace, gleda se izvana prema +X): polje y0..y1 × z0..z1.
   * Gledano izvana y raste ulijevo, pa se tekst zrcali po y da se čita slijeva udesno. Vraća stvarnu visinu slova.
   */
  textX(txt, y0, y1, z0, z1, xFace, h, depth, bodies) {
    const f = this._fitText(txt, y0, y1, z0, z1, h, 0, true);
    const polys = f.polys.map((q) => q.map(([a, b]) => [y0 + y1 - a, b]));
    const e = this._prism(polys, depth + 0.1);
    // (x', y', z') -> (z' + xFace - 0.1, x', y')
    const t = e.transform([0, 1, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, xFace - 0.1, 0, 0, 1]);
    e.delete();
    this._apply(t, "cut", bodies);
    return f.H;
  }

  text(txt, x0, x1, y0, y1, zTop, h, depth, bodies, angle = 0, mirror = false, keep = null) {
    const f = this._fitText(txt, x0, x1, y0, y1, h, angle, true);
    // mirror: zrcaljenje po y (tekst koji se čita kad kutiju okreneš oko duže osi, npr. natpis na dnu)
    const polys = mirror ? f.polys.map((q) => q.map(([x, y]) => [x, y0 + y1 - y]).reverse()) : f.polys;
    const t = this._prism(polys, depth + 0.1).translate([0, 0, zTop - depth]);
    if (keep) this._apply(t.translate([0, 0, 0]), NEW, null, keep); // kopija alata kao zasebno tijelo (probni prikaz)
    this._apply(t, "cut", bodies);
    return f.H; // stvarna visina slova
  }
}

/** Sažetak tijela: volumen, rod i broj odvojenih dijelova. */
export function stats(m) {
  const parts = m.decompose();
  const n = parts.length;
  parts.forEach((q) => q.delete());
  return { volume: m.volume(), genus: m.genus(), parts: n };
}
