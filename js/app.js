// Sučelje: izbornik profila, parametri, 3D pregled, izvoz.
import Module from "../vendor/manifold/manifold.js";
import opentype from "../vendor/opentype/opentype.module.js";
import { initManifold } from "./manifold_backend.js";
import { COMMON, BOARD_PARAMS, toDict } from "./parametri.js";
import { validateRaspored } from "./raspored.js";
import { validateProfile, boardOf, slugify, kodirajHash, dekodirajHash, commonRange, TEKST_KLJUCEVI } from "./profil.js";
import { izgradi, izgradiProbni, oslobodi } from "./gradnja.js";
import { Pregled } from "./pregled.js";
import { prijedlog } from "./prijedlozi.js";
import { meshOf, forPrint, stlBinary, threeMF, download } from "./izvoz.js";
import { t, setLang, getLang, applyStatic, opis } from "./i18n.js";

const $ = (s) => document.querySelector(s);
const REPO = "nbucic/esp32-enclosure";
const state = {
  profil: null,
  P: toDict(COMMON),
  boards: {},
  view: "case", explode: false, section: false, sectionAxis: 1, sectionPos: 0.5, showRef: true,
};
const defaults = { P: JSON.parse(JSON.stringify(state.P)), boards: {} };
const commonMeta = Object.fromEntries(COMMON.map(([k, v, u, d]) => [k, { u, d }]));
let RASPORED = []; // grupe i podgrupe parametara iz raspored.json
let PROFILES = []; // provjereni profili iz profili/*.json (+ učitani iz datoteke)
const prof = () => PROFILES.find((p) => p.key === state.profil);

function dodajProfil(p) {
  const i = PROFILES.findIndex((q) => q.key === p.key);
  if (i >= 0) PROFILES[i] = p; else PROFILES.push(p);
  state.boards[p.key] = boardOf(p);
  defaults.boards[p.key] = JSON.parse(JSON.stringify(boardOf(p)));
}

let wasm, font, pregled;
let rez = null, probni = null, probniDirty = true;
let timer = null;
let extraPoruke = []; // greške učitavanja JSON-a i slično

// ---------- tema i jezik ----------
function postaviTemu(th) {
  document.documentElement.dataset.theme = th;
  localStorage.setItem("tema", th);
  $("#tema").title = th === "dark" ? t("theme_light") : t("theme_dark");
  pregled?.set({ theme: th });
}
$("#tema").addEventListener("click", () => {
  postaviTemu(document.documentElement.dataset.theme === "dark" ? "light" : "dark");
});

function kockaLabele() {
  const o = {};
  for (const k of ["top", "bottom", "front", "back", "left", "right"]) o[k] = t("cube_" + k);
  pregled?.set({ labele: o, mTekst: { naslov: t("measure_title"), obrisi: t("measure_clear"), obrisiJednu: t("measure_delete"), pomoc: t("measure_help"), vrh: t("m_vrh"), sredina: t("m_sredina"), ploha: t("m_ploha"), kut: t("m_kut"), brid: t("m_brid") } });
}

function postaviJezik(l) {
  setLang(l);
  localStorage.setItem("jezik", getLang());
  for (const b of document.querySelectorAll("#jezik button")) b.setAttribute("aria-pressed", String(b.dataset.lang === getLang()));
  applyStatic();
  gradiParametre();
  gradiProfile();
  osvjeziStatus();
  postaviTemu(document.documentElement.dataset.theme);
  kockaLabele();
  prikaziPoruke();
  prikaziMjere();
}
for (const b of document.querySelectorAll("#jezik button")) b.addEventListener("click", () => postaviJezik(b.dataset.lang));

// ---------- sučelje parametara ----------
const SMJEROVI = new Set(["boot_dir", "rst_dir"]);
/** Kut jezička svede na 0, 90, 180 ili 270 (npr. -90 → 270, 100 → 90, 360 → 0). */
const normalizirajSmjer = (v) => ((Math.round(v / 90) * 90) % 360 + 360) % 360;
const LOGICKI = new Set(["ant_out", "btn_boot_on", "btn_rst_on", "led_on", "btn_letter_on", "usb_label_on", "tst_mode", "plat_full"]);
// registar polja: isti parametar može biti u lijevom panelu i u plutajućim prozorima; promjena se odmah prenosi na sve
const veze = [];
function sinkroniziraj(key, od) {
  for (const e of veze) {
    if (e.key !== key || e === od) continue;
    if (e.bool) e.inp.checked = e.store[key] >= 0.5; else e.inp.value = e.store[key];
    if (e.def !== undefined) e.wrap.classList.toggle("izmijenjen", e.store[key] !== e.def);
  }
}
function ukloniVeze(vlasnik) { for (let i = veze.length - 1; i >= 0; i--) if (veze[i].vlasnik === vlasnik) veze.splice(i, 1); }

