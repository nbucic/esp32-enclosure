// Profili pločica: provjera ulaza, slug, parsiranje issuea i stanje u URL-u.
// Čisti moduli bez DOM-a: koriste ih stranica, Node testovi i GitHub Action (issue → PR).
// Sve što dolazi izvana (JSON, URL, issue) je NEPOVJERLJIV ulaz: dopuštaju se samo poznati ključevi i brojevi u granicama.
import { BOARD_PARAMS, COMMON } from "./parametri.js";

export const TEKST_KLJUCEVI = ["text", "usb1_text", "usb2_text"]; // tekstovi po pločici (rešetka i natpisi uz USB)
export const STATUSI = ["procjena", "provjereno"];
export const MAX_JSON = 8000; // bajtova, JSON profila u issueu
const KEY_RE = /^[a-z0-9][a-z0-9-]{1,30}$/;
const LABEL_RE = /^[A-Za-z0-9+-]{1,6}$/;
const TEXT_RE = /^[A-Za-z0-9 ._+-]{0,12}$/;
const NAME_RE = /^[\p{L}\p{N} .,+×()/_-]{3,80}$/u;

export const boardMeta = Object.fromEntries(BOARD_PARAMS.map(([k, u, d, min, max]) => [k, { u, d, min, max }]));
export const commonMeta = Object.fromEntries(COMMON.map(([k, v, u, d]) => [k, { def: v, u, d }]));

/** Dopuštena granica zajedničkog parametra (po jedinici; izuzeci su navedeni). */
export function commonRange(key) {
  const u = commonMeta[key]?.u;
  if (key === "latch_pos") return [0.05, 0.95];
  if (key.endsWith("_build") || key === "ant_out" || key === "led_on" || key === "btn_letter_on" || key === "plat_full" || key === "tst_mode" || key === "usb_label_on") return [0, 1];
  if (u === "deg") return [0, 360];
  if (u === "mm") return [0, 100];
  return [0, 100];
}

export function slugify(name) {
  const s = String(name).normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase()
    .replace(/×/g, "x").replace(/đ/g, "d").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 30).replace(/-+$/, "");
  return s || "plocica";
}

const isNum = (v) => typeof v === "number" && Number.isFinite(v);

export const PIN_HEADER_STD = 2.54;

/**
 * Stari profili (prije prosinca 2026) imaju pin_x_last i row_inset. Pretvori ih u pin_count / pin_header_width,
 * da stare JSON datoteke i prijedlozi i dalje rade. Red nožica je uvijek uz duži rub (pola širine headera od ruba).
 */
export function migrirajParams(params) {
  if (!params || typeof params !== "object" || Array.isArray(params)) return params;
  const p = { ...params };
  if (p.pin_header_width === undefined && "pin_x_last" in p) p.pin_header_width = PIN_HEADER_STD;
  if (p.pin_count === undefined && isNum(p.pin_x_last) && isNum(p.pin_x0)) {
    const w = isNum(p.pin_header_width) && p.pin_header_width > 0 ? p.pin_header_width : PIN_HEADER_STD;
    p.pin_count = Math.max(1, Math.round((p.pin_x_last - p.pin_x0) / w));
  }
  // tipke su do prosinca 2026 bile zajedničke postavke: stari profili ih nemaju, znači obje uključene
  for (const k of ["btn_boot_on", "btn_rst_on"]) if (p[k] === undefined) p[k] = 1;
  delete p.pin_x_last;
  delete p.row_inset;
  return p;
}

/**
 * Provjeri profil (objekt iz JSON-a). Vraća {ok, errors, profile}; profile je očišćena kopija samo poznatih polja.
 * Zahtijeva sve parametre pločice i odbija nepoznate ključeve.
 */
export function validateProfile(o) {
  const errors = [];
  if (!o || typeof o !== "object" || Array.isArray(o)) return { ok: false, errors: ["profil nije JSON objekt"], profile: null };
  const dozvoljeno = new Set(["schema", "key", "name", "label", "text", "usb1_text", "usb2_text", "status", "izvor", "params"]);
  for (const k of Object.keys(o)) if (!dozvoljeno.has(k)) errors.push(`nepoznato polje: ${k.slice(0, 40)}`);
  if (o.schema !== 1) errors.push("schema mora biti 1");
  if (typeof o.key !== "string" || !KEY_RE.test(o.key)) errors.push("key: samo mala slova, brojevi i crtica (2-31 znak)");
  if (typeof o.name !== "string" || !NAME_RE.test(o.name)) errors.push("name: 3-80 znakova (slova, brojevi, razmak i . , + × ( ) / _ -)");
  if (typeof o.label !== "string" || !LABEL_RE.test(o.label)) errors.push("label: 1-6 znakova (slova, brojevi, + -)");
  if (typeof o.text !== "string" || !TEXT_RE.test(o.text)) errors.push("text: najviše 12 znakova (slova, brojevi, razmak i . _ + -)");
  for (const k of ["usb1_text", "usb2_text"]) {
    if (o[k] !== undefined && (typeof o[k] !== "string" || !TEXT_RE.test(o[k]))) errors.push(`${k}: najviše 12 znakova (slova, brojevi, razmak i . _ + -)`);
  }
  if (!STATUSI.includes(o.status)) errors.push("status mora biti procjena ili provjereno");
  if (o.izvor !== undefined && (typeof o.izvor !== "string" || o.izvor.length > 300 || /[\u0000-\u001f]/.test(o.izvor))) {
    errors.push("izvor: tekst do 300 znakova u jednom retku");
  }
  const params = {};
  if (!o.params || typeof o.params !== "object" || Array.isArray(o.params)) {
    errors.push("params nedostaje");
  } else {
    o = { ...o, params: migrirajParams(o.params) };
    for (const k of Object.keys(o.params)) if (!boardMeta[k]) errors.push(`nepoznat parametar: ${k.slice(0, 40)}`);
    for (const [k, m] of Object.entries(boardMeta)) {
      const v = o.params[k];
      if (!isNum(v)) { errors.push(`${k}: nedostaje ili nije broj`); continue; }
      if (v < m.min || v > m.max) { errors.push(`${k}: ${v} izvan granica (${m.min} do ${m.max})`); continue; }
      params[k] = v;
    }
    if (isNum(o.params.pin_count) && !Number.isInteger(o.params.pin_count)) errors.push("pin_count: mora biti cijeli broj");
    for (const k of ["btn_boot_on", "btn_rst_on"]) {
      if (isNum(o.params[k]) && ![0, 1].includes(o.params[k])) errors.push(`${k}: dopušteno 0 ili 1`);
    }
    for (const k of ["boot_dir", "rst_dir"]) {
      if (isNum(o.params[k]) && ![0, 90, 180, 270].includes(o.params[k])) errors.push(`${k}: dopušteno 0, 90, 180 ili 270`);
    }
  }
  if (errors.length) return { ok: false, errors, profile: null };
  const profile = { schema: 1, key: o.key, name: o.name, label: o.label, text: o.text, usb1_text: o.usb1_text ?? "", usb2_text: o.usb2_text ?? "", status: o.status, params };
  if (o.izvor) profile.izvor = o.izvor;
  return { ok: true, errors: [], profile };
}

