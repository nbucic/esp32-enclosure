// Test profila: validacija ulaza, parsiranje issuea, URL stanje i cijeli tok issue → profil (bez GitHuba).
import { readFileSync } from "node:fs";
import { ucitajProfile, korijen } from "./pomocno.js";
import { validateProfile, slugify, izIssuea, kodirajHash, dekodirajHash, boardOf, commonMeta, boardMeta } from "../js/profil.js";
import { obradi } from "../scripts/profil-iz-issuea.mjs";
import { COMMON, BOARD_PARAMS, toDict } from "../js/parametri.js";
import { validateRaspored, sviKljucevi } from "../js/raspored.js";

let fails = 0;
const ok = (c, m) => { console.log(c ? "  ok:" : "  NE PROLAZI:", m); if (!c) fails++; };
const c6 = ucitajProfile().find((p) => p.key === "c6");
const kopija = () => JSON.parse(JSON.stringify(c6));
const nevaljan = (mut) => { const o = kopija(); mut(o); return validateProfile(o); };

console.log("Profili u repou");
ok(ucitajProfile().length >= 2, "svi profili iz profili/index.json su valjani");
const idx = JSON.parse(readFileSync(korijen("profili/index.json"), "utf8"));
ok(idx.every((f) => /^[a-z0-9-]+\.json$/.test(f)), "index.json sadrži samo sigurna imena datoteka");

console.log("\nMjerenje: vođenje po osima i 45° (Shift)");
{
  const { tockaNaPravcu, PRAVCI } = await import("../js/mjerenje.js");
  const r = tockaNaPravcu([0, 0, 0], [1, 0, 0], [5, 5, 5], [0, -Math.SQRT1_2, -Math.SQRT1_2]);
  ok(r && Math.abs(r.t - 5) < 1e-9 && Math.abs(r.tocka[0] - 5) < 1e-9 && Math.abs(r.tocka[1]) < 1e-9, "točka na osi X najbliža zraci");
  ok(tockaNaPravcu([0, 0, 0], [1, 0, 0], [0, 5, 5], [1, 0, 0]) === null, "paralelna zraka nema rješenja");
  ok(tockaNaPravcu([0, 0, 0], [1, 0, 0], [5, 5, 5], [0, Math.SQRT1_2, Math.SQRT1_2]) === null, "točka iza kamere se odbija");
  const M = await import("../js/mjerenje.js");
  // jedinična kocka kao juha trokuta -> točno 12 bridova, svaki duljine 1
  const v = [[0,0,0],[1,0,0],[1,1,0],[0,1,0],[0,0,1],[1,0,1],[1,1,1],[0,1,1]];
  const tri = [[0,2,1],[0,3,2],[4,5,6],[4,6,7],[0,1,5],[0,5,4],[1,2,6],[1,6,5],[2,3,7],[2,7,6],[3,0,4],[3,4,7]];
  const pos = new Float32Array(tri.flatMap((t) => t.flatMap((i) => v[i])));
  const bridovi = M.znacajniBridovi(pos);
  ok(bridovi.length === 12 && bridovi.every((b) => Math.abs(Math.hypot(b[3] - b[0], b[4] - b[1], b[5] - b[2]) - 1) < 1e-6), `kocka ima 12 značajnih bridova duljine 1 (${bridovi.length})`);
  const sp = M.spojiKolinearne([[0,0,0,1,0,0],[1,0,0,3,0,0],[3,0,0,3,2,0]]);
  ok(sp.length === 2 && sp.some((s) => Math.abs(Math.hypot(s[3] - s[0], s[4] - s[1], s[5] - s[2]) - 3) < 1e-9), "kolinearni segmenti se spajaju u jedan, kut ostaje");
  const pp = M.najblizeSegmenata([0,0,0],[4,0,0],[1,3,0],[3,3,0]);
  ok(Math.abs(pp.udaljenost - 3) < 1e-9 && Math.abs(pp.pa[0] - 2) < 1e-9, "paralelni bridovi: okomiti razmak u sredini preklapanja (3 mm)");
  const sk = M.najblizeSegmenata([0,0,0],[4,0,0],[2,5,-1],[2,5,1]);
  ok(Math.abs(sk.udaljenost - 5) < 1e-9, "mimoilazni bridovi: najkraći razmak 5 mm");
  const tb = M.najblizaNaSegmentu([5,2,0],[0,0,0],[4,0,0]);
  ok(Math.abs(tb.udaljenost - Math.hypot(1, 2)) < 1e-9 && tb.t === 1, "točka–brid: najbliži je kraj segmenta kad je okomica izvan");
  ok(PRAVCI.length === 9 && PRAVCI.every((p) => Math.abs(Math.hypot(...p.d) - 1) < 1e-9), "devet pravaca (osi + dijagonale 45° i 135°), svi jedinični");
}

