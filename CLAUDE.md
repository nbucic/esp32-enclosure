# ESP32 enclosure: kontekst i plan (predaja iz Claude chata)

Korisnik piše hrvatski; odgovaraj na hrvatskom. Primarno radi u PHP/Symfony, ovo mu je hobi projekt.
Korisnik voli da ga se pita kroz AskUserQuestion prije većih odluka i da dobiva plan prije izvođenja.

## Što postoji (ovaj folder)

- `fusion/ESP32Kutija/`: Fusion (Autodesk) Python skripta koja generira parametarsku kutiju. Radi, korisnik je
  pokrenuo i isprintao C6 verziju. `UPUTE.md` su upute za korisnika.
  - Geometrija je odvojena od Fusiona: `Layout`, `build_case`, `build_coupon`, `hook_profile`, `vent_polygons`
    rade preko "backend" sučelja (`box`, `ring`, `cyl`, `prism_z`, `prism_x`, `text`, `text_grille`, `sub`).
    `FusionBackend` je jedina implementacija vezana za Fusion API.
  - Parametri su Fusion User Parameters; skripta ih čita ako postoje, inače ih napravi s default vrijednostima.
    Promjena parametra = ponovno pokretanje skripte (briše samo svoje komponente, atribut `esp32kutija/generirano`).
  - `<key>_build` (0/1) i `probni_build` biraju što se gradi.
  - Tekst rešetke je tekstualni user parametar `c6_text`, `s3_text` (Fusion API ≥ studeni 2025, `createInput3`,
    fallback na tekst iz skripte).
- `alati/geomtest.py`: istu geometriju gradi s **manifold3d** (pip) i provjerava: tijela se ne preklapaju
  (dno/poklopac = 0 mm³), nema kolizije s referentnim modelom pločice, poklopac je jedan komad.
  Tekst rešetke u testu ide preko matplotlib TextPath (DejaVu Sans Bold).
- `alati/render.py`: PNG prikazi i presjeci u `alati/izlaz/`.
- `alati/mockrun.py`: pokreće Fusion dio skripte s lažnim `adsk` modulom (hvata Python greške).

Pokretanje testova: `pip install manifold3d trimesh matplotlib numpy` pa `python3 alati/geomtest.py`.

## Dizajn kutije (dogovoreno s korisnikom)

- Printer: Creality Ender 3, mlaznica 0.4, slojevi 0.2, PLA. Zračnost `clr` 0.25, stijenka 2.0, latch 1.6.
- Razdjelna linija kroz sredinu USB-C konektora; poklopac preklapa dno (unutarnji rub `lip_h` 2 mm).
- 2 USB-C otvora s udubljenjem `usb_recess` 2 mm za čep kabela.
- 4 snap-fit latcha (2 po dužoj strani), strelica `latch_angle` 60° (90 = zaključano), `latch_ovh` 0.7.
  Probni komad s 3 latcha (45/60/75°) za odabir kuta.
- Pločica nožicama prema dolje u utore u platformi dna.
- Printani savitljivi gumbi za BOOT/RST (jezičak + štapić); smjer jezička `<btn>_dir` (0/90/180/270).
- Rupa iznad LED-ice.
- Ventilacija: tekst (npr. "C6") ispunjen kosim prorezima pod 45° (mostići drže "otoke" slova). Gravirani natpis uklonjen.
- Antena modula (WROOM-1) viri 6 mm preko PCB-a na obje pločice.

## Pločice

- **C6**: MuseLab nanoESP32-C6 v1.0 (github.com/wuxx/nanoESP32-C6), modul ESP32-C6-WROOM-1-N16 (oznaka MAN16),
  PCB 46.2 × 28 mm (sa slike oglasa). Korisnik ima ~10 komada.
  **Provjereno (izmjereno ravnalom, prosinac 2026):** usb_ovh 0, usb2_y 22, boot (13.5, 5.5), led (24, 14),
  boot_dir = rst_dir = 180; ostale vrijednosti (usb1_y 7, rst 13.5/22.5, ...) ostale su kakve su bile i
  profil je bio označen `provjereno` (JS `js/parametri.js` i Python skripta usklađeni, referenca regenerirana).
  Prosinac 2026: ponovno izmjeren (pin_x0 8.45, mod_ovh 6.6, ant_t 0.7) i opet `provjereno`. Mjere su u `profili/c6.json`.
- **S3**: Hornaxsys "ESP32-S3-DevKit C" N16R8, klon ESP32-S3-DevKitC-1 s 2× USB-C. Prosinac 2026: izmjeren i `provjereno`
  (PCB 57.2 × 28.2; mjere u `profili/s3.json`). BOOT je isključen u profilu (`btn_boot_on` 0), jer bi se jezičci preklapali s RST.
  LED rupa i S3 tekst nisu se pojavili u Fusionu kod korisnika; dodana je robusnost (`_resolve` tijela po imenu)
  i dijagnostika (`DIJAGNOZA ... postalo nevazece`) — rezultat još nije javljen.

## Sljedeći korak: web generator (GitHub Pages)