function polje(key, val, unit, desc, store, def, vlasnik = "lijevo") {
  const wrap = document.createElement("label");
  wrap.className = "par";
  wrap.innerHTML = `<span class="opis"></span><span class="kljuc"></span><span class="unos"><input type="number" step="any"><span class="jed"></span></span>`;
  wrap.querySelector(".opis").textContent = desc;
  wrap.querySelector(".kljuc").textContent = key;
  wrap.querySelector(".jed").textContent = unit === "deg" ? "°" : unit;
  const inp = wrap.querySelector("input");
  const bool = LOGICKI.has(key); // 0/1 parametar kao potvrdni okvir
  const e = { key, inp, wrap, def, store, bool, vlasnik };
  veze.push(e);
  if (bool) {
    inp.type = "checkbox";
    inp.checked = val >= 0.5;
    const oz = () => wrap.classList.toggle("izmijenjen", (inp.checked ? 1 : 0) !== def);
    oz();
    inp.addEventListener("change", () => { store[key] = inp.checked ? 1 : 0; oz(); sinkroniziraj(key, e); zatrazi(); });
    return wrap;
  }
  inp.value = val;
  const smjer = SMJEROVI.has(key); // smjer jezička: samo 0, 90, 180, 270 (inače se profil ne može spremiti)
  if (smjer) inp.step = 90;
  const oznaci = () => wrap.classList.toggle("izmijenjen", Number(inp.value) !== def);
  oznaci();
  inp.addEventListener("change", () => {
    let v = Number(inp.value);
    if (inp.value.trim() === "" || !Number.isFinite(v)) { inp.value = store[key]; return; }
    if (smjer) { v = normalizirajSmjer(v); inp.value = v; }
    store[key] = v;
    oznaci();
    sinkroniziraj(key, e);
    zatrazi();
  });
  return wrap;
}

const bmeta = Object.fromEntries(BOARD_PARAMS.map((r) => [r[0], r]));
function napraviRedak(k, vlasnik = "lijevo") {
  const B = state.boards[state.profil];
  if (TEKST_KLJUCEVI.includes(k)) return tekstPolje(B, vlasnik, k); // tekstovi su postavke pločice
  if (bmeta[k]) {
    const [, u, d] = bmeta[k];
    return polje(k, B[k], u, opis(k, d), B, defaults.boards[state.profil][k], vlasnik);
  }
  const m = commonMeta[k];
  return polje(k, state.P[k], m.u, opis(k, m.d), state.P, defaults.P[k], vlasnik);
}

function grupa(naslov, otvoreno) {
  const d = document.createElement("details");
  d.open = otvoreno;
  d.innerHTML = `<summary></summary><div></div>`;
  d.querySelector("summary").textContent = naslov;
  return d;
}

function nadiGrupu(id, gs = RASPORED) {
  for (const g of gs) {
    if (g.id === id) return g;
    const x = nadiGrupu(id, g.podgrupe);
    if (x) return x;
  }
  return null;
}

function gradiParametre() {
  const root = $("#parametri");
  const otvorene = new Set([...root.querySelectorAll("details")].filter((d) => d.open).map((d) => d.dataset.id));
  const prvi = root.children.length === 0;
  root.textContent = "";
  ukloniVeze("lijevo");
  const jezik = getLang();
  const crtaj = (g, razina) => {
    const d = grupa(g[jezik] ?? g.hr, prvi ? g.otvoreno : otvorene.has(g.id));
    d.dataset.id = g.id;
    if (razina > 0) {
      d.classList.add("podgrupa");
      const b = document.createElement("button"); // ikona: izdvoji podgrupu u plutajući prozor
      b.type = "button"; b.className = "izdvoji"; b.dataset.id = g.id; b.textContent = "↗";
      b.title = b.ariaLabel = t("popout");
      b.hidden = plutajuci.has(g.id);
      b.addEventListener("click", (ev) => { ev.preventDefault(); ev.stopPropagation(); otvoriPlutajuci(g.id); });
      d.querySelector("summary").appendChild(b);
    }
    const sadrzaj = d.querySelector("div");
    for (const k of g.parametri) sadrzaj.appendChild(napraviRedak(k));
    for (const p of g.podgrupe) sadrzaj.appendChild(crtaj(p, razina + 1));
    return d;
  };
  for (const g of RASPORED) root.appendChild(crtaj(g, 0));
  for (const f of [...plutajuci.values()]) napuniPlutajuci(f);
}

