// GitHub Action: iz issuea "Nova pločica" napravi profili/<slug>.json (PR radi workflow).
// Issue je NEPOVJERLJIV ulaz: ovdje se samo parsira JSON, provjeravaju poznati ključevi i granice brojeva
// i probno gradi geometrija. Ništa iz issuea ne ide u shell: izlaz su datoteke i oznake [a-z0-9-].
import { readFileSync, writeFileSync, existsSync, appendFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";
import Module from "manifold-3d";
import opentype from "opentype.js";
import { initManifold } from "../js/manifold_backend.js";
import { izgradi, oslobodi } from "../js/gradnja.js";
import { COMMON, toDict } from "../js/parametri.js";
import { izIssuea, validateProfile, slugify, boardOf } from "../js/profil.js";
import { stats } from "../js/manifold_backend.js";

const KORIJEN = fileURLToPath(new URL("../", import.meta.url));

function slobodanSlug(slug, idx) {
  const zauzeti = new Set(idx.map((f) => f.replace(/\.json$/, "")));
  if (!zauzeti.has(slug)) return slug;
  for (let i = 2; i < 100; i++) if (!zauzeti.has(`${slug}-${i}`)) return `${slug}-${i}`;
  return null;
}

const bezOznaka = (s) => String(s).replace(/[`@<>]/g, "");

/** Probno izgradi kutiju: svako nevaljano stanje geometrije odbija profil. */
async function provjeriGeometriju(profil) {
  const wasm = await initManifold(Module);
  const font = opentype.loadSync(join(KORIJEN, "fonts/Roboto-Bold.ttf"));
  const rez = izgradi(wasm, font, profil, toDict(COMMON), boardOf(profil));
  try {
    const greske = rez.log.filter((s) => s.startsWith("GRESKA"));
    if (greske.length) return greske.slice(0, 3).join("; ");
    if (!rez.dno || !rez.pok) return "kutija se ne može izgraditi s ovim mjerama";
    for (const [n, b] of [["dno", rez.dno], ["poklopac", rez.pok]]) {
      const s = stats(b.m);
      if (s.parts !== 1 || !(s.volume > 100)) return `${n} nije jedan valjani komad (dijelova: ${s.parts})`;
    }
    return null;
  } finally {
    oslobodi(rez);
  }
}

/** Vraća {ok, slug?, datoteke?: {putanja: sadržaj}, komentar?, prTijelo?}. Ne piše na disk (to radi main). */
export async function obradi({ body, brojIssuea, indeks, geometrija = true }) {
  const neuspjeh = (razlog) => ({
    ok: false,
    komentar: `Nisam mogao napraviti profil iz ovog issuea:\n\n- ${bezOznaka(razlog)}\n\nIspravi mjere na stranici i otvori novi issue ("Predloži pločicu").`,
  });
  const j = izIssuea(body);
  if (!j.ok) return neuspjeh(j.error);
  const v = validateProfile(j.value);
  if (!v.ok) return neuspjeh(v.errors.slice(0, 8).join("\n- "));
  const slug = slobodanSlug(slugify(v.profile.name), indeks);
  if (!slug) return neuspjeh("previše profila s istim imenom");
  // predloženi profil je uvijek "procjena": status mijenja samo urednik nakon provjere
  const profil = { ...v.profile, key: slug, status: "procjena" };
  if (geometrija) {
    const g = await provjeriGeometriju(profil);
    if (g) return neuspjeh("geometrija: " + g);
  }
  const noviIndeks = [...indeks, `${slug}.json`];
  const tijelo = [
    `Automatski napravljeno iz issuea #${brojIssuea}.`,
    "",
    `- Datoteka: \`profili/${slug}.json\``,
    `- Ime: \`${bezOznaka(profil.name)}\``,
    `- Oznaka: \`${bezOznaka(profil.label)}\`, tekst rešetke: \`${bezOznaka(profil.text)}\``,
    profil.izvor ? `- Izvor (od predlagatelja): \`${bezOznaka(profil.izvor)}\`` : "- Izvor: nije naveden",
    "- Status je postavljen na `procjena`; promijeni u `provjereno` tek kad se mjere potvrde.",
    "",
    "Provjereno automatski: poznati ključevi, brojevi unutar granica, kutija se uspješno gradi (dno i poklopac su po jedan komad).",
    "",
    `Closes #${brojIssuea}`,
  ].join("\n");
  return {
    ok: true,
    slug,
    datoteke: {
      [`profili/${slug}.json`]: JSON.stringify(profil, null, 2) + "\n",
      "profili/index.json": JSON.stringify(noviIndeks, null, 2) + "\n",
    },
    prTijelo: tijelo,
  };
}

async function main() {
  const dog = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, "utf8"));
  const broj = Number(dog.issue?.number);
  if (!Number.isInteger(broj) || broj < 1) throw new Error("nema broja issuea");
  const izlaz = process.env.RUNNER_TEMP || KORIJEN;
  const indeks = JSON.parse(readFileSync(join(KORIJEN, "profili/index.json"), "utf8"));
  const r = await obradi({ body: dog.issue.body, brojIssuea: broj, indeks });
  const out = (k, v) => process.env.GITHUB_OUTPUT && appendFileSync(process.env.GITHUB_OUTPUT, `${k}=${v}\n`);
  if (!r.ok) {
    writeFileSync(join(izlaz, "komentar.md"), r.komentar);
    out("ok", "false");
    console.log("Odbijeno:", r.komentar);
    return;
  }
  for (const [p, sadrzaj] of Object.entries(r.datoteke)) writeFileSync(join(KORIJEN, p), sadrzaj);
  writeFileSync(join(izlaz, "pr.md"), r.prTijelo);
  out("ok", "true");
  out("slug", r.slug); // samo [a-z0-9-], vidi slugify
  console.log("Napravljeno: profili/" + r.slug + ".json");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((e) => { console.error(e); process.exit(1); });
}
