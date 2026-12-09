// Raspored parametara u sučelju: grupe i podgrupe, HR + EN nazivi, što je zadano otvoreno.
// Izvor je raspored.json u korijenu repoa, točno u obliku koji izvozi demo "Raspored parametara":
//   {"raspored": [{id, hr, en, otvoreno, parametri: [...], podgrupe: [...]}], "nije_prikazano": [...]}
// Raspored ne ovisi o tome je li parametar zajednički ili po pločici. "text" je tekst rešetke (po pločici).
// "nije_prikazano" i probni_build se ne prikazuju. Svaki prikazani parametar mora biti točno jednom (testovi/profil.test.js).

/** Provjeri raspored: samo poznate grupe i ključevi. Vraća {ok, errors, raspored}. */
export function validateRaspored(o, poznatiKljucevi) {
  const errors = [];
  const ids = new Set();
  const grupa = (g, razina, put) => {
    if (!g || typeof g !== "object") { errors.push(`${put}: nije objekt`); return null; }
    if (typeof g.id !== "string" || !g.id || ids.has(g.id)) errors.push(`${put}: id nedostaje ili nije jedinstven`);
    ids.add(g.id);
    if (typeof g.hr !== "string" || !g.hr.trim() || typeof g.en !== "string" || !g.en.trim()) errors.push(`${put}: nedostaje hr ili en naziv`);
    if (!Array.isArray(g.parametri) || !g.parametri.every((k) => typeof k === "string")) errors.push(`${put}: parametri moraju biti popis tekstova`);
    for (const k of g.parametri ?? []) if (!poznatiKljucevi.has(k)) errors.push(`${put}: nepoznat parametar ${String(k).slice(0, 40)}`);
    const pod = Array.isArray(g.podgrupe) ? g.podgrupe : [];
    if (pod.length && razina > 0) errors.push(`${put}: podgrupe se ne ugnježđuju`);
    return {
      id: g.id, hr: g.hr, en: g.en, otvoreno: g.otvoreno === true,
      parametri: Array.isArray(g.parametri) ? g.parametri : [],
      podgrupe: pod.map((p, i) => grupa(p, razina + 1, `${put} › ${i + 1}`)).filter(Boolean),
    };
  };
  if (!o || !Array.isArray(o.raspored)) return { ok: false, errors: ["raspored.json: nedostaje popis „raspored“"], raspored: null };
  const raspored = o.raspored.map((g, i) => grupa(g, 0, `grupa ${i + 1}`)).filter(Boolean);
  return { ok: errors.length === 0, errors, raspored };
}

/** Svi ključevi iz rasporeda, redom (za testove). */
export function sviKljucevi(grupe) {
  return grupe.flatMap((g) => [...g.parametri, ...sviKljucevi(g.podgrupe)]);
}
