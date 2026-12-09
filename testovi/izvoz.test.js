// Test izvoza: gradnja iz parametara, STL i 3MF (zip) ispravni, dijelovi na podlozi.
import { writeFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import Module from "manifold-3d";
import opentype from "opentype.js";
import { initManifold } from "../js/manifold_backend.js";
import { izgradi, izgradiProbni, oslobodi } from "../js/gradnja.js";
import { meshOf, forPrint, stlBinary, threeMF } from "../js/izvoz.js";
import { COMMON, toDict } from "../js/parametri.js";
import { boardOf } from "../js/profil.js";
import { ucitajProfile } from "./pomocno.js";

const PROFILES = ucitajProfile();

let fails = 0;
const ok = (c, m) => { console.log(c ? "  ok:" : "  NE PROLAZI:", m); if (!c) fails++; };
const wasm = await initManifold(Module);
const font = opentype.loadSync(fileURLToPath(new URL("../fonts/Roboto-Bold.ttf", import.meta.url)));
const dir = mkdtempSync(join(tmpdir(), "kutija-"));

for (const prof of PROFILES) {
  console.log(prof.label);
  const P = toDict(COMMON), B = boardOf(prof);
  const r = izgradi(wasm, font, prof, P, B);
  ok(r.log.length === 0, `Roboto Bold: bez poruka (${JSON.stringify(r.log)})`);
  const a = forPrint(r.dno.m, false, 0);
  const c = forPrint(r.pok.m, true, a.boundingBox().max[0] + 6);
  ok(Math.abs(a.boundingBox().min[2]) < 1e-9 && Math.abs(c.boundingBox().min[2]) < 1e-9, "oba dijela na z=0");
  ok(Math.abs(c.volume() - r.pok.m.volume()) < 1e-6, "okretanje čuva volumen (rotacija, ne zrcaljenje)");
  const stl = Buffer.from(await stlBinary(meshOf(a)).arrayBuffer());
  ok(stl.readUInt32LE(80) * 50 + 84 === stl.length, `STL veličina odgovara broju trokuta (${stl.readUInt32LE(80)})`);
  const mf = Buffer.from(await threeMF([{ name: "Dno", mesh: meshOf(a) }, { name: "Poklopac", mesh: meshOf(c) }]).arrayBuffer());
  const f = join(dir, prof.key + ".3mf");
  writeFileSync(f, mf);
  let zipOk = true;
  try { execFileSync("unzip", ["-tq", f]); } catch { zipOk = false; }
  ok(zipOk, "3MF je valjan zip (unzip -t)");
  const pr = izgradiProbni(wasm, font, P, r.layout);
  ok(pr.zid && pr.vrh && pr.log.length === 0, "probni latch izgrađen");
  a.delete(); c.delete(); oslobodi(pr); oslobodi(r);
}
process.exit(fails ? 1 : 0);