console.log("\nRaspored parametara u sučelju (raspored.json)");
{
  const poznati = new Set([...COMMON.map((r) => r[0]), ...BOARD_PARAMS.map((r) => r[0]), "text", "usb1_text", "usb2_text"]);
  const v = validateRaspored(JSON.parse(readFileSync(korijen("raspored.json"), "utf8")), poznati);
  ok(v.ok, "raspored.json je valjan: " + v.errors.join("; "));
  const RASPORED = v.raspored;
  ok(!validateRaspored({ raspored: [{ id: "a", hr: "x", en: "x", parametri: ["ne_postoji"], podgrupe: [] }] }, poznati).ok, "nepoznat parametar se odbija");
  ok(!validateRaspored({ raspored: [{ id: "a", hr: "x", en: "x", parametri: [], podgrupe: [{ id: "b", hr: "y", en: "y", parametri: [], podgrupe: [{ id: "c", hr: "z", en: "z", parametri: [], podgrupe: [] }] }] }] }, poznati).ok, "ugnježđivanje dublje od podgrupe se odbija");
  ok(!validateRaspored({ raspored: [{ id: "a", hr: "x", en: "x", parametri: [], podgrupe: [] }, { id: "a", hr: "y", en: "y", parametri: [], podgrupe: [] }] }, poznati).ok, "dupli id grupe se odbija");
  const kljucevi = sviKljucevi(RASPORED);
  const ocekivano = [...COMMON.map((r) => r[0]).filter((k) => k !== "probni_build"), ...BOARD_PARAMS.map((r) => r[0]), "text", "usb1_text", "usb2_text"];
  ok(new Set(kljucevi).size === kljucevi.length, "nijedan parametar nije u rasporedu dvaput");
  ok([...kljucevi].sort().join() === [...ocekivano].sort().join(), "raspored sadrži točno sve parametre sučelja (bez nepoznatih i bez izostavljenih)");
  const ids = []; const skupi = (gs) => gs.forEach((g) => { ids.push(g.id); skupi(g.podgrupe); }); skupi(RASPORED);
  ok(new Set(ids).size === ids.length, "id-evi grupa su jedinstveni");
  ok(RASPORED.every((g) => g.hr && g.en && g.podgrupe.every((p) => p.hr && p.en && p.podgrupe.length === 0)), "sve grupe imaju HR i EN naziv, podgrupe se ne ugnježđuju");
}