// ---------- plutajući prozori podgrupa ----------
const plutajuci = new Map(); // id podgrupe -> {id, okno}
let zIndeks = 30;
function povlacenje(okno) {
  const zag = okno.querySelector("header");
  let pomak = null;
  okno.addEventListener("pointerdown", () => { okno.style.zIndex = ++zIndeks; });
  zag.addEventListener("pointerdown", (e) => {
    if (e.target.closest("button")) return;
    const r = okno.getBoundingClientRect();
    pomak = { dx: e.clientX - r.left, dy: e.clientY - r.top };
    okno.style.left = r.left + "px"; okno.style.top = r.top + "px"; okno.style.right = "auto";
    zag.setPointerCapture(e.pointerId);
  });
  zag.addEventListener("pointermove", (e) => {
    if (!pomak) return;
    const r = okno.getBoundingClientRect();
    okno.style.left = Math.min(Math.max(0, e.clientX - pomak.dx), innerWidth - r.width) + "px";
    okno.style.top = Math.min(Math.max(0, e.clientY - pomak.dy), innerHeight - 40) + "px";
  });
  const kraj = () => { pomak = null; };
  zag.addEventListener("pointerup", kraj);
  zag.addEventListener("pointercancel", kraj);
}
function ikonaIzdvoji(id, vidljiva) {
  for (const b of document.querySelectorAll(".izdvoji")) if (b.dataset.id === id) b.hidden = !vidljiva;
}
function napuniPlutajuci(f) {
  const g = nadiGrupu(f.id);
  if (!g) { zatvoriPlutajuci(f.id); return; }
  ukloniVeze(f.id);
  f.okno.querySelector("h3").textContent = g[getLang()] ?? g.hr;
  const tijelo = f.okno.querySelector(".pr-tijelo");
  tijelo.textContent = "";
  for (const k of g.parametri) tijelo.appendChild(napraviRedak(k, f.id));
}
function zatvoriPlutajuci(id) {
  const f = plutajuci.get(id);
  if (!f) return;
  ukloniVeze(id);
  f.okno.remove();
  plutajuci.delete(id);
  ikonaIzdvoji(id, true);
}
function otvoriPlutajuci(id) {
  if (plutajuci.has(id)) return;
  const okno = document.createElement("aside");
  okno.className = "pr-okno plutajuci";
  okno.innerHTML = `<header><h3></h3><span><button type="button" class="p-min" aria-label="Minimize">&#8211;</button><button type="button" class="p-zatvori" aria-label="Close">&#215;</button></span></header><div class="pr-tijelo"></div>`;
  const n = plutajuci.size;
  okno.style.top = 76 + n * 32 + "px";
  okno.style.right = 306 + n * 24 + "px";
  okno.style.zIndex = ++zIndeks;
  okno.querySelector(".p-min").addEventListener("click", () => okno.classList.toggle("min"));
  okno.querySelector(".p-zatvori").addEventListener("click", () => zatvoriPlutajuci(id));
  document.body.appendChild(okno);
  povlacenje(okno);
  const f = { id, okno };
  plutajuci.set(id, f);
  napuniPlutajuci(f);
  ikonaIzdvoji(id, false);
}

function tekstPolje(B, vlasnik = "lijevo", key = "text") {
  const txt = document.createElement("label");
  txt.className = "par";
  txt.innerHTML = `<span class="opis"></span><span class="kljuc"></span><span class="unos"><input type="text" maxlength="12"></span>`;
  txt.querySelector(".kljuc").textContent = key;
  txt.querySelector(".opis").textContent = t(key === "text" ? "vent_text" : key);
  const ti = txt.querySelector("input");
  ti.value = B[key] ?? "";
  if (key === "text") ti.placeholder = prof().label; // prazno polje ispisuje oznaku pločice
  const e = { key, inp: ti, wrap: txt, def: undefined, store: B, bool: false, vlasnik };
  veze.push(e);
  ti.addEventListener("change", () => { B[key] = ti.value; sinkroniziraj(key, e); zatrazi(); });
  return txt;
}

function gradiProfile() {
  const sel = $("#profil");
  sel.textContent = "";
  for (const p of PROFILES) {
    const o = document.createElement("option");
    o.value = p.key; o.textContent = p.name;
    sel.appendChild(o);
  }
  sel.value = state.profil;
}
$("#profil").addEventListener("change", (e) => {
  state.profil = e.target.value;
  pregled.obrisiMjere(); // mjere druge pločice ne vrijede za novu kutiju
  probniDirty = true;
  gradiParametre();
  osvjeziStatus();
  zatrazi(true);
});

function osvjeziStatus() {
  const p = prof();
  const z = $("#status");
  // značka uvijek pokazuje status ("provjereno" / "neprovjereno"); za procjenu još i napomena ispod
  z.hidden = false;
  z.textContent = t("status_" + p.status);
  z.className = "znacka " + p.status;
  $("#napomena").hidden = p.status !== "procjena";
}

$("#reset").addEventListener("click", () => {
  Object.assign(state.P, JSON.parse(JSON.stringify(defaults.P)));
  state.boards[state.profil] = JSON.parse(JSON.stringify(defaults.boards[state.profil]));
  gradiParametre();
  zatrazi();
});

