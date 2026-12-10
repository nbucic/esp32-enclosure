// Test JS geometrije: invarijante + usporedba s Python referencom (testovi/referenca.json).
// Pokretanje: npm test
import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import Module from "manifold-3d";
import opentype from "opentype.js";
import { initManifold, ManifoldBackend, fontTextPolys, stats } from "../js/manifold_backend.js";
import { buildAll } from "../js/geometrija.js";
import { COMMON, toDict } from "../js/parametri.js";
import { boardOf } from "../js/profil.js";
import { ucitajProfile } from "./pomocno.js";

const PROFILES = ucitajProfile();

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
let fails = 0, checks = 0;
const ok = (cond, msg) => { checks++; if (!cond) { fails++; console.log("  NE PROLAZI:", msg); } else console.log("  ok:", msg); };
const near = (a, b, relTol, msg) => {
  const rel = Math.abs(a - b) / Math.max(Math.abs(b), 1e-9);
  ok(rel <= relTol, `${msg}: ${a.toFixed(3)} vs ${b.toFixed(3)} (odstupanje ${(rel * 100).toFixed(3)}%, dopušteno ${(relTol * 100).toFixed(2)}%)`);
};

const wasm = await initManifold(Module);
const font = opentype.loadSync(here("./fonts/DejaVuSans-Bold.ttf"));
const out = [], log = [];
const P = { ...toDict(COMMON), plat_full: 0 }; // Python referenca poznaje samo način "header na platformi"
const boards = {};
for (const pr of PROFILES) boards[pr.key] = boardOf(pr);
const layouts = buildAll(new ManifoldBackend(wasm, fontTextPolys(font), out), PROFILES, P, boards, (s) => log.push(s));

console.log("Invarijante");
ok(log.length === 0, `nema grešaka ni upozorenja u zapisu (${JSON.stringify(log)})`);

const ref = existsSync(here("./referenca.json")) ? JSON.parse(readFileSync(here("./referenca.json"), "utf8")) : null;

PROFILES.forEach((prof, i) => {
  console.log(`\n${prof.label} (${prof.name})`);
  const bodies = Object.fromEntries(out.filter((b) => b.comp === prof.name).map((b) => [b.name, b]));
  const refs = out.filter((b) => b.comp.startsWith(`Referenca ${prof.label} `));
  const dno = bodies.Dno.m, pok = bodies.Poklopac.m;
  const inter = dno.intersect(pok);
  ok(inter.volume() < 1e-6, `dno ∩ poklopac = ${inter.volume().toExponential(2)} mm³ (tijela se ne preklapaju)`);
  inter.delete();
  for (const [nm, m] of [["Dno", dno], ["Poklopac", pok]]) {
    let coll = 0;
    for (const r of refs) { const x = m.intersect(r.m); coll += x.volume(); x.delete(); }
    ok(coll < 1e-6, `${nm} ne koliđira s referentnim modelom pločice (${coll.toExponential(2)} mm³)`);
    const s = stats(m);
    ok(s.parts === 1, `${nm} je jedan komad (dijelova: ${s.parts})`);
  }

  if (!ref) return;
  const r = ref.kutije[prof.key];
  const g = layouts[i];
  for (const k of ["L", "W", "H", "Zsplit", "Zceil", "Zb"]) {
    const jsKey = { Zsplit: "Zsplit", Zceil: "Zceil", Zb: "Zb" }[k] ?? k;
    near(g[jsKey], r.layout[k], 1e-9, `layout ${k}`);
  }
  r.layout.latchXs.forEach((x, j) => near(g.latchXs[j], x, 1e-9, `latch x[${j}]`));
  g.ventField().forEach((x, j) => near(x, r.layout.ventField[j], 1e-9, `vent polje[${j}]`));
  // Dno nema teksta: mora se poklapati (gotovo) točno; poklopac ima tekst (font se razlikuje u izravnavanju krivulja).
  near(stats(dno).volume, r.tijela.Dno.volumen, 1e-6, "volumen Dno");
  near(stats(pok).volume, r.tijela.Poklopac.volumen, 5e-3, "volumen Poklopac");
  ok(stats(dno).genus === r.tijela.Dno.genus, `genus Dno ${stats(dno).genus} == ${r.tijela.Dno.genus}`);
  // slova rastu do okvira polja, pa JS i Python font (opentype vs matplotlib) mogu na dodiru razlikovati po koju rupu
  ok(Math.abs(stats(pok).genus - r.tijela.Poklopac.genus) <= 2, `genus Poklopac ${stats(pok).genus} ≈ ${r.tijela.Poklopac.genus} (±2)`);
});

