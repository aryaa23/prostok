"use strict";
const CFG = window.PROSTOK_CONFIG || {};
const MOCK = !CFG.anonKey || CFG.anonKey.includes("ISI_");
const $ = s => document.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const LOK = {gudang:"Gudang", workshop_andri:"Andri", workshop_riski:"Riski"};
const PS = ["PS3 21","PS3 25","PS4 Fat Hen 9","PS4 Fat Hen 11/12/13","PS4 Slim Hen 9","PS4 Slim Hen 11/12/13","PS4 Pro Hen 9","PS4 Pro Hen 11/12/13","PS5 SLIM DISC","PS5 SLIM DIGITAL"];
let session = JSON.parse(localStorage.getItem("prostok_session") || "null");
let masterItems = [], stokRows = [], lokasiAktif = "gudang";

/* ---------- RPC ---------- */
async function rpc(fn, body) {
  if (MOCK) return mockRpc(fn, body);
  const r = await fetch(`${CFG.supabaseUrl}/rest/v1/rpc/${fn}`, {
    method: "POST",
    headers: {apikey: CFG.anonKey, Authorization: `Bearer ${CFG.anonKey}`, "Content-Type": "application/json"},
    body: JSON.stringify(body)
  });
  const data = await r.json().catch(() => null);
  if (!r.ok) throw new Error((data && (data.message || data.hint)) || `Server error ${r.status}`);
  return data;
}
const token = () => session && session.token;

/* ---------- Mode contoh (anon key belum diisi) ---------- */
const mockDb = {
  stok: [
    ["PS4 Slim Hen 11/12/13","gudang",4],["PS5 SLIM DISC","gudang",0],["PS4 OM","gudang",12],
    ["Tas PlayBox","gudang",20],["Kabel Power 3m","gudang",15],["Android Tv","workshop_riski",1],
    ["TV TCL","workshop_riski",13],["TV Samsung","workshop_riski",4],["HDMI 32 INCH","workshop_riski",3],
    ["Monitor 25 Inch 120Hz MSI","workshop_andri",10],["HDMI 25 INCH","workshop_andri",20],
    ["Timer","workshop_andri",0],["Timer","workshop_riski",0]
  ].map(([item,lokasi,stok]) => ({item,lokasi,stok})),
  orders: [], mutasi: [], kurang: [], nextId: 1
};
function mockRpc(fn, b) {
  return new Promise(res => setTimeout(() => {
    if (fn === "login") return res({ok:true, token:"contoh", nama:b.p_nama, role:b.p_nama==="Fikri"?"owner":"admin"});
    if (fn === "check_session") return res({ok:true, nama:session.nama, role:session.role});
    if (fn === "logout" || fn === "change_pin") return res({ok:true});
    if (fn === "get_master") return res({ok:true, items:[...new Set([...PS,"PS3 OM","PS3 OP","PS4 OM","PS4 OP","Tas PlayBox","Timer","Kabel Power 3m","HDMI 25 INCH","HDMI 32 INCH","TV TCL","TV Samsung","Android Tv"])].sort(),
      lokasi:[{id:"gudang",nama:"Gudang"},{id:"workshop_andri",nama:"Workshop Andri"},{id:"workshop_riski",nama:"Workshop Riski"}]});
    if (fn === "get_stock") return res({ok:true, stok:mockDb.stok});
    if (fn === "list_orders") return res({ok:true, orders:mockDb.orders});
    if (fn === "list_mutations") return res({ok:true, mutasi:mockDb.mutasi});
    if (fn === "list_shortages") return res({ok:true, kekurangan:mockDb.kurang});
    if (fn === "create_mutation") {
      mockDb.mutasi.unshift({id:mockDb.nextId++, item:b.p_item, lokasi:b.p_workshop||"gudang",
        qty:["keluar","keluar_workshop"].includes(b.p_jenis)?-b.p_qty:b.p_qty, jenis:b.p_jenis, waktu:new Date().toISOString()});
      return res({ok:true});
    }
    if (fn === "create_order") {
      const p = b.p, need = kebutuhan(p), kurang = [];
      for (const n of need) {
        const row = mockDb.stok.find(s => s.item===n.item && s.lokasi===n.lokasi);
        const ada = row ? row.stok : 0;
        if (ada < n.qty) kurang.push({item:n.item, lokasi:n.lokasi, butuh:n.qty, stok:ada});
      }
      const id = mockDb.nextId++;
      const status = kurang.length ? "pending" : "selesai";
      if (!kurang.length) for (const n of need) {
        const row = mockDb.stok.find(s => s.item===n.item && s.lokasi===n.lokasi);
        if (row) row.stok -= n.qty;
        mockDb.mutasi.unshift({id:mockDb.nextId++, item:n.item, lokasi:n.lokasi, qty:-n.qty, jenis:"order", ref:"order:"+id, waktu:new Date().toISOString()});
      } else mockDb.kurang = kurang.map(k => ({order_id:id, item:k.item, lokasi:k.lokasi, kurang:k.butuh-k.stok, keterangan:"Stok kurang"}));
      mockDb.orders.unshift({id_order:id, tanggal:p.tanggal, customer:p.customer, workshop:p.workshop,
        paket:p.paket, merek_layar:p.merek_layar, ps:p.ps, qty:p.qty, status,
        keterangan:kurang.length ? "Stok kurang" : null});
      return res({ok:true, order_id:id, status, keterangan:kurang.length?"Stok kurang":null, kekurangan:kurang});
    }
    res({ok:false, error:"Fungsi tidak dikenal"});
  }, 150));
}

