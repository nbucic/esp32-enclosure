# ESP32 kutijica: upute

## 1. Instalacija (jednom)
1. Raspakiraj ZIP. Dobiješ mapu `ESP32Kutija` s datotekama `ESP32Kutija.py` i `ESP32Kutija.manifest`.
2. U Fusionu otvori **Utilities → Scripts and Add-Ins** (ili pritisni Shift+S).
3. Klikni **+** pa **Script or add-in from device** i odaberi mapu `ESP32Kutija`.

## 2. Pokretanje
1. Otvori novi, prazan dizajn (File → New Design).
2. U popisu skripti odaberi **ESP32Kutija** i klikni **Run**.
3. Pričekaj oko minutu. Na kraju se pojavi poruka s dimenzijama kutija.

Dobiješ tri komponente:
- **ESP32-C6** i **ESP32-S3**, svaka s tijelima **Dno** i **Poklopac**, plus siva podkomponenta „Referenca … (ne printati)“ koja prikazuje pločicu.
- **Probni latch**: tijela **Probni_zid** i **Probni_vrh**.

## 3. Mijenjanje mjera
1. **Modify → Change Parameters**.
2. Promijeni vrijednost, npr. `latch_angle` ili `c6_pcb_l`.
3. **Ponovno pokreni skriptu.** Ona pročita tvoje vrijednosti, obriše samo svoje stare komponente i izgradi nove. Ostatak dizajna ne dira.

Parametri s oznakom **PROCJENA** u komentaru procijenjeni su iz slika i najvjerojatnije ćeš njih ispravljati:
položaji USB-a (`usb1_y`, `usb2_y`), tipki (`boot_x/y`, `rst_x/y`) i LED-ice (`led_x/y`), te za S3 duljina i širina PCB-a.
Koordinate na pločici mjere se od ruba s USB konektorima (x) i od jednog dužeg ruba (y).

Najvažniji zajednički parametri:

| Parametar | Zadano | Što radi |
|---|---|---|
| `clr` | 0.25 mm | zračnost između dijelova |
| `latch_angle` | 60° | 90° = zaključano, 45° = lako se skida |
| `latch_ovh` | 0.7 mm | koliko strelica strši (više = jače drži) |
| `usb_recess` | 2 mm | udubljenje oko USB-a |
| `c6_text`, `s3_text` | C6 / S3 | tekst ventilacijske rešetke (nekoliko znakova) |
| `vent_text_size` | 0 mm | visina slova rešetke: 0 = automatski (najveća koja stane u polje), inače točna visina; što ne stane u polje, odreže se |
| `vent_frame_w` | 0.8 mm | širina utora koji obrubljuje polje rešetke (0 = bez utora; najmanje 0.8) |
| `vent_frame_d` | 0.5 mm | dubina tog utora |
| `vent_frame_r` | 2 mm | radijus zaobljenja kutova polja i utora |
| `vent_rim` | 2 mm | razmak od unutarnje plohe stijenki i nožica latcha do slova; utor je unutar tog razmaka (najmanje 0.8 mm punog uz slova) |
| `vent_hole_gap` | 1.2 mm | razmak od otvora tipki i LED-ice do vanjskog ruba utora |
| `vent_angle` | 45° | kut ventilacije |
| `vent_text_angle` | 0° | kut teksta rešetke prema dužoj strani (0 = uz dužu stranu, suprotno od kazaljke odozgo); ako zarotirani tekst ne stane, slova se smanje |

**Samo jedna kutija:** postavi `c6_build`, `s3_build` ili `probni_build` na 0 za ono što ne želiš graditi. Skripta tada obriše i izgradi samo ono što je na 1.

**Nova pločica:** u `ESP32Kutija.py` kopiraj jedan blok u `PROFILES`, promijeni `key`, `name`, `label` i mjere, pa pokreni skriptu.

## 4. Izvoz za print
Desni klik na tijelo (**Dno**, **Poklopac**, **Probni_zid**, **Probni_vrh**) → **Save As Mesh** → STL ili 3MF.
Ne izvozi tijela iz „Referenca“ podkomponenti.

U sliceru:
- **Dno** printaj kako jest (dno na podlozi).
- **Poklopac** i **Probni_vrh** okreni naopako (ravna gornja ploha na podlogu). Nožice latcha i štapići gumba tada gledaju prema gore.
- **Probni_zid** položi na veću plohu.
- Potpore nisu potrebne.

## 5. Redoslijed
1. Isprintaj **probni latch** (desetak minuta). Gurni Probni_zid između nožica i ruba Probni_vrh dok ne klikne. Zarez na zidu označava stranu s 45°, a brojevi na vrhu pokazuju kut za svaki latch.
2. Kut koji ti najbolje drži upiši u `latch_angle` i ponovno pokreni skriptu.
3. Isprintaj kutiju. Ako nešto ne paše, izmjeri razliku i ispravi odgovarajući parametar.

**Sklapanje:** pločicu s nožicama prema dolje utakni u utore u dnu, pa poklopac pritisni odozgo dok sva četiri latcha ne kliknu.
**Otvaranje:** jače povuci poklopac prema gore. Pri kutu od 90° kroz prozorčiće pritisni strelice prema unutra.

## 6. Ako nešto pođe po zlu
Skripta ne staje na prvoj grešci, nego je zapiše i nastavi dalje. Cijeli zapis je u datoteci `ESP32Kutija_log.txt` u mapi skripte. Pošalji mi tu datoteku ili snimku poruke s greškom.