console.log("\nVisina slova rešetke i provjera printabilnosti (vent_text_size, vent_rim)");
{
  const gradi = (extra, prof = PROFILES[0], bex = {}) => {
    const o = [], l = [];
    const be = new ManifoldBackend(wasm, fontTextPolys(font), o);
    buildAll(be, [prof], { ...P, ...extra }, { ...boards, [prof.key]: { ...boards[prof.key], ...bex } }, (x) => l.push(x));
    return { o, l, vent: o.vent, pok: o.find((b) => b.name === "Poklopac") };
  };
  const auto = gradi({});
  ok(auto.l.length === 0 && auto.vent.auto && auto.vent.fits, "automatska visina: bez poruka");
  ok(Math.abs(auto.vent.H - auto.vent.Hmax) < 1e-9 && auto.vent.H > 5, `automatska visina = najveća koja stane (${auto.vent.H.toFixed(2)} mm)`);
  const manji = gradi({ vent_text_size: auto.vent.Hmax * 0.8 });
  ok(manji.l.length === 0 && Math.abs(manji.vent.H - auto.vent.Hmax * 0.8) < 1e-9, "točna visina koja stane: bez poruka, točno tražena visina");
  const vece = gradi({ vent_text_size: auto.vent.Hmax * 1.5 });
  ok(vece.l.some((x) => x.includes("odrezan")) && !vece.l.some((x) => x.includes("NE MOZE")), "točna visina koja ne stane: samo poruka da je višak odrezan, bez blokade");
  ok(stats(vece.pok.m).parts === 1, "i tada je poklopac jedan komad (odrezan poljem)");
  const bezUtora = gradi({ vent_frame_w: 0 }), sUtorom = gradi({}), tankiUtor = gradi({ vent_frame_w: 0.4 });
  ok(Math.abs(sUtorom.pok.m.volume() - bezUtora.pok.m.volume()) > 1, "utor oko polja mijenja volumen poklopca");
  ok(tankiUtor.l.some((x) => x.includes("vent_frame_w") && x.includes("NE MOZE")), "utor tanji od 0.8 mm: NE MOZE SE PRINTATI");
  ok(stats(sUtorom.pok.m).parts === 1, "poklopac s utorom je jedan komad");
  const tanki = gradi({ vent_rim: 0.5 });
  ok(tanki.l.some((x) => x.includes("vent_rim") && x.includes("NE MOZE SE PRINTATI")), "rub tanji od 0.8 mm: NE MOZE SE PRINTATI");
  const rub1 = gradi({ vent_rim: 1.8 });
  ok(rub1.l.length === 0 && rub1.vent.Hmax > auto.vent.Hmax, `manji rub (1,8 mm) daje veća slova: ${rub1.vent.Hmax.toFixed(2)} > ${auto.vent.Hmax.toFixed(2)} mm`);
  const rub4 = gradi({ vent_rim: 4 });
  ok(rub4.vent.Hmax < auto.vent.Hmax, "veći rub daje manja slova");
  // izduženo polje: S3 bez tipki i LED-ice, pa rešetka ide gotovo cijelom dužinom poklopca
  const bezRupa = { btn_boot_on: 0, btn_rst_on: 0 };
  const s3 = gradi({ led_on: 0 }, PROFILES[1], bezRupa), s3rot = gradi({ led_on: 0, vent_text_angle: 90 }, PROFILES[1], bezRupa);
  ok(s3rot.l.length === 0 && s3rot.vent.Hmax < s3.vent.Hmax, `S3 (izduženo polje): tekst pod 90° ograničen kraćom stranom (${s3rot.vent.Hmax.toFixed(2)} < ${s3.vent.Hmax.toFixed(2)} mm)`);
  // polje rešetke ostaje u šupljini: ne dira nožice latcha ni stijenke
  const g = layouts[0], p = P, [fx0, fx1, fy0, fy1] = g.ventField();
  ok(fy0 >= g.Y0 + p.wall + p.clr + p.latch_t + p.vent_rim - 1e-9 && fy1 <= g.Y0 + g.W - (p.wall + p.clr + p.latch_t + p.vent_rim) + 1e-9, "polje rešetke drži rub od nožica latcha");
  ok(fx1 <= g.L - p.wall - p.vent_rim + 1e-9, "polje rešetke drži rub od zadnje stijenke");
}