/* ---------- Aturan paket (cermin package_components + keputusan terkunci) ---------- */
function kebutuhan(p) {
  const ws = p.workshop, q = p.qty, out = [];
  const add = (item, lokasi, qty=q) => out.push({item, lokasi, qty});
  if (p.merek_layar === "Tanpa Layar") { /* tidak kurangi layar/HDMI/kabel */ }
  else if (p.merek_layar === "Bawa Layar Sendiri") {
    add(p.paket === "25" ? "HDMI 25 INCH" : "HDMI 32 INCH", ws); // 27" -> HDMI 32 (terkunci)
    add("Kabel Power 3m", "gudang");
  } else if (p.paket === "32") { add("TV " + p.merek_layar, ws); add("HDMI 32 INCH", ws); add("Kabel Power 3m", "gudang"); }
  else if (p.paket === "25") { add("Monitor 25 Inch 120Hz MSI", ws); add("HDMI 25 INCH", ws); }
  else if (p.paket === "27-144") add("Monitor 27 Inch 144Hz MSI", ws);
  else if (p.paket === "27-200") add("Monitor 27 Inch 200Hz MSI", ws);
  if (p.ps) add(p.ps, "gudang");
  for (const a of p.addons || []) add(a.nama, a.nama === "Timer" ? ws : "gudang", a.qty);
  const agg = {};
  for (const n of out) { const k = n.item + "|" + n.lokasi; agg[k] = agg[k] || {...n, qty:0}; agg[k].qty += n.qty; }
  return Object.values(agg);
}
/* Paket yang dikirim ke backend mengikuti package_components */
function paketBackend(paket, merek) {
  if (merek === "Tanpa Layar") return "tanpa-layar";
  if (merek === "Bawa Layar Sendiri") return "bawa-sendiri-" + (paket.startsWith("27") ? "27" : paket);
  return paket;
}

/* ---------- Login / sesi ---------- */
async function masuk(nama, pin) {
  const r = await rpc("login", {p_nama:nama, p_pin:pin});
  if (!r.ok) throw new Error(r.error || "Login gagal");
  session = {token:r.token, nama:r.nama, role:r.role};
  localStorage.setItem("prostok_session", JSON.stringify(session));
  tampilApp();
}
function keluar() {
  if (session) rpc("logout", {p_token:token()}).catch(()=>{});
  session = null; localStorage.removeItem("prostok_session");
  $("#app").hidden = true; $("#login").hidden = false;
  menu(false); $("#loginPin").value = "";
  // jangan sisakan data user sebelumnya
  $("#opnameDetail").innerHTML = $("#orderResult").innerHTML = $("#opnameError").textContent = "";
}
$("#loginForm").addEventListener("submit", async e => {
  e.preventDefault(); $("#loginError").textContent = "";
  try { await masuk($("#loginNama").value, $("#loginPin").value); }
  catch (err) { $("#loginError").textContent = err.message; }
});
$("#logoutBtn").addEventListener("click", keluar);
$("#pinBtn").addEventListener("click", () => { menu(false); $("#pinForm").reset(); $("#pinError").textContent = ""; $("#pinDialog").showModal(); });
$("#pinCancel").addEventListener("click", () => $("#pinDialog").close());
$("#pinForm").addEventListener("submit", async e => {
  e.preventDefault(); $("#pinError").textContent = "";
  try {
    const r = await rpc("change_pin", {p_token:token(), p_pin_lama:$("#pinLama").value, p_pin_baru:$("#pinBaru").value});
    if (!r.ok) throw new Error(r.error || "Gagal ganti PIN");
    $("#pinDialog").close(); toast("PIN berhasil diganti.");
  } catch (err) { $("#pinError").textContent = err.message; }
});

/* ---------- Navigasi ---------- */
const JUDUL = {beranda:"Overview", order:"Order", stok:"Stok", mutasi:"Mutasi", opname:"Stok opname", kurang:"Kekurangan"};
function keAtas() { scrollTo(0, 0); $("main").scrollTo(0, 0); } // HP: yang scroll <main>, desktop: halaman
function menu(buka) { $("#sidebar").classList.toggle("open", buka); $("#scrim").hidden = !buka; }
function bukaTab(tab) {
  document.querySelectorAll("[data-tab]").forEach(x => x.classList.toggle("on", x.dataset.tab === tab));
  document.querySelectorAll(".tab").forEach(t => t.hidden = t.id !== "tab-" + tab);
  $("#judulHalaman").textContent = JUDUL[tab];
  menu(false); keAtas(); muat(tab);
}
function pilihView(tab, view) {
  const el = $("#tab-" + tab); el.dataset.view = view;
  el.querySelectorAll("[data-view]").forEach(x => x.classList.toggle("on", x.dataset.view === view));
}
document.querySelectorAll("[data-tab]").forEach(b => b.addEventListener("click", () => bukaTab(b.dataset.tab)));
document.querySelectorAll(".viewswitch button").forEach(b => b.addEventListener("click", () =>
  pilihView(b.closest(".tab").id.slice(4), b.dataset.view)));