// ---------- spremanje u profili/<key>.json (samo lokalno, uz scripts/serve.py) ----------
async function provjeriDev() {
  if (!["localhost", "127.0.0.1"].includes(location.hostname)) return;
  try { if ((await fetch("api/dev", { cache: "no-store" })).ok) $("#spremi-grupa").hidden = false; } catch { /* nije dev server */ }
}
function izbornikSpremi(otvori) {
  $("#spremi-izbornik").hidden = !otvori;
  $("#spremi-vise").setAttribute("aria-expanded", String(otvori));
}
$("#spremi-vise").addEventListener("click", () => izbornikSpremi($("#spremi-izbornik").hidden));
document.addEventListener("click", (e) => { if (!e.target.closest("#spremi-grupa")) izbornikSpremi(false); });
document.addEventListener("keydown", (e) => { if (e.key === "Escape") izbornikSpremi(false); });
$("#spremi").addEventListener("click", () => spremiProfil(false));
$("#spremi-provjereno").addEventListener("click", () => { izbornikSpremi(false); spremiProfil(true); });

/** Upiši vrijednosti trenutne pločice u profili/<key>.json; uz provjereno=true i status "provjereno". */
async function spremiProfil(provjereno) {
  const v = validateProfile(trenutniProfil(provjereno ? { status: "provjereno" } : {}));
  if (!v.ok) { extraPoruke = v.errors.map((m) => "JSON: " + m); prikaziPoruke(); return; }
  const { key, text, usb1_text, usb2_text, params } = v.profile;
  try {
    const r = await fetch("api/profil", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ key, text, usb1_text, usb2_text, params, ...(provjereno ? { status: "provjereno" } : {}) }),
    });
    const odg = await r.text();
    if (!r.ok) throw new Error(odg);
    const { datoteka, promjene } = JSON.parse(odg);
    dodajProfil({ ...prof(), text, usb1_text, usb2_text, params, status: v.profile.status });
    osvjeziStatus();
    const zaj = Object.keys(commonMeta).filter((k) => state.P[k] !== defaults.P[k] && !PR_POLJA.some(([p]) => p === k));
    extraPoruke = zaj.length ? [`${t("save_common")}: ${zaj.join(", ")}`] : [];
    gradiParametre();
    spremiHash();
    prikaziPoruke();
    $("#stanje").textContent = promjene.length ? `${t("save_ok")} ${datoteka}: ${promjene.join(", ")}` : t("save_none");
  } catch (e) {
    const greska = `${t("save_err")}: ${String(e.message).slice(0, 200)}`;
    $("#stanje").textContent = greska;
    extraPoruke = [greska]; // ostaje vidljivo u Porukama (traku stanja prepiše sljedeća gradnja)
    prikaziPoruke();
  }
}

// ---------- prikaz ----------
function segment(sel, attr, fn) {
  for (const b of document.querySelectorAll(sel + " button")) {
    b.addEventListener("click", () => {
      for (const o of document.querySelectorAll(sel + " button")) o.setAttribute("aria-pressed", String(o === b));
      fn(b.dataset[attr]);
    });
  }
}
segment("#v-vrsta", "v", (v) => { state.view = v; prikazi(true); spremiHash(); spremiPrikaz(); });
$("#mjeri").addEventListener("click", (e) => {
  const on = e.currentTarget.getAttribute("aria-pressed") !== "true";
  e.currentTarget.setAttribute("aria-pressed", String(on));
  pregled.set({ mjeri: on });
});
segment("#v-slozen", "e", (v) => { state.explode = v === "1"; pregled.set({ explode: state.explode }); spremiPrikaz(); });
$("#presjek").addEventListener("change", (e) => {
  state.section = e.target.checked;
  $("#presjek-opcije").hidden = !state.section;
  pregled.set({ section: state.section });
  spremiPrikaz();
});
segment("#p-os", "a", (a) => { state.sectionAxis = Number(a); pregled.set({ sectionAxis: state.sectionAxis }); spremiPrikaz(); });
$("#p-poz").addEventListener("input", (e) => { state.sectionPos = Number(e.target.value) / 100; pregled.set({ sectionPos: state.sectionPos }); });
$("#p-poz").addEventListener("change", spremiPrikaz); // spremi kad se klizač pusti
$("#ploca").addEventListener("change", (e) => { state.showRef = e.target.checked; pregled.set({ showRef: state.showRef }); spremiPrikaz(); });