console.log("\nAntena vani (ant_out) i tekst ---");
{
  const gradiA = (extra, prof = PROFILES[0]) => {
    const o = [], l = [];
    const lay = buildAll(new ManifoldBackend(wasm, fontTextPolys(font), o), [prof], { ...P, ...extra }, boards, (x) => l.push(x));
    return { o, l, g: lay[0], dno: o.find((b) => b.name === "Dno"), pok: o.find((b) => b.name === "Poklopac") };
  };
  for (const prof of PROFILES) {
    const unutra = gradiA({}, prof), vani = gradiA({ ant_out: 1 }, prof);
    const b = boards[prof.key];
    near(unutra.g.L - vani.g.L, b.mod_ovh, 1e-9, `${prof.label}: kutija je kraća za mod_ovh`);
    ok(vani.l.length === 0, `${prof.label}: antena vani bez poruka`);
    ok(stats(vani.pok.m).parts === 1 && stats(vani.dno.m).parts === 1, `${prof.label}: dno i poklopac su po jedan komad`);
    ok(vani.pok.m.volume() < unutra.pok.m.volume() && vani.dno.m.volume() < unutra.dno.m.volume(), `${prof.label}: oba dijela su manja`);
    const [x0, x1] = vani.g.latchXs;
    ok(x0 > P.wall + P.latch_w / 2 && x1 < vani.g.L - P.wall - P.latch_w / 2 && x1 - x0 > P.latch_w, `${prof.label}: latchevi unutar kutije (${x0.toFixed(1)}, ${x1.toFixed(1)})`);
    // prorez: sonda na mjestu antenskog dijela (debljina ant_t) mora biti prazna u dnu; poklopac zid ostaje cjelovit
    const my = vani.g.by(b.pcb_w / 2), xs = vani.g.L - P.wall / 2;
    const sonda = wasm.Manifold.cube([P.wall * 0.8, b.mod_w, b.ant_t * 0.8], true).translate([xs, my, vani.g.Zpcbt + b.ant_t / 2]);
    const presjek = sonda.intersect(vani.dno.m), vD = presjek.volume();
    sonda.delete(); presjek.delete();
    ok(vD < 1e-6, `${prof.label}: prorez za antenu (debljina ${b.ant_t} mm) je prazan u dnu`);
    const viSonda = wasm.Manifold.cube([P.wall * 0.8, b.mod_w, 0.5], true).translate([xs, my, vani.g.Zpcbt + b.ant_t + P.ant_slot_clr + 1.0]);
    const viP = viSonda.intersect(vani.pok.m), viD = viSonda.intersect(vani.dno.m);
    ok(viP.volume() > 1 || viD.volume() > 1, `${prof.label}: iznad antenskog proreza ostaje stijenka (prorez je tanak)`);
    viSonda.delete(); viP.delete(); viD.delete();
    const bezProreza = gradiA({ ant_out: 1, ant_slot_clr: 0 }, prof);
    ok(bezProreza.dno.m.volume() >= vani.dno.m.volume() - 1e-6, `${prof.label}: veća zračnost ne dodaje materijal`);
  }
  const crtice = gradiA({}, PROFILES[0]);
  const o2 = [], l2 = [];
  buildAll(new ManifoldBackend(wasm, fontTextPolys(font), o2), [PROFILES[0]], P, { ...boards, [PROFILES[0].key]: { ...boards[PROFILES[0].key], text: "---" } }, (x) => l2.push(x));
  const pc = o2.find((b) => b.name === "Poklopac");
  ok(l2.length === 0 && stats(pc.m).parts === 1 && Math.abs(pc.m.volume() - crtice.pok.m.volume()) > 1, "tekst --- ispunjava polje samo rešetkom (bez poruka, jedan komad, drukčije od teksta)");
  ok(o2.vent === undefined, "tekst --- ne računa visinu slova");
  const gradiT = (tekst) => {
    const o = [];
    buildAll(new ManifoldBackend(wasm, fontTextPolys(font), o), [PROFILES[0]], P, { ...boards, [PROFILES[0].key]: { ...boards[PROFILES[0].key], text: tekst } }, () => {});
    return { v: o.find((b) => b.name === "Poklopac").m.volume(), vent: o.vent };
  };
  const prazan = gradiT(""), oznaka = gradiT(PROFILES[0].label), samoRešetka = gradiT("---");
  ok(Math.abs(prazan.v - oznaka.v) < 1e-9 && prazan.vent !== undefined, "prazan tekst ispisuje oznaku pločice (isto kao upisana oznaka)");
  ok(Math.abs(samoRešetka.v - prazan.v) > 1 && samoRešetka.vent === undefined, "samo --- daje rešetku bez slova");
}

