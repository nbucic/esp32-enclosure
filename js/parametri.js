// Zadani parametri i profili pločica.
// Port iz fusion/ESP32Kutija/ESP32Kutija.py (COMMON; profili pločica su u profili/*.json). Imena parametara su ista kao u Pythonu.
// Zapis: [ime, zadana vrijednost, jedinica, opis]. "PROCJENA" = procijenjeno, provjeri nakon probnog printa.
// (Profili pločica će u fazi 3 otići u zasebne JSON datoteke u profili/.)

export const COMMON = [
  ["wall", 2.0, "mm", "Debljina bočnih stijenki (5 linija mlaznice 0.4)"],
  ["top_t", 2.0, "mm", "Debljina poklopca (gornje plohe)"],
  ["floor_t", 1.6, "mm", "Debljina dna"],
  ["nozzle", 0.4, "mm", "Promjer mlaznice printera (zadano 0.4); iz njega se računa najmanja debljina dijelova (2 × mlaznica)"],
  ["bridge_max", 20, "mm", "Najveće premoštenje koje printer podnosi bez potpora (zadano 20)"],
  ["clr", 0.25, "mm", "Zračnost između dijelova (zadano 0.25)"],
  ["pcb_clr", 0.4, "mm", "Zračnost oko PCB-a na kraju s antenom"],
  ["top_gap", 1.0, "mm", "Razmak između najviše komponente i poklopca"],
  ["lip_h", 2.0, "mm", "Koliko rub dna ulazi u poklopac (zaštita kod pada)"],
  ["usb_clr", 0.4, "mm", "Zračnost oko USB-C konektora u otvoru"],
  ["plug_w", 12.5, "mm", "Širina udubljenja za čep USB kabela"],
  ["plug_h", 7.0, "mm", "Visina udubljenja za čep USB kabela"],
  ["usb_recess", 2.0, "mm", "Dubina udubljenja oko USB-a"],
  ["latch_w", 6.0, "mm", "Širina latcha"],
  ["latch_t", 1.6, "mm", "Debljina savitljive nožice latcha"],
  ["latch_ovh", 0.7, "mm", "Koliko strelica latcha strši"],
  ["latch_tip", 0.6, "mm", "Visina ravnog dijela vrha strelice"],
  ["latch_angle", 60.0, "deg", "Kut stražnje strane strelice: 90=zaključano, 45=lako se skida"],
  ["latch_lead", 30.0, "deg", "Kut prednje (kose) strane strelice od okomice"],
  ["latch_drop", 7.0, "mm", "Koliko strelica ide ispod razdjelne linije (dužina nožice)"],
  ["btn_boot_on", 1, "", "Printani gumb BOOT: 1 = da, 0 = bez gumba (nema otvora u poklopcu)"],
  ["btn_rst_on", 1, "", "Printani gumb RST: 1 = da, 0 = bez gumba (nema otvora u poklopcu)"],
  ["led_on", 1, "", "Rupa iznad LED-ice: 1 = da, 0 = bez rupe"],
  ["btn_letter_on", 1, "", "Slovo B/R ugravirano u jezičak gumba: 1 = da, 0 = ne"],
  ["tst_mode", 0, "", "Probni prikaz: ispuna slova B/R u kontrastnoj boji (samo pregled, ne izvozi se)"],
  ["btn_letter_d", 0.4, "mm", "Dubina slova u jezičku (ostatak jezička mora biti barem dvije linije mlaznice)"],
  ["usb_label_on", 0, "", "Natpisi ispod USB otvora na vanjskoj plohi kratke stijenke (usb1_text, usb2_text): 1 = da, 0 = ne"],
  ["usb_label_h", 4, "mm", "Visina slova natpisa uz USB (smanji se ako ne stane)"],
  ["usb_label_d", 0.4, "mm", "Dubina natpisa u stijenku (ostatak stijenke barem 0.8 mm)"],
  ["ant_out", 0, "", "Antena ostaje vani: 0 = unutra, 1 = kutija završava na rubu PCB-a, a modul viri kroz prorez u zadnjoj stijenci"],
  ["ant_slot_clr", 0.4, "mm", "Zračnost proreza za antenu oko modula"],
  ["latch_end", 17.0, "mm", "Položaj latcheva od prednjeg i stražnjeg kraja (samo kad je antena vani; inače vrijedi latch_pos)"],
  ["latch_pos", 0.3, "", "Položaj latcheva po dužini (0.3 = na 30% i 70% dužine)"],
  ["tongue_l", 10.0, "mm", "Dužina savitljivog jezička gumba"],
  ["tongue_w", 5.0, "mm", "Širina jezička gumba"],
  ["tongue_t", 1.2, "mm", "Debljina jezička gumba"],
  ["btn_slot", 0.8, "mm", "Širina proreza oko jezička"],
  ["plunger_d", 2.5, "mm", "Promjer štapića koji pritisne tipku"],
  ["btn_gap", 0.3, "mm", "Razmak štapića od tipke"],
  ["led_d", 2.0, "mm", "Promjer rupe iznad LED-ice"],
  ["vent_w", 1.6, "mm", "Širina ventilacijskog proreza"],
  ["vent_pitch", 3.6, "mm", "Razmak ventilacijskih proreza"],
  ["vent_angle", 45.0, "deg", "Kut ventilacijskih proreza"],
  ["probni_build", 1.0, "", "Izgradi probni latch: 1 = da, 0 = ne"],
  ["vent_text_size", 0.0, "mm", "Visina slova rešetke: 0 = automatski (najveća koja stane), inače točna visina; što ne stane u polje, odreže se"],
  ["vent_frame_w", 0.8, "mm", "Širina utora koji obrubljuje polje rešetke (0 = bez utora; najmanje 0.8)"],
  ["vent_frame_d", 0.5, "mm", "Dubina utora oko polja rešetke"],
  ["vent_frame_r", 2.0, "mm", "Radijus zaobljenja kutova polja rešetke i utora"],
  ["vent_rim", 2.0, "mm", "Razmak od unutarnje plohe stijenki i nožica latcha do slova; utor je unutar tog razmaka (najmanje 0.8 punog uz slova)"],
  ["vent_hole_gap", 1.2, "mm", "Razmak od otvora tipki i LED-ice do vanjskog ruba utora (zatim ide utor i vent_rim)"],
  ["vent_text_angle", 0.0, "deg", "Kut ispisa teksta rešetke prema dužoj strani (0 = uz dužu stranu, suprotno od kazaljke gledano odozgo)"],
  ["plat_full", 1, "", "Pločica leži cijelom donjom stranom na platformi (header i nožice u širokom utoru); 0 = oslanja se samo plastika headera, nožice u uskom utoru"],
  ["hdr_ch_w", 3.2, "mm", "Širina utora za plastiku headera i nožice kad pločica leži na platformi (plat_full = 1)"],
  ["pin_ch_w", 1.6, "mm", "Širina utora za nožice (kod pin_holes = 1: stranica kvadratne rupe za svaku nožicu)"],
  ["pin_holes", 0, "", "Kad se oslanja samo plastika headera (plat_full = 0): 1 = zasebna rupa za svaku nožicu (izračunato iz pin_x0, pin_count i pin_header_width), 0 = jedan dugi utor"],
  ["pin_clr", 0.8, "mm", "Razmak vrhova nožica od dna utora"],
  ["hdr_h", 2.5, "mm", "Visina plastičnog dijela headera (ispod PCB-a)"],
  ["pin_len", 6.0, "mm", "Dužina nožica ispod plastičnog dijela"],
];