document.querySelectorAll("[data-go]").forEach(b => b.addEventListener("click", () => {
  bukaTab(b.dataset.go); pilihView(b.dataset.go, "form");
}));
$("#menuBtn").addEventListener("click", () => menu(true));
/* ---------- More: akun, tema, antrean ---------- */
function bukaMore() {
  const n = antrean().length;
  $("#antreanInfo").textContent = n ? `${n} menunggu, ketuk untuk kirim` : "Kosong";
  $("#moreDialog").showModal();
}
$("#moreBtn").addEventListener("click", bukaMore);
$("#akunBtn").addEventListener("click", bukaMore);
$("#moreDialog").addEventListener("click", e => { if (e.target === e.currentTarget) e.currentTarget.close(); }); // ketuk di luar
$("#morePin").addEventListener("click", () => { $("#moreDialog").close(); $("#pinBtn").click(); });
$("#moreKeluar").addEventListener("click", () => { $("#moreDialog").close(); keluar(); });
$("#moreAntrean").addEventListener("click", async () => {
  $("#moreDialog").close();
  if (!antrean().length) return;
  await kirimAntrean();
  toast(antrean().length ? "Belum terkirim, cek koneksi." : "Antrean terkirim.");
});
function pakaiTema(tema) {
  document.documentElement.dataset.theme = tema;
  document.querySelector("meta[name=theme-color]").content = tema === "dark" ? "#1B1B1F" : "#FFFFFF";
  document.querySelectorAll(".temaBtn span").forEach(s => s.textContent = tema === "dark" ? "Gelap" : "Terang");
}
document.querySelectorAll(".temaBtn").forEach(b => b.addEventListener("click", () => {
  const tema = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
  try { localStorage.setItem("prostok_tema", tema); } catch {}
  pakaiTema(tema);
}));
pakaiTema(document.documentElement.dataset.theme || "light");
$("#scrim").addEventListener("click", () => menu(false));
document.addEventListener("keydown", e => { if (e.key === "Escape") menu(false); });
$("#collapseBtn").addEventListener("click", () => {
  const c = $("#app").classList.toggle("collapsed");
  $("#collapseBtn").textContent = c ? "»" : "«";
  $("#collapseBtn").setAttribute("aria-label", c ? "Lebarkan menu" : "Ciutkan menu");
});
let toastTimer;
function toast(pesan) {
  $("#toast").textContent = pesan; clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $("#toast").textContent = "", 3500);
}

/* ---------- Order ---------- */
function addonRow() {
  const div = document.createElement("div"); div.className = "row addon";
  div.innerHTML = `<label>Add-on <select class="aNama"><option value="">—</option></select></label>
    <label style="flex:0 0 90px">Qty <input class="aQty" type="number" min="1" value="1"></label>`;
  isiSelect(div.querySelector(".aNama"), masterItems, true);
  div.addEventListener("change", preview);
  return div;
}
$("#addAddon").addEventListener("click", () => {
  if (document.querySelectorAll(".addon").length >= 3) return;
  $("#addons").appendChild(addonRow());
});
function bacaOrder() {
  const ws = document.querySelector("input[name=workshop]:checked");
  const paket = document.querySelector("input[name=paket]:checked")?.value || "", merek = $("#merek").value;
  return {
    customer: $("#customer").value.trim(),
    tanggal: new Date().toISOString().slice(0,10),
    workshop: ws ? ws.value : "",
    paket: paketBackend(paket, merek),
    paketUi: paket, merek_layar: merek,
    ps: $("#ps").value, qty: parseInt($("#qty").value, 10) || 0,
    addons: [...document.querySelectorAll(".addon")].map(r => ({
      nama: r.querySelector(".aNama").value, qty: parseInt(r.querySelector(".aQty").value,10)||0
    })).filter(a => a.nama && a.qty > 0)
  };
}
function preview() {
  const p = bacaOrder(), el = $("#preview");
  if (!p.workshop || !p.paketUi || !p.merek_layar || p.qty <= 0) { el.innerHTML = ""; return; }
  const salah = (p.paketUi === "32" && !["TCL","Samsung","Tanpa Layar","Bawa Layar Sendiri"].includes(p.merek_layar)) ||
    (p.paketUi !== "32" && !["MSI","Tanpa Layar","Bawa Layar Sendiri"].includes(p.merek_layar));
  if (salah) { el.innerHTML = "<strong>Merek layar tidak sesuai paket.</strong>"; return; }
  const need = kebutuhan({...p, paket:p.paketUi});
  el.innerHTML = "<strong>Stok yang berkurang:</strong><ul>" +
    need.map(n => `<li>${esc(n.item)} ×${n.qty} — ${esc(LOK[n.lokasi])}</li>`).join("") + "</ul>";
}
document.querySelectorAll("[data-step]").forEach(b => b.addEventListener("click", () => {
  b.dataset.step > 0 ? $("#qty").stepUp() : $("#qty").stepDown();
  preview();
}));
$("#orderForm").addEventListener("change", preview);
$("#orderForm").addEventListener("input", preview);

const antrean = () => JSON.parse(localStorage.getItem("prostok_antrean") || "[]");
function simpanAntrean(a) { localStorage.setItem("prostok_antrean", JSON.stringify(a)); bannerAntrean(); }
function bannerAntrean() {
  const n = antrean().length, b = $("#banner");
  if (MOCK) { b.hidden = false; b.textContent = "Mode contoh — publishable key belum diisi di config.js, data tidak tersimpan ke server."; return; }
  b.hidden = !n; b.textContent = n ? `${n} kiriman menunggu koneksi, akan dikirim otomatis.` : "";
}
async function kirimAntrean() {
  let a = antrean();
  for (const job of [...a]) {
    try { await rpc(job.fn, job.body); a = a.filter(j => j !== job); }
    catch { break; }
  }
  simpanAntrean(a);
}
window.addEventListener("online", kirimAntrean);