Odluke korisnika:
- Repo **`nbucic/esp32-enclosure`**, javni. Stranica: `https://nbucic.github.io/esp32-enclosure`.
  (Postoji i stari user-site repo `nbucic/nbucic.github.io`, ne diraj ga.)
- Jezik: **hrvatski + engleski** (prekidač).
- **Tema:** prekidač dark/light odmah uz prekidač jezika (zaglavlje). Početno prema `prefers-color-scheme`,
  izbor se pamti u `localStorage`; boje preko CSS varijabli, 3D pregled (pozadina/materijali) prati temu.
- Licenca: **CC BY-NC 4.0** (korisniku je napomenuto da CC ne preporučuje CC licence za kod; ostao pri CC BY-NC).
- **Bez maila.** Novi profil pločice predlaže se isključivo kao **GitHub issue** (predložak "Nova pločica",
  prepopunjen iz stranice), a **GitHub Action** iz issuea automatski napravi **PR** s `profili/<ime>.json`.
  Issue je nepovjerljiv ulaz: samo parsiraj JSON, dopusti samo poznate ključeve i brojeve u granicama,
  nikad ne interpoliraj sadržaj issuea u shell; pri grešci komentiraj issue s razlogom, bez PR-a.
- **Čišćenje nakon merge-a:** repo mora zatvarati povezani issue i brisati branch nakon merge-a (ako postavke
  repoa to dozvoljavaju). Implementacija: PR koji napravi Action u tijelu ima `Closes #<broj issuea>` (issue se
  zatvara automatski pri merge-u u default branch), a u postavkama repoa uključiti "automatically delete head
  branches" (`gh api -X PATCH repos/nbucic/esp32-enclosure -F delete_branch_on_merge=true`). Ako Action ne smije
  ručno brisati branch, osloniti se na tu postavku; za ostale PR-ove vrijedi isto.
- Profili kao zasebne JSON datoteke u `profili/` s oznakom `provjereno` / `procjena`; stranica ih učita sama.
  Imena: "MuseLab nanoESP32-C6 v1.0" i "ESP32-S3-DevKitC-1 klon, 2× USB-C (Hornaxsys N16R8)".
  Kasnije se mogu dodati originalne Espressif pločice iz službenih crteža (DXF).
- Font rešetke: slobodni font ugrađen u stranicu (npr. Roboto Bold, Apache-2.0) jer Arial se ne smije distribuirati.

Planirana struktura:
- `index.html`, `js/` (UI, 3D pregled three.js, izvoz), `js/geometrija.js` (port Python geometrije na
  **manifold-3d** WASM, ista biblioteka kao u testu), tekst preko opentype.js.
- Izvoz: STL (dno, poklopac zasebno) i 3MF (oba dijela na podlozi, poklopac okrenut naopako), probni latch.
- Parametri u URL-u, preuzimanje/učitavanje JSON-a, gumb "Predloži pločicu" → GitHub issue.
- `fusion/ESP32Kutija.py` ostaje u repou.
- `testovi/`: Node test koji uspoređuje JS geometriju s Python referencom (volumeni, preklapanja, broj dijelova).
- `.github/workflows/`: deploy Pages (Actions) + issue→PR; `.github/ISSUE_TEMPLATE/nova-plocica.yml`.

