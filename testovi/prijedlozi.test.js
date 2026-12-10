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
  "red nožica predug": {},
};
const sve = new Set();
for (const [ime, ex] of Object.entries(scenariji)) {
  const bex = ime === "natpis predug" ? { usb1_text: "NATPISDUGIX", usb2_text: "ABCDEFGHIJKL" }
    : ime === "red nožica predug" ? { pin_count: 30 } : {};
  const r = poruke(ex, bex);
  for (const m of r.l) sve.add(m + "\u0000" + ime);
  ok(r.l.length > 0 || ime === "tekst prevelik", `scenarij "${ime}" daje poruke (${r.l.length})`);
}
// jezičci preblizu: dvije tipke jedna uz drugu
{
  const b = PROFILES[1].key;
  const r = poruke({}, { boot_x: 28.4, rst_x: 33.7, boot_dir: 90, rst_dir: 90, btn_boot_on: 1, btn_rst_on: 1 });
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
  // red nožica: 8.8 + 15 × 2.54 = 46.9 > 46.55 -> pin_x0 najviše 46.55 − 38.1 = 8.45; pin_count najviše floor(37.8 / 2.54) = 14
  const Bn = { ...B0, pcb_l: 46.55, pin_x0: 8.8, pin_count: 15, pin_header_width: 2.54 };
  const msg = "X: Red nožica izlazi preko ruba PCB-a: pin_x0 + pin_count × pin_header_width = 46.9 > pcb_l 46.55";
  const hr = prijedlog(msg, P0, Bn, "hr"), en = prijedlog(msg, P0, Bn, "en");
  ok(hr.tekst.includes("pin_x0 na najviše 8.45 mm") && hr.tekst.includes("pin_count na najviše 14"), `[hr] red nožica: 8.45 mm i 14 nožica (${hr.tekst})`);
  ok(en.tekst.includes("pin_x0 to at most 8.45 mm") && en.tekst.includes("pin_count to at most 14"), "[en] red nožica: 8.45 mm i 14 nožica");
  const Bv = { ...Bn, pin_count: 19 };
  ok(prijedlog(msg, P0, Bv, "hr").tekst.includes("19 nožica ne stane ni uz pin_x0 = 0"), "red nožica dulji od pločice: kaže da ne stane ni od ruba");
}
console.log(`\n${checks - fails}/${checks} provjera prošlo`);
process.exit(fails ? 1 : 0);