console.log("\nValidacija");
ok(validateProfile(kopija()).ok, "valjan profil prolazi");
ok(!nevaljan((o) => { o.params.nepoznato = 1; }).ok, "nepoznat parametar se odbija");
ok(!nevaljan((o) => { o.pcb_l = 1; }).ok, "nepoznato polje se odbija");
ok(!nevaljan((o) => { o.params.pcb_l = "46"; }).ok, "broj kao tekst se odbija");
ok(!nevaljan((o) => { o.params.pcb_l = 1e9; }).ok, "broj izvan granica se odbija");
ok(!nevaljan((o) => { o.params.pcb_l = NaN; }).ok, "NaN se odbija");
ok(!nevaljan((o) => { delete o.params.led_x; }).ok, "nedostaje parametar → odbija se");
ok(!nevaljan((o) => { o.params.boot_dir = 45; }).ok, "smjer jezička samo 0/90/180/270");
ok(!nevaljan((o) => { o.status = "nesto"; }).ok, "nepoznat status se odbija");
ok(!nevaljan((o) => { o.name = "x`; rm -rf /"; }).ok, "ime sa specijalnim znakovima se odbija");
ok(!nevaljan((o) => { o.name = "<script>alert(1)</script>"; }).ok, "HTML u imenu se odbija");
ok(!nevaljan((o) => { o.key = "../../etc/passwd"; }).ok, "key s putanjom se odbija");
ok(!nevaljan((o) => { o.text = "ABCDEFGHIJKLMNOP"; }).ok, "predugačak tekst rešetke se odbija");
ok(!validateProfile(JSON.parse('{"schema":1,"__proto__":{"x":1}}')).ok, "__proto__ ne prolazi");
ok(!validateProfile(null).ok && !validateProfile([]).ok && !validateProfile("x").ok, "ne-objekti se odbijaju");
ok(slugify("ESP32-S3-DevKitC-1 klon, 2× USB-C (Hornaxsys N16R8)") === "esp32-s3-devkitc-1-klon-2x-usb", "slug: " + slugify("ESP32-S3-DevKitC-1 klon, 2× USB-C (Hornaxsys N16R8)"));
ok(slugify("Čćžšđ !!!") === "cczsd" && slugify("???") === "plocica", "slug: dijakritici i prazno");

console.log("\nParsiranje issuea");
const json = JSON.stringify({ ...c6, name: "Test ploca" }, null, 2);
const tijelo = (j) => `### JSON profila\n\n\`\`\`json\n${j}\n\`\`\`\n\n### Napomena\n\n_No response_`;
ok(izIssuea(tijelo(json)).ok, "obrazac s ``` ogradom");
ok(izIssuea(`### JSON profila\r\n\r\n${json}\r\n\r\n### Napomena\r\n\r\nx`).ok, "sirovi JSON, CRLF");
ok(!izIssuea("bez odjeljka").ok, "bez odjeljka → greška");
ok(!izIssuea(tijelo("{ nije json")).ok, "pokvaren JSON → greška");
ok(!izIssuea(tijelo(JSON.stringify({ a: "x".repeat(9000) }))).ok, "preveliki JSON → greška");
ok(!izIssuea(undefined).ok && !izIssuea(null).ok, "prazno tijelo → greška");

console.log("\nURL stanje");
const P = toDict(COMMON), B = boardOf(c6);
ok(kodirajHash({ profil: "c6", P, B, text: B.text, view: "case" }, P, B, B.text) === "#p=c6", "zadane vrijednosti → samo profil");
const P2 = { ...P, wall: 2.4 }, B2 = { ...B, boot_x: 14, text: "AB" };
const h = kodirajHash({ profil: "c6", P: P2, B: B2, text: "AB", view: "coupon" }, P, B, B.text);
const d = dekodirajHash(h);
ok(d.profil === "c6" && d.view === "coupon" && d.text === "AB" && d.P.wall === 2.4 && d.B.boot_x === 14, "kodiranje i dekodiranje: " + h);
const zl = dekodirajHash("#p=../x&P.wall=-5&P.nepoznato=1&B.pcb_l=99999&B.boot_x=abc&P.clr=0.3&text=<b>&v=hax&B.__proto__=1");
ok(dekodirajHash("#p=c6&usb1_text=COM&usb2_text=<b>").S.usb1_text === "COM" && dekodirajHash("#p=c6&usb2_text=<b>").S.usb2_text === undefined, "usb tekstovi u hashu: valjani prolaze, nevaljani se ignoriraju");
ok(zl.profil === null && zl.P.wall === undefined && zl.P.clr === 0.3 && zl.B.pcb_l === undefined && zl.B.boot_x === undefined && zl.text === null && zl.view === "case",
  "neispravni dijelovi URL-a se ignoriraju, ispravni ostaju");
