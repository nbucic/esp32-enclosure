import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { validateProfile } from "../js/profil.js";

const korijen = (p) => fileURLToPath(new URL("../" + p, import.meta.url));

/** Učitaj i provjeri sve profile iz profili/index.json. */
export function ucitajProfile() {
  const idx = JSON.parse(readFileSync(korijen("profili/index.json"), "utf8"));
  return idx.map((f) => {
    const v = validateProfile(JSON.parse(readFileSync(korijen("profili/" + f), "utf8")));
    if (!v.ok) throw new Error(`profili/${f}: ${v.errors.join("; ")}`);
    return v.profile;
  });
}
export { korijen };
