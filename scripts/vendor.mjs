// Kopira biblioteke iz node_modules u vendor/ (stranica se služi statički, bez bundlera i bez CDN-a).
// Pokretanje: npm run vendor
import { cpSync, mkdirSync, rmSync } from "node:fs";
const nm = (p) => new URL("../node_modules/" + p, import.meta.url).pathname;
const out = (p) => new URL("../vendor/" + p, import.meta.url).pathname;
rmSync(out(""), { recursive: true, force: true });
mkdirSync(out("licence"), { recursive: true });
for (const f of ["three.module.js", "three.core.js"]) cpSync(nm("three/build/" + f), out("three/" + f));
cpSync(nm("three/examples/jsm/controls/OrbitControls.js"), out("three/OrbitControls.js"));
cpSync(nm("manifold-3d/manifold.js"), out("manifold/manifold.js"));
cpSync(nm("manifold-3d/manifold.wasm"), out("manifold/manifold.wasm"));
cpSync(nm("opentype.js/dist/opentype.module.js"), out("opentype/opentype.module.js"));
cpSync(nm("three/LICENSE"), out("licence/three-MIT.txt"));
cpSync(nm("manifold-3d/LICENSE"), out("licence/manifold-Apache-2.0.txt"));
cpSync(nm("opentype.js/LICENSE"), out("licence/opentype.js-MIT.txt"));
console.log("vendor/ osvježen");