// ---------- pamćenje prikaza (localStorage) ----------
// kutija/probni, sastavljeno/rastavljeno, presjek (os, položaj), prikaži pločicu. Link s #p=... ima prednost za kutija/probni.
const PRIKAZ_KLJUC = "prikaz";
function spremiPrikaz() {
  const { view, explode, section, sectionAxis, sectionPos, showRef } = state;
  localStorage.setItem(PRIKAZ_KLJUC, JSON.stringify({ view, explode, section, sectionAxis, sectionPos, showRef }));
}
function ucitajPrikaz(viewIzLinka) {
  let o = null;
  try { o = JSON.parse(localStorage.getItem(PRIKAZ_KLJUC) || "null"); } catch { /* neispravan zapis se ignorira */ }
  if (o && typeof o === "object") {
    if (!viewIzLinka && ["case", "coupon"].includes(o.view)) state.view = o.view;
    for (const k of ["explode", "section", "showRef"]) if (typeof o[k] === "boolean") state[k] = o[k];
    if ([0, 1, 2].includes(o.sectionAxis)) state.sectionAxis = o.sectionAxis;
    if (Number.isFinite(o.sectionPos) && o.sectionPos >= 0 && o.sectionPos <= 1) state.sectionPos = o.sectionPos;
  }
  // sučelje prema stanju
  const pritisni = (sel, attr, val) => { for (const b of document.querySelectorAll(sel + " button")) b.setAttribute("aria-pressed", String(b.dataset[attr] === val)); };
  pritisni("#v-vrsta", "v", state.view);
  pritisni("#v-slozen", "e", state.explode ? "1" : "0");
  pritisni("#p-os", "a", String(state.sectionAxis));
  $("#presjek").checked = state.section;
  $("#presjek-opcije").hidden = !state.section;
  $("#p-poz").value = Math.round(state.sectionPos * 100);
  $("#ploca").checked = state.showRef;
  pregled.set({ explode: state.explode, section: state.section, sectionAxis: state.sectionAxis, sectionPos: state.sectionPos, showRef: state.showRef });
}

/** Poznata središta za hvatanje pri mjerenju: tipke, LED, USB osi i kutovi pločice. */
function tockeZaMjerenje() {
  const g = rez?.layout;
  if (!g || state.view !== "case") return [];
  const B = state.boards[state.profil], o = [];
  for (const b of g.activeButtons()) o.push({ p: [b.cx, b.cy, g.H], role: "pok", naziv: b.name.toUpperCase() });
  if (g.ledOn) o.push({ p: [g.bx(B.led_x), g.by(B.led_y), g.H], role: "pok", naziv: "LED" });
  [B.usb1_y, B.usb2_y].forEach((y, i) => o.push({ p: [0, g.by(y), g.Zusb], role: "dno", naziv: `USB${i + 1}` }));
  for (const x of [g.pcbX0, g.pcbX0 + B.pcb_l]) for (const y of [g.pcbY0, g.pcbY0 + B.pcb_w]) o.push({ p: [x, y, g.Zpcbt], role: "ref", naziv: "PCB" });
  return o;
}

function prikazi(reframe) {
  $("#izvoz-kutija").hidden = state.view !== "case";
  $("#izvoz-probni").hidden = state.view !== "coupon";
  $("#ploca").closest("label").hidden = state.view !== "case";
  let dijelovi = [];
  if (state.view === "case") {
    if (!rez) return;
    if (rez.dno) dijelovi.push({ role: "dno", mesh: meshOf(rez.dno.m) });
    if (rez.pok) dijelovi.push({ role: "pok", mesh: meshOf(rez.pok.m) });
    for (const r of rez.ref) dijelovi.push({ role: "ref", mesh: meshOf(r.m) });
    for (const r of rez.slova) dijelovi.push({ role: "slova", mesh: meshOf(r.m) });
  } else {
    gradiProbniAkoTreba();
    if (!probni) return;
    if (probni.zid) dijelovi.push({ role: "zid", mesh: meshOf(probni.zid.m) });
    if (probni.vrh) dijelovi.push({ role: "vrh", mesh: meshOf(probni.vrh.m) });
  }
  pregled.set({ explode: state.explode, section: state.section, showRef: state.showRef, tocke: tockeZaMjerenje() });
  pregled.postavi(dijelovi, reframe);
  prikaziPoruke();
  prikaziMjere();
}

// ---------- postavke printera (plutajući prozor; generičke zadane, vlastite u localStorage) ----------
const PR_POLJA = [["nozzle", 0.1, 2], ["clr", 0, 1], ["bridge_max", 1, 200]];
const printerVlastit = () => PR_POLJA.some(([k]) => state.P[k] !== defaults.P[k]);
function ucitajPrinter() {
  try {
    const o = JSON.parse(localStorage.getItem("printer") || "null");
    if (o && typeof o === "object") for (const [k, min, max] of PR_POLJA) if (Number.isFinite(o[k]) && o[k] >= min && o[k] <= max) state.P[k] = o[k];
  } catch { /* neispravan zapis se ignorira */ }
}
function spremiPrinter() {
  if (!printerVlastit()) localStorage.removeItem("printer");
  else localStorage.setItem("printer", JSON.stringify(Object.fromEntries(PR_POLJA.map(([k]) => [k, state.P[k]]))));
}
function osvjeziPrinter() {
  const no = neprintabilno(), vl = printerVlastit();
  const g = $("#pr-gumb");
  g.className = "pr-gumb " + (no ? "pr-no" : vl ? "pr-custom" : "pr-def");
  g.textContent = t(no ? "printer_btn_no" : vl ? "printer_btn_custom" : "printer_btn_def");
  $("#pr-status").textContent = t(no ? "printer_st_no" : vl ? "printer_st_custom" : "printer_st_def");
  for (const [k] of PR_POLJA) { const i = $("#pr-" + k); if (document.activeElement !== i) i.value = state.P[k]; }
}
$("#pr-gumb").addEventListener("click", () => { const o = $("#pr-okno"); o.hidden = !o.hidden; o.classList.remove("min"); });
$("#pr-zatvori").addEventListener("click", () => { $("#pr-okno").hidden = true; });
povlacenje($("#pr-okno"));
$("#pr-min").addEventListener("click", () => $("#pr-okno").classList.toggle("min"));
for (const [k, min, max] of PR_POLJA) {
  $("#pr-" + k).addEventListener("change", (e) => {
    const v = Number(e.target.value);
    if (e.target.value.trim() === "" || !Number.isFinite(v) || v < min || v > max) { e.target.value = state.P[k]; return; }
    state.P[k] = v; spremiPrinter(); gradiParametre(); zatrazi(); osvjeziPrinter();
  });
}
$("#pr-reset").addEventListener("click", () => {
  for (const [k] of PR_POLJA) state.P[k] = defaults.P[k];
  spremiPrinter(); gradiParametre(); zatrazi(); osvjeziPrinter();
});

