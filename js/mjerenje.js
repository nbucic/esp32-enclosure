// Pomoćna matematika mjerenja (bez three.js, da se može testirati u Nodeu).

/** Pravci za vođenje linije mjerenja uz Shift: osi X, Y, Z i dijagonale od 45° u ravninama XY, XZ i YZ (oba predznaka). */
export const PRAVCI = [
  { d: [1, 0, 0], naziv: "X" }, { d: [0, 1, 0], naziv: "Y" }, { d: [0, 0, 1], naziv: "Z" },
  { d: [1, 1, 0], naziv: "45° XY" }, { d: [1, -1, 0], naziv: "135° XY" },
  { d: [1, 0, 1], naziv: "45° XZ" }, { d: [1, 0, -1], naziv: "135° XZ" },
  { d: [0, 1, 1], naziv: "45° YZ" }, { d: [0, 1, -1], naziv: "135° YZ" },
].map((p) => { const n = Math.hypot(...p.d); return { ...p, d: p.d.map((v) => v / n) }; });

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/**
 * Točka na pravcu o + t·d koja je najbliža zraci ro + s·rd (rd jedinični). Vraća {t, tocka} ili null ako su gotovo paralelni
 * ili je točka iza kamere.
 */
export function tockaNaPravcu(o, d, ro, rd) {
  const w = [o[0] - ro[0], o[1] - ro[1], o[2] - ro[2]];
  const b = dot(d, rd), dd = dot(d, w), e = dot(rd, w);
  const nazivnik = 1 - b * b;
  if (Math.abs(nazivnik) < 1e-6) return null;
  const t = (b * e - dd) / nazivnik;
  const s = (e - b * dd) / nazivnik; // položaj duž zrake; mora biti ispred kamere
  if (s <= 0) return null;
  return { t, tocka: [o[0] + t * d[0], o[1] + t * d[1], o[2] + t * d[2]] };
}

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const kl = (x, lo, hi) => Math.min(Math.max(x, lo), hi);

/** Najbliža točka segmenta a–b točki p. */
export function najblizaNaSegmentu(p, a, b) {
  const d = sub(b, a), l2 = dot(d, d);
  const t = l2 < 1e-12 ? 0 : kl(dot(sub(p, a), d) / l2, 0, 1);
  const tocka = [a[0] + t * d[0], a[1] + t * d[1], a[2] + t * d[2]];
  return { tocka, t, udaljenost: Math.hypot(...sub(p, tocka)) };
}

/**
 * Najbliže točke dvaju segmenata (p1–q1 i p2–q2) i njihov razmak. Za paralelne segmente koji se preklapaju uzima se
 * sredina preklapanja, pa dobiješ okomiti razmak, a ne slučajan kraj.
 */
export function najblizeSegmenata(p1, q1, p2, q2) {
  const d1 = sub(q1, p1), d2 = sub(q2, p2), r = sub(p1, p2);
  const a = dot(d1, d1), e = dot(d2, d2), f = dot(d2, r);
  let s, t;
  if (a < 1e-12 && e < 1e-12) { s = 0; t = 0; }
  else if (a < 1e-12) { s = 0; t = kl(f / e, 0, 1); }
  else {
    const c = dot(d1, r);
    if (e < 1e-12) { t = 0; s = kl(-c / a, 0, 1); }
    else {
      const b = dot(d1, d2), den = a * e - b * b;
      if (den > 1e-9 * a * e) s = kl((b * f - c * e) / den, 0, 1);
      else { // paralelni: sredina preklapanja projekcija
        const sa = dot(sub(p2, p1), d1) / a, sb = dot(sub(q2, p1), d1) / a;
        const lo = Math.max(0, Math.min(sa, sb)), hi = Math.min(1, Math.max(sa, sb));
        s = lo <= hi ? (lo + hi) / 2 : (Math.min(sa, sb) > 1 ? 1 : 0);
      }
      t = (b * s + f) / e;
      if (t < 0) { t = 0; s = kl(-c / a, 0, 1); }
      else if (t > 1) { t = 1; s = kl((b - c) / a, 0, 1); }
    }
  }
  const pa = [p1[0] + s * d1[0], p1[1] + s * d1[1], p1[2] + s * d1[2]];
  const pb = [p2[0] + t * d2[0], p2[1] + t * d2[1], p2[2] + t * d2[2]];
  return { pa, pb, udaljenost: Math.hypot(...sub(pa, pb)) };
}