console.log("\nPostavke printera (nozzle, bridge_max)");
{
  const gradiPr = (extra) => {
    const l = [], o = [];
    buildAll(new ManifoldBackend(wasm, fontTextPolys(font), o), [PROFILES[0]], { ...P, ...extra }, boards, (x) => l.push(x));
    return l;
  };
  ok(gradiPr({}).length === 0, "zadani Ender 3 (mlaznica 0.4): bez poruka");
  ok(gradiPr({ nozzle: 0.8 }).some((x) => x.includes("NE MOZE") && x.includes("1.6")), "mlaznica 0.8: tanki dijelovi javljaju NE MOZE SE PRINTATI (najmanje 1.6 mm)");
  ok(gradiPr({ nozzle: 0.2, vent_rim: 1.0, vent_frame_w: 0.4 }).length === 0, "mlaznica 0.2: tanji rubovi (rub 1 mm, utor 0.4 mm) su dopušteni");
  ok(gradiPr({ ant_out: 1 }).length === 0, "prorez za antenu 18.8 mm uz zadano premoštenje 20: bez poruka");
  ok(gradiPr({ ant_out: 1, bridge_max: 10 }).some((x) => x.includes("premošćuje")), "premoštenje 10 mm: prorez za antenu javlja NE MOZE SE PRINTATI");
}

console.log("\nBez gumba i LED-ice (btn_boot_on, btn_rst_on, led_on)");
{
  // btn_boot_on / btn_rst_on su parametri pločice, led_on je zajednički
  const gradiG = (extra) => {
    const o = [], l = [];
    const bex = {}, pex = {};
    for (const [k, v] of Object.entries(extra)) (k.startsWith("btn_") ? bex : pex)[k] = v;
    const q = PROFILES[0];
    const lay = buildAll(new ManifoldBackend(wasm, fontTextPolys(font), o), [q], { ...P, ...pex }, { [q.key]: { ...boards[q.key], ...bex } }, (x) => l.push(x));
    return { l, g: lay[0], pok: o.find((b) => b.name === "Poklopac") };
  };
  const svi = gradiG({}), bezG = gradiG({ btn_boot_on: 0, btn_rst_on: 0 }), bezB = gradiG({ btn_boot_on: 0 }), bezR = gradiG({ btn_rst_on: 0 }), bezL = gradiG({ led_on: 0 }), nista = gradiG({ btn_boot_on: 0, btn_rst_on: 0, led_on: 0 });
  ok(bezG.l.length === 0 && bezL.l.length === 0 && nista.l.length === 0, "isključeni gumbi i/ili LED: bez poruka");
  ok(bezG.pok.m.volume() > svi.pok.m.volume(), "bez gumba poklopac ima više materijala (nema U-proreza)");
  ok(bezB.pok.m.volume() > svi.pok.m.volume() && bezR.pok.m.volume() > svi.pok.m.volume() && bezG.pok.m.volume() > bezB.pok.m.volume(), "svaka tipka se isključuje zasebno (BOOT, RST), obje daju najviše materijala");
  ok(bezB.l.length === 0 && bezR.l.length === 0, "jedna isključena tipka: bez poruka");
  const jedna = (x) => stats(x.pok.m).parts === 1;
  ok(jedna(bezG) && jedna(bezL) && jedna(nista), "u svim kombinacijama poklopac je jedan komad");
  const [a0] = svi.g.ventField(), [b0] = nista.g.ventField();
  ok(b0 < a0 - 5, `bez gumba i LED-ice polje rešetke počinje ranije (${b0.toFixed(1)} < ${a0.toFixed(1)} mm)`);
  ok(Math.abs(b0 - (P.wall + P.vent_rim)) < 1e-9, "polje počinje uz prednju stijenku + vent_rim");
  // jezičci koji se preklapaju: greška (poklopac bi se raspao); s jednom isključenom tipkom nema provjere
  const s3p = PROFILES.find((x) => x.key === "s3");
  const preklop = (bex) => { const l = []; buildAll(new ManifoldBackend(wasm, fontTextPolys(font), []), [s3p], { ...P, probni_build: 0 }, { s3: { ...boardOf(s3p), boot_x: 28.5, rst_x: 33.5, boot_y: 8.5, rst_y: 8.5, boot_dir: 0, rst_dir: 180, ...bex } }, (x) => l.push(x)); return l; };
  ok(preklop({ btn_boot_on: 1, btn_rst_on: 1 }).some((m) => m.includes("NE MOZE SE PRINTATI") && m.includes("BOOT i RST se preklapaju")), "jezičci koji se preklapaju: greška (ne može se printati)");
  ok(preklop({ btn_boot_on: 0, btn_rst_on: 1 }).length === 0, "ista mjesta, BOOT isključen u profilu: bez poruka");
}