function prikaziPoruke() {
  const ul = $("#poruke");
  ul.textContent = "";
  if (rez?.vent && state.view === "case") {
    const v = rez.vent, li = document.createElement("li");
    li.textContent = `${t("vent_size_info")}: ${v.H.toFixed(1)} mm (${v.auto ? t("vent_auto") : `${t("vent_max")} ${v.Hmax.toFixed(1)} mm`})`;
    ul.appendChild(li);
  }
  const sve = [...extraPoruke, ...(rez?.log ?? []), ...(state.view === "coupon" && probni ? probni.log : [])];
  if (!sve.length && ul.children.length) { osvjeziPrinter(); return; }
  if (!sve.length) { const li = document.createElement("li"); li.textContent = t("no_messages"); ul.appendChild(li); osvjeziPrinter(); return; }
  for (const s of sve) {
    const li = document.createElement("li");
    li.textContent = s;
    li.className = s.startsWith("GRESKA") || s.startsWith("JSON") || s.startsWith(t("save_err")) || s.includes("NE MOZE SE PRINTATI") ? "greska" : "upoz";
    const h = prijedlog(s, state.P, state.boards[state.profil], getLang());
    if (h) {
      const d = document.createElement("div");
      d.className = "prijedlog";
      const tx = document.createElement("span");
      tx.textContent = `${t("hint")}: ${h.tekst} `;
      d.appendChild(tx);
      for (const k of h.params) {
        const b = document.createElement("button");
        b.type = "button"; b.className = "cip"; b.textContent = k;
        b.addEventListener("click", () => fokusiraj(k));
        d.appendChild(b);
      }
      li.appendChild(d);
    }
    ul.appendChild(li);
  }
  osvjeziPrinter();
}

/** Otvori grupu s parametrom u lijevom panelu, pomakni se do njega i istakni ga. */
function fokusiraj(key) {
  const w = [...document.querySelectorAll("#parametri .par")].find((x) => x.querySelector(".kljuc")?.textContent === key);
  if (!w) return;
  for (let d = w.closest("details"); d; d = d.parentElement?.closest("details")) d.open = true;
  w.scrollIntoView({ block: "center", behavior: "smooth" });
  w.classList.remove("istakni");
  void w.offsetWidth;
  w.classList.add("istakni");
  w.querySelector("input")?.focus({ preventScroll: true });
}

const neprintabilno = () => (rez?.log ?? []).some((s) => s.includes("NE MOZE SE PRINTATI"));

function prikaziMjere() {
  const g = rez?.layout;
  $("#mjere").textContent = g && state.view === "case" ? `${t("dims")}: ${g.L.toFixed(1)} × ${g.W.toFixed(1)} × ${g.H.toFixed(1)} mm` : "";
}

// ---------- gradnja ----------
function zatrazi(reframe = false) {
  probniDirty = true;
  $("#stanje").textContent = t("building");
  clearTimeout(timer);
  timer = setTimeout(() => gradi(reframe), 250);
  spremiHash();
}

function gradi(reframe) {
  const t0 = performance.now();
  try {
    oslobodi(rez); oslobodi(probni);
    rez = null; probni = null;
    const B = { ...state.boards[state.profil] };
    rez = izgradi(wasm, font, prof(), state.P, B);
    prikazi(reframe);
    $("#stanje").textContent = `${t("ready")}, ${t("built_in")} ${Math.round(performance.now() - t0)} ${t("ms")}`;
  } catch (e) {
    console.error(e);
    $("#stanje").textContent = `${t("error")}: ${e.message}`;
  }
}

function gradiProbniAkoTreba() {
  if (!probniDirty || !rez) return;
  oslobodi(probni);
  probni = izgradiProbni(wasm, font, state.P, rez.layout);
  probniDirty = false;
}

