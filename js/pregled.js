// 3D pregled (three.js). Z je gore; kamera gleda sprijeda-slijeva-odozgo.
import * as THREE from "three";
import { OrbitControls } from "three/orbit";
import { PRAVCI, tockaNaPravcu, najblizaNaSegmentu, najblizeSegmenata, znacajniBridovi } from "./mjerenje.js";

const BOJE = {
  light: { dno: 0x4f7fd6, pok: 0xe8903a, zid: 0x4f7fd6, vrh: 0xe8903a, ref: 0x2d7d46, slova: 0xffffff },
  dark: { dno: 0x6f9ae8, pok: 0xf2a65a, zid: 0x6f9ae8, vrh: 0xf2a65a, ref: 0x5bbf7e, slova: 0xffffff },
};

export class Pregled {
  constructor(el) {
    this.el = el;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(35, 1, 1, 2000);
    this.camera.up.set(0, 0, 1);
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.localClippingEnabled = true;
    el.appendChild(this.renderer.domElement);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x667788, 1.1));
    const d = new THREE.DirectionalLight(0xffffff, 1.6);
    d.position.set(-60, -80, 120);
    this.scene.add(d);
    this.group = new THREE.Group();
    this.scene.add(this.group);
    this.clip = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    this.sectionAxis = 1; // 0=X, 1=Y, 2=Z
    this.sectionPos = 0.5; // 0..1 po obuhvatu modela
    this.items = [];
    this.theme = "light";
    this.explode = false;
    this.section = false;
    this.showRef = true;
    this.explodeDz = 24;
    new ResizeObserver(() => this.resize()).observe(el);
    this.resize();
    this.labele = { top: "GORE", bottom: "DOLJE", front: "PREDNJA", back: "STRAŽNJA", left: "LIJEVO", right: "DESNO" };
    this._kocka();
    this._mjerenje();
    const loop = () => { this._animiraj(); this.controls.update(); this._crtaj(); this._nacrtajMjere(); requestAnimationFrame(loop); };
    loop();
  }

  /** Koliko je dio podignut u rastavljenom prikazu. */
  _podigni(role) {
    if (!this.explode) return 0;
    if (role === "pok" || role === "vrh" || role === "slova") return this.explodeDz;
    return role === "ref" ? this.explodeDz / 2 : 0;
  }

  // ---------- mjerenje ----------
  // Dvije točke (vrh mreže, poznato središte ili točka na plohi) daju razmak; mjere ostaju dok se sve ne obrišu.
  // Točke se čuvaju u koordinatama modela s oznakom dijela, pa prate rastavljeni prikaz.
  _mjerenje() {
    this.mjeri = false;
    this.mjere = [];
    this.cekanje = null;
    this.hover = null;
    this.tocke = [];
    this.mTekst = { kut: "pravac", brid: "brid", naslov: "Mjere", obrisi: "Obriši sve mjere", pomoc: "Klikni dvije točke na modelu", vrh: "vrh", sredina: "središte", ploha: "ploha" };
    this.mRay = new THREE.Raycaster();
    const NS = "http://www.w3.org/2000/svg";
    const ov = document.createElement("div");
    ov.className = "mjere-ov";
    ov.style.cssText = "position:absolute;inset:0;pointer-events:none;overflow:hidden";
    const svg = document.createElementNS(NS, "svg");
    svg.setAttribute("class", "mjere-svg");
    svg.style.cssText = "position:absolute;inset:0;width:100%;height:100%";
    ov.appendChild(svg);
    this.el.appendChild(ov);
    this.mNS = NS; this.mOv = ov; this.mSvg = svg;
    const el = (tag, cls) => { const e = document.createElementNS(NS, tag); e.setAttribute("class", cls); svg.appendChild(e); return e; };
    this.mHoverBrid = el("line", "mj-brid");
    this.mCekaBrid = el("line", "mj-brid mj-brid-cekanje");
    this.mHoverKrug = el("circle", "mj-hover"); this.mHoverKrug.setAttribute("r", 7);
    this.mCekaKrug = el("circle", "mj-tocka"); this.mCekaKrug.setAttribute("r", 4.5);
    this.mCekaLinija = el("line", "mj-linija mj-cekanje");
    this.mHoverTip = document.createElement("div");
    this.mHoverTip.className = "mj-tip"; this.mHoverTip.style.display = "none";
    ov.appendChild(this.mHoverTip);
    const lista = document.createElement("div");
    lista.className = "mjere-lista"; lista.hidden = true;
    this.el.appendChild(lista);
    this.mLista = lista;
    const dom = this.renderer.domElement;
    let dolje = null, zauzet = false;
    const osvjezi = (x, y, mod) => {
      if (!this.mjeri || zauzet) return;
      zauzet = true;
      requestAnimationFrame(() => { this.hover = this._uhvati(x, y, mod); zauzet = false; });
    };
    this._zadnji = null;
    // Shift: hvata bridove i daje najkraći razmak; Ctrl: vodi liniju po osima i dijagonalama od 45°
    dom.addEventListener("pointermove", (e) => { this._zadnji = { x: e.clientX, y: e.clientY }; osvjezi(e.clientX, e.clientY, { shift: e.shiftKey, ctrl: e.ctrlKey }); });
    const tipka = (e) => {
      if ((e.key === "Shift" || e.key === "Control") && this._zadnji) osvjezi(this._zadnji.x, this._zadnji.y, { shift: e.shiftKey, ctrl: e.ctrlKey });
    };
    window.addEventListener("keydown", tipka);
    window.addEventListener("keyup", tipka);
    dom.addEventListener("pointerleave", () => { this.hover = null; });
    dom.addEventListener("pointerdown", (e) => { dolje = { x: e.clientX, y: e.clientY }; });
    dom.addEventListener("pointerup", (e) => {
      if (!this.mjeri || !dolje || e.button !== 0) { dolje = null; return; }
      const pomak = Math.hypot(e.clientX - dolje.x, e.clientY - dolje.y);
      dolje = null;
      if (pomak > 5) return; // povlačenje = okretanje modela, ne klik
      const k = this._uhvati(e.clientX, e.clientY, { shift: e.shiftKey, ctrl: e.ctrlKey });
      if (k) this._dodajTocku(k);
    });
    this._lista();
  }

  /** Značajni bridovi dijela (kut > 25°), u koordinatama modela; računa se jednom po dijelu. */
  _bridovi(it) {
    if (!it.bridovi) it.bridovi = znacajniBridovi(it.mesh.geometry.getAttribute("position").array, 25);
    return it.bridovi;
  }

  /** Brid najbliži pokazivaču (do 12 px, vidljiv, ne odrezan): {vrsta:"brid", p (najbliža točka), e:[a,b], role}. */
  _uhvatiBrid(px, py, r) {
    const W = r.width, H = r.height, PX = 12;
    this.camera.updateMatrixWorld();
    const M = new THREE.Matrix4().multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse).elements;
    const P = (x, y, z) => {
      const w = M[3] * x + M[7] * y + M[11] * z + M[15];
      if (w <= 1e-6) return null;
      return [((M[0] * x + M[4] * y + M[8] * z + M[12]) / w + 1) / 2 * W, (1 - (M[1] * x + M[5] * y + M[9] * z + M[13]) / w) / 2 * H];
    };
    const naj = []; // najboljih nekoliko kandidata
    for (const it of this.items) {
      if (!it.mesh.visible || it.role === "slova") continue;
      const dz = it.mesh.position.z;
      for (const s of this._bridovi(it)) {
        const A = P(s[0], s[1], s[2] + dz), B = P(s[3], s[4], s[5] + dz);
        if (!A || !B) continue;
        const dx = B[0] - A[0], dy = B[1] - A[1], l2 = dx * dx + dy * dy;
        const t = l2 < 1e-9 ? 0 : Math.min(Math.max(((px - A[0]) * dx + (py - A[1]) * dy) / l2, 0), 1);
        const d = Math.hypot(A[0] + t * dx - px, A[1] + t * dy - py);
        if (d > PX) continue;
        naj.push({ d, it, s });
        if (naj.length > 400) { naj.sort((u, v) => u.d - v.d); naj.length = 40; }
      }
    }
    naj.sort((u, v) => u.d - v.d);
    const ndc = new THREE.Vector2((px / W) * 2 - 1, -(py / H) * 2 + 1);
    this.mRay.setFromCamera(ndc, this.camera);
    const ro = this.mRay.ray.origin.toArray(), rd = this.mRay.ray.direction.toArray();
    const meshovi = this.items.filter((it) => it.mesh.visible && it.role !== "slova").map((it) => it.mesh);
    for (const k of naj.slice(0, 8)) {
      const dz = k.it.mesh.position.z, s = k.s;
      const a = [s[0], s[1], s[2] + dz], b = [s[3], s[4], s[5] + dz];
      const dl = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
      const q = tockaNaPravcu(a, [(b[0] - a[0]) / dl, (b[1] - a[1]) / dl, (b[2] - a[2]) / dl], ro, rd);
      if (!q) continue;
      const t = Math.min(Math.max(q.t, 0), dl), f = t / dl;
      const tocka = new THREE.Vector3(a[0] + f * (b[0] - a[0]), a[1] + f * (b[1] - a[1]), a[2] + f * (b[2] - a[2]));
      if (this.section && this.clip.distanceToPoint(tocka) < 0) continue;
      // zaklonjen brid (iza stijenke) se preskače
      const prema = tocka.clone().sub(this.mRay.ray.origin), udalj = prema.length();
      const zraka = new THREE.Raycaster(this.mRay.ray.origin.clone(), prema.normalize(), 0, udalj - 0.15);
      const zaklon = zraka.intersectObjects(meshovi, false).some((h) => !(this.section && this.clip.distanceToPoint(h.point) < 0));
      if (zaklon) continue;
      return {
        vrsta: "brid", role: k.it.role,
        p: new THREE.Vector3(tocka.x, tocka.y, tocka.z - dz),
        e: [new THREE.Vector3(s[0], s[1], s[2]), new THREE.Vector3(s[3], s[4], s[5])],
      };
    }
    return null;
  }

  /** Najbliža točka za hvatanje ispod pokazivača: poznato središte, pa vrh mreže, pa točka na plohi (Shift: brid; Ctrl: pravac). */
  _uhvati(cx, cy, mod = {}) {
    const dom = this.renderer.domElement, r = dom.getBoundingClientRect();
    const px = cx - r.left, py = cy - r.top, PX = 14;
    const proj = (v) => { const q = v.clone().project(this.camera); return [((q.x + 1) / 2) * r.width, ((1 - q.y) / 2) * r.height, q.z]; };
    if (mod.shift) {
      const b = this._uhvatiBrid(px, py, r);
      if (b) return b;
    }
    if (mod.ctrl && this.cekanje && !this.cekanje.e) {
      // Ctrl: druga točka se vodi po osima i dijagonalama od 45° kroz prvu točku; bira se pravac najbliži pokazivaču
      const ndc0 = new THREE.Vector2((px / r.width) * 2 - 1, -(py / r.height) * 2 + 1);
      this.mRay.setFromCamera(ndc0, this.camera);
      const ro = this.mRay.ray.origin.toArray(), rd = this.mRay.ray.direction.toArray();
      const lift = this._podigni(this.cekanje.role);
      const o = [this.cekanje.p.x, this.cekanje.p.y, this.cekanje.p.z + lift];
      let naj = null, nd = Infinity;
      for (const pr of PRAVCI) {
        const q = tockaNaPravcu(o, pr.d, ro, rd);
        if (!q || Math.abs(q.t) < 1e-3) continue;
        const [sx, sy, sz] = proj(new THREE.Vector3(...q.tocka));
        if (sz > 1 || sz < -1) continue;
        const d = Math.hypot(sx - px, sy - py);
        if (d < nd) { nd = d; naj = { q, pr }; }
      }
      if (naj) return { p: new THREE.Vector3(naj.q.tocka[0], naj.q.tocka[1], naj.q.tocka[2] - lift), role: this.cekanje.role, vrsta: "kut", naziv: naj.pr.naziv };
    }
    let najbolji = null, bd = PX;
    for (const k of this.tocke) {
      const w = new THREE.Vector3(...k.p);
      w.z += this._podigni(k.role);
      const [sx, sy, sz] = proj(w);
      if (sz > 1 || sz < -1) continue;
      const d = Math.hypot(sx - px, sy - py);
      if (d < bd) { bd = d; najbolji = { p: new THREE.Vector3(...k.p), role: k.role, vrsta: "sredina", naziv: k.naziv }; }
    }
    if (najbolji) return najbolji;
    const ndc = new THREE.Vector2((px / r.width) * 2 - 1, -(py / r.height) * 2 + 1);
    this.mRay.setFromCamera(ndc, this.camera);
    const meshovi = this.items.filter((it) => it.mesh.visible && it.role !== "slova").map((it) => it.mesh);
    let hit = null;
    for (const h of this.mRay.intersectObjects(meshovi, false)) {
      if (this.section && this.clip.distanceToPoint(h.point) < 0) continue; // odrezani dio se ne mjeri
      hit = h; break;
    }
    if (!hit) return null;
    const mesh = hit.object, role = this.items.find((it) => it.mesh === mesh).role, dz = mesh.position.z;
    const lokalno = hit.point.clone(); lokalno.z -= dz;
    // svjetski polumjer koji odgovara PX piksela na dubini pogotka
    const rad = PX * ((2 * hit.distance * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2))) / r.height);
    const pos = mesh.geometry.getAttribute("position").array;
    let bi = -1, bq = rad * rad;
    for (let i = 0; i < pos.length; i += 3) {
      const dx = pos[i] - lokalno.x, dy = pos[i + 1] - lokalno.y, dzz = pos[i + 2] - lokalno.z;
      const q = dx * dx + dy * dy + dzz * dzz;
      if (q < bq) { bq = q; bi = i; }
    }
    if (bi >= 0) return { p: new THREE.Vector3(pos[bi], pos[bi + 1], pos[bi + 2]), role, vrsta: "vrh" };
    return { p: lokalno, role, vrsta: "ploha" };
  }

  /** Najkraći razmak dvaju zahvaćenih objekata (točka ili brid): [točka na a, točka na b] u koordinatama modela. */
  _par(a, b) {
    const arr = (v) => [v.x, v.y, v.z], vec = (q) => new THREE.Vector3(q[0], q[1], q[2]);
    if (a.e && b.e) {
      const q = najblizeSegmenata(arr(a.e[0]), arr(a.e[1]), arr(b.e[0]), arr(b.e[1]));
      return [vec(q.pa), vec(q.pb)];
    }
    if (a.e) { const q = najblizaNaSegmentu(arr(b.p), arr(a.e[0]), arr(a.e[1])); return [vec(q.tocka), b.p]; }
    if (b.e) { const q = najblizaNaSegmentu(arr(a.p), arr(b.e[0]), arr(b.e[1])); return [a.p, vec(q.tocka)]; }
    return [a.p, b.p];
  }

  _dodajTocku(k) {
    if (!this.cekanje) { this.cekanje = k; return; }
    const [pa, pb] = this._par(this.cekanje, k);
    if (pa.distanceTo(pb) < 1e-6) return;
    this.mjere.push({ a: { p: pa, role: this.cekanje.role }, b: { p: pb, role: k.role }, ea: this.cekanje.e ?? null, eb: k.e ?? null, ra: this.cekanje.role, rb: k.role, el: null });
    this.cekanje = null;
    this._lista();
  }

  /** Briše jednu mjeru. */
  obrisiMjeru(m) {
    if (m.el) for (const e of Object.values(m.el)) e.remove();
    this.mjere = this.mjere.filter((x) => x !== m);
    this._lista();
  }

  /** Briše sve mjere odjednom. */
  obrisiMjere() {
    for (const m of this.mjere) if (m.el) for (const e of Object.values(m.el)) e.remove();
    this.mjere = [];
    this.cekanje = null;
    this._lista();
  }

  _lista() {
    const L = this.mLista;
    L.textContent = "";
    L.hidden = !(this.mjere.length || this.mjeri);
    if (L.hidden) return;
    const h = document.createElement("div");
    h.className = "mjere-naslov"; h.textContent = this.mTekst.naslov;
    L.appendChild(h);
    if (!this.mjere.length) {
      const p = document.createElement("div"); p.className = "mjere-red"; p.textContent = this.mTekst.pomoc; L.appendChild(p);
    }
    this.mjere.forEach((m, i) => {
      const d = m.b.p.clone().sub(m.a.p), red = document.createElement("div");
      red.className = "mjere-red";
      const tx = document.createElement("span");
      tx.textContent = `${i + 1}. ${d.length().toFixed(2)} mm  (Δx ${Math.abs(d.x).toFixed(2)}, Δy ${Math.abs(d.y).toFixed(2)}, Δz ${Math.abs(d.z).toFixed(2)})${m.ea || m.eb ? " ⟂" : ""}`;
      const x = document.createElement("button");
      x.type = "button"; x.className = "mjere-x"; x.textContent = "×";
      x.title = x.ariaLabel = this.mTekst.obrisiJednu ?? "Delete";
      x.addEventListener("click", () => this.obrisiMjeru(m));
      red.append(tx, x);
      L.appendChild(red);
    });
    if (this.mjere.length) {
      const b = document.createElement("button");
      b.type = "button"; b.className = "mjere-obrisi"; b.textContent = this.mTekst.obrisi;
      b.addEventListener("click", () => this.obrisiMjere());
      L.appendChild(b);
    }
  }

  _nacrtajMjere() {
    const w = this.el.clientWidth || 300, h = this.el.clientHeight || 300;
    const S = (t) => {
      const v = t.p.clone(); v.z += this._podigni(t.role); v.project(this.camera);
      return { x: ((v.x + 1) / 2) * w, y: ((1 - v.y) / 2) * h, vid: v.z > -1 && v.z < 1 };
    };
    const NS = this.mNS;
    const linija = (el, A, B) => { el.setAttribute("x1", A.x); el.setAttribute("y1", A.y); el.setAttribute("x2", B.x); el.setAttribute("y2", B.y); };
    const brid = (el, e, role) => { // iscrtaj brid ili ga sakrij
      if (!e) { el.style.display = "none"; return; }
      const A = S({ p: e[0], role }), B = S({ p: e[1], role });
      el.style.display = A.vid && B.vid ? "" : "none";
      linija(el, A, B);
    };
    for (const m of this.mjere) {
      if (!m.el) {
        const mk = (tag, cls) => { const e = document.createElementNS(NS, tag); e.setAttribute("class", cls); this.mSvg.appendChild(e); return e; };
        const lab = document.createElement("div"); lab.className = "mj-lab"; this.mOv.appendChild(lab);
        m.el = { e1: mk("line", "mj-brid"), e2: mk("line", "mj-brid"), linija: mk("line", "mj-linija"), t1: mk("circle", "mj-tocka"), t2: mk("circle", "mj-tocka"), lab };
        m.el.t1.setAttribute("r", 4.5); m.el.t2.setAttribute("r", 4.5);
        lab.textContent = `${m.a.p.distanceTo(m.b.p).toFixed(2)} mm`;
      }
      brid(m.el.e1, m.ea, m.ra); brid(m.el.e2, m.eb, m.rb);
      const A = S(m.a), B = S(m.b), vid = A.vid && B.vid;
      for (const k of ["linija", "t1", "t2", "lab"]) m.el[k].style.display = vid ? "" : "none";
      if (!vid) continue;
      linija(m.el.linija, A, B);
      m.el.t1.setAttribute("cx", A.x); m.el.t1.setAttribute("cy", A.y); m.el.t2.setAttribute("cx", B.x); m.el.t2.setAttribute("cy", B.y);
      m.el.lab.style.left = (A.x + B.x) / 2 + "px"; m.el.lab.style.top = (A.y + B.y) / 2 + "px";
    }
    const cek = this.cekanje && this.mjeri ? this.cekanje : null;
    const c = cek && !cek.e ? S(cek) : null;
    this.mCekaKrug.style.display = c ? "" : "none";
    if (c) { this.mCekaKrug.setAttribute("cx", c.x); this.mCekaKrug.setAttribute("cy", c.y); }
    brid(this.mCekaBrid, cek?.e ?? null, cek?.role);
    const hov = this.mjeri ? this.hover : null;
    const hv = hov ? S(hov) : null;
    this.mHoverKrug.style.display = hv ? "" : "none";
    this.mHoverTip.style.display = hv ? "" : "none";
    brid(this.mHoverBrid, hov?.e ?? null, hov?.role);
    this.mCekaLinija.style.display = "none";
    if (hv) {
      this.mHoverKrug.setAttribute("cx", hv.x); this.mHoverKrug.setAttribute("cy", hv.y);
      this.mHoverTip.style.left = hv.x + 12 + "px"; this.mHoverTip.style.top = hv.y + 12 + "px";
      let tekst = (this.mTekst[hov.vrsta] ?? "") + (hov.naziv ? ` ${hov.naziv}` : "");
      if (cek) { // pregled najkraćeg razmaka prema onome što je pod pokazivačem
        const [pa, pb] = this._par(cek, hov);
        const A = S({ p: pa, role: cek.role }), B = S({ p: pb, role: hov.role });
        linija(this.mCekaLinija, A, B);
        this.mCekaLinija.style.display = "";
        tekst += `  ${pa.distanceTo(pb).toFixed(2)} mm`;
      }
      this.mHoverTip.textContent = tekst;
    }
  }

  // ---------- kocka za odabir pogleda (kao u Fusionu) ----------
  // Lijevo = kraj s USB-om (-X), prednja = -Y, gore = +Z. Klik na plohu, brid ili kut postavlja pogled.
  _kocka() {
    const VEL = 96, MARGINA = 8;
    this.kVel = VEL; this.kMar = MARGINA;
    this.kScena = new THREE.Scene();
    this.kKamera = new THREE.PerspectiveCamera(30, 1, 0.1, 20);
    this.kKamera.up.set(0, 0, 1);
    this.kMat = [0, 1, 2, 3, 4, 5].map(() => new THREE.MeshBasicMaterial());
    this.kMesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), this.kMat);
    this.kMesh.rotation.x = Math.PI / 2; // lokalni +Y -> svijetski +Z, pa je tekst uspravan
    this.kScena.add(this.kMesh);
    const rubovi = new THREE.LineSegments(new THREE.EdgesGeometry(this.kMesh.geometry), new THREE.LineBasicMaterial({ color: 0x555555 }));
    this.kMesh.add(rubovi);
    this.kIstakni = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: 0x3b82f6, transparent: true, opacity: 0.55, depthTest: false }));
    this.kIstakni.visible = false;
    this.kIstakni.renderOrder = 10;
    this.kScena.add(this.kIstakni);
    this.kRay = new THREE.Raycaster();
    const hit = document.createElement("div");
    hit.className = "kocka-hit";
    hit.style.cssText = `position:absolute;top:${MARGINA}px;right:${MARGINA}px;width:${VEL}px;height:${VEL}px;cursor:pointer;touch-action:none`;
    this.el.appendChild(hit);
    this.kHit = hit;
    const smjer = (e) => {
      const r = hit.getBoundingClientRect();
      const ndc = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -(((e.clientY - r.top) / r.height) * 2 - 1));
      this.kRay.setFromCamera(ndc, this.kKamera);
      const h = this.kRay.intersectObject(this.kMesh, false)[0];
      if (!h) return null;
      const d = new THREE.Vector3(...h.point.toArray().map((v) => (Math.abs(v) > 0.2 ? Math.sign(v) : 0)));
      return d.lengthSq() ? d : null;
    };
    hit.addEventListener("pointermove", (e) => this._istakni(smjer(e)));
    hit.addEventListener("pointerleave", () => this._istakni(null));
    hit.addEventListener("click", (e) => { const d = smjer(e); if (d) this.pogled(d); });
    this._kockaTekstura();
  }

  _istakni(d) {
    this.kHit.style.cursor = d ? "pointer" : "default";
    this.kIstakni.visible = !!d;
    if (!d) return;
    const c = [d.x, d.y, d.z];
    const velicina = c.map((v) => (v ? 0.3 : 0.4)), sredina = c.map((v) => (v ? v * 0.35 : 0));
    this.kIstakni.scale.set(...velicina);
    this.kIstakni.position.set(...sredina.map((m, i) => m + c[i] * 0.01));
  }

  _kockaTekstura() {
    const tamna = this.theme === "dark";
    const redoslijed = ["right", "left", "top", "bottom", "front", "back"]; // +x, -x, +z, -z, -y, +y (kocka je zarotirana)
    redoslijed.forEach((k, i) => {
      const cv = document.createElement("canvas");
      cv.width = cv.height = 128;
      const g = cv.getContext("2d");
      g.fillStyle = tamna ? "#3a4254" : "#e7ebf2";
      g.fillRect(0, 0, 128, 128);
      g.fillStyle = tamna ? "#e6eaf2" : "#2a3140";
      g.font = "bold 22px system-ui, sans-serif";
      g.textAlign = "center"; g.textBaseline = "middle";
      g.fillText(String(this.labele[k]).toUpperCase(), 64, 66, 116);
      const tex = new THREE.CanvasTexture(cv);
      tex.colorSpace = THREE.SRGBColorSpace;
      if (this.kMat[i].map) this.kMat[i].map.dispose();
      this.kMat[i].map = tex;
      this.kMat[i].needsUpdate = true;
    });
  }

  /** Postavi pogled iz smjera d (komponente -1, 0, 1; npr. (0,0,1) gore, (-1,-1,1) kut), uz isti razmak i središte. */
  pogled(d) {
    const od = this.camera.position.clone().sub(this.controls.target);
    const razmak = od.length();
    const cilj = new THREE.Vector3(d.x, d.y, d.z).normalize();
    if (Math.abs(cilj.z) > 0.999) cilj.y -= 0.002; // izbjegni singularnost gore/dolje; x je udesno, y prema gore na ekranu
    cilj.normalize();
    this._anim = { od: od.normalize(), do: cilj, razmak, t0: performance.now(), trajanje: 280 };
  }

  _animiraj() {
    const a = this._anim;
    if (!a) return;
    const s0 = Math.min((performance.now() - a.t0) / a.trajanje, 1);
    const s = s0 * s0 * (3 - 2 * s0);
    const kut = Math.acos(Math.min(Math.max(a.od.dot(a.do), -1), 1));
    let os = new THREE.Vector3().crossVectors(a.od, a.do);
    if (os.lengthSq() < 1e-8) os = new THREE.Vector3(1, 0, 0).cross(a.od).lengthSq() > 1e-8 ? new THREE.Vector3(1, 0, 0).cross(a.od) : new THREE.Vector3(0, 1, 0);
    os.normalize();
    const v = a.od.clone().applyAxisAngle(os, kut * s).normalize();
    this.camera.position.copy(this.controls.target).addScaledVector(v, a.razmak);
    this.camera.lookAt(this.controls.target);
    if (s0 >= 1) this._anim = null;
  }

  _crtaj() {
    const r = this.renderer, w = this.el.clientWidth || 300, h = this.el.clientHeight || 300;
    r.autoClear = false;
    r.setScissorTest(false);
    r.setViewport(0, 0, w, h);
    r.clear();
    r.render(this.scene, this.camera);
    const v = this.kVel, m = this.kMar;
    if (w > v + 2 * m && h > v + 2 * m) {
      const dir = this.camera.position.clone().sub(this.controls.target).normalize();
      this.kKamera.position.copy(dir).multiplyScalar(3.6);
      this.kKamera.lookAt(0, 0, 0);
      r.setScissorTest(true);
      r.setScissor(w - v - m, h - v - m, v, v);
      r.setViewport(w - v - m, h - v - m, v, v);
      r.clearDepth();
      r.render(this.kScena, this.kKamera);
      r.setScissorTest(false);
    }
    this.kHit.style.display = w > v + 2 * m && h > v + 2 * m ? "" : "none";
  }

  resize() {
    const w = this.el.clientWidth || 300, h = this.el.clientHeight || 300;
    this.renderer.setSize(w, h, false);
    this.renderer.domElement.style.width = "100%";
    this.renderer.domElement.style.height = "100%";
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  /** dijelovi: [{role, mesh:{pos, idx}}] role = dno|pok|zid|vrh|ref. reframe = ponovo namjesti kameru. */
  postavi(dijelovi, reframe) {
    for (const it of this.items) { it.mesh.geometry.dispose(); it.mesh.material.dispose(); this.group.remove(it.mesh); }
    this.items = [];
    for (const d of dijelovi) {
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.BufferAttribute(d.mesh.pos, 3));
      g.setIndex(new THREE.BufferAttribute(d.mesh.idx, 1));
      const flat = g.toNonIndexed();
      g.dispose();
      flat.computeVertexNormals();
      const mat = new THREE.MeshStandardMaterial({
        side: THREE.DoubleSide, roughness: 0.65, metalness: 0.0,
        transparent: d.role === "ref", opacity: d.role === "ref" ? 0.45 : 1, depthWrite: d.role !== "ref",
      });
      const mesh = new THREE.Mesh(flat, mat);
      this.group.add(mesh);
      this.items.push({ role: d.role, mesh });
    }
    this._bbox = new THREE.Box3().setFromObject(this.group);
    this._apply();
    if (reframe) this.reframe();
  }

  _apply() {
    const c = BOJE[this.theme];
    const ax = ["x", "y", "z"][this.sectionAxis];
    const pos = this._bbox.min[ax] + (this._bbox.max[ax] - this._bbox.min[ax]) * this.sectionPos;
    // zadržava dio iza ravnine gledano s kamere (X, Y: strana >= pos; Z: ispod ravnine, gleda se odozgo)
    const n = new THREE.Vector3();
    n[ax] = this.sectionAxis === 2 ? -1 : 1;
    this.clip.normal.copy(n);
    this.clip.constant = this.sectionAxis === 2 ? pos : -pos;
    for (const it of this.items) {
      it.mesh.material.color.setHex(c[it.role]);
      it.mesh.material.clippingPlanes = this.section ? [this.clip] : [];
      it.mesh.visible = it.role !== "ref" || this.showRef;
      // rastavljeno: poklopac najviše, pločica (referentni model) na pola puta, dno ostaje
      const lift = this._podigni(it.role);
      it.mesh.position.z = lift;
    }
  }

  reframe() {
    const b = this._bbox.clone();
    if (this.explode) b.max.z += this.explodeDz;
    const size = b.getSize(new THREE.Vector3());
    const ctr = b.getCenter(new THREE.Vector3());
    const r = Math.max(size.x, size.y, size.z);
    this.controls.target.copy(ctr);
    this.camera.position.set(ctr.x - r * 0.9, ctr.y - r * 1.5, ctr.z + r * 1.1);
    this.camera.near = r / 50; this.camera.far = r * 20;
    this.camera.updateProjectionMatrix();
    this.controls.update();
  }

  set(opts) {
    const staro = this.theme + JSON.stringify(this.labele);
    Object.assign(this, opts);
    if ("mjeri" in opts) {
      this.renderer.domElement.style.cursor = this.mjeri ? "crosshair" : "";
      if (!this.mjeri) { this.cekanje = null; this.hover = null; }
    }
    if ("mjeri" in opts || "mTekst" in opts) this._lista();
    if (this.theme + JSON.stringify(this.labele) !== staro) this._kockaTekstura();
    if (this._bbox) this._apply();
  }
}