const orderLokal = () => JSON.parse(localStorage.getItem("prostok_order_lokal") || "{}");
async function prosesOrder(clientId, payload) {
  let r;
  try { r = await rpc("create_order", {p_token:token(), p_client_id:clientId, p:payload}); }
  catch (err) {
    if (err instanceof TypeError) { // offline: antre, client_id sama anti dobel
      const a = antrean(); a.push({fn:"create_order", body:{p_token:token(), p_client_id:clientId, p:payload}});
      simpanAntrean(a);
      return {ok:true, status:"pending", keterangan:"Offline — masuk antrean, dikirim saat koneksi kembali."};
    }
    throw err;
  }
  if (!r.ok) throw new Error(r.error || "Order gagal");
  if (r.order_id) {
    const m = orderLokal(); m[r.order_id] = {clientId, payload};
    localStorage.setItem("prostok_order_lokal", JSON.stringify(m));
  }
  return r;
}
function tampilHasil(r) {
  const kurang = (r.kekurangan || []).map(k =>
    `<li>${esc(k.item)} di ${esc(LOK[k.lokasi]||k.lokasi)}: butuh ${k.butuh}, stok ${k.stok}</li>`).join("");
  $("#orderResult").innerHTML = `<div class="result ${esc(r.status)}">
    <strong>${r.status === "selesai" ? "Selesai — stok sudah dipotong" : "Pending — stok belum dipotong"}</strong>
    ${r.order_id ? `<div>ID Order: ${esc(r.order_id)}</div>` : ""}
    ${r.keterangan ? `<div>${esc(r.keterangan)}</div>` : ""}
    ${kurang ? `<ul>${kurang}</ul>` : ""}</div>`;
}
$("#orderForm").addEventListener("submit", async e => {
  e.preventDefault(); $("#orderError").textContent = "";
  const p = bacaOrder();
  if (!p.workshop || !p.paketUi || !p.merek_layar || p.qty <= 0) {
    $("#orderError").textContent = "Workshop, paket, merek layar, dan qty wajib diisi."; return;
  }
  const {paketUi, ...payload} = p;
  if (diedit) payload.tanggal = diedit.tanggal;
  const btn = e.target.querySelector("button[type=submit]"); btn.disabled = true;
  try {
    let r;
    if (diedit) { // edit tidak diantre saat offline: harus langsung ketahuan berhasil atau tidak
      r = await rpc("edit_order", {p_token:token(), p_order_id:diedit.id_order, p:payload});
      if (!r.ok) throw new Error(r.error || "Edit gagal");
      stopEdit();
    } else r = await prosesOrder(crypto.randomUUID(), payload);
    tampilHasil(r); muat("order"); muat("stok");
    pilihView("order", "data"); keAtas();
  } catch (err) { $("#orderError").textContent = err.message; }
  btn.disabled = false;
});

/* ---------- Edit & batalkan ---------- */
let daftarOrder = [], diedit = null, dibatalkan = null;
function mulaiEdit(o) {
  const p = o.payload || {};
  diedit = o;
  $("#orderForm").reset(); $("#orderResult").innerHTML = ""; $("#orderError").textContent = "";
  const cek = (nama, nilai) => { const el = document.querySelector(`input[name=${nama}][value="${nilai}"]`); if (el) el.checked = true; };
  cek("workshop", p.workshop);
  // tanpa layar / bawa sendiri 27": ukuran tidak tersimpan, user pilih ulang
  cek("paket", String(p.paket || "").replace("bawa-sendiri-", ""));
  $("#customer").value = p.customer || ""; $("#merek").value = p.merek_layar || "";
  $("#ps").value = p.ps || ""; $("#qty").value = p.qty || 1;
  $("#addons").innerHTML = "";
  for (const a of p.addons?.length ? p.addons : [{}]) {
    const row = addonRow(); $("#addons").appendChild(row);
    if (a.nama) { row.querySelector(".aNama").value = a.nama; row.querySelector(".aQty").value = a.qty; }
  }
  $("#editBar").hidden = false; $("#editJudul").textContent = `Edit order #${o.id_order}`;
  $(".submitbar button").textContent = "Simpan perubahan";
  pilihView("order", "form"); preview(); keAtas();
}
function stopEdit() {
  diedit = null;
  $("#orderForm").reset(); $("#addons").innerHTML = ""; $("#addons").appendChild(addonRow()); preview();
  $("#editBar").hidden = true; $(".submitbar button").textContent = "Proses order";
}
$("#editStop").addEventListener("click", stopEdit);
function mulaiBatal(o) {
  dibatalkan = o;
  $("#batalForm").reset(); $("#batalError").textContent = "";
  $("#batalJudul").textContent = `Batalkan order #${o.id_order}`;
  $("#balikWrap").hidden = o.status !== "selesai";
  $("#batalDialog").showModal();
}
$("#batalTutup").addEventListener("click", () => $("#batalDialog").close());
$("#batalForm").addEventListener("submit", async e => {
  e.preventDefault(); $("#batalError").textContent = "";
  const btn = e.target.querySelector("[type=submit]"); btn.disabled = true;
  try {
    const r = await rpc("cancel_order", {p_token:token(), p_order_id:dibatalkan.id_order,
      p_alasan:$("#batalAlasan").value, p_kembalikan:$("#batalBalik").checked});
    if (!r.ok) throw new Error(r.error || "Gagal membatalkan");
    if (diedit?.id_order === dibatalkan.id_order) stopEdit();
    $("#batalDialog").close(); $("#orderResult").innerHTML = ""; muat("order"); toast("Order dibatalkan.");
  } catch (err) { $("#batalError").textContent = err.message; }
  btn.disabled = false;
});
$("#orders").addEventListener("click", e => {
  const b = e.target.closest("[data-edit],[data-batal]"); if (!b) return;
  const o = daftarOrder.find(x => String(x.id_order) === (b.dataset.edit || b.dataset.batal));
  b.dataset.edit ? mulaiEdit(o) : mulaiBatal(o);
});