/** Pretvori profil u oblik koji koristi gradnja: {profil: {key,name,label,...}, B: {parametri + text}}. */
export function boardOf(profile) {
  return { ...profile.params, text: profile.text, usb1_text: profile.usb1_text ?? "", usb2_text: profile.usb2_text ?? "" };
}

/** Izvadi JSON iz tijela issue-a (obrazac GitHub issue forms): odjeljak "JSON profila", ograđen s ``` ili sirov. */
export function izIssuea(body) {
  if (typeof body !== "string") return { ok: false, error: "prazno tijelo issuea" };
  const m = body.match(/###\s*JSON profila\s*\r?\n([\s\S]*?)(?:\r?\n###\s|$)/);
  if (!m) return { ok: false, error: "nije pronađen odjeljak „JSON profila“" };
  const sec = m[1];
  const a = sec.indexOf("{"), b = sec.lastIndexOf("}");
  if (a < 0 || b <= a) return { ok: false, error: "u odjeljku nema JSON objekta" };
  const txt = sec.slice(a, b + 1);
  if (new TextEncoder().encode(txt).length > MAX_JSON) return { ok: false, error: `JSON je veći od ${MAX_JSON} bajtova` };
  try {
    return { ok: true, value: JSON.parse(txt) };
  } catch (e) {
    return { ok: false, error: "JSON nije valjan: " + String(e.message).slice(0, 120) };
  }
}

// ---------- stanje u URL-u (hash) ----------
// #p=c6&text=C6&v=coupon&P.wall=2.4&B.boot_x=13.5 ; samo vrijednosti različite od zadanih.

export function kodirajHash({ profil, P, B, text, view }, defP, defB, defText) {
  const q = new URLSearchParams();
  q.set("p", profil);
  if (view && view !== "case") q.set("v", view);
  if (text !== defText) q.set("text", text);
  for (const k of ["usb1_text", "usb2_text"]) if ((B[k] ?? "") !== (defB[k] ?? "")) q.set(k, B[k] ?? "");
  for (const k of Object.keys(commonMeta)) if (P[k] !== defP[k]) q.set("P." + k, String(P[k]));
  for (const k of Object.keys(boardMeta)) if (B[k] !== defB[k]) q.set("B." + k, String(B[k]));
  return "#" + q.toString();
}

/** Vraća samo valjane vrijednosti: {profil, view, text, P:{}, B:{}}; sve ostalo se tiho ignorira. */
export function dekodirajHash(hash) {
  const q = new URLSearchParams(String(hash).replace(/^#/, ""));
  const out = { profil: null, view: "case", text: null, S: {}, P: {}, B: {} };
  const p = q.get("p");
  if (p && KEY_RE.test(p)) out.profil = p;
  if (q.get("v") === "coupon") out.view = "coupon";
  const tx = q.get("text");
  if (tx !== null && TEXT_RE.test(tx)) out.text = tx;
  for (const k of ["usb1_text", "usb2_text"]) { const v = q.get(k); if (v !== null && TEXT_RE.test(v)) out.S[k] = v; }
  for (const [k, raw] of q.entries()) {
    const num = raw.trim() === "" ? NaN : Number(raw);
    if (!Number.isFinite(num)) continue;
    if (k.startsWith("P.")) {
      const key = k.slice(2);
      if (!commonMeta[key]) continue;
      const [lo, hi] = commonRange(key);
      if (num >= lo && num <= hi) out.P[key] = num;
    } else if (k.startsWith("B.")) {
      const key = k.slice(2);
      const m = boardMeta[key];
      const cijeli = key === "pin_count" || key === "btn_boot_on" || key === "btn_rst_on";
      if (m && num >= m.min && num <= m.max && (!cijeli || Number.isInteger(num))) out.B[key] = num;
    }
  }
  return out;
}