console.log("\nKut teksta rešetke (vent_text_angle)");
for (const ang of [30, 90, 315]) {
  const o3 = [], l3 = [];
  buildAll(new ManifoldBackend(wasm, fontTextPolys(font), o3), PROFILES, { ...P, vent_text_angle: ang }, boards, (x) => l3.push(x));
  const base = out.find((b) => b.name === "Poklopac");
  const rot = o3.find((b) => b.name === "Poklopac");
  ok(l3.length === 0 && stats(rot.m).parts === 1, `${ang}°: poklopac je jedan komad, bez poruka`);
  ok(Math.abs(stats(rot.m).volume - stats(base.m).volume) > 0.1, `${ang}°: rešetka se razlikuje od one pod 0°`);
}

console.log("\nProbni latch");
const probni = out.filter((b) => b.comp === "Probni latch");
ok(probni.length === 2, "dva tijela (zid + vrh)");
for (const b of probni) {
  ok(stats(b.m).parts === 1, `${b.name} je jedan komad`);
  if (ref) {
    // brojevi na vrhu su u Pythonu pravokutnici, ovdje pravi tekst: dopušteno malo odstupanje
    const tol = b.name === "Probni_vrh" ? 0.02 : 1e-6;
    near(stats(b.m).volume, ref.probni[b.name].volumen, tol, `volumen ${b.name}`);
  }
}

