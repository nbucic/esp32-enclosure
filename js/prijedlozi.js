// Prijedlozi ispravaka uz poruke (greške i upozorenja gradnje).
// Čista funkcija bez DOM-a: poruka (kako je zapisuje geometrija, na hrvatskom) + trenutni parametri -> {tekst, params} ili null.
// params su ključevi parametara koje stranica nudi kao gumbe (klik otvori i istakne polje).
import { PIN_TOL, CH_W_PUNA } from "./geometrija.js";

const f = (x, n = 2) => String(Number(Number(x).toFixed(n)));

export function prijedlog(msg, P, B, lang = "hr") {
  const en = lang === "en";
  const T = (hr, e) => (en ? e : hr);
  const m = (re) => msg.match(re);
  const minF = 2 * (P.nozzle ?? 0.4);
  let r;

  if ((r = m(/prorez za antenu premošćuje ([\d.]+) mm, printer podnosi najviše ([\d.]+) mm/))) {
    const maxClr = (Number(r[2]) - B.mod_w) / 2;
    return {
      tekst: T(
        `Širina proreza je mod_w + 2 × ant_slot_clr = ${r[1]} mm. ${maxClr >= 0.1 ? `Smanji ant_slot_clr na najviše ${f(maxClr)} mm` : "Sama širina modula već je prevelika za ovaj printer"}, ili u postavkama printera povećaj najveće premošćenje (bridge_max) ako ga printer podnosi, ili isključi ant_out.`,
        `The slot width is mod_w + 2 × ant_slot_clr = ${r[1]} mm. ${maxClr >= 0.1 ? `Reduce ant_slot_clr to at most ${f(maxClr)} mm` : "The module width alone is already too large for this printer"}, or raise the maximum bridge (bridge_max) in the printer settings if your printer can do it, or turn off ant_out.`),
      params: ["ant_slot_clr", "bridge_max", "ant_out"],
    };
  }
  if ((r = m(/iza slova u jezičku ostaje ([\d.]+) mm \(treba barem ([\d.]+) mm\)/))) {
    const maxd = P.tongue_t - Number(r[2]);
    return {
      tekst: T(`Smanji btn_letter_d na najviše ${f(maxd)} mm (tongue_t ${f(P.tongue_t)} − ${r[2]}), ili povećaj debljinu jezička tongue_t.`,
        `Reduce btn_letter_d to at most ${f(maxd)} mm (tongue_t ${f(P.tongue_t)} − ${r[2]}), or increase the tongue thickness tongue_t.`),
      params: ["btn_letter_d", "tongue_t"],
    };
  }
  if (/pretijesan za slovo/.test(msg)) {
    return {
      tekst: T("Susjedni prorez presužava jezičak. Razmakni tipke (boot_x / rst_x ili boot_y / rst_y), povećaj tongue_w, ili isključi slova (btn_letter_on).",
        "The neighbouring slot narrows the tongue. Move the buttons apart (boot_x / rst_x or boot_y / rst_y), increase tongue_w, or turn the letters off (btn_letter_on)."),
      params: ["boot_x", "rst_x", "tongue_w", "btn_letter_on"],
    };
  }
  if ((r = m(/slovo u jezičku (\w+) visine ([\d.]+) mm ima potez/))) {
    const faktor = (minF / 0.2) / Number(r[2]);
    const novi = Math.ceil((1.4 + (P.tongue_w - 1.4) * faktor) * 2) / 2;
    return {
      tekst: T(`Slovo je premalo za mlaznicu (potez treba biti barem ${f(minF, 1)} mm). Povećaj tongue_w na oko ${f(novi, 1)} mm (sad ${f(P.tongue_w)}); ako su tipke blizu jedna drugoj, razmakni ih jer susjedni prorez sužava jezičak. Ili isključi slova (btn_letter_on).`,
        `The letter is too small for the nozzle (stroke needs at least ${f(minF, 1)} mm). Increase tongue_w to about ${f(novi, 1)} mm (now ${f(P.tongue_w)}); if the buttons are close together, move them apart because the neighbouring slot narrows the tongue. Or turn the letters off (btn_letter_on).`),
      params: ["tongue_w", "boot_x", "rst_x", "btn_letter_on"],
    };
  }
  if (/natpis na stijenci je predubok/.test(msg)) {
    return {
      tekst: T(`Smanji usb_label_d na najviše ${f(P.wall - 0.8)} mm (stijenka ${f(P.wall)} mm, mora ostati barem 0,8 mm) ili povećaj debljinu stijenke wall.`,
        `Reduce usb_label_d to at most ${f(P.wall - 0.8)} mm (wall ${f(P.wall)} mm, at least 0.8 mm must remain) or increase the wall thickness wall.`),
      params: ["usb_label_d", "wall"],
    };
  }
  if (/ispod USB otvora nema mjesta za natpis/.test(msg)) {
    return {
      tekst: T("Ispod udubljenja za čep kabela nema dovoljno visine. Smanji plug_h ili isključi natpise (usb_label_on).",
        "There is not enough height below the cable plug recess. Reduce plug_h or turn the labels off (usb_label_on)."),
      params: ["plug_h", "usb_label_on"],
    };
  }
  if ((r = m(/natpis (usb\d_text) visine/))) {
    return {
      tekst: T(`Tekst se poravnava prema rubu (1 mm od središta kutije), ali ni tamo ne stane u željenoj visini. Skrati tekst u ${r[1]}, smanji usb_label_h ili isključi natpise (usb_label_on).`,
        `The text is aligned outwards (1 mm from the box centre) but still does not fit at the wanted height. Shorten the text in ${r[1]}, reduce usb_label_h or turn the labels off (usb_label_on).`),
      params: [r[1], "usb_label_h", "usb_label_on"],
    };
  }
  if ((r = m(/jezičak gumba (\w+) izlazi preko stijenke/))) {
    const n = r[1];
    return {
      tekst: T(`Jezičak ${n} ulazi u stijenku. Zakreni ga (${n}_dir: 0, 90, 180 ili 270), skrati tongue_l ili pomakni tipku (${n}_x, ${n}_y).`,
        `The ${n} tongue runs into the wall. Rotate it (${n}_dir: 0, 90, 180 or 270), shorten tongue_l or move the button (${n}_x, ${n}_y).`),
      params: [n + "_dir", "tongue_l", n + "_x", n + "_y"],
    };
  }
  if (/jezičci gumba .* se preklapaju/.test(msg)) {
    const need = P.tongue_w + 2 * P.btn_slot;
    return {
      tekst: T(`Jezičci s prorezima se preklapaju, pa se poklopac raspada ili jezičak puca. Za jezičke jedan uz drugi razmak sredina tipki treba biti barem tongue_w + 2 × btn_slot = ${f(need)} mm. Razmakni tipke (boot_x / rst_x ili boot_y / rst_y), okreni jedan jezičak (*_dir), smanji tongue_w / btn_slot ili isključi tipku koja ne treba (btn_boot_on / btn_rst_on).`,
        `The tongues with their slots overlap, so the cover falls apart or a tongue breaks. For tongues side by side the distance between button centres must be at least tongue_w + 2 × btn_slot = ${f(need)} mm. Move the buttons apart (boot_x / rst_x or boot_y / rst_y), rotate one tongue (*_dir), reduce tongue_w / btn_slot or turn off a button you do not need (btn_boot_on / btn_rst_on).`),
      params: ["boot_x", "rst_x", "boot_dir", "rst_dir", "tongue_w", "btn_slot", "btn_boot_on", "btn_rst_on"],
    };
  }
  if ((r = m(/vent_rim ([\d.]+) mm je manji od ([\d.]+) mm/))) {
    return {
      tekst: T(`Povećaj vent_rim na najmanje ${r[2]} mm (dvije linije mlaznice), ili u postavkama printera stavi manju mlaznicu.`,
        `Increase vent_rim to at least ${r[2]} mm (two nozzle lines), or choose a smaller nozzle in the printer settings.`),
      params: ["vent_rim", "nozzle"],
    };
  }
  if (/premalo mjesta za ventilaciju/.test(msg)) {
    return {
      tekst: T("Polje za ventilaciju je manje od 5 mm. Smanji vent_rim ili vent_hole_gap, isključi tipku ili LED (btn_boot_on, btn_rst_on, led_on) ili ih pomakni prema USB-u.",
        "The ventilation field is smaller than 5 mm. Reduce vent_rim or vent_hole_gap, turn off a button or the LED (btn_boot_on, btn_rst_on, led_on) or move them towards the USB end."),
      params: ["vent_rim", "vent_hole_gap", "led_on", "btn_boot_on", "btn_rst_on"],
    };
  }
  if ((r = m(/vent_frame_w ([\d.]+) mm je manji od ([\d.]+) mm/))) {
    return {
      tekst: T(`Postavi vent_frame_w na barem ${r[2]} mm ili na 0 (bez utora).`, `Set vent_frame_w to at least ${r[2]} mm or to 0 (no groove).`),
      params: ["vent_frame_w"],
    };
  }
  if (/uz slova ostaje samo/.test(msg)) {
    return {
      tekst: T(`Povećaj vent_rim na najmanje ${f(P.vent_frame_w + minF)} mm ili smanji vent_frame_w na najviše ${f(P.vent_rim - minF)} mm (ili 0 za bez utora).`,
        `Increase vent_rim to at least ${f(P.vent_frame_w + minF)} mm or reduce vent_frame_w to at most ${f(P.vent_rim - minF)} mm (or 0 for no groove).`),
      params: ["vent_rim", "vent_frame_w"],
    };
  }
  if ((r = m(/tekst rešetke visine ([\d.]+) mm veći je od polja \(stane ([\d.]+) mm\)/))) {
    return {
      tekst: T(`Smanji vent_text_size na najviše ${r[2]} mm ili stavi 0 (automatski), skrati tekst rešetke ili zakreni tekst (vent_text_angle).`,
        `Reduce vent_text_size to at most ${r[2]} mm or set 0 (automatic), shorten the grille text or rotate it (vent_text_angle).`),
      params: ["vent_text_size", "text", "vent_text_angle"],
    };
  }
  if (/Red nožica izlazi preko ruba PCB-a/.test(msg)) {
    const w = B.pin_header_width, n = Math.round(B.pin_count);
    const maxX0 = B.pcb_l - n * w;
    const maxN = Math.floor((B.pcb_l - B.pin_x0 + PIN_TOL) / w);
    const x0Hr = maxX0 >= 0 ? `smanji pin_x0 na najviše ${f(maxX0)} mm (pcb_l ${f(B.pcb_l)} − ${n} × ${f(w)})` : `${n} nožica ne stane ni uz pin_x0 = 0`;
    const x0En = maxX0 >= 0 ? `reduce pin_x0 to at most ${f(maxX0)} mm (pcb_l ${f(B.pcb_l)} − ${n} × ${f(w)})` : `${n} pins do not fit even with pin_x0 = 0`;
    return {
      tekst: T(`Red nožica je dulji od pločice. Izmjeri pločicu pa ${x0Hr}, ili smanji pin_count na najviše ${maxN} (uz pin_x0 ${f(B.pin_x0)}), ili provjeri pcb_l i pin_header_width.`,
        `The pin row is longer than the board. Measure the board, then ${x0En}, or reduce pin_count to at most ${maxN} (with pin_x0 ${f(B.pin_x0)}), or check pcb_l and pin_header_width.`),
      params: ["pin_x0", "pin_count", "pcb_l", "pin_header_width"],
    };
  }
  if (/utor pin_ch_w .* preuzak za plastiku headera/.test(msg)) {
    const min = B.pin_header_width + 0.3;
    return {
      tekst: T(`Uz plat_full = 1 utor drži plastiku headera (${f(B.pin_header_width)} mm), pa treba zračnost sa svake strane. Postavi pin_ch_w na barem ${f(min)} mm ili na 0 (automatski ${CH_W_PUNA}), ili isključi plat_full pa se pločica oslanja samo plastikom headera.`,
        `With plat_full = 1 the slot holds the header plastic (${f(B.pin_header_width)} mm), so it needs clearance on each side. Set pin_ch_w to at least ${f(min)} mm or to 0 (automatic ${CH_W_PUNA}), or turn off plat_full so the board rests only on the header plastic.`),
      params: ["pin_ch_w", "plat_full"],
    };
  }
  if (/lip_h smanjen/.test(msg)) {
    return {
      tekst: T("Rub dna ne stane u visinu poklopca pa je automatski skraćen. Povećaj top_gap (razmak iznad komponenti) ili ručno smanji lip_h.",
        "The bottom lip does not fit into the lid height, so it was shortened automatically. Increase top_gap (clearance above components) or reduce lip_h yourself."),
      params: ["lip_h", "top_gap"],
    };
  }
  if (/latch_drop smanjen/.test(msg)) {
    return {
      tekst: T(`Strelica latcha bi išla kroz dno. Smanji latch_drop (sad ${f(P.latch_drop)} mm) ili floor_t.`,
        `The latch arrow would cut through the floor. Reduce latch_drop (now ${f(P.latch_drop)} mm) or floor_t.`),
      params: ["latch_drop", "floor_t"],
    };
  }
  if (/alat ne siječe tijelo/.test(msg)) {
    return {
      tekst: T("Neki element ispada izvan kutije zbog nedavno promijenjene vrijednosti. Vrati zadnje promijenjene parametre (označeni su plavo) na zadane.",
        "An element falls outside the box because of a recently changed value. Reset the most recently changed parameters (marked blue) to their defaults."),
      params: [],
    };
  }
  if (/tekst nije moguće pretvoriti/.test(msg)) {
    return {
      tekst: T("Tekst sadrži znak kojeg font nema. Koristi slova, brojeve, razmak i . _ + -", "The text contains a character the font does not have. Use letters, digits, space and . _ + -"),
      params: ["text"],
    };
  }
  if (/^GRESKA/.test(msg)) {
    return {
      tekst: T("Neočekivana greška u geometriji: vrati nedavno promijenjene parametre na zadane, pa ih mijenjaj jedan po jedan.",
        "Unexpected geometry error: reset recently changed parameters to defaults, then change them one at a time."),
      params: [],
    };
  }
  return null;
}