/* ---------- Muat data ---------- */
function isiSelect(sel, items, jaga) {
  const cur = jaga ? sel.value : "";
  sel.innerHTML = (jaga ? '<option value="">—</option>' : "") +
    items.map(i => `<option>${esc(i)}</option>`).join("");
  if (cur) sel.value = cur;
}
/* kapasitas rakit = komponen paling sedikit, pakai aturan paket yang sama dengan order */
function bisaRakit(stok, ws, paket) {
  const ada = n => (stok.find(s => s.item === n.item && s.lokasi === n.lokasi)?.stok || 0) / n.qty;
  const resep = (paket === "32" ? ["TCL","Samsung"] : ["MSI"]).map(merek_layar =>
    kebutuhan({workshop:ws, paket, merek_layar, qty:1}));
  const layar = resep.reduce((a, r) => a + Math.max(0, ada(r[0])), 0); // r[0] = layar
  return Math.max(0, Math.floor(Math.min(layar, ...resep[0].slice(1).map(ada))));
}
/* ---------- Tampilan data ---------- */
const WS = [["workshop_andri","andri"],["workshop_riski","riski"]];
const JENIS = {masuk:"Masuk gudang", keluar:"Keluar gudang", kirim:"Kirim", masuk_workshop:"Masuk workshop",
  keluar_workshop:"Keluar workshop", order:"Order", batal_order:"Pembatalan order", opname:"Opname", awal:"Stok awal"};