/** Spoji susjedne kolinearne segmente (npr. brid razdijeljen vrhovima drugih ploha) u jedan dulji. seg: [[ax,ay,az,bx,by,bz],…]. */
export function spojiKolinearne(seg, kosinus = 0.9995) {
  const k = (x, y, z) => `${Math.round(x * 1000)},${Math.round(y * 1000)},${Math.round(z * 1000)}`;
  const mapa = new Map();
  seg.forEach((s, i) => {
    for (const e of [0, 1]) {
      const kljuc = k(s[3 * e], s[3 * e + 1], s[3 * e + 2]);
      if (!mapa.has(kljuc)) mapa.set(kljuc, []);
      mapa.get(kljuc).push(i);
    }
  });
  const gotovo = new Uint8Array(seg.length), izlaz = [];
  const jedinicni = (a, b) => { const d = sub(b, a), l = Math.hypot(...d) || 1; return [d[0] / l, d[1] / l, d[2] / l]; };
  for (let i = 0; i < seg.length; i++) {
    if (gotovo[i]) continue;
    gotovo[i] = 1;
    let a = seg[i].slice(0, 3), b = seg[i].slice(3, 6);
    const d = jedinicni(a, b);
    for (const smjer of [1, -1]) {
      for (;;) {
        const kraj = smjer === 1 ? b : a;
        const lista = mapa.get(k(...kraj));
        if (!lista || lista.length !== 2) break;
        const j = lista.find((x) => !gotovo[x]);
        if (j === undefined) break;
        const s = seg[j];
        const pocetakDodiruje = k(s[0], s[1], s[2]) === k(...kraj);
        const drugi = pocetakDodiruje ? s.slice(3, 6) : s.slice(0, 3);
        const u = jedinicni(kraj, drugi);
        if ((smjer === 1 ? 1 : -1) * dot(u, d) < kosinus) break;
        gotovo[j] = 1;
        if (smjer === 1) b = drugi; else a = drugi;
      }
    }
    izlaz.push([...a, ...b]);
  }
  return izlaz;
}

/**
 * Značajni bridovi mreže iz "juhe trokuta" (pos: Float32Array, 9 brojeva po trokutu): bridovi među plohama koje zatvaraju kut
 * veći od `kut` stupnjeva, plus rubni bridovi; kolinearni se spajaju. Vraća [[ax,ay,az,bx,by,bz],…].
 */
export function znacajniBridovi(pos, kut = 25) {
  const k = (i) => `${Math.round(pos[i] * 1000)},${Math.round(pos[i + 1] * 1000)},${Math.round(pos[i + 2] * 1000)}`;
  const prag = Math.cos((kut * Math.PI) / 180);
  const mapa = new Map();
  for (let t = 0; t + 8 < pos.length; t += 9) {
    const v = [t, t + 3, t + 6];
    const a = sub([pos[v[1]], pos[v[1] + 1], pos[v[1] + 2]], [pos[v[0]], pos[v[0] + 1], pos[v[0] + 2]]);
    const b = sub([pos[v[2]], pos[v[2] + 1], pos[v[2] + 2]], [pos[v[0]], pos[v[0] + 1], pos[v[0] + 2]]);
    const n = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const l = Math.hypot(...n);
    if (l < 1e-12) continue;
    n[0] /= l; n[1] /= l; n[2] /= l;
    for (let e = 0; e < 3; e++) {
      const ia = v[e], ib = v[(e + 1) % 3];
      const ka = k(ia), kb = k(ib);
      if (ka === kb) continue;
      const kljuc = ka < kb ? ka + "|" + kb : kb + "|" + ka;
      const z = mapa.get(kljuc);
      if (z) z.n.push(n); else mapa.set(kljuc, { ia, ib, n: [n] });
    }
  }
  const seg = [];
  for (const z of mapa.values()) {
    if (z.n.length === 2 && dot(z.n[0], z.n[1]) >= prag) continue; // glatko ili ravno
    seg.push([pos[z.ia], pos[z.ia + 1], pos[z.ia + 2], pos[z.ib], pos[z.ib + 1], pos[z.ib + 2]]);
  }
  return spojiKolinearne(seg);
}
