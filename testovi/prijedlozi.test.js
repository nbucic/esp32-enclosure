// Svaka poruka koju gradnja može ispisati mora imati prijedlog ispravka s postojećim parametrima.
import { fileURLToPath } from "node:url";
import Module from "manifold-3d";
import opentype from "opentype.js";
import { initManifold, ManifoldBackend, fontTextPolys } from "../js/manifold_backend.js";
import { buildAll } from "../js/geometrija.js";
import { COMMON, BOARD_PARAMS, toDict } from "../js/parametri.js";
import { boardOf } from "../js/profil.js";
import { prijedlog } from "../js/prijedlozi.js";
import { ucitajProfile } from "./pomocno.js";

const PROFILES = ucitajProfile();
const here = (p) => fileURLToPath(new URL(p, import.meta.url));
let fails = 0, checks = 0;
const ok = (c, m) => { checks++; if (!c) { fails++; console.log("  NE PROLAZI:", m); } else console.log("  ok:", m); };
const wasm = await initManifold(Module);
const font = opentype.loadSync(here("./fonts/DejaVuSans-Bold.ttf"));
const znani = new Set([...COMMON.map((r) => r[0]), ...BOARD_PARAMS.map((r) => r[0]), "text", "usb1_text", "usb2_text"]);

function poruke(ex, bex = {}) {
  const P = { ...toDict(COMMON), ...ex }, l = [];
  const boards = Object.fromEntries(PROFILES.map((q) => [q.key, { ...boardOf(q), ...bex }]));
  buildAll(new ManifoldBackend(wasm, fontTextPolys(font), []), PROFILES, P, boards, (x) => l.push(x));
  return { P, boards, l };
}

console.log("Prijedlozi uz poruke");
const scenariji = {
  "slovo preduboko": { btn_letter_d: 0.6 },
  "jezičak preuzak": { tongue_w: 3 },
  "natpis preduboko": { usb_label_on: 1, usb_label_d: 1.5 },
  "natpis predug": { usb_label_on: 1 },
  "rub rešetke tanak": { vent_rim: 0.5 },
  "okvir tanak": { vent_frame_w: 0.5 },
  "okvir-rub": { vent_rim: 1.0, vent_frame_w: 0.8 },
  "tekst prevelik": { vent_text_size: 40 },
  "antena preširoko": { ant_out: 1, bridge_max: 5 },
  "premalo mjesta za rešetku": { vent_rim: 14 },
  "lip prevelik": { lip_h: 12 },
  "latch_drop prevelik": { latch_drop: 12 },
};
const sve = new Set();
for (const [ime, ex] of Object.entries(scenariji)) {
  const bex = ime === "natpis predug" ? { usb1_text: "NATPISDUGIX", usb2_text: "ABCDEFGHIJKL" } : {};
  const r = poruke(ex, bex);
  for (const m of r.l) sve.add(m + "\u0000" + ime);
  ok(r.l.length > 0 || ime === "tekst prevelik", `scenarij "${ime}" daje poruke (${r.l.length})`);
}
// jezičci preblizu: dvije tipke jedna uz drugu
{
  const b = PROFILES[1].key;
  const r = poruke({}, { boot_x: 28.4, rst_x: 33.7, boot_dir: 90, rst_dir: 90 });
  for (const m of r.l) sve.add(m + "\u0000jezičci preblizu");
  ok(r.l.some((m) => m.includes("preklapaju")), "tipke preblizu: poruka o preklapanju");
}
const P0 = toDict(COMMON), B0 = boardOf(PROFILES[0]);
for (const zapis of sve) {
  const [m, ime] = zapis.split("\u0000");
  for (const lang of ["hr", "en"]) {
    const h = prijedlog(m, P0, B0, lang);
    ok(h && h.tekst.length > 20, `[${lang}] prijedlog za: ${m.slice(0, 80)}…`);
    if (h) ok(h.params.every((k) => znani.has(k)), `[${lang}] parametri u prijedlogu postoje: ${h.params.join(",")}`);
  }
}
{
  const h = prijedlog("X: NE MOZE SE PRINTATI: iza slova u jezičku ostaje 0.60 mm (treba barem 0.8 mm), smanji btn_letter_d", P0, B0);
  ok(h.tekst.includes("0.4"), "brojevi su izračunati iz parametara (tongue_t 1.2 − 0.8 = 0.4)");
  const g = prijedlog("GRESKA X / y: neka nova greška", P0, B0);
  ok(g && g.params.length === 0, "nepoznata GRESKA ima opći prijedlog");
  ok(prijedlog("bilo što drugo", P0, B0) === null, "poruka bez pravila nema prijedlog");
}
console.log(`\n${checks - fails}/${checks} provjera prošlo`);
process.exit(fails ? 1 : 0);