const BTN_DIR = "Smjer jezička gumba: 0=prema anteni, 90=+y, 180=prema USB-u, 270=-y";

// Parametri pločice (vrijednosti su u profili/*.json): [ime, jedinica, opis, min, max].
// Granice služe za provjeru ulaza (sučelje, URL, učitani JSON i issue→PR Action).
export const BOARD_PARAMS = [
  ["pcb_l", "mm", "Dužina PCB-a", 10, 150],
  ["pcb_w", "mm", "Širina PCB-a", 10, 80],
  ["pcb_t", "mm", "Debljina PCB-a", 0.4, 4],
  ["mod_ovh", "mm", "Koliko modul (antena) strši preko PCB-a", 0, 20],
  ["mod_l", "mm", "Dužina WROOM-1 modula", 5, 60],
  ["mod_w", "mm", "Širina WROOM-1 modula", 5, 40],
  ["mod_h", "mm", "Visina WROOM-1 modula (metalni štit) iznad PCB-a", 1, 10],
  ["ant_t", "mm", "Debljina antenskog dijela modula koji strši preko PCB-a (golo PCB, bez štita); određuje visinu proreza", 0.2, 3],
  ["comp_h", "mm", "Visina najviše komponente iznad PCB-a", 0, 15],
  ["usb_w", "mm", "Širina USB-C konektora", 3, 20],
  ["usb_h", "mm", "Visina USB-C konektora", 1, 10],
  ["usb_ovh", "mm", "Koliko USB strši preko ruba PCB-a", -3, 5],
  ["usb1_y", "mm", "Sredina 1. USB-a (y)", 0, 80],
  ["usb2_y", "mm", "Sredina 2. USB-a (y)", 0, 80],
  ["boot_x", "mm", "Tipka BOOT (x)", 0, 150],
  ["boot_y", "mm", "Tipka BOOT (y)", 0, 80],
  ["rst_x", "mm", "Tipka RST (x)", 0, 150],
  ["rst_y", "mm", "Tipka RST (y)", 0, 80],
  ["boot_dir", "deg", BTN_DIR, 0, 360],
  ["rst_dir", "deg", BTN_DIR, 0, 360],
  ["btn_h", "mm", "Visina tipke iznad PCB-a", 0.5, 10],
  ["led_x", "mm", "RGB LED (x)", 0, 150],
  ["led_y", "mm", "RGB LED (y)", 0, 80],
  ["pin_x0", "mm", "Početak reda nožica (na strani USB-a): od kraće stranice PCB-a uz USB do ruba prve nožice", 0, 150],
  ["pin_count", "", "Broj nožica u jednom redu (cijeli broj)", 1, 60],
  ["pin_header_width", "mm", "Širina plastičnog dijela headera oko nožice (standardno 2.54); ujedno razmak nožica i udaljenost sredine reda od ruba je pola toga", 1, 5],
];


export const GAP_BETWEEN = 15.0; // razmak između kutijica u dizajnu (mm)
export const COUPON_ANGLES = [45.0, 60.0, 75.0];

/** [[ime, vrijednost, ...], ...] -> {ime: vrijednost} */
export function toDict(list) {
  const d = {};
  for (const row of list) d[row[0]] = row[1];
  return d;
}