let statusItem = {}, mutasiRows = [], kurangRows = [], semuaRestok = false, restokData = [];
const kosong = (judul, teks) => `<div class="empty"><strong>${judul}</strong>${teks || ""}</div>`;
const rujukan = ref => ref ? " · " + esc(ref.replace("order:", "Order #").replace("opname:", "Opname #")) : "";
const waktu = w => w ? new Date(w).toLocaleString("id-ID", {day:"numeric", month:"short", hour:"2-digit", minute:"2-digit"}) : "";
const filterAktif = id => $(`#${id} .on`).dataset.f;
function barisMutasi(m) {
  const arah = m.qty > 0 ? "plus" : "minus";
  return `<div class="tr"><i class="dot ${arah}"></i><div class="grow"><strong>${esc(m.item)}</strong>
    <small>${esc(JENIS[m.jenis] || m.jenis)} · ${esc(LOK[m.lokasi] || m.lokasi)}${rujukan(m.ref)}${m.waktu ? " · " + waktu(m.waktu) : ""}</small></div>
    <span class="num ${arah}">${m.qty > 0 ? "+" : ""}${esc(m.qty)}</span></div>`;
}
function simpanStatus(items) {
  statusItem = Object.fromEntries((items || []).filter(i => typeof i !== "string").map(i => [i.nama, i.status]));
}
async function muatBeranda() {
  const t = {p_token:token()};
  const [s, o, m, g] = await Promise.all([rpc("get_stock", t), rpc("list_orders", t), rpc("get_master", t), rpc("list_mutations", t)]);
  for (const r of [s, o, m, g]) if (!r.ok) throw new Error(r.error || "Gagal memuat data");
  simpanStatus(m.items);
  const semua = (m.items || []).filter(i => typeof i !== "string");
  const jml = st => semua.filter(i => i.status === st).length;
  const pending = o.orders.filter(x => x.status === "pending").length;
  const sehat = [["Habis", jml("HABIS"), "var(--bad)"], ["Menipis", jml("MENIPIS"), "#f59e0b"], ["Aman", jml("AMAN"), "var(--ok)"]];
  $("#angka").innerHTML = `<button type="button" class="kpi-main ${pending ? "ada" : ""}" id="kePending"><b>${pending}</b><span>Order pending</span></button>
    <div class="health"><div class="bar" aria-hidden="true">${sehat.map(x => x[1] ? `<i style="flex:${x[1]};background:${x[2]}"></i>` : "").join("")}</div>
    <ul>${sehat.map(x => `<li style="--c:${x[2]}"><b>${x[1]}</b>${x[0]}</li>`).join("")}</ul></div>`;
  $("#kePending").onclick = () => { bukaTab("order"); pilihView("order", "data"); $('#filterOrder [data-f="pending"]').click(); };

  const paket = [["32",'32″',"TV"],["25",'25″',"Monitor 120Hz"],["27-144",'27″ 144Hz',"Monitor"],["27-200",'27″ 200Hz',"Monitor"]]
    .map(([id, nama, ket]) => ({nama, ket, n:WS.map(([ws]) => bisaRakit(s.stok, ws, id))}));
  const max = Math.max(1, ...paket.flatMap(p => p.n));
  $("#rakit").innerHTML = '<div class="tr th cap"><span>Paket</span><span class="ws andri">Andri</span><span class="ws riski">Riski</span></div>' +
    paket.map(p => `<div class="tr cap"><span><strong>${p.nama}</strong><small>${p.ket}</small></span>${p.n.map((n, i) =>
      `<span><span class="n ${n ? "" : "nol"}">${n}</span><span class="meter ${WS[i][1]}"><i style="width:${n / max * 100}%"></i></span></span>`).join("")}</div>`).join("");

  restokData = semua.filter(i => i.status !== "AMAN").map(i => {
    const per = s.stok.filter(x => x.item === i.nama);
    return {...i, total:per.reduce((a, x) => a + x.stok, 0),
      di:per.filter(x => x.stok).map(x => `${LOK[x.lokasi]} ${x.stok}`).join(" · ")};
  }).sort((a, b) => a.total - b.total || a.nama.localeCompare(b.nama));
  renderRestok();
  $("#aktivitas").innerHTML = (g.mutasi || []).slice(0, 8).map(barisMutasi).join("") || kosong("Belum ada aktivitas");
}
function renderRestok() {
  const rows = semuaRestok ? restokData : restokData.slice(0, 6);
  $("#restok").innerHTML = rows.map(i => `<div class="tr"><div class="grow"><strong>${esc(i.nama)}</strong>
      <small>${i.total} unit${i.di ? " · " + esc(i.di) : ""}</small></div>
      <span class="badge ${i.status === "HABIS" ? "habis" : "tipis"}">${i.status === "HABIS" ? "Habis" : "Menipis"}</span>
      <button type="button" class="kecil" data-isi="${esc(i.nama)}">Isi stok</button></div>`).join("") +
    (restokData.length > 6 ? `<button type="button" class="more">${semuaRestok ? "Tampilkan sedikit" : `Lihat semua (${restokData.length})`}</button>` : "") ||
    kosong("Semua stok aman", "Tidak ada barang habis atau menipis.");
}
$("#restok").addEventListener("click", e => {
  if (e.target.closest(".more")) { semuaRestok = !semuaRestok; return renderRestok(); }
  const b = e.target.closest("[data-isi]"); if (!b) return;
  bukaTab("mutasi"); pilihView("mutasi", "form");
  $("#mJenis").value = "masuk"; $("#mJenis").dispatchEvent(new Event("change")); $("#mItem").value = b.dataset.isi;
});
function renderOrder() {
  const lokal = orderLokal(), q = $("#cariOrder").value.toLowerCase(), f = filterAktif("filterOrder");
  const rows = daftarOrder.filter(o => (!f || o.status === f) && `#${o.id_order} ${o.customer || ""}`.toLowerCase().includes(q));
  $("#orders").innerHTML = rows.slice(0, q || f ? 100 : 20).map(o => {
    const ws = o.workshop === "workshop_andri" ? "andri" : "riski";
    return `<div class="tr order"><div class="grow"><strong>#${esc(o.id_order)} · ${esc(o.customer || "-")}</strong>
      <small><span class="ws ${ws}">${esc(LOK[o.workshop] || o.workshop || "")}</span> · ${esc(o.paket)} · ${esc(o.merek_layar)}${o.ps ? " · " + esc(o.ps) : ""} · qty ${esc(o.qty)}${o.keterangan ? " · " + esc(o.keterangan) : ""}</small></div>
      <span class="badge ${esc(o.status)}">${{selesai:"Selesai", pending:"Pending", batal:"Batal"}[o.status] || esc(o.status)}</span>
      ${o.bisa_ubah || (o.status === "pending" && lokal[o.id_order]) ? `<span class="aksi">
        ${o.status === "pending" && lokal[o.id_order] ? `<button type="button" data-retry="${esc(o.id_order)}">Proses ulang</button>` : ""}
        ${o.bisa_ubah ? `<button type="button" data-edit="${esc(o.id_order)}">Edit</button><button type="button" data-batal="${esc(o.id_order)}">Batalkan</button>` : ""}</span>` : ""}
      </div>`;
  }).join("") || kosong(daftarOrder.length ? "Tidak ada yang cocok" : "Belum ada order", daftarOrder.length ? "Ubah pencarian atau filter." : "Order baru akan muncul di sini.");
  document.querySelectorAll("[data-retry]").forEach(b => b.addEventListener("click", async () => {
    const m = orderLokal()[b.dataset.retry]; b.disabled = true;
    try { tampilHasil(await prosesOrder(m.clientId, m.payload)); muat("order"); }
    catch (err) { toast(err.message); b.disabled = false; }
  }));
}
function renderMutasi() {
  const q = $("#cariMutasi").value.toLowerCase();
  $("#mutasi").innerHTML = mutasiRows.filter(m => m.item.toLowerCase().includes(q)).slice(0, q ? 100 : 30).map(barisMutasi).join("") ||
    kosong(mutasiRows.length ? "Tidak ada yang cocok" : "Belum ada mutasi");
}
function renderKurang() {
  const q = $("#cariKurang").value.toLowerCase(), f = filterAktif("filterKurang");
  const rows = kurangRows.filter(k => (!f || k.lokasi === f) && (k.item || "").toLowerCase().includes(q));
  $("#kurang").innerHTML = rows.length ? '<div class="tr th"><span class="grow">Barang</span><span class="num">Kurang</span></div>' +
    rows.map(k => `<div class="tr"><div class="grow"><strong>${esc(k.item || "-")}</strong>
      <small>Order #${esc(k.order_id)} · ${esc(LOK[k.lokasi] || k.lokasi || "")}</small></div>
      <span class="num minus">${esc(k.kurang)}</span></div>`).join("") :
    kosong("Tidak ada kekurangan", "Tidak ada komponen yang menahan order.");
}
const WADAH = {beranda:["#rakit","#restok","#aktivitas"], order:["#orders"], stok:["#stok"], mutasi:["#mutasi"], opname:["#opnameSesi"], kurang:["#kurang"]};
async function muat(tab) {
  const wadah = WADAH[tab].map($);
  wadah.forEach(w => { if (!w.innerHTML.trim()) w.innerHTML = '<div class="skeleton"></div>'.repeat(3); });
  const ambil = async (fn) => {
    const r = await rpc(fn, {p_token:token()});
    if (r.ok === false) throw new Error(r.error || "Gagal memuat data");
    return r;
  };
  try {
    if (tab === "beranda") await muatBeranda();
    if (tab === "order") { daftarOrder = (await ambil("list_orders")).orders || []; renderOrder(); }
    if (tab === "stok") {
      const [r, m] = await Promise.all([ambil("get_stock"), ambil("get_master")]);
      stokRows = r.stok || []; simpanStatus(m.items); renderStok();
    }
    if (tab === "mutasi") { mutasiRows = (await ambil("list_mutations")).mutasi || []; renderMutasi(); }
    if (tab === "opname") await muatOpname();
    if (tab === "kurang") { kurangRows = (await ambil("list_shortages")).kekurangan || []; renderKurang(); }
  } catch (err) {
    if (/sesi/i.test(err.message)) return keluar();
    // jangan diam: angka lama bisa dikira angka sekarang
    wadah.forEach(w => {
      w.innerHTML = kosong("Gagal memuat data", esc(navigator.onLine ? err.message : "Tidak ada koneksi internet.") + '<br><button type="button">Coba lagi</button>');
      w.querySelector("button").onclick = () => { w.innerHTML = ""; muat(tab); };
    });
  }
}
function renderStok() {
  const cari = $("#cariStok").value.toLowerCase(), f = filterAktif("filterStok");
  const rows = stokRows.filter(s => s.lokasi === lokasiAktif && s.item.toLowerCase().includes(cari) &&
    (!f || (f === "ada" ? s.stok > 0 : s.stok === 0)));
  $("#stokTotal").textContent = `${LOK[lokasiAktif]}: ${rows.reduce((a,s)=>a+s.stok,0)} unit dari ${rows.length} barang`;
  document.querySelectorAll("#lokasiSeg button").forEach(b=>{const t=stokRows.filter(s=>s.lokasi===b.dataset.lok).reduce((x,s)=>x+s.stok,0);b.innerHTML=LOK[b.dataset.lok]+" <b>"+t+"</b>";});
  $("#stok").innerHTML = rows.length ? '<div class="tr th"><span class="grow">Barang</span><span>Status</span><span class="num">Stok</span></div>' +
    rows.map(s => `<div class="tr"><span class="grow">${esc(s.item)}</span>
      ${s.stok === 0 ? '<span class="badge habis">Kosong</span>' : statusItem[s.item] === "MENIPIS" ? '<span class="badge tipis">Menipis</span>' : ""}
      <span class="num ${s.stok===0?"nol":""}">${esc(s.stok)}</span></div>`).join("") :
    kosong("Tidak ada barang", "Ubah pencarian atau filter.");
}
document.querySelectorAll("#lokasiSeg button").forEach(b => b.addEventListener("click", () => {
  lokasiAktif = b.dataset.lok;
  document.querySelectorAll("#lokasiSeg button").forEach(x => x.classList.toggle("on", x === b));
  renderStok();
}));
const SARING = {Order:renderOrder, Stok:renderStok, Kurang:renderKurang, Mutasi:renderMutasi};
for (const [nama, render] of Object.entries(SARING)) {
  $("#cari" + nama).addEventListener("input", render);
  document.querySelectorAll(`#filter${nama} button`).forEach(b => b.addEventListener("click", () => {
    b.parentElement.querySelectorAll("button").forEach(x => x.classList.toggle("on", x === b));
    render();
  }));
}