// ---------- izvoz ----------
const slug = () => prof().label.toLowerCase();
const RAZMAK = 6;
document.addEventListener("click", (ev) => {
  const b = ev.target.closest("[data-x]");
  if (!b || !rez) return;
  if (["stl-pok", "3mf"].includes(b.dataset.x) && neprintabilno()) { alert(t("no_print")); return; }
  const tmp = [];
  const mk = (m, flip, ox) => { const r = forPrint(m, flip, ox); tmp.push(r); return r; };
  try {
    switch (b.dataset.x) {
      case "stl-dno": download(stlBinary(meshOf(mk(rez.dno.m, false, 0))), `kutija-${slug()}-dno.stl`); break;
      case "stl-pok": download(stlBinary(meshOf(mk(rez.pok.m, true, 0))), `kutija-${slug()}-poklopac.stl`); break;
      case "3mf": {
        const a = mk(rez.dno.m, false, 0);
        const w = a.boundingBox().max[0];
        const c = mk(rez.pok.m, true, w + RAZMAK);
        download(threeMF([{ name: "Dno", mesh: meshOf(a) }, { name: "Poklopac", mesh: meshOf(c) }]), `kutija-${slug()}.3mf`);
        break;
      }
      default: {
        gradiProbniAkoTreba();
        if (!probni?.zid || !probni?.vrh) return;
        if (b.dataset.x === "stl-zid") download(stlBinary(meshOf(mk(probni.zid.m, false, 0))), "probni-latch-zid.stl");
        else if (b.dataset.x === "stl-vrh") download(stlBinary(meshOf(mk(probni.vrh.m, true, 0))), "probni-latch-letvica.stl");
        else {
          const a = mk(probni.zid.m, false, 0);
          const c = mk(probni.vrh.m, true, a.boundingBox().max[0] + RAZMAK);
          download(threeMF([{ name: "Zid", mesh: meshOf(a) }, { name: "Letvica", mesh: meshOf(c) }]), "probni-latch.3mf");
        }
      }
    }
  } finally {
    tmp.forEach((m) => m.delete());
  }
});


// ---------- URL i dijeljenje ----------
function spremiHash() {
  if (!state.profil) return;
  const B = state.boards[state.profil];
  const h = kodirajHash({ profil: state.profil, P: state.P, B, text: B.text, view: state.view },
    defaults.P, defaults.boards[state.profil], defaults.boards[state.profil].text);
  history.replaceState(null, "", h);
}

function primijeniHash() {
  const h = dekodirajHash(location.hash);
  state.profil = PROFILES.some((p) => p.key === h.profil) ? h.profil : PROFILES[0].key;
  Object.assign(state.P, h.P);
  Object.assign(state.boards[state.profil], h.B);
  if (h.text !== null) state.boards[state.profil].text = h.text;
  Object.assign(state.boards[state.profil], h.S);
  state.view = h.view;
  for (const b of document.querySelectorAll("#v-vrsta button")) b.setAttribute("aria-pressed", String(b.dataset.v === state.view));
}

async function ucitajRaspored() {
  const o = await fetch("raspored.json").then((r) => r.json());
  const poznati = new Set([...COMMON.map((r) => r[0]), ...BOARD_PARAMS.map((r) => r[0]), ...TEKST_KLJUCEVI]);
  // nepoznati parametri (npr. uklonjeni, a editor ih je vratio) se preskaču uz poruku, da stranica i dalje radi
  const preskoceni = [];
  const cisti = (g) => {
    if (!g || typeof g !== "object") return g;
    const parametri = Array.isArray(g.parametri) ? g.parametri.filter((k) => poznati.has(k) || (preskoceni.push(k), false)) : g.parametri;
    return { ...g, parametri, podgrupe: Array.isArray(g.podgrupe) ? g.podgrupe.map(cisti) : g.podgrupe };
  };
  const v = validateRaspored(o && Array.isArray(o.raspored) ? { ...o, raspored: o.raspored.map(cisti) } : o, poznati);
  if (!v.ok) throw new Error("raspored.json: " + v.errors.slice(0, 3).join("; "));
  RASPORED = v.raspored;
  if (preskoceni.length) extraPoruke.push(`raspored.json: preskočeni nepoznati parametri ${preskoceni.join(", ")}`);
}

async function ucitajProfile() {
  const idx = await fetch("profili/index.json").then((r) => r.json());
  for (const f of idx) {
    if (typeof f !== "string" || !/^[a-z0-9-]+\.json$/.test(f)) continue;
    const v = validateProfile(await fetch("profili/" + f).then((r) => r.json()));
    if (v.ok) dodajProfil(v.profile); else console.warn("profili/" + f, v.errors);
  }
  if (!PROFILES.length) throw new Error("nema valjanih profila u profili/");
}