console.log("\nSlova B/R u jezičcima i natpisi uz USB");
{
  const gradi2 = (ex, bex = {}) => {
    const o = [], l = [];
    const bb = Object.fromEntries(PROFILES.map((q) => [q.key, { ...boards[q.key], ...bex }]));
    buildAll(new ManifoldBackend(wasm, fontTextPolys(font), o), PROFILES, { ...P, ...ex }, bb, (x) => l.push(x));
    return { o, l };
  };
  const vol = (r, comp, ime) => stats(r.o.find((b) => b.comp === comp && b.name === ime).m);
  const bez = gradi2({ btn_letter_on: 0 }), sa = gradi2({});
  PROFILES.forEach((q) => {
    const a = vol(bez, q.name, "Poklopac"), b = vol(sa, q.name, "Poklopac");
    ok(a.volume - b.volume > 2 && a.volume - b.volume < 40, `${q.label}: slova u jezičcima uklanjaju malo materijala (${(a.volume - b.volume).toFixed(1)} mm³)`);
    ok(b.parts === 1, `${q.label}: poklopac sa slovima je jedan komad`);
  });
  ok(sa.l.length === 0, "zadano: slova bez upozorenja");
  ok(gradi2({ btn_letter_d: 0.6 }).l.some((m) => m.includes("NE MOZE SE PRINTATI")), "preduboko slovo u jezičku blokira printanje");
  ok(gradi2({ tongue_w: 3 }).l.some((m) => m.includes("premalo za mlaznicu")), "preusko jezičak: upozorenje da je potez pretanak");
  // bez tipki slova ne mijenjaju poklopac (isključena tipka nema ni slovo)
  const bezT = { btn_boot_on: 0, btn_rst_on: 0 };
  const bezTsa = gradi2({}, bezT), bezTbez = gradi2({ btn_letter_on: 0 }, bezT);
  ok(PROFILES.every((q) => Math.abs(vol(bezTsa, q.name, "Poklopac").volume - vol(bezTbez, q.name, "Poklopac").volume) < 1e-6), "isključena tipka nema ni slovo");
  const nat0 = gradi2({}), nat1 = gradi2({ usb_label_on: 1 });
  PROFILES.forEach((q) => {
    const a = vol(nat0, q.name, "Dno"), b = vol(nat1, q.name, "Dno");
    ok(a.volume - b.volume > 5 && b.parts === 1, `${q.label}: natpisi uz USB uklanjaju materijal sa stijenke dna (${(a.volume - b.volume).toFixed(1)} mm³), dno je jedan komad`);
  });
  const prazno = gradi2({ usb_label_on: 1 }, { usb1_text: "", usb2_text: "" });
  PROFILES.forEach((q) => ok(Math.abs(vol(prazno, q.name, "Dno").volume - vol(nat0, q.name, "Dno").volume) < 1e-6, `${q.label}: prazni natpisi ne diraju dno`));
  {
    // predug tekst: poravnat prema van, 1 mm od središta kutije, unutar kutije; kratak ostaje centriran na konektoru
    const q = PROFILES[1], Bq = boards[q.key];
    const gl = (txt) => {
      const x0 = gradi2({ usb_label_on: 0 }, { usb1_text: "", usb2_text: "" }), x1 = gradi2({ usb_label_on: 1 }, { usb1_text: txt, usb2_text: "" });
      const a = x0.o.find((b) => b.comp === q.name && b.name === "Dno").m, b = x1.o.find((b) => b.comp === q.name && b.name === "Dno").m;
      const razlika = a.subtract(b).boundingBox();
      return [razlika.min[1], razlika.max[1]];
    };
    const y0 = layouts[1].Y0, W = layouts[1].W, sred = y0 + W / 2, usb = layouts[1].by(Bq.usb1_y);
    const [k0, k1] = gl("AB");
    ok(Math.abs((k0 + k1) / 2 - usb) < 0.05, `kratak natpis ostaje centriran na USB (${((k0 + k1) / 2).toFixed(2)} vs ${usb.toFixed(2)})`);
    const [d0, d1] = gl("ABCDEFGHIJ");
    ok(d1 <= sred - 1 + 0.01 && d1 >= sred - 1 - 0.3 && d0 >= y0 + 1 - 0.01 && d1 - d0 > 9, `predug natpis je poravnat prema van: ${d0.toFixed(2)}..${d1.toFixed(2)} (središte ${sred.toFixed(2)})`);
  }
  ok(gradi2({ usb_label_on: 1, usb_label_d: 1.5 }).l.some((m) => m.includes("predubok")), "preduboki natpis u stijenku: upozorenje");
}