Stanje (prosinac 2026): faze 1 i 2 gotove i potvrđene u pregledniku. Faza 3 napisana (profili/*.json, `js/profil.js`
validacija + URL stanje, gumbi Dijeljenje na stranici, `scripts/profil-iz-issuea.mjs`, workflow
`.github/workflows/nova-plocica.yml`, predložak issuea) i pokrivena Node testovima (`npm test`); sučelje faze 3 nije
još provjereno u pregledniku, a Action nije isprobana na GitHubu (repo još ne postoji). Profil iz issuea uvijek
ulazi kao `procjena`; PR ima `Closes #N`, brisanje brancha rješava postavka repoa.
Raspored parametara u sučelju (grupe/podgrupe, HR+EN nazivi) je podatak u `raspored.json` (loader/provjera `js/raspored.js`), isti oblik koji izvozi korisnikov demo
(artifact "Raspored parametara"; JSON se može samo zamijeniti); grupiranje je neovisno o tome je li parametar zajednički ili po pločici.
Editor rasporeda: `dev/raspored.html` (samo lokalno, uz `npm run serve`): povuci-i-ispusti, svaka promjena se odmah
zapisuje u `raspored.json` preko `POST /api/raspored` (scripts/serve.py, sluša samo 127.0.0.1, prima samo localhost
Origin). Pri objavi na Pages `dev/` i `scripts/` NE objavljivati (u deploy kopirati samo što stranica treba).
Antena vani (samo web, Fusion još NE): zajednički `ant_out` (0/1), `ant_slot_clr`, `latch_end`; po pločici `mod_h`. Uz `ant_out=1`
kutija završava na rubu PCB-a (kraća za `mod_ovh`), prorez za modul je u zadnjoj stijenci dna i poklopca, latchevi su na
`latch_end` od oba kraja. Tekst rešetke `---` (samo crtice) ili prazan = polje ispunjeno samo kosim prorezima.
Slova B/R ugravirana u jezičke (`btn_letter_on`, `btn_letter_d`; samo web) i natpisi uz USB na dnu (`usb_label_on`, po pločici `usb1_text`/`usb2_text` u profilu; samo web, zadano isključeno); Fusion još NE.
Platforma (samo web): `plat_full` (zadano 1) = pločica leži cijelom donjom stranom na platformi, header i nožice su u širokom utoru; 0 = stari način (plastika headera na platformi, nožice u uskom utoru). Širina utora je JEDAN parametar `pin_ch_w` (prosinac 2026: `hdr_ch_w` spojen u njega): zadano 0 = automatski 3.2 uz plat_full 1, 1.6 uz plat_full 0 (`CH_W_PUNA`/`CH_W_NOZICE` u js/geometrija.js); upisana vrijednost vrijedi u oba načina. Fusion/Python imaju `pin_ch_w` 1.6 (samo način 0). Python referenca i Fusion znaju samo način 0, pa Node test uspoređuje s Pythonom uz `plat_full: 0`.
Nožice (prosinac 2026, web + Fusion + Python referenca): `row_inset` i `pin_x_last` su UKLONJENI. Red nožica je uvijek uz duži rub
(sredina reda = `pin_header_width`/2 od ruba). Po pločici: `pin_x0` (od ruba uz USB do početka headera), `pin_count` (cijeli broj),
`pin_header_width` (širina plastike headera, standardno 2.54 = ujedno razmak igala). Kraj reda = pin_x0 + pin_count × širina;
sredina i-te igle = pin_x0 + širina/2 + i × širina (`pinCentre`). Stari JSON-ovi se pretvaraju u `migrirajParams` (js/profil.js).
`pin_holes` (zasebna rupa za svaku iglu) je UKLONJEN (prosinac 2026, premali utori su rizični za ispis): uvijek jedan utor cijelom dužinom reda.
Referentne igle u webu su pojedinačne. Ako je pinEnd > pcb_l + PIN_TOL (0.05), geometrija javlja "Red nožica izlazi preko ruba PCB-a"
(oba načina), uz prijedlog najvećeg pin_x0 i pin_count. Profile ne mijenjati bez korisnika.
Lokalno: `npm run serve` pa http://localhost:8000. Gumb **Spremi** (uz "Vrati zadane", vidljiv samo na localhostu kad
`GET /api/dev` odgovori) upiše parametre i tekstove trenutne pločice u `profili/<key>.json` preko `POST /api/profil`
(samo postojeći profili iz index.json, isti skup ključeva; ime/izvor ostaju). Split gumb: glavni dio ne dira status,
strelica nudi "Spremi kao provjereno" / "Save as verified" (server prima samo status `provjereno`). Zajednički parametri se ne spremaju (poruka upozori). Python referenca: `.venv/bin/python alati/referenca.py`.

Faze (nakon svake javi korisniku rezultat):
1. Geometrija u JS + testovi protiv Python verzije.
2. Stranica: prekidači jezika i teme, izbornik profila, grupirani parametri, 3D pregled (rastavljeno, presjek), izvoz STL/3MF, probni latch.
3. Dijeljenje: URL, JSON, "Predloži pločicu" + Action issue→PR.
4. Objava + README (HR/EN), provjera stranice u pregledniku.

Postavljanje repoa preko `gh` (korisnik ima gh u WSL2; pitaj prije kreiranja):
```
gh repo create nbucic/esp32-enclosure --public --description "Parametarska kutija za ESP32 DevKit plocice"
gh api -X POST repos/nbucic/esp32-enclosure/pages -f build_type=workflow
gh api -X PUT repos/nbucic/esp32-enclosure/actions/permissions/workflow \
  -f default_workflow_permissions=write -F can_approve_pull_request_reviews=true
gh api -X PATCH repos/nbucic/esp32-enclosure -F delete_branch_on_merge=true
gh label create nova-plocica --repo nbucic/esp32-enclosure --description "Prijedlog nove plocice" --color 0e8a16
```

Commitove i push radi tek kad korisnik potvrdi.

Tipke po pločici (prosinac 2026, web + Python/Fusion): `btn_boot_on` / `btn_rst_on` su parametri PLOČICE u profilu (S3: BOOT 0,
C6: obje 1); stari profili bez njih dobiju 1 u `migrirajParams`. Preklapanje jezičaka aktivnih tipki je GREŠKA
("NE MOZE SE PRINTATI ... se preklapaju"), jer se poklopac raspada. `led_on` je i dalje zajednički.
Fusion/Python usklađen s profilima C6/S3 (mjere iz JSON-a) i referenca regenerirana; web-only značajke (ant_out, slova B/R,
natpisi uz USB, plat_full 1) Fusion još NE zna. `alati/mockrun.py` javlja "GRESKA ... ventilacija: MagicMock" i na starom kodu (ograničenje mocka).