/** Trenutni profil s trenutnim vrijednostima (za JSON i prijedlog). */
function trenutniProfil(preinake = {}) {
  const p = prof();
  const B = state.boards[state.profil];
  const params = {};
  for (const [k] of BOARD_PARAMS) params[k] = B[k];
  const o = { schema: 1, key: p.key, name: p.name, label: p.label, text: B.text, usb1_text: B.usb1_text ?? "", usb2_text: B.usb2_text ?? "", status: p.status, ...(p.izvor ? { izvor: p.izvor } : {}), params };
  return { ...o, ...preinake };
}

$("#dj-link").addEventListener("click", async () => {
  spremiHash();
  try { await navigator.clipboard.writeText(location.href); $("#stanje").textContent = t("link_copied"); }
  catch { prompt(t("copy_link"), location.href); }
});

$("#dj-json-dl").addEventListener("click", () => {
  const zaj = {};
  for (const k of Object.keys(commonMeta)) if (state.P[k] !== defaults.P[k]) zaj[k] = state.P[k];
  const o = { profil: trenutniProfil(), zajednicki: zaj };
  download(new Blob([JSON.stringify(o, null, 2) + "\n"], { type: "application/json" }), `profil-${state.profil}.json`);
});

$("#dj-json-ul").addEventListener("click", () => $("#dj-file").click());
$("#dj-file").addEventListener("change", async (e) => {
  const f = e.target.files[0];
  e.target.value = "";
  if (!f) return;
  extraPoruke = [];
  try {
    if (f.size > 100000) throw new Error("datoteka je prevelika");
    const o = JSON.parse(await f.text());
    const v = validateProfile(o && typeof o === "object" && o.profil ? o.profil : o);
    if (!v.ok) { extraPoruke = v.errors.map((m) => "JSON: " + m); prikaziPoruke(); return; }
    dodajProfil(v.profile);
    state.profil = v.profile.key;
    pregled.obrisiMjere();
    for (const [k, val] of Object.entries(o.zajednicki ?? {})) {
      if (!commonMeta[k] || typeof val !== "number") continue;
      const [lo, hi] = commonRange(k);
      if (val >= lo && val <= hi) state.P[k] = val;
    }
    gradiProfile(); gradiParametre(); osvjeziStatus();
    zatrazi(true);
    extraPoruke = [`${t("json_loaded")}: ${v.profile.name}`];
  } catch (err) {
    extraPoruke = [`JSON: ${t("json_invalid")} (${String(err.message).slice(0, 80)})`];
  }
  prikaziPoruke();
});

// prijedlog nove pločice -> GitHub issue (prepopunjen)
const dlg = $("#dlg");
$("#dj-predlozi").addEventListener("click", () => {
  $("#dlg-name").value = "";
  $("#dlg-label").value = prof().label;
  $("#dlg-text").value = state.boards[state.profil].text;
  $("#dlg-source").value = "";
  $("#dlg-greske").textContent = "";
  dlg.showModal();
});
$("#dlg-odustani").addEventListener("click", () => dlg.close());
$("#dlg-forma").addEventListener("submit", (e) => {
  e.preventDefault();
  const name = $("#dlg-name").value.trim();
  const izvor = $("#dlg-source").value.trim();
  const o = trenutniProfil({
    key: slugify(name), name, label: $("#dlg-label").value.trim(), text: $("#dlg-text").value.trim(),
    status: "procjena", izvor: izvor || undefined,
  });
  if (!izvor) delete o.izvor;
  const v = validateProfile(o);
  const ul = $("#dlg-greske");
  ul.textContent = "";
  if (!v.ok) {
    for (const m of v.errors) { const li = document.createElement("li"); li.className = "greska"; li.textContent = m; ul.appendChild(li); }
    return;
  }
  const q = new URLSearchParams({
    template: "nova-plocica.yml",
    title: "Nova pločica: " + name,
    profil_json: JSON.stringify(v.profile, null, 2),
  });
  window.open(`https://github.com/${REPO}/issues/new?${q}`, "_blank", "noopener");
  dlg.close();
});

// ---------- pokretanje ----------
async function start() {
  $("#stanje").textContent = t("loading");
  const lang = localStorage.getItem("jezik") || (navigator.language || "hr").slice(0, 2);
  setLang(lang === "en" ? "en" : "hr");
  pregled = new Pregled($("#pregled"));
  kockaLabele();
  for (const b of document.querySelectorAll("#jezik button")) b.setAttribute("aria-pressed", String(b.dataset.lang === getLang()));
  applyStatic();
  await Promise.all([ucitajProfile(), ucitajRaspored()]);
  ucitajPrinter();
  primijeniHash();
  ucitajPrikaz(/(^#|&)p=/.test(location.hash));
  gradiProfile();
  gradiParametre();
  osvjeziStatus();
  postaviTemu(document.documentElement.dataset.theme);
  [wasm, font] = await Promise.all([
    initManifold(Module),
    fetch("fonts/Roboto-Bold.ttf").then((r) => r.arrayBuffer()).then((b) => opentype.parse(b)),
  ]);
  gradi(true);
  provjeriDev();
}
start().catch((e) => { console.error(e); $("#stanje").textContent = `${t("error")}: ${e.message}`; });