console.log("\nPločica na platformi (plat_full, zadano) i širina utora");
{
  const sp = (ex) => { const o = [], l = []; buildAll(new ManifoldBackend(wasm, fontTextPolys(font), o), PROFILES, { ...toDict(COMMON), ...ex }, boards, (x) => l.push(x)); return { o, l }; };
  const puna = sp({}), uska = sp({ plat_full: 0 });
  PROFILES.forEach((q) => {
    const dp = puna.o.find((b) => b.comp === q.name && b.name === "Dno").m, du = uska.o.find((b) => b.comp === q.name && b.name === "Dno").m;
    const refs = puna.o.filter((b) => b.comp.startsWith(`Referenca ${q.label} `));
    let coll = 0;
    for (const r of refs) { const x = dp.intersect(r.m); coll += x.volume(); x.delete(); }
    ok(coll < 1e-6, `${q.label}: dno s pločicom na platformi ne koliđira s referentnim modelom (${coll.toExponential(2)} mm³)`);
    ok(stats(dp).parts === 1, `${q.label}: dno je jedan komad`);
    ok(Math.abs(stats(dp).volume - stats(du).volume) > 50, `${q.label}: oblik platforme se razlikuje od načina "samo header" (${stats(dp).volume.toFixed(0)} vs ${stats(du).volume.toFixed(0)} mm³)`);
    const bb = dp.boundingBox();
    ok(bb.max[2] < layouts[0].Zsplit + layouts[0].lipH + 1, `${q.label}: visina dna razumna`);
  });
  ok(puna.l.length === 0, `zadano (plat_full 1): bez poruka (${JSON.stringify(puna.l)})`);
  ok(sp({ pin_ch_w: 2.6 }).l.some((m) => m.includes("pin_ch_w") && m.includes("plat_full = 1")), "preuzak utor za header (plat_full 1): upozorenje");
  ok(sp({ pin_ch_w: 2.6, plat_full: 0 }).l.every((m) => !m.includes("pin_ch_w")), "isti pin_ch_w 2.6 uz plat_full 0 (samo nožice): bez upozorenja");
  const lP = buildAll(new ManifoldBackend(wasm, fontTextPolys(font), []), PROFILES, toDict(COMMON), boards, () => {});
  ok(lP[0].chW === 3.2 && lP[0].chWAuto, "pin_ch_w 0 uz plat_full 1: automatski 3.2 mm");
  ok(layouts[0].chW === 1.6, "pin_ch_w 0 uz plat_full 0: automatski 1.6 mm (kao pin_ch_w u Python referenci)");
  const lR = buildAll(new ManifoldBackend(wasm, fontTextPolys(font), []), PROFILES, { ...toDict(COMMON), pin_ch_w: 2.0 }, boards, () => {});
  ok(lR[0].chW === 2.0 && !lR[0].chWAuto, "upisana vrijednost vrijedi bez obzira na plat_full");
}

if (!ref) console.log("\n(testovi/referenca.json ne postoji: preskočena usporedba s Pythonom; generiraj s python3 alati/referenca.py)");
// red nožica dulji od PCB-a: upozorenje u oba načina platforme, ispravan red bez upozorenja
console.log("\nRed nožica preko ruba PCB-a (pin_x0 + pin_count × pin_header_width > pcb_l)");
{
  const c6p = PROFILES.find((x) => x.key === "c6");
  const redLog = (bex, pex = {}) => {
    const l = [];
    buildAll(new ManifoldBackend(wasm, fontTextPolys(font), []), [c6p], { ...P, probni_build: 0, ...pex }, { c6: { ...boardOf(c6p), ...bex } }, (s) => l.push(s));
    return l.filter((m) => m.includes("Red nožica izlazi preko ruba PCB-a"));
  };
  const pcb = c6p.params.pcb_l, w = c6p.params.pin_header_width;
  const stane = { pin_x0: 1, pin_count: Math.floor((pcb - 1) / w) };
  const predug = { pin_x0: 1, pin_count: stane.pin_count + 1 };
  for (const [ime, pex] of [["utor (plat_full = 1)", {}], ["utor (plat_full = 0)", { plat_full: 0 }]]) {
    ok(redLog(stane, pex).length === 0, `${ime}: ${stane.pin_count} nožica od pin_x0 1 stane, bez upozorenja`);
    const l = redLog(predug, pex);
    const kraj = Number((1 + predug.pin_count * w).toFixed(2));
    ok(l.length === 1 && l[0].includes(`= ${kraj} > pcb_l ${pcb}`), `${ime}: ${predug.pin_count} nožica daje jedno upozorenje s brojevima (${JSON.stringify(l)})`);
  }
  ok(redLog({ pin_x0: pcb - stane.pin_count * w + 0.04, pin_count: stane.pin_count }).length === 0, "unutar tolerancije 0.05 mm nema upozorenja");
}

console.log(`\n${checks - fails}/${checks} provjera prošlo`);
process.exit(fails ? 1 : 0);