/* ---------- Mutasi ---------- */
$("#mJenis").addEventListener("change", e => {
  $("#mWorkshopWrap").hidden = !["kirim","masuk_workshop","keluar_workshop"].includes(e.target.value);
});
$("#mutasiForm").addEventListener("submit", async e => {
  e.preventDefault(); $("#mutasiError").textContent = "";
  const jenis = $("#mJenis").value;
  const body = {p_token:token(), p_jenis:jenis, p_item:$("#mItem").value,
    p_qty:parseInt($("#mQty").value,10)||0,
    p_workshop:["kirim","masuk_workshop","keluar_workshop"].includes(jenis) ? $("#mWorkshop").value : null};
  try {
    const r = await rpc("create_mutation", body);
    if (!r.ok) throw new Error(r.error || "Mutasi gagal");
    toast("Mutasi tersimpan."); $("#mQty").value = 1;
    muat("mutasi"); muat("stok");
  } catch (err) {
    if (err instanceof TypeError) {
      const a = antrean(); a.push({fn:"create_mutation", body}); simpanAntrean(a);
      $("#mutasiError").textContent = "Offline — mutasi masuk antrean.";
    } else $("#mutasiError").textContent = err.message;
  }
});

/* ---------- Mulai ---------- */
async function tampilApp() {
  $("#login").hidden = true; $("#app").hidden = false;
  $("#whoNama").textContent = session.nama; $("#whoRole").textContent = session.role;
  $("#avatar").textContent = $("#akunBtn").textContent = $("#moreAvatar").textContent = session.nama[0];
  $("#moreNama").textContent = session.nama; $("#moreRole").textContent = session.role;
  $("#tanggalHari").textContent = new Date().toLocaleDateString("id-ID", {weekday:"long", day:"numeric", month:"long"});
  bannerAntrean();
  const m = await rpc("get_master", {p_token:token()}).catch(() => ({items:[]}));
  masterItems = (m.items || []).map(i => typeof i === "string" ? i : i.nama);
  isiSelect($("#ps"), PS, true); $("#ps").firstChild.textContent = "Tanpa PS";
  isiSelect($("#mItem"), masterItems, false);
  simpanStatus(m.items);
  if (!document.querySelector(".addon")) $("#addons").appendChild(addonRow());
  kirimAntrean().finally(() => { bukaTab("beranda"); muat("order"); });
}
(async () => {
  bannerAntrean();
  if (session) {
    const r = await rpc("check_session", {p_token:token()}).catch(() => ({ok:false}));
    if (r.ok) { session.nama = r.nama; session.role = r.role; tampilApp(); }
    else keluar();
  }
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(()=>{});
})();

