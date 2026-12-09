// Gradnja jedne kutije (i probnog komada) iz parametara; neovisno o sučelju (radi i u Nodeu).
import { ManifoldBackend, fontTextPolys } from "./manifold_backend.js";
import { buildCase, buildCoupon, Layout } from "./geometrija.js";
import { COUPON_ANGLES } from "./parametri.js";

/** Oslobodi WASM objekte iz prethodne gradnje. */
export function oslobodi(rez) {
  if (!rez) return;
  for (const b of rez.out) { try { b.m.delete(); } catch { /* već obrisano */ } }
}

/**
 * wasm: initManifold(); font: opentype font; prof: profil; P: zajednički parametri; B: parametri pločice (+ text).
 * Vraća {out, log, layout, dno, pok, ref[]}; probni komad se gradi zasebno (izgradiProbni).
 */
export function izgradi(wasm, font, prof, P, B, opts = {}) {
  const out = [], log = [];
  const be = new ManifoldBackend(wasm, fontTextPolys(font), out, "", opts);
  const layout = buildCase(be.sub(prof.name), prof, P, B, 0, (s) => log.push(s));
  const dno = out.find((b) => b.name === "Dno") ?? null;
  const pok = out.find((b) => b.name === "Poklopac") ?? null;
  const ref = out.filter((b) => b.comp.startsWith("Referenca "));
  const slova = out.filter((b) => b.name === "Slova_test");
  return { out, log, layout, dno, pok, ref, slova, vent: out.vent ?? null };
}

export function izgradiProbni(wasm, font, P, layout, opts = {}) {
  const out = [], log = [];
  const be = new ManifoldBackend(wasm, fontTextPolys(font), out, "", opts);
  buildCoupon(be.sub("Probni latch"), P, layout, 0, (s) => log.push(s), COUPON_ANGLES);
  const zid = out.find((b) => b.name === "Probni_zid") ?? null;
  const vrh = out.find((b) => b.name === "Probni_vrh") ?? null;
  return { out, log, zid, vrh };
}

export { Layout };