ok(Object.keys(commonMeta).length > 30 && Object.keys(boardMeta).length === 28, "meta tablice popunjene");

console.log("\nTok issue → profil (obradi)");
const indeks = ["c6.json", "s3.json"];
let r = await obradi({ body: tijelo(json), brojIssuea: 42, indeks });
ok(r.ok && r.slug === "test-ploca", "valjan issue → profil, slug " + r.slug);
ok(r.ok && JSON.parse(r.datoteke["profili/test-ploca.json"]).status === "procjena", "status je uvijek procjena");
ok(r.ok && JSON.parse(r.datoteke["profili/index.json"]).includes("test-ploca.json"), "index.json dopunjen");
ok(r.ok && /Closes #42\s*$/.test(r.prTijelo), "PR zatvara issue (Closes #42)");
const tvrdi = JSON.stringify({ ...c6, name: "Test ploca", status: "provjereno", izvor: "`@evil` <img src=x> ``` pokvari" });
r = await obradi({ body: tijelo(tvrdi), brojIssuea: 7, indeks });
ok(r.ok && JSON.parse(r.datoteke["profili/test-ploca.json"]).status === "procjena", "predloženi 'provjereno' se spušta na procjenu");
ok(r.ok && !/[`@<>]/.test(r.prTijelo.split("Izvor (od predlagatelja): ")[1]?.split("\n")[0].slice(1, -1) ?? ""), "izvor u PR tijelu nema ` @ < >");
r = await obradi({ body: tijelo(json), brojIssuea: 1, indeks: [...indeks, "test-ploca.json"] });
ok(r.ok && r.slug === "test-ploca-2", "sudar imena → sufiks -2");
r = await obradi({ body: tijelo(JSON.stringify({ ...c6, name: "Los", params: { ...c6.params, pcb_l: 5000 } })), brojIssuea: 3, indeks });
ok(!r.ok && /pcb_l/.test(r.komentar), "mjere izvan granica → komentar bez PR-a");
r = await obradi({ body: "nema ničega", brojIssuea: 4, indeks });
ok(!r.ok && r.komentar.length > 10, "krivi issue → komentar");
// stari oblik profila (pin_x_last, row_inset) se pretvara u pin_count / pin_header_width
{
  const { pin_count, pin_header_width, ...ostalo } = c6.params;
  const stari = { ...c6, params: { ...ostalo, pin_x_last: 8.8 + 15 * 2.54, row_inset: 1.3 } };
  const v = validateProfile(stari);
  ok(v.ok && v.profile.params.pin_count === 15 && v.profile.params.pin_header_width === 2.54 && !("row_inset" in v.profile.params) && !("pin_x_last" in v.profile.params),
    "stari profil (pin_x_last, row_inset) → pin_count 15, pin_header_width 2.54");
  ok(!validateProfile({ ...c6, params: { ...c6.params, pin_count: 14.5 } }).ok, "pin_count mora biti cijeli broj");
}

// geometrija: profil čija kutija ne može nastati
r = await obradi({ body: tijelo(JSON.stringify({ ...c6, name: "Nemoguca", params: { ...c6.params, boot_x: 0, boot_y: 0, rst_x: 0, rst_y: 0, led_x: 150, pcb_l: 10 } })), brojIssuea: 5, indeks });
console.log("  (info) ekstremni profil:", r.ok ? "prošao provjeru geometrije" : r.komentar.split("\n")[2]);

process.exit(fails ? 1 : 0);