/* Opname: blind count, review, approve admin tidak terlibat */
let opnameAktif=null;
const STATUS_OPNAME={draft:"Draft",review:"Menunggu persetujuan",approved:"Disetujui",rejected:"Ditolak"};
async function muatOpname(){
  const r=await rpc("opname_sessions_list",{p_token:token(),p_limit:50});
  const box=$("#opnameSesi");
  if(!r.ok){$("#opnameError").textContent=r.error||"Gagal memuat opname";box.innerHTML="";return}
  box.innerHTML=(r.sesi||[]).map(s=>`<div class="tr"><div class="grow"><strong>${esc(LOK[s.lokasi]||s.lokasi)} · #${esc(s.session_id)}</strong><small>${esc(s.pembuat)} · ${waktu(s.waktu)}</small></div><span class="badge ${esc(s.status)}">${STATUS_OPNAME[s.status]||esc(s.status)}</span><button type="button" class="kecil" data-opname-buka="${esc(s.session_id)}">Buka</button></div>`).join("")||kosong("Belum ada sesi opname","Mulai hitung dari tombol lokasi.");
  box.querySelectorAll("[data-opname-buka]").forEach(b=>b.onclick=()=>bukaOpname(b.dataset.opnameBuka));
}
async function bukaOpname(id){
  const r=await rpc("opname_list",{p_token:token(),p_session:id});
  if(!r.ok){$("#opnameError").textContent=r.error||"Gagal membuka sesi";return}
  opnameAktif=r;
  const draft=r.status==="draft", review=r.status==="review";
  $("#opnameDetail").innerHTML=`<div class="blockhead"><h2>${esc(LOK[r.lokasi]||r.lokasi)} · Sesi #${esc(id)}</h2><span class="badge ${esc(r.status)}">${STATUS_OPNAME[r.status]||esc(r.status)}</span></div>
    ${draft?'<div class="toolbar"><input type="search" id="cariOpname" placeholder="Cari barang" aria-label="Cari barang"></div><p class="note" id="progresOpname"></p>':""}<div class="sheet">`+
   r.items.map(i=>`<div class="tr" data-nama="${esc(String(i.item).toLowerCase())}"><div class="grow"><strong>${esc(i.item)}</strong><small>${esc(i.kategori||"")}${draft?"":" · sistem "+esc(i.system_qty)+" · selisih "+esc(i.selisih)}</small></div>
   ${draft?`<input type="number" min="0" inputmode="numeric" value="${esc(i.counted_qty??"")}" data-opname-item="${esc(i.item)}" aria-label="Hitungan ${esc(i.item)}">`:`<span class="num">${esc(i.counted_qty??"-")}</span>`}</div>`).join("")+"</div>"+
   (draft?'<button type="button" class="primary big" id="opnameSubmit">Kirim untuk disetujui</button>':"")+
   (review?'<div class="row" style="margin-top:10px"><button type="button" class="primary" id="opnameApprove">Setujui</button><button type="button" class="secondary" id="opnameReject">Tolak</button></div>':"");
  if(draft){
    const progres=()=>{const a=[...document.querySelectorAll("[data-opname-item]")];$("#progresOpname").textContent=`${a.filter(x=>x.value!=="").length} dari ${a.length} barang sudah dihitung`};
    progres(); $("#opnameDetail").oninput=progres;
    $("#cariOpname").oninput=e=>document.querySelectorAll("#opnameDetail [data-nama]").forEach(x=>x.hidden=!x.dataset.nama.includes(e.target.value.toLowerCase()));
  }
  keAtas();
  document.querySelectorAll("[data-opname-item]").forEach(inp=>inp.onchange=async()=>{
    const s=await rpc("opname_save",{p_token:token(),p_session:id,p_item:inp.dataset.opnameItem,p_counted:+inp.value});
    $("#opnameError").textContent=s.ok?"":(s.error||"Gagal menyimpan");
  });
  const sub=$("#opnameSubmit"); if(sub)sub.onclick=async()=>{
    const s=await rpc("opname_submit",{p_token:token(),p_session:id});
    if(!s.ok){$("#opnameError").textContent=s.error+(s.belum?` (${s.belum} item)`:"");return}
    await muatOpname(); bukaOpname(id);
  };
  const dec=async ok=>{
    const s=await rpc("opname_decide",{p_token:token(),p_session:id,p_approve:ok});
    if(!s.ok){$("#opnameError").textContent=s.error||"Gagal memutuskan";return}
    await muatOpname(); bukaOpname(id);
  };
  const ap=$("#opnameApprove"); if(ap)ap.onclick=()=>dec(true);
  const rj=$("#opnameReject"); if(rj)rj.onclick=()=>dec(false);
}
document.querySelectorAll("[data-opname-lokasi]").forEach(b=>b.onclick=async()=>{
  const r=await rpc("opname_start",{p_token:token(),p_location:b.dataset.opnameLokasi});
  if(!r.ok){$("#opnameError").textContent=r.error||"Gagal memulai opname";return}
  await muatOpname(); bukaOpname(r.session_id);
});

document.querySelectorAll("#mArah button").forEach(b=>b.addEventListener("click",()=>{
 document.querySelectorAll("#mArah button").forEach(x=>x.classList.toggle("on",x===b));
 const j=document.querySelector("#mJenis");j.value=b.dataset.jenis;
 if(b.dataset.ws)document.querySelector("#mWorkshop").value=b.dataset.ws;
 j.dispatchEvent(new Event("change"));
}));
